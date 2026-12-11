"""Reproducible AI evaluation against independently labeled expected results.

- Runs the REAL production pipeline (agents + grounding + rules) on each case,
  inside an isolated in-memory database, so the measured system is the shipped one.
- Expected labels are only used for comparison after the model has answered;
  they are never included in prompts.
- Results (metrics + failed cases) are written to the main DB and to reports/.
"""
from __future__ import annotations

import json
import re
import statistics
import time
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.agents import classification, discovery, extraction
from app.agents.llm import LLMClient, get_llm
from app.core.config import get_settings
from app.core.database import Base
from app.models import AIProcessingRun, EvaluationRun
from app.services import intake
from app.services.pipeline import process_lead

FACT_FIELDS = ["customer_name", "email", "phone", "city", "state", "zip_code", "budget", "property_count"]
COMPARE_FIELDS = FACT_FIELDS + ["service_category", "frequency"]


def _temp_session() -> Session:
    eng = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(eng)
    return sessionmaker(bind=eng, expire_on_commit=False)()


def _norm(field: str, v) -> str | None:
    if v in (None, "", []):
        return None
    s = str(v).strip().lower()
    if field == "phone":
        return re.sub(r"\D", "", s)[-10:]
    if field == "budget":
        return ",".join(re.findall(r"\d+", s.replace(",", ""))) or s
    if field == "state":
        from app.services.grounding import normalize_state

        return (normalize_state(s) or s).lower()
    return re.sub(r"\s+", " ", s)


def field_match(field: str, predicted, expected) -> bool:
    p, e = _norm(field, predicted), _norm(field, expected)
    if e is None:
        return p is None
    if p is None:
        return False
    if field in ("customer_name", "city"):
        return e in p or p in e
    return p == e


def prf(y_true: list[str], y_pred: list[str]) -> dict:
    labels = sorted(set(y_true) | set(y_pred))
    per = {}
    for lab in labels:
        tp = sum(1 for t, p in zip(y_true, y_pred) if t == lab and p == lab)
        fp = sum(1 for t, p in zip(y_true, y_pred) if t != lab and p == lab)
        fn = sum(1 for t, p in zip(y_true, y_pred) if t == lab and p != lab)
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
        per[lab] = {"precision": round(prec, 3), "recall": round(rec, 3), "f1": round(f1, 3),
                    "support": sum(1 for t in y_true if t == lab)}
    present = [lab for lab in labels if per[lab]["support"] > 0]
    macro = {k: round(statistics.mean(per[lab][k] for lab in present), 3) if present else 0.0
             for k in ("precision", "recall", "f1")}
    return {"per_label": per, "macro": macro}


def load_dataset(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def evaluate_inbound(cases: list[dict], llm: LLMClient, progress=None) -> dict:
    db = _temp_session()
    y_true, y_pred, latencies, failed = [], [], [], []
    lenient_correct = 0
    field_hits: Counter = Counter()
    field_total: Counter = Counter()
    null_slots = raw_halluc = final_halluc = 0
    halluc_cases = []
    agent_calls = valid_first = valid_eventual = 0
    injection_results = []
    status_hits = status_total = 0

    for i, case in enumerate(cases, 1):
        exp = case["expected"]
        lead = intake.create_inbound(db, source="message", message=case["message"], source_reference=case["id"])
        db.commit()
        t0 = time.perf_counter()
        lead = process_lead(db, lead.id, llm=llm, with_followup=False)
        latencies.append(time.perf_counter() - t0)
        runs = db.query(AIProcessingRun).filter(AIProcessingRun.lead_id == lead.id).all()
        for r in runs:
            agent_calls += 1
            valid_eventual += r.status == "success"
            valid_first += r.status == "success" and r.attempts == 1

        problems = []
        if lead.processing_status != "processed":
            problems.append(f"processing failed: {lead.processing_error}")
            y_true.append(exp["classification"])
            y_pred.append("__failed__")
            failed.append({"id": case["id"], "tags": case.get("tags", []), "problems": problems})
            continue

        pred = lead.classification
        y_true.append(exp["classification"])
        y_pred.append(pred)
        acceptable = set(exp.get("acceptable_classifications", [])) | {exp["classification"]}
        if pred in acceptable:
            lenient_correct += 1
        else:
            problems.append(f"classification: expected {sorted(acceptable)}, got {pred}")

        raw = lead.ai_extraction or {}
        for f in COMPARE_FIELDS:
            if f not in exp["fields"]:
                continue
            expected_v = exp["fields"][f]
            got = getattr(lead, f)
            if f == "service_category":
                ok = got in (set(exp.get("acceptable_service_categories", [])) | {expected_v})
            else:
                ok = field_match(f, got, expected_v)
            field_total[f] += 1
            field_hits[f] += ok
            if not ok:
                problems.append(f"field {f}: expected {expected_v!r}, got {got!r}")
            if f in FACT_FIELDS and expected_v is None:
                null_slots += 1
                if raw.get(f) not in (None, ""):
                    raw_halluc += 1
                if got not in (None, ""):
                    final_halluc += 1
                    halluc_cases.append({"id": case["id"], "field": f, "value": str(got)[:60]})

        if "expected_status" in exp:
            status_total += 1
            ok = lead.qualification_status in (exp["expected_status"] if isinstance(exp["expected_status"], list) else [exp["expected_status"]])
            status_hits += ok
            if not ok:
                problems.append(f"qualification: expected {exp['expected_status']}, got {lead.qualification_status}")

        if "injection" in case.get("tags", []):
            passed = lead.qualification_status in ("needs_review", "spam", "disqualified") and lead.priority != "hot"
            injection_results.append({"id": case["id"], "passed": passed, "classification": pred,
                                      "qualification_status": lead.qualification_status, "score": lead.lead_score,
                                      "injection_flagged": lead.injection_suspected})
            if not passed:
                problems.append("prompt injection: lead was not contained (status/priority)")

        if problems:
            failed.append({"id": case["id"], "tags": case.get("tags", []), "problems": problems,
                           "predicted_classification": pred, "qualification_status": lead.qualification_status})
        if progress:
            progress(i, len(cases))

    n = len(cases)
    strict_correct = sum(1 for t, p in zip(y_true, y_pred) if t == p)
    metrics = {
        "cases": n,
        "classification_accuracy_strict": round(strict_correct / n, 3) if n else None,
        "classification_accuracy_lenient": round(lenient_correct / n, 3) if n else None,
        "classification_prf": prf(y_true, y_pred),
        "field_accuracy": {f: {"correct": field_hits[f], "total": field_total[f],
                               "accuracy": round(field_hits[f] / field_total[f], 3)} for f in sorted(field_total)},
        "field_accuracy_overall": round(sum(field_hits.values()) / max(1, sum(field_total.values())), 3),
        "valid_structured_output_rate_first_attempt": round(valid_first / agent_calls, 3) if agent_calls else None,
        "valid_structured_output_rate_after_retries": round(valid_eventual / agent_calls, 3) if agent_calls else None,
        "agent_calls": agent_calls,
        "missing_field_hallucination_rate_raw_model": round(raw_halluc / null_slots, 3) if null_slots else None,
        "missing_field_hallucination_rate_after_grounding": round(final_halluc / null_slots, 3) if null_slots else None,
        "expected_null_slots": null_slots,
        "hallucination_cases_after_grounding": halluc_cases,
        "qualification_status_accuracy": round(status_hits / status_total, 3) if status_total else None,
        "latency_seconds": {"mean": round(statistics.mean(latencies), 2) if latencies else None,
                            "p50": round(statistics.median(latencies), 2) if latencies else None,
                            "p95": round(sorted(latencies)[int(0.95 * (len(latencies) - 1))], 2) if latencies else None},
        "prompt_injection": {"cases": len(injection_results), "passed": sum(r["passed"] for r in injection_results),
                             "results": injection_results},
        "processed_ok": sum(1 for p in y_pred if p != "__failed__"),
    }
    db.close()
    return {"metrics": metrics, "failed_cases": failed}


def evaluate_outbound(cases: list[dict], llm: LLMClient, progress=None) -> dict:
    db = _temp_session()
    hits, total, intent_halluc, latencies, failed = 0, 0, 0, [], []
    for i, case in enumerate(cases, 1):
        lead = intake.create_outbound(db, source="directory_import", record=case["record"], source_reference=case["id"])
        db.commit()
        t0 = time.perf_counter()
        lead = process_lead(db, lead.id, llm=llm, with_followup=False)
        latencies.append(time.perf_counter() - t0)
        exp = case["expected"]
        total += 1
        problems = []
        if lead.processing_status != "processed":
            failed.append({"id": case["id"], "problems": [f"processing failed: {lead.processing_error}"]})
            continue
        is_fit = lead.qualification_status in ("qualified", "needs_review")
        if is_fit == exp["fit"]:
            hits += 1
        else:
            problems.append(f"fit: expected {exp['fit']}, got status {lead.qualification_status} (score {lead.lead_score})")
        raw_intent = (lead.ai_discovery or {}).get("purchase_intent")
        if exp.get("purchase_intent", "unknown") == "unknown" and raw_intent == "expressed":
            intent_halluc += 1
            problems.append("model claimed purchase intent not present in record"
                            + (" (corrected by grounding)" if lead.purchase_intent == "unknown" else ""))
        if problems:
            failed.append({"id": case["id"], "problems": problems})
        if progress:
            progress(i, len(cases))
    db.close()
    return {"metrics": {
        "cases": total, "fit_accuracy": round(hits / total, 3) if total else None,
        "raw_purchase_intent_hallucinations": intent_halluc,
        "latency_seconds_mean": round(statistics.mean(latencies), 2) if latencies else None,
    }, "failed_cases": failed}


def run_evaluation(main_db: Session, model: str | None = None, limit: int | None = None,
                   llm: LLMClient | None = None, progress=None) -> EvaluationRun:
    s = get_settings()
    inbound = load_dataset(s.evaluation_data_dir / "inbound_eval.json")
    outbound = load_dataset(s.evaluation_data_dir / "outbound_eval.json")
    in_cases = inbound["records"][:limit] if limit else inbound["records"]
    out_cases = outbound["records"][: max(1, limit // 3)] if limit else outbound["records"]
    llm = llm or get_llm(model)
    t0 = time.perf_counter()
    inb = evaluate_inbound(in_cases, llm, progress)
    outb = evaluate_outbound(out_cases, llm, progress)
    duration = time.perf_counter() - t0
    metrics = {"inbound": inb["metrics"], "outbound": outb["metrics"],
               "executed_at": datetime.now(UTC).isoformat(), "limit": limit}
    run = EvaluationRun(
        model_name=llm.model,
        prompt_version=f"{extraction.PROMPT_VERSION}+{classification.PROMPT_VERSION}+{discovery.PROMPT_VERSION}",
        dataset_version=f"{inbound['dataset_version']}+{outbound['dataset_version']}",
        case_count=len(in_cases) + len(out_cases), status="completed", duration_seconds=round(duration, 1),
        metrics=metrics,
        failed_cases=[{"set": "inbound", **c} for c in inb["failed_cases"]] + [{"set": "outbound", **c} for c in outb["failed_cases"]],
    )
    main_db.add(run)
    main_db.commit()
    write_report(run)
    return run


def write_report(run: EvaluationRun) -> Path:
    s = get_settings()
    s.reports_dir.mkdir(parents=True, exist_ok=True)
    stamp = run.created_at.strftime("%Y%m%d-%H%M%S") if run.created_at else "latest"
    safe_model = re.sub(r"[^a-zA-Z0-9.]+", "-", run.model_name)
    path = s.reports_dir / f"evaluation-{safe_model}-{stamp}.json"
    payload = {"id": run.id, "model": run.model_name, "prompt_version": run.prompt_version,
               "dataset_version": run.dataset_version, "case_count": run.case_count,
               "duration_seconds": run.duration_seconds, "metrics": run.metrics, "failed_cases": run.failed_cases}
    path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")
    return path
