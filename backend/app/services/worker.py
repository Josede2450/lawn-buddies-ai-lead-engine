"""Single background worker thread that processes queued leads one at a time.

One worker keeps local GPU/CPU load predictable. Leads interrupted by a restart
(status queued/processing) are re-queued at startup, so processing resumes.

The live chat and live demos share the same local model, so the worker orders its work:
- scoring a lead (read, check, score) comes before writing follow-up drafts, so a new batch of
  leads gets its scores quickly and the drafts follow;
- within each kind, newest work first, so a fresh capture or discovery run is not stuck behind a backlog;
- no new job starts while a customer is chatting (until CHAT_QUIET_SECONDS without a chat message);
- a job already waiting in the queue is not queued twice.
"""
from __future__ import annotations

import itertools
import logging
import queue
import threading
import time

from sqlalchemy import select

from app.core.database import SessionLocal
from app.models import Lead

log = logging.getLogger("lead_engine.worker")

CHAT_QUIET_SECONDS = 120.0
PROCESS, FOLLOWUP = 0, 1  # job priority: lower runs first

# (priority, -sequence, kind, lead_id, user_id): newest first within a priority.
_q: queue.PriorityQueue[tuple[int, int, int, int, int | None]] = queue.PriorityQueue()
_seq = itertools.count()
_pending: set[tuple[int, int]] = set()
_lock = threading.Lock()
_thread: threading.Thread | None = None
_stop = threading.Event()
_current: dict[str, int | None] = {"lead_id": None}
_last_chat = [float("-inf")]


def _put(kind: int, lead_id: int, user_id: int | None) -> None:
    with _lock:
        if (kind, lead_id) in _pending:
            return
        _pending.add((kind, lead_id))
    _q.put((kind, -next(_seq), kind, lead_id, user_id))


def enqueue(lead_id: int, user_id: int | None = None) -> None:
    _put(PROCESS, lead_id, user_id)


def enqueue_followup(lead_id: int) -> None:
    _put(FOLLOWUP, lead_id, None)


def note_chat_activity() -> None:
    """Called on every customer chat message: background processing waits so the chat reply is fast."""
    _last_chat[0] = time.monotonic()


def chat_is_active() -> bool:
    return time.monotonic() - _last_chat[0] < CHAT_QUIET_SECONDS


def queue_size() -> int:
    return _q.qsize()


def current_lead() -> int | None:
    return _current["lead_id"]


def _run(kind: int, lead_id: int, user_id: int | None) -> None:
    from app.services.pipeline import draft_followup, needs_followup, process_lead

    db = SessionLocal()
    try:
        if kind == PROCESS:
            lead = process_lead(db, lead_id, user_id=user_id, with_followup=False)
            if needs_followup(lead):
                enqueue_followup(lead_id)
        else:
            draft_followup(db, lead_id)
    finally:
        db.close()


def _loop() -> None:
    while not _stop.is_set():
        if chat_is_active():
            _stop.wait(0.5)
            continue
        try:
            _, _, kind, lead_id, user_id = _q.get(timeout=0.5)
        except queue.Empty:
            continue
        with _lock:
            _pending.discard((kind, lead_id))  # a new enqueue while it runs (e.g. a later chat message) queues it again
        _current["lead_id"] = lead_id
        try:
            _run(kind, lead_id, user_id)
        except Exception:  # pragma: no cover - process_lead already guards
            log.exception("Worker failed on lead %s", lead_id)
        finally:
            _current["lead_id"] = None
            _q.task_done()


def start() -> None:
    global _thread
    if _thread and _thread.is_alive():
        return
    _stop.clear()
    from app.scoring.actions import DRAFTABLE

    db = SessionLocal()
    try:
        stuck = db.scalars(select(Lead.id).where(Lead.processing_status.in_(["queued", "processing"])).order_by(Lead.id)).all()
        for lead_id in stuck:
            enqueue(lead_id)
        undrafted = db.scalars(select(Lead.id).where(
            Lead.processing_status == "processed", Lead.followup_draft.is_(None),
            Lead.recommended_action.in_(DRAFTABLE)).order_by(Lead.id)).all()
        for lead_id in undrafted:
            enqueue_followup(lead_id)
        if stuck or undrafted:
            log.info("Re-queued %d interrupted lead(s) and %d missing follow-up draft(s)", len(stuck), len(undrafted))
    finally:
        db.close()
    _thread = threading.Thread(target=_loop, name="lead-worker", daemon=True)
    _thread.start()


def stop() -> None:
    _stop.set()
