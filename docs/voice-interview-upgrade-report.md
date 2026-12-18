# SkillBridge AI — voice mock interview upgrade

Verification date: 23 October 2026, Asia/Calcutta.

Status: implemented and locally tested. Physical microphone and rendered browser verification of this upgrade remain pending. This report supersedes earlier voice-feature claims; historical audit files are retained.

## Implemented behavior

- Start/Stop/Retry recording use actual microphone permission and browser Web Speech recognition in English (`en-US`). States distinguish permission, engine startup, listening, final transcription and editable review. No recognized text is automatically submitted.
- Each recording requests audio only. Stop immediately releases the application's microphone tracks and ends recognition while awaiting its final event. Permission timeout, late permission grants, cancellation, no speech, network/device errors, two-minute capture limit and finalization timeout all release resources. Leaving, pausing, tab warnings and unmount also cancel capture and playback.
- Genuine browser speech synthesis reads questions. Speak again, Pause audio, Resume audio and Stop audio control playback. Finishing playback never starts recording automatically. Camera is optional, separately requested, locally previewed and not recorded.
- The room displays the question, five-question progress, interview time remaining, recording duration, transcript editor and explicit submission/evaluation/continue stages. Pause practice stops recording and pauses playback; the original interview deadline continues and is explained in the interface.
- Questions receive the role, experience level/context and category. Technical, HR, Behavioral, Project-based, System Design and Mixed are supported. AI follow-ups receive prior answers/questions; duplicate generated questions fall back to distinct guided probes. HR/project fallback probes address collaboration, contribution, alternatives and evidence.
- Each confirmed answer receives a saved six-criterion evaluation: correctness where assessed, relevance/completeness, reasoning, explanation, text clarity and evidence. The interface shows score rationale, strengths, missing concepts, suggested structure and specific advice. Fallback is explicitly heuristic, capped at 65, and does not assess technical correctness. Empty, trivial, unrelated and repetitive answers have stricter caps. These lexical guards are conservative signals, not a semantic proof or a certified correctness grader.
- Final reports average stored answer scores, include question-by-question feedback and a practice plan, and can be reopened from account history. The existing providers, bounded retries, cooldowns and fallback remain; Mistral stays excluded.
- New requests carry a question ID. An identical retry returns the existing evaluation/follow-up without another generation call or duplicate response; a changed confirmed answer conflicts. Session locks, ownership checks and terminated-session protections remain. Existing records and old callers are preserved.
- Transcript drafts are kept in the current browser tab's session storage and restored only after server ownership validation for the same question. Confirmed text/evaluations live in PostgreSQL. Raw microphone audio is not recorded, uploaded to SkillBridge or saved by this feature. Browser recognition may send audio to the browser vendor's service; internet access and vendor privacy rules may apply. No third-party retention guarantee is asserted.

## Files changed for this upgrade

| File | Purpose |
|---|---|
| `apps/web/src/components/student/MockInterview.jsx` | Recording/review/feedback UI, experience setup, resume drafts and playback controls |
| `apps/web/src/lib/interviewVoice.js` | Cancellable microphone/recognition and speech synthesis controllers |
| `apps/web/src/components/student/InterviewEvaluation.jsx` | Per-answer and saved-report feedback |
| `apps/web/src/components/student/practice-workspace.css` | Responsive feedback layout and accessible controls |
| `apps/api/src/routes/ai.js` | Contextual generation, safe retries and persisted rubric/report |
| `apps/api/src/services/interviewEvaluation.js` | Honest heuristic scoring, guardrails and practice advice |
| `apps/api/src/sql/019_interview_voice_evaluation.sql` | Additive experience/source/evaluation columns |
| `apps/api/src/initDb.js` | Register backward-compatible migration |
| `apps/web/src/tests/interview-voice.test.js` | Capture/playback lifecycle tests |
| `apps/api/src/tests/interviewEvaluation.test.js` | Scoring and sanitization tests |
| `apps/api/src/tests/interviewVoiceFlow.test.js` | Persistence, ownership, retry, category and mocked AI integration |
| `scripts/verify-live-interview.mjs` | Live-provider answer-ID, evaluation and retry verification |
| `scripts/package-full-project.py` | Require new release-critical source files before publication |

Reports, logs, validation summary and source-hash inventory are also updated. No dependencies, provider models/credentials, firewall settings or unrelated data were changed.

## Executed verification

**208 distinct tests passed; 0 failed, 0 skipped.** API 142, web 47, core Python 5, optional applications 4 and packaging 10. The complete regression ran API 141/web 47; the subsequently added mocked-AI context test passed in a focused 7-test file rerun. Six overlapping tests are counted once. The initial focused 16 unit and 6 integration tests are likewise not added again.

| Check | Evidence / actual result |
|---|---|
| Full API/web regression | `voice-upgrade-regression.txt`: 141 + 47 passed |
| Latest integration file, including new mocked-AI case | `voice-upgrade-flow-tests.txt`: 7 passed |
| Focused lifecycle/scoring tests | `voice-upgrade-unit-tests.txt`: 16 passed |
| Core Python/retrieval | `voice-upgrade-core-tests.txt`, `voice-upgrade-retrieval-tests.txt`: 3 + 2 passed |
| Optional real AppTests | `voice-upgrade-optional-tests.txt`: 4 passed |
| Corruption/hash/atomic packaging tests | `voice-upgrade-package-tests.txt`: 10 passed |
| Lint | `voice-upgrade-lint.txt`: exit 0, zero lint warnings; API syntax 70/70 |
| Production build | `voice-upgrade-build.txt`: passed; API/web owned servers restored afterwards, PostgreSQL left running |
| Full / production Node audit | `voice-upgrade-full-audit.json`, `voice-upgrade-production-audit.json`: 0 findings |
| Migration | `voice-upgrade-migrations.txt`: 019 applied successfully without replacing existing tables/data |
| Live five-answer interview | `voice-upgrade-live-interview.json`: passed; answers used fallback, AI, AI, fallback, AI; final summary used fallback |
| Retry/report persistence | The live test saved all five evaluations, replayed answers without extra provider calls, completed, reopened identical report and replayed final evaluation without extra provider calls |
| Local availability | API `/api/ready` ready; interview page HTTP 200 after owned API/web restart |

Mock recognition/media and mocked AI tests establish deterministic behavior only; they are not physical speech or genuine AI evidence. The separate live interview used configured providers in a disposable database, which was removed after verification. It made no claim of browser rendering or microphone capture.

## Current provider and browser limits

The fresh health probe passed Groq, NVIDIA and Gemini (HTTP 200). OpenRouter returned HTTP 502 and failed a single bounded recheck with HTTP 502 (`voice-upgrade-provider-health.txt`, `voice-upgrade-openrouter-recheck.json`). Its configuration is preserved; this upstream failure is handled by the existing provider rotation/fallback. The four-provider command therefore exited 1. Earlier 4/4 health evidence is historical, not this pass's result.

The selected Chrome browser connection was unavailable. The user chose to finish available checks without supplying voice now. No new rendered, physical microphone, transcript-accuracy, OS device-indicator, mobile layout or full accessibility success is claimed. Previous user-confirmed speech observations predate this upgrade.

Manual acceptance still required in a supported Chrome/Edge browser on localhost/HTTPS: start voice mode; allow microphone; hear question; test Pause/Resume/Stop/Speak again; record English speech; Stop and confirm the OS microphone indicator ends; review/edit and explicitly submit; inspect feedback; continue all five; reopen after reload/login. Also test permission denial, unplugged/busy device, silence/network failure, retry, interruption and narrow-screen keyboard navigation. Confirm camera permission is never requested unless Camera is explicitly enabled. No new STT/TTS API credential is needed for browser speech APIs, but installed browser/service support and connectivity are required.

Browser behavior references: [SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition), [SpeechSynthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis), [MediaStreamTrack.stop](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/stop).

## Delivery

The single private delivery remains `../SkillBridge-AI-Complete.zip`. Packaging requires a fresh stopped PostgreSQL copy after these tests. The existing ZIP is preserved until the new archive passes every CRC, payload SHA-256, exact manifest/member-set, required-file, clean-copy and strict 512,000,000-byte size gate. Verification metadata stays inside the archive. The final chat receipt supplies the finalized whole-archive SHA-256; a ZIP cannot embed its own final hash.
