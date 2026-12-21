"""xinsd-api v1 HTTP client. Secrets are supplied by the invoking environment."""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class AgentError(RuntimeError):
    def __init__(self, status, detail):
        super().__init__(json.dumps(detail, ensure_ascii=False))
        self.status = status


def inject(value):
    if isinstance(value, dict):
        if set(value) == {"$env"}:
            return os.environ[value["$env"]]
        return {key: inject(item) for key, item in value.items()}
    if isinstance(value, list):
        return [inject(item) for item in value]
    return value


def call(method, path, payload=None, key=None):
    base = os.environ["XINSD_API_URL"].rstrip("/")
    url = urllib.parse.urlsplit(base)
    if not (url.scheme == "https" or (url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1", "::1"))):
        raise ValueError("远程平台请使用 HTTPS")
    if not re.fullmatch(r"[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*", path):
        raise ValueError("资源路径无效")
    headers = {"Authorization": "Bearer " + os.environ["XINSD_API_TOKEN"]}
    if key:
        headers["Idempotency-Key"] = key
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(inject(payload), sort_keys=True).encode()
    req = urllib.request.Request(base + "/api/agent/v1/" + path, data, headers, method=method)
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=45) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        try:
            detail = json.load(exc)
        except (ValueError, UnicodeError):
            detail = {"code": "HTTP_ERROR"}
        raise AgentError(exc.code, detail) from None


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("method", choices=["GET", "POST"])
    cli.add_argument("path")
    cli.add_argument("--key")
    cli.add_argument("--json", metavar="FILE", help="请求 JSON 文件，可用 - 从标准输入读取")
    args = cli.parse_args()
    try:
        body = None
        if args.json == "-":
            body = json.load(sys.stdin)
        elif args.json:
            with open(args.json, encoding="utf-8") as source:
                body = json.load(source)
        print(json.dumps(call(args.method, args.path, body, args.key), ensure_ascii=False))
    except (AgentError, OSError, ValueError, KeyError) as error:
        sys.exit(str(error))
