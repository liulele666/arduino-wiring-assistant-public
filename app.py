import os
from flask import Flask, jsonify, render_template, request
from pincheck.extractor import ExtractionError, extract
from pincheck.wiring import check_rows

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024


@app.get("/")
def home():
    return render_template("index.html", configured=bool(os.getenv("DEEPSEEK_API_KEY")))


@app.post("/api/check")
def check():
    data = request.get_json(silent=True)
    try:
        return jsonify(check_rows(data.get("rows") if isinstance(data, dict) else None))
    except ValueError as exc:
        return jsonify(error=str(exc)), 400


@app.post("/api/extract")
def extraction():
    data = request.get_json(silent=True)
    text = data.get("text") if isinstance(data, dict) else None
    if not isinstance(text, str) or not 1 <= len(text.strip()) <= 1600:
        return jsonify(error="请输入 1 至 1600 字接线说明。"), 400
    try:
        return jsonify(rows=extract(text.strip()))
    except ExtractionError as exc:
        return jsonify(error=str(exc)), 503


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.environ.get("WIRING_PORT", "5062")))

