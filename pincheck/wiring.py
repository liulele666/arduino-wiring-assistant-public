"""Uno 教学实验中独立数字信号线的表格检查。"""
from collections import defaultdict

SIGNALS = {f"D{i}" for i in range(2, 14)}
SHARED = {"GND", "5V"}
LIMIT = 64


def check_rows(rows):
    if not isinstance(rows, list) or len(rows) > LIMIT:
        raise ValueError("接线表最多支持 64 行。")
    owners = defaultdict(set)
    results = []
    for index, row in enumerate(rows, 1):
        if not isinstance(row, dict):
            raise ValueError("接线行格式错误。")
        module, pin = row.get("module"), row.get("pin")
        if not all(isinstance(item, str) and len(item) <= 100 for item in (module, pin)):
            raise ValueError("模块和引脚须为 100 字以内的文本。")
        module, pin = module.strip(), pin.strip().upper()
        message = ""
        if not module or not pin:
            message = "请补全模块和引脚"
        elif pin not in SIGNALS | SHARED:
            message = "请核对引脚范围"
        elif pin in SIGNALS:
            owners[pin].add(module)
        results.append(dict(index=index, module=module, pin=pin, issue=message))
    conflicts = {pin: sorted(names) for pin, names in owners.items() if len(names) > 1}
    return dict(rows=results, conflicts=conflicts)

