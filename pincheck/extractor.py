"""将 DeepSeek 的结果作为待确认草稿。"""
import json
import os
import re

import requests
from pincheck.wiring import LIMIT

PROMPT = """从用户提供的接线说明提取连接，返回 JSON，例如
{"rows":[{"module":"蜂鸣器","signal":"信号线","pin":"D7","source":"蜂鸣器接 D7"}]}。
每项 source 是仅说明该模块与引脚对应关系的原文短句，module 使用原文名称。
同一模块有多根线时可返回多行。没有引脚依据就返回空字符串。不要推测或给出电路设计建议。"""


class ExtractionError(Exception):
    pass


def draft_rows(text, content):
    try:
        rows = json.loads(content)["rows"]
        if not isinstance(rows, list) or not 0 < len(rows) <= LIMIT:
            raise ValueError()
        draft = []
        for row in rows:
            if not isinstance(row, dict):
                raise ValueError()
            values = [row.get(k, "") for k in ("module", "pin", "signal", "source")]
            if not all(isinstance(v, str) for v in values):
                raise ValueError()
            module, pin, signal, source = (v.strip() for v in values)
            if max(map(len, (module, pin, signal))) > 100 or len(source) > 1000:
                raise ValueError()
            pin = pin.upper()
            named = source and source in text and module and module in source
            pins = set(re.findall(r"(?<![A-Z0-9])(?:D[0-9]+|GND|5V)(?![A-Z0-9])", source.upper()))
            # 一段引文内出现多个不同引脚时，让使用者明确对应关系。
            supported = named and pins == {pin}
            draft.append(dict(module=module if named else "", pin=pin if supported else "",
                              signal=signal, source=source if source in text else "",
                              review=not supported))
        return draft
    except (TypeError, KeyError, ValueError) as exc:
        raise ExtractionError("模型草稿格式无效，请手动填写或重新提取。") from exc


def extract(text):
    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not key:
        raise ExtractionError("尚未配置 DeepSeek 密钥，可继续手动录入。")
    payload = dict(model=os.environ.get("DEEPSEEK_MODEL") or "deepseek-flash",
                   response_format={"type": "json_object"}, max_tokens=2200,
                   messages=[{"role": "system", "content": PROMPT},
                             {"role": "user", "content": text}])
    try:
        reply = requests.post("https://api.deepseek.com/chat/completions",
                              json=payload, headers={"Authorization": f"Bearer {key}"},
                              timeout=(5, 45), allow_redirects=False)
        if reply.status_code != 200:
            raise ExtractionError(f"DeepSeek 请求未完成（HTTP {reply.status_code}），可继续手填。")
        content = reply.json()["choices"][0]["message"]["content"]
    except (requests.RequestException, ValueError, IndexError, KeyError, TypeError) as exc:
        raise ExtractionError("提取超时、网络不可用或返回格式异常，可继续手填。") from exc
    return draft_rows(text, content)

