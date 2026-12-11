"""CSV/JSON import validation and safe CSV export."""
from __future__ import annotations

import csv
import io
import json

from app.core.config import get_settings
from app.security.sanitize import csv_safe

INBOUND_MESSAGE_KEYS = ("message", "body", "text", "original_message")


class ImportError_(ValueError):
    pass


def _decode(raw: bytes) -> str:
    s = get_settings()
    if len(raw) > s.max_upload_bytes:
        raise ImportError_(f"File too large (max {s.max_upload_bytes // 1000} KB).")
    if not raw.strip():
        raise ImportError_("File is empty.")
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ImportError_("File must be UTF-8 encoded text.") from None


def parse_records(raw: bytes, filename: str) -> list[dict]:
    """Parse CSV or JSON (list of objects, or {"records": [...]}) into a list of flat dicts."""
    text = _decode(raw)
    name = filename.lower()
    rows: list[dict]
    if name.endswith(".json"):
        try:
            data = json.loads(text)
        except json.JSONDecodeError as e:
            raise ImportError_(f"Invalid JSON: {e.msg} (line {e.lineno}).") from None
        if isinstance(data, dict):
            data = data.get("records") or data.get("leads") or data.get("businesses")
        if not isinstance(data, list) or not all(isinstance(r, dict) for r in data):
            raise ImportError_("JSON must be a list of objects or an object with a 'records' list.")
        rows = data
    elif name.endswith(".csv"):
        try:
            reader = csv.DictReader(io.StringIO(text))
            if not reader.fieldnames:
                raise ImportError_("CSV has no header row.")
            rows = [dict(r) for r in reader]
        except csv.Error as e:
            raise ImportError_(f"Invalid CSV: {e}") from None
    else:
        raise ImportError_("Only .csv and .json files are accepted.")

    if len(rows) > get_settings().max_import_rows:
        raise ImportError_(f"Too many rows (max {get_settings().max_import_rows}).")
    if not rows:
        raise ImportError_("No records found.")
    return [{str(k).strip(): v for k, v in r.items() if k is not None} for r in rows]


def message_of(row: dict) -> str | None:
    for k in INBOUND_MESSAGE_KEYS:
        if row.get(k) and str(row[k]).strip():
            return str(row[k])
    return None


EXPORT_COLUMNS = [
    "id", "lead_type", "source", "created_at", "customer_name", "business_name", "email", "phone", "requested_service",
    "service_category", "city", "state", "zip_code", "frequency", "urgency", "purchase_intent", "classification",
    "qualification_status", "lead_score", "priority", "recommended_action", "pipeline_status", "is_synthetic",
    "original_message",
]


def leads_to_csv(leads) -> str:
    buf = io.StringIO()
    w = csv.writer(buf, quoting=csv.QUOTE_ALL)
    w.writerow(EXPORT_COLUMNS)
    for lead in leads:
        w.writerow([csv_safe(getattr(lead, c)) for c in EXPORT_COLUMNS])
    return buf.getvalue()
