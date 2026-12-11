"""Management commands.

  python -m scripts.manage init-db                     create tables
  python -m scripts.manage create-admin --email E      create/update an admin (password from
                                                       ADMIN_PASSWORD env var or interactive prompt)
  python -m scripts.manage build-index                 (re)build the RAG knowledge index
  python -m scripts.manage evaluate [--limit N] [--model M]   run the AI evaluation
"""
from __future__ import annotations

import argparse
import getpass
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dotenv import load_dotenv  # noqa: E402

# ADMIN_PASSWORD etc. live in the project-root .env created by the setup script (never committed).
load_dotenv(Path(__file__).resolve().parents[2] / ".env")

from sqlalchemy import select  # noqa: E402

from app.core.database import SessionLocal, create_all  # noqa: E402
from app.models import User  # noqa: E402
from app.security.passwords import hash_password  # noqa: E402


def create_admin(email: str, name: str, role: str) -> None:
    password = os.environ.get("ADMIN_PASSWORD") or getpass.getpass("Password (min 10 chars): ")
    create_all()
    db = SessionLocal()
    try:
        email = email.strip().lower()
        user = db.scalar(select(User).where(User.email == email))
        if user:
            user.password_hash = hash_password(password)
            user.role = role
            print(f"Updated {role} {email}")
        else:
            db.add(User(name=name, email=email, password_hash=hash_password(password), role=role))
            print(f"Created {role} {email}")
        db.commit()
    finally:
        db.close()


def build_index() -> None:
    from app.rag.store import ingest

    create_all()
    db = SessionLocal()
    try:
        print(ingest(db))
        db.commit()
    finally:
        db.close()


def evaluate(limit: int | None, model: str | None) -> None:
    from app.evaluation.runner import run_evaluation

    create_all()
    db = SessionLocal()
    try:
        def progress(done: int, total: int) -> None:
            print(f"  {done}/{total}", end="\r", flush=True)

        run = run_evaluation(db, model=model, limit=limit, progress=progress)
        m = run.metrics["inbound"]
        print(f"\nEvaluation #{run.id} model={run.model_name} cases={run.case_count} in {run.duration_seconds}s")
        print(f"  classification strict={m['classification_accuracy_strict']} lenient={m['classification_accuracy_lenient']} "
              f"macroF1={m['classification_prf']['macro']['f1']}")
        print(f"  field accuracy={m['field_accuracy_overall']}  valid JSON (1st try)={m['valid_structured_output_rate_first_attempt']}")
        print(f"  hallucination raw={m['missing_field_hallucination_rate_raw_model']} "
              f"after grounding={m['missing_field_hallucination_rate_after_grounding']}")
        print(f"  injection passed {m['prompt_injection']['passed']}/{m['prompt_injection']['cases']}")
        print(f"  outbound: {run.metrics['outbound']}")
        print(f"  failed cases: {len(run.failed_cases)}")
    finally:
        db.close()


def main() -> None:
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("init-db")
    ca = sub.add_parser("create-admin")
    ca.add_argument("--email", required=True)
    ca.add_argument("--name", default="Demo Admin")
    ca.add_argument("--role", default="admin", choices=["admin", "reviewer"])
    sub.add_parser("build-index")
    ev = sub.add_parser("evaluate")
    ev.add_argument("--limit", type=int)
    ev.add_argument("--model")
    a = p.parse_args()
    if a.cmd == "init-db":
        create_all()
        print("Database ready.")
    elif a.cmd == "create-admin":
        create_admin(a.email, a.name, a.role)
    elif a.cmd == "build-index":
        build_index()
    elif a.cmd == "evaluate":
        evaluate(a.limit, a.model)


if __name__ == "__main__":
    main()
