"""Exercise the real optional Streamlit applications without claiming browser rendering."""
import os
import sys
import unittest
from pathlib import Path

# Tiny local corpora do not need a native worker for every host CPU. Set these
# before Streamlit imports NumPy, while respecting explicit operator settings.
for setting in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'NUMEXPR_NUM_THREADS'):
    os.environ.setdefault(setting, '1')

from streamlit.testing.v1 import AppTest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'services' / 'rag_chatbot'))


class OptionalApplicationTests(unittest.TestCase):
    def start(self, name):
        app = AppTest.from_file(str(ROOT / 'services' / name / 'app.py'), default_timeout=20).run()
        self.assertFalse(app.exception, str(app.exception))
        return app

    def test_studio_startup_and_real_local_retrieval(self):
        app = self.start('genai_studio')
        app.chat_input[0].set_value('PostgreSQL ACID pooling').run()
        self.assertFalse(app.exception, str(app.exception))
        messages = app.session_state['messages']
        self.assertIn('PostgreSQL', messages[-1]['content'])
        self.assertIn('Local sources', messages[-1]['content'])

    def test_studio_no_match_and_retrieval_disabled(self):
        app = self.start('genai_studio')
        app.chat_input[0].set_value('zzzxqv987654').run()
        self.assertIn('No local source matched', app.session_state['messages'][-1]['content'])
        app.sidebar.toggle[0].set_value(False).run()
        app.chat_input[0].set_value('PostgreSQL').run()
        self.assertIn('No local source matched', app.session_state['messages'][-1]['content'])
        self.assertFalse(app.exception, str(app.exception))

    def test_faiss_startup_both_metrics_and_real_query(self):
        app = self.start('rag_chatbot')
        app.chat_input[0].set_value('PostgreSQL MVCC WAL').run()
        self.assertFalse(app.exception, str(app.exception))
        self.assertIn('PostgreSQL', app.session_state['rag_messages'][-1]['content'])
        app.sidebar.selectbox[0].select('IndexFlatIP (Cosine Inner Product)').run()
        app.chat_input[0].set_value('JWT token rotation').run()
        self.assertFalse(app.exception, str(app.exception))
        self.assertIn('JWT', app.session_state['rag_messages'][-1]['content'])

    def test_faiss_unknown_query_returns_no_invented_answer(self):
        app = self.start('rag_chatbot')
        app.sidebar.slider[1].set_value(0.0).run()
        app.chat_input[0].set_value('zzzxqv987654').run()
        self.assertFalse(app.exception, str(app.exception))
        self.assertIn('No local document meets your relevance cutoff', app.session_state['rag_messages'][-1]['content'])


if __name__ == '__main__':
    unittest.main()
