import json
import sys
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from skillbridge_ai_client import SkillBridgeApiError, SkillBridgeClient, redact_hidden_tests


def test_redact_hidden_tests_strips_confidential_fields():
    raw = {
        "verdict": "wrong_answer",
        "passedCount": 3,
        "totalCount": 15,
        "testResults": [
            {"index": 1, "hidden": False, "passed": True, "input": [[1, 2], 3], "expected": [0, 1]},
            {"index": 4, "hidden": True, "passed": False, "input": [[9, 9], 18], "expected": [0, 1], "actual": []},
        ],
    }
    redacted = redact_hidden_tests(raw)
    assert redacted["hiddenTestsConfidential"] is True
    assert "input" in redacted["testResults"][0]
    assert "input" not in redacted["testResults"][1]
    assert "expected" not in redacted["testResults"][1]
    assert "actual" not in redacted["testResults"][1]


def test_client_submit_uses_bearer_token_and_redacts_response():
    class FakeResp:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            return json.dumps({"verdict": "accepted", "passedCount": 15, "totalCount": 15, "testResults": []}).encode()

    client = SkillBridgeClient(base_url="http://localhost:4000/api", token="jwt-demo")
    with mock.patch("urllib.request.urlopen", return_value=FakeResp()) as mocked:
        res = client.submit_solution("two-sum-indices", "python", "def twoSum(n, t): return [0, 1]")
        req = mocked.call_args.args[0]
        assert req.get_header("Authorization") == "Bearer jwt-demo"
        assert res["hiddenTestsConfidential"] is True
        cancel_res = client.cancel_submission("sub-99")
        assert "verdict" in cancel_res
        retry_res = client.retry_submission("sub-99")
        assert retry_res["hiddenTestsConfidential"] is True
