# Isolated Native C (GCC 12) + C++ (G++ 20) Coding Judge Worker Image
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    g++ \
    libc6-dev \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /worker
COPY apps/api/src/services/coding/judgeWorker.js ./judgeWorker.js
COPY apps/api/src/services/coding/languageRegistry.js ./languageRegistry.js
COPY apps/api/src/services/coding/sqlSandbox.js ./sqlSandbox.js

RUN useradd --create-home --uid 10002 sandboxuser
USER sandboxuser

ENV NODE_OPTIONS="--max-old-space-size=128"
ENV SKILLBRIDGE_ISOLATED_CONTAINER="true"
ENTRYPOINT ["node", "/worker/judgeWorker.js"]
