# SkillBridge AI V6.0 — 16-Language Compiler & Runtime Matrix

*(Strictly reflects actual runtime probes executed on this host during V6 verification. Only runtimes that executed live judge tests cleanly are marked `LIVE`; unavailable host runtimes report `BLOCKED (infrastructure_unavailable)` instead of simulating execution.)*

| # | Language ID | Tier | Adapter Implemented | Worker Dockerfile | Live Host Status | Verified Runtime Version & Isolation Boundary |
|---:|---|---|---:|---|---|---|---|
| 1 | `python` | Core | Yes | `apps/judge/Dockerfile.python` | **LIVE (`30/30`)** | `Python 3.12.10` (`py -3 -I` isolated subprocess + `tracemalloc`) |
| 2 | `javascript` | Core | Yes | `apps/judge/Dockerfile.node` | **LIVE (`114/114`)** | `Node.js v22.23.2` (`node:vm` inside `--max-old-space-size` child process) |
| 3 | `typescript` | Core | Yes | `apps/judge/Dockerfile.node` | **LIVE (`30/30`)** | `Node.js v22.23.2` (`module.stripTypeScriptTypes` / `typescript` module inside child process) |
| 4 | `sql` | Core | Yes | `apps/judge/Dockerfile.sql` | **LIVE (`15/15`)** | `SQLite 3.49.1` (disposable `:memory:` DB per test inside `py -3 -I` read-only guard) |
| 5 | `c` | Core | Yes | `apps/judge/Dockerfile.cpp` | **BLOCKED (host absent)** | `gcc` missing on Windows host (`infrastructure_unavailable`); Linux container Dockerfile ready |
| 6 | `cpp` | Core | Yes | `apps/judge/Dockerfile.cpp` | **BLOCKED (host absent)** | `g++` missing on Windows host (`infrastructure_unavailable`); Linux container Dockerfile ready |
| 7 | `java` | Core | Yes | `apps/judge/Dockerfile.java` | **BLOCKED (host absent)** | `javac`/`java` missing on Windows host (`infrastructure_unavailable`); Linux container Dockerfile ready |
| 8 | `csharp` | Extended | Yes | `apps/judge/Dockerfile.dotnet` | **BLOCKED (container gated)** | `dotnet` missing + extended languages gated behind isolated container / remote worker |
| 9 | `go` | Extended | Yes | `apps/judge/Dockerfile.go` | **BLOCKED (container gated)** | `go` missing on host; `Dockerfile.go` + `judgeHttpServer` dispatch ready |
| 10 | `rust` | Extended | Yes | `apps/judge/Dockerfile.rust` | **BLOCKED (container gated)** | `rustc` missing on host; `Dockerfile.rust` + `judgeHttpServer` dispatch ready |
| 11 | `kotlin` | Extended | Yes | `apps/judge/Dockerfile.kotlin` | **BLOCKED (container gated)** | `kotlinc` missing on host; `Dockerfile.kotlin` pinned v2.0.21 |
| 12 | `ruby` | Extended | Yes | `apps/judge/Dockerfile.ruby` | **BLOCKED (container gated)** | `ruby` missing on host; `Dockerfile.ruby` ready |
| 13 | `php` | Extended | Yes | `apps/judge/Dockerfile.php` | **BLOCKED (container gated)** | `php` missing on host; `Dockerfile.php` ready |
| 14 | `swift` | Extended | Yes | `apps/judge/Dockerfile.swift` | **BLOCKED (container gated)** | `swiftc` missing on host; `Dockerfile.swift` ready |
| 15 | `r` | Extended | Yes | `apps/judge/Dockerfile.r` | **BLOCKED (container gated)** | `Rscript` missing on host; `Dockerfile.r` ready |
| 16 | `bash` | Extended | Yes | `apps/judge/Dockerfile.bash` | **BLOCKED (container gated)** | Windows `System32\bash.exe` explicitly disabled; Linux `Dockerfile.bash` ready |
