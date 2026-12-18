from skillbridge_ai_client import SkillBridgeClient, redact_hidden_tests

client = SkillBridgeClient(base_url="http://localhost:4000/api")
print("Client ready:", client.base_url)
print("Redacted sample:", redact_hidden_tests({"passedCount": 3, "totalCount": 15, "testResults": []}))
