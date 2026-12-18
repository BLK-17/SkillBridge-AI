# Isolated Multi-Language Coding Judge Worker Image
# Includes Node.js 22, Python 3, GCC (C17), G++ (C++20), and OpenJDK 17
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    gcc \
    g++ \
    openjdk-17-jdk-headless \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /worker
COPY apps/api/src/services/coding/judgeWorker.js ./judgeWorker.js
COPY apps/api/src/services/coding/languageRegistry.js ./languageRegistry.js
COPY apps/api/src/services/coding/sqlSandbox.js ./sqlSandbox.js

RUN useradd --create-home --uid 10002 sandboxuser
USER sandboxuser

ENV NODE_OPTIONS="--max-old-space-size=128"
ENTRYPOINT ["node", "/worker/judgeWorker.js"]
