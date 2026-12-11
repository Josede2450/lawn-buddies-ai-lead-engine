"""Local LLM access through the Ollama REST API.

The model is a pure text-in/JSON-out function: no tools, no function calling,
no filesystem/network/database access. Everything it returns is validated
before the application uses it.
"""
from __future__ import annotations

import json
import time
from dataclasses import dataclass, field
from collections.abc import Callable
from typing import Any, Protocol

import httpx

from app.core.config import get_settings


class LLMError(Exception):
    """Base error for LLM transport/availability problems."""

    kind = "llm_error"


class LLMUnavailable(LLMError):
    kind = "ollama_unavailable"


class LLMModelMissing(LLMError):
    kind = "model_not_found"


class LLMTimeout(LLMError):
    kind = "timeout"


@dataclass
class ChatResponse:
    content: str
    model: str
    duration_ms: int
    eval_count: int | None = None
    raw: dict[str, Any] = field(default_factory=dict)


class LLMClient(Protocol):
    model: str

    def chat(self, messages: list[dict[str, str]], schema: dict[str, Any] | None = None) -> ChatResponse: ...

    def embed(self, texts: list[str]) -> list[list[float]]: ...


class OllamaClient:
    def __init__(self, model: str | None = None, base_url: str | None = None, timeout: float | None = None):
        s = get_settings()
        self.model = model or s.ollama_model
        self.embed_model = s.ollama_embed_model
        self.base_url = (base_url or s.ollama_base_url).rstrip("/")
        self.timeout = timeout or s.ollama_timeout_seconds
        self.temperature = s.llm_temperature

    def _post(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            r = httpx.post(f"{self.base_url}{path}", json=payload, timeout=self.timeout)
        except httpx.TimeoutException as e:
            raise LLMTimeout(f"Ollama request timed out after {self.timeout:.0f}s") from e
        except httpx.TransportError as e:
            raise LLMUnavailable("Ollama is not reachable. Is `ollama serve` running?") from e
        if r.status_code == 404:
            raise LLMModelMissing(f"Model '{payload.get('model')}' is not available. Run: ollama pull {payload.get('model')}")
        if r.status_code >= 400:
            # Do not echo the full body (could contain prompt data); keep it short.
            raise LLMError(f"Ollama returned HTTP {r.status_code}: {r.text[:200]}")
        return r.json()

    def chat(self, messages: list[dict[str, str]], schema: dict[str, Any] | None = None) -> ChatResponse:
        payload: dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "stream": False,
            "options": {"temperature": self.temperature, "num_ctx": 8192, "seed": 7},
        }
        if schema is not None:
            payload["format"] = schema
        t0 = time.perf_counter()
        data = self._post("/api/chat", payload)
        return ChatResponse(
            content=(data.get("message") or {}).get("content", ""),
            model=data.get("model", self.model),
            duration_ms=int((time.perf_counter() - t0) * 1000),
            eval_count=data.get("eval_count"),
            raw={k: data.get(k) for k in ("total_duration", "eval_count", "prompt_eval_count")},
        )

    def chat_stream(self, messages: list[dict[str, str]], schema: dict[str, Any] | None = None,
                    on_chunk: Callable[[str], None] | None = None) -> ChatResponse:
        """Same request as chat(), but with stream=true. `on_chunk` receives the text generated so far
        (the raw, still-incomplete JSON). The full content is returned and validated by the caller
        exactly like a non-streamed answer."""
        payload: dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "stream": True,
            "options": {"temperature": self.temperature, "num_ctx": 8192, "seed": 7},
        }
        if schema is not None:
            payload["format"] = schema
        t0 = time.perf_counter()
        content, last = "", {}
        try:
            with httpx.stream("POST", f"{self.base_url}/api/chat", json=payload, timeout=self.timeout) as r:
                if r.status_code == 404:
                    raise LLMModelMissing(f"Model '{self.model}' is not available. Run: ollama pull {self.model}")
                if r.status_code >= 400:
                    raise LLMError(f"Ollama returned HTTP {r.status_code}")
                for line in r.iter_lines():
                    if not line.strip():
                        continue
                    last = json.loads(line)
                    if last.get("error"):
                        raise LLMError(f"Ollama error: {str(last['error'])[:200]}")
                    piece = (last.get("message") or {}).get("content", "")
                    if piece:
                        content += piece
                        if on_chunk:
                            on_chunk(content)
        except httpx.TimeoutException as e:
            raise LLMTimeout(f"Ollama request timed out after {self.timeout:.0f}s") from e
        except httpx.TransportError as e:
            raise LLMUnavailable("Ollama is not reachable. Is `ollama serve` running?") from e
        return ChatResponse(
            content=content,
            model=last.get("model", self.model),
            duration_ms=int((time.perf_counter() - t0) * 1000),
            eval_count=last.get("eval_count"),
            raw={k: last.get(k) for k in ("total_duration", "eval_count", "prompt_eval_count")},
        )

    def embed(self, texts: list[str]) -> list[list[float]]:
        data = self._post("/api/embed", {"model": self.embed_model, "input": texts})
        return data.get("embeddings", [])


def ollama_status(base_url: str | None = None) -> dict[str, Any]:
    """Health check: is Ollama reachable, and which configured models are installed?"""
    s = get_settings()
    url = (base_url or s.ollama_base_url).rstrip("/")
    wanted = {"primary": s.ollama_model, "fallback": s.ollama_fallback_model, "embedding": s.ollama_embed_model}
    try:
        r = httpx.get(f"{url}/api/tags", timeout=3)
        r.raise_for_status()
        installed = [m.get("name", "") for m in r.json().get("models", [])]
        version = httpx.get(f"{url}/api/version", timeout=3).json().get("version")
    except Exception:
        return {"reachable": False, "version": None, "installed": [], "models": {k: {"name": v, "available": False} for k, v in wanted.items()}}

    def has(name: str) -> bool:
        base = name if ":" in name else f"{name}:latest"
        return any(i == name or i == base for i in installed)

    return {
        "reachable": True,
        "version": version,
        "installed": installed,
        "models": {k: {"name": v, "available": has(v)} for k, v in wanted.items()},
    }


_client_override: LLMClient | None = None


def get_llm(model: str | None = None) -> LLMClient:
    """Return the active LLM client. Tests install a fake via set_llm_override()."""
    if _client_override is not None:
        return _client_override
    return OllamaClient(model=model)


def set_llm_override(client: LLMClient | None) -> None:
    global _client_override
    _client_override = client


def parse_json(content: str) -> Any:
    """Parse model output as JSON, tolerating code fences around it."""
    text = content.strip()
    if text.startswith("```"):
        text = text.strip("`")
        text = text[text.find("\n") + 1 :] if "\n" in text else text
    return json.loads(text)
