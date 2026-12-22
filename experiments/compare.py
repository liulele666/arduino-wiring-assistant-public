"""python -m experiments.compare 离线评分，--live 仅采集缺少的记录。"""
import argparse
import json
import os
from datetime import datetime
from pathlib import Path
from statistics import median
from time import perf_counter

import requests

from pincheck.extractor import PROMPT, ExtractionError, draft_rows

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "evidence" / "comparison"
CASES = json.loads(Path(__file__).with_name("cases.json").read_text(encoding="utf8"))
MODELS = ("deepseek-flash", "deepseek-v4-pro")


def capture(model, text, path):
    body = {"model": model, "response_format": {"type": "json_object"}, "max_tokens": 2200,
            "messages": [{"role": "system", "content": PROMPT}, {"role": "user", "content": text}]}
    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not key:
        raise RuntimeError("请先配置 DEEPSEEK_API_KEY")
    record = {"time": datetime.now().astimezone().isoformat(timespec="seconds"), "request": body}
    # 预留唯一文件，避免中断续跑时重复计费。
    with path.open("x", encoding="utf8") as file:
        start = perf_counter()
        try:
            reply = requests.post("https://api.deepseek.com/chat/completions", json=body,
                                  headers={"Authorization": "Bearer " + key},
                                  timeout=(5, 45), allow_redirects=False)
            record["seconds"] = round(perf_counter() - start, 3)
            record["http"] = reply.status_code
            if reply.status_code == 200:
                data = reply.json()
                choice = data["choices"][0]
                record.update(model=data["model"], usage=data["usage"],
                              finish=choice["finish_reason"], raw=choice["message"]["content"])
        except (requests.RequestException, ValueError, TypeError, IndexError, KeyError) as exc:
            record["error"] = type(exc).__name__
        json.dump(record, file, indent=2, ensure_ascii=False)
    if record.get("http") in (401, 402, 403):
        raise RuntimeError("账户或认证异常，停止后续请求。")


def score(record, text, expected):
    result = {"ok": False, "review": None, "seconds": record.get("seconds"), "failure": True}
    if record.get("http") != 200 or not record.get("raw"):
        return result
    try:
        raw = json.loads(record["raw"])["rows"]
        draft = draft_rows(text, record["raw"])
        pairs = [[row["module"].strip(), row["pin"].strip().upper()] for row in raw]
    except (ExtractionError, ValueError, TypeError, AttributeError, KeyError):
        return result
    return dict(ok=sorted(pairs) == sorted(expected), pairs=pairs, failure=False,
                review=sum(row["review"] for row in draft), seconds=record["seconds"])


def main(live):
    OUT.mkdir(parents=True, exist_ok=True)
    results = {m: [] for m in MODELS}
    for i, (label, text, expected) in enumerate(CASES, 1):
        # 交替调用先后顺序，减少单个模型总是先请求的影响。
        for model in MODELS if i % 2 else MODELS[::-1]:
            path = OUT / f"{i:02d}-{model}.json"
            if not path.exists() and live:
                capture(model, text, path)
            record = json.loads(path.read_text(encoding="utf8"))
            if record["request"]["messages"][1]["content"] != text or record["request"]["model"] != model:
                raise ValueError("原始输入与当前样例不一致")
            value = score(record, text, expected)
            results[model].append(dict(case=label, **value))
            print(i, model, value, flush=True)
    summary = {}
    for model, rows in results.items():
        valid = [r for r in rows if not r["failure"]]
        summary[model] = dict(correct=sum(r["ok"] for r in rows), total=len(rows),
                              failures=len(rows)-len(valid), review=sum(r["review"] for r in valid),
                              median_seconds=median(r["seconds"] for r in valid) if valid else None,
                              cases=rows)
    (OUT / "summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true")
    main(parser.parse_args().live)

