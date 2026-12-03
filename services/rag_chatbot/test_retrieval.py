import math
import unittest
from retrieval import vectorize


class RetrievalTests(unittest.TestCase):
    def test_relevant_shared_terms_outrank_an_unrelated_document(self):
        query = vectorize("PostgreSQL transactions")
        relevant = vectorize("PostgreSQL transactions use write ahead logging")
        unrelated = vectorize("Flowers need sunlight and water")
        dot = lambda left, right: sum(a * b for a, b in zip(left, right))
        self.assertGreater(dot(query, relevant), dot(query, unrelated))

    def test_normalization_empty_inputs_and_repeatability(self):
        self.assertEqual(vectorize("the and of"), [0.0] * 64)
        self.assertEqual(vectorize("PostgreSQL"), vectorize("POSTGRESQL"))
        self.assertAlmostEqual(math.sqrt(sum(v * v for v in vectorize("some technical text"))), 1)


if __name__ == "__main__":
    unittest.main()
