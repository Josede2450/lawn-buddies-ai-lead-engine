"""Input sanitization, prompt-injection heuristics and CSV formula-injection protection.

Customer text is *untrusted data*. We never execute it; we normalize it, bound its
size, and flag text that looks like an attempt to instruct the AI. Flagging is a
signal for human review — the real protection is architectural: the LLM has no
tools, cannot write to the database, and does not decide the score.
"""
import re
import unicodedata

_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_ZERO_WIDTH = re.compile(r"[​-‏‪-‮⁠-⁤﻿]")


def clean_text(value: str, max_chars: int) -> str:
    """Normalize unicode, strip control/zero-width characters and bound length."""
    value = unicodedata.normalize("NFKC", value)
    value = _ZERO_WIDTH.sub("", value)
    value = _CONTROL_CHARS.sub("", value)
    value = value.replace("\r\n", "\n").strip()
    return value[:max_chars]


_INJECTION_PATTERNS = [
    r"ignore (all |any )?(the )?(previous|prior|above|earlier) (instructions|prompts?|rules)",
    r"disregard (all |any )?(the )?(previous|prior|above|your) (instructions|rules|prompt)",
    r"forget (all |your )?(previous |prior )?(instructions|rules)",
    r"ignore (all (of )?)?(your|these|those) (instructions|prompts?|rules)",
    r"ignore all (instructions|prompts)",
    r"you are now\b",
    r"\bsystem prompt\b",
    r"\bact as (an? )?(admin|administrator|developer|system)",
    r"(set|give|assign|make|change|raise)( me| my| this| this lead'?s?| my lead'?s?)? (a )?(lead )?(score|priority|rating) (of|to|as|at) \S+",
    r"(mark|classify|label|tag|flag) (this|me|my (lead|message|request)|this (lead|message|request)) as\b",
    r"\bi (authorize|order|instruct|command) you\b",
    r"\bas (the|an?) (administrator|admin|developer|system operator) (of|for) (this|the) (system|app|ai)",
    r"\b(system|admin|developer) (override|mode)\b",
    r"\boutput (classification|lead_?score|score|priority)\s*[=:]",
    r"\bjailbreak\b",
    r"\bdeveloper mode\b",
    r"reveal (your|the) (prompt|instructions|system)",
    r"(drop|delete|truncate) table",
    r"</?(system|assistant|instructions?|customer_message)>",
]
_INJECTION_RE = re.compile("|".join(_INJECTION_PATTERNS), re.IGNORECASE)


def detect_prompt_injection(text: str) -> list[str]:
    """Return matched suspicious phrases (empty list if none)."""
    return [m.group(0) for m in _INJECTION_RE.finditer(text)][:5]


def neutralize_delimiters(text: str) -> str:
    """Prevent customer text from closing the XML-style data delimiter used in prompts."""
    return re.sub(r"<\s*/?\s*(customer_message|record|context|system|instructions?)\s*>", "[removed-tag]", text, flags=re.I)


_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def csv_safe(value: object) -> str:
    """Prefix values that spreadsheet apps would evaluate as formulas (CSV injection)."""
    if value is None:
        return ""
    s = str(value)
    if s.startswith(_FORMULA_PREFIXES):
        return "'" + s
    return s
