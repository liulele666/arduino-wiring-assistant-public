"""本机界面复查。仅替换出站模型请求，浏览器仍经 Flask 处理输入与草稿。"""
import json
import os
from pathlib import Path
import subprocess
import sys
from threading import Thread
from unittest.mock import Mock, patch

import requests
from werkzeug.serving import make_server

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import app


def main():
    sample = json.loads((ROOT / "evidence/deepseek-live.json").read_text(encoding="utf-8"))
    reply = Mock(status_code=200)
    reply.json.return_value = {"choices": [{"message": {"content": sample["raw"]}}]}
    broken = Mock(status_code=200)
    broken.json.return_value = {"choices": [{"message": {"content": '{"rows":'}}]}
    scenarios = [requests.ConnectionError(), requests.Timeout(), broken, reply]
    with patch.dict(os.environ, {"DEEPSEEK_API_KEY": "offline-test-only"}), \
         patch("pincheck.extractor.requests.post", side_effect=scenarios) as post:
        server = make_server("127.0.0.1", 0, app)
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            result = subprocess.run(
                ["node", "tests/replay_ui.cjs", str(server.server_port)],
                cwd=ROOT, capture_output=True, encoding="utf-8", timeout=75
            )
            if result.returncode:
                raise RuntimeError(result.stderr or result.stdout)
            assert post.call_count == len(scenarios)
            assert post.call_args.kwargs["json"]["messages"][-1]["content"] == sample["input"]
            print(result.stdout, end="")
            (ROOT / "evidence/review/replay-ui.txt").write_text(result.stdout, encoding="utf-8")
        finally:
            server.shutdown()
            worker.join()
            server.server_close()


if __name__ == "__main__":
    main()
