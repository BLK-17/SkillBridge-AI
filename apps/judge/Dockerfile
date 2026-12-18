# Isolated Core Multi-Language Coding Judge Worker Image
# Includes Node.js 22, Python 3, SQLite 3, GCC (C17), G++ (C++20), OpenJDK 17, and GNU time
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    sqlite3 \
    gcc \
    g++ \
    libc6-dev \
    openjdk-17-jdk-headless \
    time \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /worker
COPY apps/api/src/services/coding/judgeWorker.js ./judgeWorker.js
COPY apps/api/src/services/coding/languageRegistry.js ./languageRegistry.js
COPY apps/api/src/services/coding/sqlSandbox.js ./sqlSandbox.js
COPY apps/api/src/services/coding/executionQueue.js ./executionQueue.js
COPY apps/api/src/services/coding/codeExecutor.js ./codeExecutor.js
COPY apps/api/src/services/coding/judgeHttpServer.js ./judgeHttpServer.js

RUN useradd --create-home --uid 10002 sandboxuser
USER sandboxuser

ENV NODE_OPTIONS="--max-old-space-size=128"
ENV SKILLBRIDGE_ISOLATED_CONTAINER="true"
ENV JUDGE_WORKER_PORT="4100"
EXPOSE 4100
CMD ["node", "/worker/judgeHttpServer.js"]
