"""Lightweight local RAG: Markdown ingestion -> heading-aware chunking -> local
embeddings (Ollama nomic-embed-text) -> vectors stored in SQLite -> cosine search.

Why not ChromaDB: the knowledge base is a handful of documents (tens of chunks).
A NumPy cosine search over vectors in the existing SQLite database is exact,
dependency-light and easy to explain; ChromaDB would add a large dependency tree
for no retrieval-quality gain at this size. The interface (ingest/search) would
let a real vector DB be swapped in later.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.agents.llm import LLMError, get_llm
from app.core.config import get_settings
from app.models import KnowledgeChunk, KnowledgeDocument

MAX_CHUNK_CHARS = 900


@dataclass
class Retrieved:
    doc_id: str
    title: str
    heading: str | None
    text: str
    score: float


@dataclass
class RetrievalResult:
    method: str  # embedding | keyword_fallback | empty
    results: list[Retrieved]
    note: str | None = None


def chunk_markdown(text: str) -> list[tuple[str | None, str]]:
    """Split on ## / ### headings, then pack paragraphs up to MAX_CHUNK_CHARS."""
    sections: list[tuple[str | None, str]] = []
    heading: str | None = None
    buf: list[str] = []
    for line in text.splitlines():
        m = re.match(r"^#{2,3}\s+(.*)", line)
        if m:
            if "".join(buf).strip():
                sections.append((heading, "\n".join(buf).strip()))
            heading, buf = m.group(1).strip(), []
        elif not line.startswith("# "):
            buf.append(line)
    if "".join(buf).strip():
        sections.append((heading, "\n".join(buf).strip()))

    chunks: list[tuple[str | None, str]] = []
    for head, body in sections:
        cur = ""
        for para in re.split(r"\n\s*\n", body):
            if cur and len(cur) + len(para) > MAX_CHUNK_CHARS:
                chunks.append((head, cur.strip()))
                cur = ""
            cur += para + "\n\n"
        if cur.strip():
            chunks.append((head, cur.strip()))
    return chunks


def _title(text: str, fallback: str) -> str:
    m = re.search(r"^#\s+(.*)", text, re.M)
    return m.group(1).strip() if m else fallback


def ingest(db: Session, directory: Path | None = None, embed: bool = True) -> dict:
    """(Re)build the index from Markdown files. Returns a summary."""
    directory = directory or get_settings().knowledge_base_dir
    files = sorted(directory.glob("*.md"))
    llm = get_llm()
    embedded, errors = 0, []
    db.execute(delete(KnowledgeChunk))
    db.execute(delete(KnowledgeDocument))
    db.flush()
    for f in files:
        text = f.read_text(encoding="utf-8")
        doc = KnowledgeDocument(
            doc_id=f.stem, title=_title(text, f.stem), content_path=f.name,
            version=hashlib.sha256(text.encode()).hexdigest(), is_synthetic=True,
        )
        db.add(doc)
        db.flush()
        chunks = chunk_markdown(text)
        vectors: list[list[float]] | None = None
        if embed and chunks:
            try:
                vectors = llm.embed([f"search_document: {doc.title} — {h or ''}\n{t}" for h, t in chunks])
            except LLMError as e:
                errors.append(f"{f.name}: {e}")
        for i, (h, t) in enumerate(chunks):
            vec = vectors[i] if vectors and i < len(vectors) else None
            db.add(KnowledgeChunk(
                document_id=doc.id, chunk_index=i, heading=h, text=t,
                embedding=np.asarray(vec, dtype=np.float32).tobytes() if vec else None,
                embed_model=get_settings().ollama_embed_model if vec else None,
            ))
            embedded += 1 if vec else 0
        doc.chunk_count = len(chunks)
    db.flush()
    total = db.query(KnowledgeChunk).count()
    return {"documents": len(files), "chunks": total, "embedded_chunks": embedded, "errors": errors}


def _keyword_scores(query: str, rows: list[KnowledgeChunk]) -> list[float]:
    q = set(re.findall(r"[a-z]{3,}", query.lower()))
    out = []
    for r in rows:
        words = set(re.findall(r"[a-z]{3,}", (r.text + " " + (r.heading or "")).lower()))
        out.append(len(q & words) / (len(q) or 1))
    return out


def search(db: Session, query: str, k: int = 4, min_score: float = 0.35) -> RetrievalResult:
    rows = db.scalars(select(KnowledgeChunk).join(KnowledgeDocument)).all()
    if not rows:
        return RetrievalResult("empty", [], "Knowledge index is empty — rebuild it from the Knowledge Base page.")

    def pack(pairs: list[tuple[KnowledgeChunk, float]]) -> list[Retrieved]:
        return [Retrieved(r.document.doc_id, r.document.title, r.heading, r.text, round(float(s), 4)) for r, s in pairs]

    embedded = [r for r in rows if r.embedding]
    if embedded:
        try:
            qv = np.asarray(get_llm().embed([f"search_query: {query}"])[0], dtype=np.float32)
            mat = np.stack([np.frombuffer(r.embedding, dtype=np.float32) for r in embedded])
            sims = mat @ qv / (np.linalg.norm(mat, axis=1) * np.linalg.norm(qv) + 1e-9)
            order = np.argsort(-sims)[:k]
            pairs = [(embedded[i], sims[i]) for i in order if sims[i] >= min_score]
            return RetrievalResult("embedding", pack(pairs))
        except (LLMError, IndexError, ValueError) as e:
            note = f"Embedding search unavailable ({e.__class__.__name__}); used keyword fallback."
    else:
        note = "No embeddings stored; used keyword fallback."
    scores = _keyword_scores(query, rows)
    order = sorted(range(len(rows)), key=lambda i: -scores[i])[:k]
    return RetrievalResult("keyword_fallback", pack([(rows[i], scores[i]) for i in order if scores[i] > 0]), note)


def context_block(result: RetrievalResult, max_chars: int = 2500) -> str:
    if not result.results:
        return "(no relevant company documents found)"
    parts, used = [], 0
    for r in result.results:
        piece = f"[doc:{r.doc_id}] {r.title} — {r.heading or ''}\n{r.text}"
        if used + len(piece) > max_chars:
            break
        parts.append(piece)
        used += len(piece)
    return "\n\n".join(parts)
