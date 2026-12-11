"""Single background worker thread that processes queued leads one at a time.

One worker keeps local GPU/CPU load predictable. Leads interrupted by a restart
(status queued/processing) are re-queued at startup, so processing resumes.
"""
from __future__ import annotations

import logging
import queue
import threading

from sqlalchemy import select

from app.core.database import SessionLocal
from app.models import Lead

log = logging.getLogger("lead_engine.worker")

_q: queue.Queue[tuple[int, int | None]] = queue.Queue()
_thread: threading.Thread | None = None
_stop = threading.Event()
_current: dict[str, int | None] = {"lead_id": None}


def enqueue(lead_id: int, user_id: int | None = None) -> None:
    _q.put((lead_id, user_id))


def queue_size() -> int:
    return _q.qsize()


def current_lead() -> int | None:
    return _current["lead_id"]


def _loop() -> None:
    from app.services.pipeline import process_lead

    while not _stop.is_set():
        try:
            lead_id, user_id = _q.get(timeout=0.5)
        except queue.Empty:
            continue
        _current["lead_id"] = lead_id
        db = SessionLocal()
        try:
            process_lead(db, lead_id, user_id=user_id)
        except Exception:  # pragma: no cover - process_lead already guards
            log.exception("Worker failed on lead %s", lead_id)
        finally:
            db.close()
            _current["lead_id"] = None
            _q.task_done()


def start() -> None:
    global _thread
    if _thread and _thread.is_alive():
        return
    _stop.clear()
    db = SessionLocal()
    try:
        stuck = db.scalars(select(Lead.id).where(Lead.processing_status.in_(["queued", "processing"])).order_by(Lead.id)).all()
        for lead_id in stuck:
            enqueue(lead_id)
        if stuck:
            log.info("Re-queued %d interrupted lead(s)", len(stuck))
    finally:
        db.close()
    _thread = threading.Thread(target=_loop, name="lead-worker", daemon=True)
    _thread.start()


def stop() -> None:
    _stop.set()
