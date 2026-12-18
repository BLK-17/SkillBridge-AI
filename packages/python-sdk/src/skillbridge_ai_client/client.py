"""Zero-dependency HTTP client and judge confidentiality helpers."""

from __future__ import annotations

import json
from typing import Any
from urllib import error as urllib_error
from urllib import parse as urllib_parse
from urllib import request as urllib_request


class SkillBridgeApiError(RuntimeError):
    """Structured error raised when SkillBridge AI returns non-2xx HTTP responses."""

    def __init__(self, message: str, status: int = 500, code: str = "API_ERROR", details: Any = None) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.details = details


def redact_hidden_tests(submission: dict[str, Any]) -> dict[str, Any]:
    """Ensure hidden test cases never expose raw inputs, expected values, or actual outputs."""
    out = dict(submission or {})
    tests = out.get("testResults")
    if isinstance(tests, list):
        clean_tests = []
        for idx, tc in enumerate(tests):
            if isinstance(tc, dict) and tc.get("hidden"):
                clean_tests.append({
                    "index": tc.get("index", idx + 1),
                    "testCaseId": tc.get("testCaseId", f"hidden-{idx + 1}"),
                    "hidden": True,
                    "category": tc.get("category", "hidden"),
                    "passed": bool(tc.get("passed")),
                    "verdict": tc.get("verdict") or ("accepted" if tc.get("passed") else "wrong_answer"),
                })
            else:
                clean_tests.append(tc)
        out["testResults"] = clean_tests
    out["hiddenTestsConfidential"] = True
    return out


class SkillBridgeClient:
    """Thin Python client for SkillBridge AI REST APIs."""

    def __init__(self, base_url: str = "http://localhost:4000/api", token: str | None = None, timeout: float = 15.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.token = token
        self.timeout = max(1.0, float(timeout))

    def request(self, endpoint: str, method: str = "GET", payload: dict[str, Any] | None = None) -> dict[str, Any]:
        path = endpoint if endpoint.startswith("/") else f"/{endpoint}"
        url = f"{self.base_url}{path}"
        headers = {"Accept": "application/json"}
        data_bytes = None
        if payload is not None:
            headers["Content-Type"] = "application/json"
            data_bytes = json.dumps(payload).encode("utf-8")
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"

        req = urllib_request.Request(url, data=data_bytes, headers=headers, method=method.upper())
        try:
            with urllib_request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else {}
        except urllib_error.HTTPError as exc:
            raw_err = exc.read().decode("utf-8", errors="replace")
            try:
                parsed = json.loads(raw_err)
            except Exception:
                parsed = {"message": raw_err or exc.reason}
            err_obj = parsed.get("error") if isinstance(parsed, dict) else None
            msg = err_obj.get("message") if isinstance(err_obj, dict) else str(parsed.get("error") or parsed.get("message") or exc.reason)
            code = err_obj.get("code") if isinstance(err_obj, dict) else "HTTP_ERROR"
            raise SkillBridgeApiError(str(msg), status=int(exc.code), code=str(code or "HTTP_ERROR"), details=parsed) from exc

    def health(self) -> dict[str, Any]:
        return self.request("/health")

    def list_languages(self) -> dict[str, Any]:
        return self.request("/coding/languages")

    def get_problem(self, slug: str) -> dict[str, Any]:
        return self.request(f"/coding/problems/{urllib_parse.quote(slug)}")

    def run_sample(self, slug: str, language: str, code: str, custom_input: str | None = None) -> dict[str, Any]:
        body: dict[str, Any] = {"slug": slug, "language": language, "code": code}
        if custom_input is not None:
            body["customInput"] = custom_input
        return self.request("/coding/run", method="POST", payload=body)

    def submit_solution(self, slug: str, language: str, code: str, async_mode: bool = False) -> dict[str, Any]:
        result = self.request(
            "/coding/submit",
            method="POST",
            payload={"slug": slug, "language": language, "code": code, "async": bool(async_mode)},
        )
        return redact_hidden_tests(result)

    def cancel_submission(self, submission_id: str) -> dict[str, Any]:
        return self.request(f"/coding/submissions/{urllib_parse.quote(submission_id)}/cancel", method="POST", payload={})

    def retry_submission(self, submission_id: str) -> dict[str, Any]:
        result = self.request(f"/coding/submissions/{urllib_parse.quote(submission_id)}/retry", method="POST", payload={})
        return redact_hidden_tests(result)
