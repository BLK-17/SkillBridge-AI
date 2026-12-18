# SkillBridge AI V6.0 — Verified Blockers & Host Constraints

Because Section 30 forbids declaring a final stable `v6.0.0` release while mandatory container, multi-compiler, or cloud verification gates remain blocked on the verification host, this release is published honestly as prerelease **`v6.0.0-rc.1`**.

1. **Docker Daemon Stopped & Host RAM Ceiling (`com.docker.service = Stopped`, `~944 MB` Free / `11.7 GB` Total):**
   - Starting Docker Desktop on this Windows i5-1155G7 host risks exhausting memory during concurrent test/database runs.
   - As a result, all 15 `apps/judge/Dockerfile*` container builds, native ELF `/var/tmp/sb:exec` runtime smoke tests, `/usr/bin/time` Linux RSS measurements, and `judgeHttpServer` cross-container HTTP dispatch remain **defined in source (`docker-compose.yml`, `apps/judge/Dockerfile*`) but UNBUILT/UNVERIFIED in live Docker containers**.
2. **Native Compilers & Extended Runtimes Absent on Windows (`12 / 16` Languages):**
   - `Python 3.12`, `Node.js v22.23.2` JS, `TypeScript`, and `SQLite 3.49.1` runtimes are verified live locally.
   - `C`, `C++`, `Java`, `C#`, `Go`, `Rust`, `Kotlin`, `Ruby`, `PHP`, `Swift`, `R`, and Linux `Bash` binaries are absent / container-gated locally and cleanly return `infrastructure_unavailable`.
3. **Python PEP-517 Wheel / SDist Build Tooling Missing Locally:**
   - `py -3 -m pytest packages/python-sdk/tests/test_client.py` passed `2/2`, while `py -3 -m build` exited `1` (`No module named build`; `setuptools` and `wheel` are not installed in Python 3.12).
4. **Remote Registry & Managed Cloud Verification:**
   - External npm, PyPI, and GHCR push credentials, live Render / Netlify deployment triggers, live SMTP email delivery, and local Python `services/ai` FastAPI dependencies were not invoked/verified from this workstation.
5. **Junctioned Worktree `npm ls --all` Artifact:**
   - `scripts/stabilization-checks.mjs --quality-only` reported `dependencies: exit 1` strictly inside the directory-junctioned git worktree (`node_modules` symlink traversal); non-junctioned main checkout (`npm ls --all --depth=0` and `npm audit`) exited `0` with `0` vulnerabilities.
