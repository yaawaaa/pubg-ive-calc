#!/usr/bin/env python3
"""Generate a short AI briefing from the newest PUBG headlines.

The briefing is produced in GitHub Actions with a Gemini API key, so no key or
user data ever reaches the browser.  Only public headline metadata from
``news.json`` is sent to the model; the result is written to
``news-summary.json`` and served as a static file next to the site.

Usage:
    python scripts/summarize_news.py          # generate when headlines changed
    python scripts/summarize_news.py --check  # generate + validate, do not write
    python scripts/summarize_news.py --force  # regenerate even if up to date

Environment:
    GEMINI_API_KEY   Google AI Studio key (repository secret). When unset the
                     script exits successfully without touching the briefing.
    GEMINI_MODEL     Optional model id. Defaults to gemini-2.5-flash.

The script is deliberately forgiving: a missing key, a rate limit, or a bad
response only logs a warning.  The scheduled news update must still succeed so
``news.json`` keeps refreshing.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NEWS = ROOT / "news.json"
OUT = ROOT / "news-summary.json"
SOURCE = "https://pubg.com/en/news"
HEADLINE_COUNT = 6
BULLET_LIMIT = 5
DEFAULT_MODEL = "gemini-2.5-flash"
ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
USER_AGENT = "SupplyBayNews/1.0 (+https://github.com/yaawaaa/pubg-ive-calc)"

SYSTEM_PROMPT = (
    "You write short, factual briefings for players of a PUBG: BATTLEGROUNDS x IVE "
    "fan planning site. You receive official news headlines only. Never invent facts "
    "that the headlines do not support, and never mention that you are an AI."
)

USER_PROMPT = """\
Below are the newest official PUBG: BATTLEGROUNDS news headlines, newest first.

Write a briefing that helps a player decide what to do next:
- event deadlines, free rewards, and login/check-in windows;
- changes that affect tickets, BP, G-Coin, crates, or draw planning;
- store or pricing problems that need action;
- anything time-sensitive for the current collaboration event.

Skip routine ban lists and maintenance notes unless they affect the event schedule.
Prefer the headlines that matter most, not simply the newest ones.

Return JSON only, with this shape:
{{"overview": "one or two sentences, at most 40 words", "bullets": [{{"id": 12345, "text": "one takeaway, at most 22 words"}}]}}

Rules:
- Write 3 to 5 bullets.
- Each bullet must use an "id" copied from the headline list.
- Do not include URLs or markdown.
- Use plain, direct English.

Headlines:
{headlines}
"""

RESPONSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "overview": {"type": "STRING"},
        "bullets": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "id": {"type": "INTEGER"},
                    "text": {"type": "STRING"},
                },
                "required": ["text"],
            },
        },
    },
    "required": ["overview", "bullets"],
}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def load_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def headline_payload(items: list[dict]) -> list[dict]:
    payload = []
    for item in items[:HEADLINE_COUNT]:
        payload.append(
            {
                "id": item.get("id"),
                "title": item.get("title", ""),
                "category": item.get("category", "news"),
                "published": item.get("published", ""),
            }
        )
    return payload


def post_json(url: str, body: dict, api_key: str, attempts: int = 3) -> dict:
    last_error: Exception | None = None
    raw = json.dumps(body).encode("utf-8")

    for attempt in range(1, attempts + 1):
        request = urllib.request.Request(
            url,
            data=raw,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": USER_AGENT,
                "x-goog-api-key": api_key,
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.loads(response.read().decode("utf-8", "replace"))
        except urllib.error.HTTPError as exc:
            last_error = exc
            detail = ""
            try:
                detail = exc.read().decode("utf-8", "replace")[:300]
            except Exception:
                pass
            # Retry only on transient failures; auth and bad-request errors are final.
            if exc.code not in (408, 429, 500, 502, 503, 504):
                raise RuntimeError(f"Gemini HTTP {exc.code}: {detail or exc.reason}") from exc
            last_error = RuntimeError(f"Gemini HTTP {exc.code}: {detail or exc.reason}")
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_error = exc

        if attempt < attempts:
            time.sleep(2 * attempt)

    raise RuntimeError(f"Gemini request failed: {last_error}")


def extract_text(response: dict) -> str:
    candidates = response.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        raise RuntimeError("Gemini returned no candidates")
    parts = candidates[0].get("content", {}).get("parts", [])
    chunks = []
    for part in parts:
        if not isinstance(part, dict) or part.get("thought"):
            continue
        text = part.get("text")
        if isinstance(text, str):
            chunks.append(text)
    if not chunks:
        raise RuntimeError("Gemini returned an empty response")
    return "".join(chunks).strip()


def parse_briefing(raw: str) -> dict:
    text = raw.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z]*\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if not match:
            return {"overview": clean_text(raw, 600), "bullets": []}
        try:
            data = json.loads(match.group(0))
        except json.JSONDecodeError:
            return {"overview": clean_text(raw, 600), "bullets": []}
    return data if isinstance(data, dict) else {}


def clean_text(value, limit: int) -> str:
    if not isinstance(value, str):
        return ""
    text = re.sub(r"\s+", " ", value).strip()
    if len(text) > limit:
        text = text[: limit - 1].rstrip() + "\u2026"
    return text


def sanitize_briefing(data: dict, allowed_ids: set[int]) -> dict:
    overview = clean_text(data.get("overview"), 600)

    bullets = []
    raw_bullets = data.get("bullets")
    if isinstance(raw_bullets, list):
        for bullet in raw_bullets:
            if len(bullets) >= BULLET_LIMIT:
                break
            if isinstance(bullet, str):
                text = clean_text(bullet, 240)
                bullet_id = None
            elif isinstance(bullet, dict):
                text = clean_text(bullet.get("text"), 240)
                raw_id = bullet.get("id")
                try:
                    bullet_id = int(raw_id)
                except (TypeError, ValueError):
                    bullet_id = None
            else:
                continue
            if not text:
                continue
            entry = {"text": text}
            if bullet_id in allowed_ids:
                entry["id"] = bullet_id
            bullets.append(entry)

    return {"overview": overview, "bullets": bullets}


def summarize(items: list[dict], model: str, api_key: str) -> dict:
    headlines = headline_payload(items)
    prompt = USER_PROMPT.format(
        headlines=json.dumps(headlines, ensure_ascii=False, indent=2)
    )
    generation_config = {
        "temperature": 0.3,
        "maxOutputTokens": 900,
        "responseMimeType": "application/json",
        "responseSchema": RESPONSE_SCHEMA,
    }
    # Summarising headlines does not need a reasoning pass; disabling it keeps
    # latency and token use low. Newer/other model ids may not accept the field.
    if "2.5-flash" in model:
        generation_config["thinkingConfig"] = {"thinkingBudget": 0}

    body = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": generation_config,
    }
    response = post_json(ENDPOINT.format(model=model), body, api_key)
    briefing = parse_briefing(extract_text(response))

    allowed_ids = {int(item["id"]) for item in headlines if isinstance(item.get("id"), int)}
    cleaned = sanitize_briefing(briefing, allowed_ids)
    if not cleaned["overview"] and not cleaned["bullets"]:
        raise RuntimeError("Gemini returned an empty briefing")

    return {
        "generatedAt": now_iso(),
        "model": model,
        "source": SOURCE,
        "headlineIds": [item["id"] for item in headlines],
        **cleaned,
    }


def write_atomic(path: Path, data: dict) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="do not write news-summary.json")
    parser.add_argument("--force", action="store_true", help="regenerate even when up to date")
    args = parser.parse_args()

    news = load_json(NEWS)
    if not isinstance(news, dict) or not isinstance(news.get("items"), list):
        print(f"error: {NEWS} is missing or invalid", file=sys.stderr)
        return 1

    items = [item for item in news["items"] if isinstance(item, dict) and isinstance(item.get("id"), int)]
    items.sort(key=lambda item: item.get("published", ""), reverse=True)
    if not items:
        print("error: news.json has no usable headlines", file=sys.stderr)
        return 1

    model = os.environ.get("GEMINI_MODEL", "").strip() or DEFAULT_MODEL
    headline_ids = [item["id"] for item in items[:HEADLINE_COUNT]]

    existing = load_json(OUT)
    if (
        not args.force
        and isinstance(existing, dict)
        and existing.get("headlineIds") == headline_ids
        and existing.get("model") == model
        and existing.get("overview")
    ):
        print(f"briefing is up to date ({len(headline_ids)} headlines, {model})")
        return 0

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        print("GEMINI_API_KEY is not set; skipping the AI briefing.")
        return 0

    try:
        summary = summarize(items, model, api_key)
    except Exception as exc:
        print(f"warning: could not generate the AI briefing: {exc}", file=sys.stderr)
        return 0

    print(f"generated briefing with {model}: {len(summary['bullets'])} bullets")
    if args.check:
        return 0

    write_atomic(OUT, summary)
    print(f"wrote {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
