import json
import os
import unittest
from unittest.mock import Mock, patch

import requests
from app import app
from pincheck.extractor import draft_rows, ExtractionError


class WorkbenchTest(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def check(self, pairs):
        rows = [dict(module=name, pin=pin) for name, pin in pairs]
        return self.client.post("/api/check", json={"rows": rows}).get_json()

    def test_conflict_and_correction(self):
        self.assertEqual(self.check([("蜂鸣器","D7"),("LED","d7")])["conflicts"], {"D7":["LED","蜂鸣器"]})
        self.assertFalse(self.check([("蜂鸣器","D7"),("LED","D8")])["conflicts"])

    def test_shared(self):
        for pin in ("GND","5V"):
            data = self.check([("A",pin),("B",pin)])
            self.assertFalse(data["conflicts"])
            self.assertFalse(any(r["issue"] for r in data["rows"]))

    def test_review_missing_and_range(self):
        for name,pin in (("LED",""),("","D8"),("LED","D99")):
            self.assertTrue(self.check([(name,pin)])["rows"][0]["issue"])

    def test_supported_endpoints(self):
        for pin in ("D2","D13"):
            self.assertFalse(self.check([("LED",pin)])["rows"][0]["issue"])

    def test_invalid_table(self):
        for rows in (None,[False],[dict(module="LED",pin=7)],[{}]*65):
            self.assertEqual(self.client.post("/api/check",json={"rows":rows}).status_code,400)

    def test_source_required(self):
        for value in (""," "*3,"x"*1601):
            self.assertEqual(self.client.post("/api/extract",json={"text":value}).status_code,400)

    def test_missing_key_and_offline_check(self):
        with patch.dict(os.environ,{"DEEPSEEK_API_KEY":""}):
            self.assertEqual(self.client.post("/api/extract",json={"text":"测试"}).status_code,503)
            self.assertFalse(self.check([("LED","D8")])["conflicts"])

    def test_invented_pin(self):
        content = json.dumps({"rows":[dict(module="LED",pin="D8",source="LED 也要接")]})
        row = draft_rows("蜂鸣器接 D7，LED 也要接",content)[0]
        self.assertTrue(row["review"])
        self.assertEqual(row["pin"],"")

    def test_truncated_or_empty(self):
        for value in (" ", '{"rows":', "null", "[]", '{"rows":[]}'):
            with self.assertRaises(ExtractionError):
                draft_rows("LED 接 D7",value)

    @patch.dict(os.environ,{"DEEPSEEK_API_KEY":"test-only"})
    @patch("pincheck.extractor.requests.post")
    def test_model_draft(self, post):
        source = "LED 接 D8"
        content = json.dumps({"rows":[dict(module="LED",pin="D8",source=source)]})
        post.return_value = Mock(status_code=200)
        post.return_value.json.return_value = {"choices":[{"message":{"content":content}}]}
        reply = self.client.post("/api/extract",json={"text":source})
        row = reply.get_json()["rows"][0]
        self.assertEqual(row["pin"],"D8")
        self.assertFalse(row["review"])
        self.assertEqual(post.call_args.kwargs["json"]["response_format"],{"type":"json_object"})

    @patch.dict(os.environ,{"DEEPSEEK_API_KEY":"test-only"})
    @patch("pincheck.extractor.requests.post")
    def test_timeout_and_api_errors(self, post):
        post.side_effect = requests.Timeout()
        self.assertEqual(self.client.post("/api/extract",json={"text":"LED"}).status_code,503)
        post.side_effect = None
        for status in (401,402,429,503):
            post.return_value = Mock(status_code=status)
            self.assertIn(str(status),self.client.post("/api/extract",json={"text":"LED"}).get_json()["error"])


    def test_web_entry(self):
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": ""}):
            page = self.client.get("/")
            self.assertEqual(page.status_code, 200)
            self.assertIn("手动模式", page.get_data(as_text=True))
            for path in ("/static/project.js", "/static/style.css"):
                with self.client.get(path) as response:
                    self.assertEqual(response.status_code, 200)

    def test_real_response_replay(self):
        from pathlib import Path
        log = Path(__file__).resolve().parents[1] / "evidence" / "deepseek-live.json"
        sample = json.loads(log.read_text(encoding="utf-8"))
        rows = draft_rows(sample["input"], sample["raw"])
        self.assertEqual(rows, sample["draft"]["rows"])
        self.assertEqual(self.client.post("/api/check", json={"rows": rows}).get_json(),
                         sample["checked"])
        self.assertEqual(sum(r["review"] for r in rows), 2)

    @patch.dict(os.environ, {"DEEPSEEK_API_KEY": "test-only"})
    @patch("pincheck.extractor.requests.post", side_effect=requests.ConnectionError())
    def test_disconnect(self, post):
        response = self.client.post("/api/extract", json={"text": "LED 接 D8"})
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("test-only", response.get_data(as_text=True))
        self.assertEqual(self.check([("LED","D8")])["rows"][0]["pin"], "D8")
