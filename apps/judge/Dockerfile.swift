# Isolated Swift Coding Judge Worker Image
FROM node:22-bookworm-slim AS noderuntime
FROM swift:6.0-slim

COPY --from=noderuntime /usr/local/bin/node /usr/local/bin/node

RUN apt-get update && apt-get install -y --no-install-recommends \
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
ENV SKILLBRIDGE_JUDGE_WORKDIR="/var/tmp/sb"
ENV JUDGE_WORKER_PORT="4100"
EXPOSE 4100
CMD ["node", "/worker/judgeHttpServer.js"]
