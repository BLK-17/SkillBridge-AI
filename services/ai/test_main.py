import unittest
from fastapi.testclient import TestClient
from app.main import app, DOCUMENT_MATRIX


class MentorTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_retrieval_uses_a_fixed_corpus_and_returns_related_guidance(self):
        first = self.client.post("/mentor", json={"message": "Docker containers and compose"})
        second = self.client.post("/mentor", json={"message": "Docker containers and compose"})
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json(), second.json())
        self.assertEqual(first.json()["topic"], "Docker and Containerization")
        self.assertEqual(DOCUMENT_MATRIX.shape[0], 6)

    def test_empty_oversized_and_malformed_inputs_are_rejected(self):
        for message in ["", "   ", "x" * 8001, None, ["Docker"]]:
            self.assertEqual(self.client.post("/mentor", json={"message": message}).status_code, 422)

    def test_unknown_queries_do_not_invent_a_related_answer(self):
        result = self.client.post("/mentor", json={"message": "zzzz qqqq"})
        self.assertIsNone(result.json()["topic"])


if __name__ == "__main__":
    unittest.main()
