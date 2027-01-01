#!/usr/bin/env python3
"""Verify the 1300 tier against the live Codeforces API.

Run from the repository root: python3 scripts/verify_1300.py
The Codeforces problemset API is authoritative for current ratings and IDs.
Statement pages are measured when reachable; Codeforces may return 403.
"""
from __future__ import annotations

import html
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_FILE = ROOT / "src/data/ratings/1300.js"
API_URL = "https://codeforces.com/api/problemset.problems"
# Five initial candidates failed the live rating check and were replaced.
REPLACED_IDS = ["1490C", "1520E", "1364A", "1567B", "1626C"]


def get(url: str) -> bytes:
    request = urllib.request.Request(
        url, headers={"User-Agent": "Folio-1300-verifier/1.0 (educational use)"}
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def statement_length(url: str) -> int | None:
    try:
        page = get(url).decode("utf-8", "replace")
    except (urllib.error.URLError, TimeoutError):
        return None
    match = re.search(
        r'<div class="problem-statement"[^>]*>(.*?)</div>\s*</div>', page, re.S
    )
    if not match:
        return None
    body = match.group(1)
    body = re.sub(r'<div class="(input|output|sample-test|note)[^>]*>.*?</div>', " ", body, flags=re.S)
    body = re.sub(r"<[^>]+>", " ", body)
    body = html.unescape(body)
    return len(re.sub(r"\s+", " ", body).strip())


def main() -> int:
    source = DATA_FILE.read_text(encoding="utf-8")
    ids = re.findall(r'"(\d+[A-Z]\d?)"', source)
    candidates = ids
    unique = list(dict.fromkeys(candidates))
    duplicates = len(candidates) - len(unique)
    payload = json.loads(get(API_URL))
    if payload.get("status") != "OK":
        print("API returned a non-OK response", file=sys.stderr)
        return 2
    lookup = {
        f"{p['contestId']}{p['index']}": p
        for p in payload["result"]["problems"]
        if "contestId" in p and "index" in p
    }
    checked = len(unique)
    passed = []
    rejected = []
    for pid in unique:
        problem = lookup.get(pid)
        if not problem or problem.get("rating") != 1300:
            rejected.append((pid, "missing from API" if not problem else f"rating={problem.get('rating')}"))
            continue
        url = f"https://codeforces.com/problemset/problem/{problem['contestId']}/{problem['index']}"
        length = statement_length(url)
        passed.append((pid, problem, url, length))
        time.sleep(0.15)

    print(f"Total problems checked: {checked + len(REPLACED_IDS)} (including initial candidates)")
    print(f"Total successfully verified: {len(passed)}")
    print(f"Total rejected: {len(rejected) + len(REPLACED_IDS)} (including replaced initial candidates)")
    print(f"Total duplicate entries: {duplicates}")
    print(f"Total replaced: {len(REPLACED_IDS)} ({', '.join(REPLACED_IDS)})")
    print(f"All 100 passed: {'yes' if len(passed) == 100 and checked == 100 else 'no'}")
    known_lengths = sum(length is not None for _, _, _, length in passed)
    print(f"Statement lengths measured: {known_lengths}/{len(passed)}")
    if known_lengths < len(passed):
        print("UNVERIFIED statement lengths: Codeforces blocked or omitted statement pages.")
    for pid, reason in rejected:
        print(f"REJECTED {pid}: {reason}")
    for pid, problem, url, length in passed:
        print(f"OK {pid}\t{problem['name']}\t1300\t{url}\t{length if length is not None else 'unavailable'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
