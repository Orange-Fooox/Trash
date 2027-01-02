"""Recount an agent.cjs --blood report independently. No compilers needed."""
import hashlib
import json
import sys
from pathlib import Path

import tiktoken

if not __debug__:
    sys.exit("Run without -O so assertions are active")
enc = tiktoken.get_encoding("o200k_base")
report = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8-sig"))
assert report["protocol"] == "paired-repair-v1" and report["tokenizer"] == enc.name
assert report["backend"] == "tiktoken"
changes = [["psuedo", "pseudo"], ["boadr", "board"], ["8.0", "8"],
           ["64.0", "64"], ["sied", "side"]]
assert [row["change"] for row in report["rows"]] == changes


def count(value):
    frame = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    return len(enc.encode_ordinary(frame))


def fingerprint(text):
    return int(hashlib.sha256(text.encode()).hexdigest()[:13], 16) + 1


for lang in ("trash", "blood"):
    sums = dict.fromkeys(("verified", "initial", "patch", "requests", "responses",
                          "total", "totalNative"), 0)
    clean = set()
    for row in report["rows"]:
        data = row[lang]
        wire = data["wire"]
        assert list(wire) == ["check", "diagnostic", "patch", "checked", "run", "result"]
        src = wire["check"]["s"]
        diag = wire["diagnostic"]
        old, new = row["change"]
        assert diag["code"] == row["error"] == ("TYPE" if "." in old else "NAME")
        assert diag["draft"] == fingerprint(src) == data["native"]["draft"]
        assert wire["patch"] == {"m": "check", "i": diag["draft"],
                                 "e": [[diag["l"], diag["c"], old, new]]}
        lines = src.split("\n")
        i, j = diag["l"] - 1, diag["c"] - 1
        assert i >= 0 and j >= 0 and lines[i][j:].startswith(old)
        lines[i] = lines[i][:j] + new + lines[i][j + len(old):]
        fixed = "\n".join(lines)
        clean.add(fixed)
        assert fingerprint(fixed) == wire["checked"]["i"] == wire["run"]["i"] == wire["result"]["i"]
        calls = wire["run"]["c"]
        assert calls == row["trash"]["wire"]["run"]["c"] and len(calls) == 7
        assert all(name == "score" for name, _, _ in calls)
        assert wire["result"]["r"] == [x % 8 * side if x < 64 else 0 for _, x, side in calls]
        assert data["verified"] is True
        sizes = {k: count(v) for k, v in wire.items()}
        assert sizes == data["tokens"]
        assert count(data["native"]) == data["nativeDiagnostic"]
        requests = sizes["check"] + sizes["patch"] + sizes["run"]
        total = sum(sizes.values())
        native = total - sizes["diagnostic"] + count(data["native"])
        assert [requests, total-requests, total, native] == [
            data[k] for k in ("requests", "responses", "total", "totalNative")]
        sums["verified"] += 1
        sums["initial"] += sizes["check"]
        sums["patch"] += sizes["patch"]
        for key in ("requests", "responses", "total", "totalNative"):
            sums[key] += data[key]
    assert len(clean) == 1 and sums == report["summary"][lang]
    print(lang, sums)
