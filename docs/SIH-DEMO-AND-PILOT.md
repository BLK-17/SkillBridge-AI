# SkillBridge: SIH demonstration and pilot guide

## What is implemented
- Student milestones and repository submissions persist in PostgreSQL, scoped to the signed-in student.
- Students choose a college reviewer. Only that college account can view and review their submission.
- Reviews record submission version, repository URL, reviewer identity, timestamp, feedback, project-v1 rubric and canonical skill scores.
- Approval requires at least 60/100 in functionality, code quality, testing, explanation and every assessed skill. A reviewer must assess 1–10 skills for approval.
- Approved current-version projects contribute faculty-reviewed evidence to the Digital Skill Passport. A new submission requires a new review; older reviews remain in the audit history and no longer support the current version.
- Students can opt into pilot reporting and withdraw consent for all projects. Reports use participant codes and include paired assessments, missing follow-ups and review counts. Downloaded reports cannot be recalled.
- The report compares stored assessments with matching skill, test name and maximum score. This does not establish equal question difficulty or causation.

## Run locally on this Windows machine
From the repository root, start the database and both app services in background windows:

```powershell
powershell -NoProfile -File scripts/start-local.ps1
```

Or run interactively:

```powershell
node scripts/local-postgres.mjs start
npm run dev
```

Open http://localhost:5173. The database is already initialized on this machine. The existing demo login buttons fill the sample accounts; click Sign in. The database binds only to 127.0.0.1.

After a fresh checkout without the optional PostgreSQL runtime:

```powershell
npm install
npm install --prefix .local-runtime --no-audit --no-fund @embedded-postgres/windows-x64@18.4.0-beta.17
node scripts/local-postgres.mjs start
npm --workspace apps/api run db:init
node scripts/seed-demo-profile.mjs
npm run dev
```

The optional runtime and database are ignored by Git. The sample profile script creates labelled demonstration skill levels, not real pilot outcomes. The local helper uses DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME from the root environment, defaults to the existing local development configuration, and refuses remote database configurations. It does not reset existing databases. Stop it with `node scripts/local-postgres.mjs stop` after stopping the app. Docker remains an alternative once the local Docker/WSL installation works.

## Five-minute demonstration
1. Sign in as Student Demo. Explain that this is sample data, then show the target role, assessment baseline and skill gaps.
2. Open Project Lab, complete a milestone and refresh. Show that the milestone was saved to the account.
3. Open a project submission form. Use a repository you own, select the college reviewer and submit. Pilot consent is optional. The status is Pending review.
4. Sign in as College Demo, open Project Reviews & Pilot, inspect the assigned repository and student explanation, score each rubric criterion, add assessed skills and record meaningful feedback. Approve only work you actually assessed; otherwise request changes.
5. Sign back in as the student, refresh Project Lab and the dashboard passport. Show the current status, reviewer, feedback and approved project evidence. Resubmission invalidates the previous version's current evidence until reviewed again.
6. For a real pilot, collect a comparable follow-up assessment. Show the report's baseline/follow-up dates, paired change, cohort denominator and missing follow-ups. An empty report must remain empty until actual observations are available.

## Pilot protocol
Recruit consenting students with a faculty coordinator. Agree on test difficulty and the project rubric before collecting a baseline. Record learning duration and withdrawals separately. Use the same canonical skill, assessment name and maximum score for paired analysis. The app reports assessment-pair averages, not student-level averages. Never present demonstration accounts or generated test fixtures as participant results.

College identities currently use the application's college account role; they are not independently accredited by this feature. Before an external pilot, the coordinator must establish who controls each reviewer account. A rubric score records that account's assessment, not automatic repository analysis.

## Exact SIH alignment
Status: provisional. The problem statement ID and official requirements have not been supplied.

| Product capability | Evidence available | Information still needed |
| --- | --- | --- |
| Persistent student learning journey | Milestone reload and account-isolation checks | Required target users and languages |
| Evidence-based skill passport | Versioned rubric, reviewer identity, canonical skill mapping | Required skill standards and approval authority |
| College monitoring | Assigned review queue and consent-based pilot report | Institution scope and reporting requirements |
| Outcome measurement | Paired assessment changes with missing-follow-up counts | Real cohort, assessment protocol and observations |

## Verification
`npm --workspace apps/api run test:project-workflow` exercises a real PostgreSQL database using isolated, disposable test fixtures. It checks ownership, college permissions, simultaneous milestone updates, invalid input, review approval, duplicate/stale review rejection, passport evidence and consent-based pilot reporting.

Also run `npm --workspace apps/api run test:projects`, `npm --workspace apps/api run test:evidence`, `npm --workspace apps/api run test:passport`, `npm --workspace apps/web test`, `npm --workspace apps/web run lint`, and `npm run build`.

## External work that software cannot replace
Real pilot recruitment and observations require real students and a faculty partner. Exact problem-statement compliance requires its ID and text. These are not completed merely by adding a dashboard. No win, placement or validated improvement claim is implied.

## My Journey center
Open `/student/journey` or choose **My Journey** in the student sidebar. This account-scoped screen combines the next suggested action, five recorded milestones, target skill gaps, current project review decisions, paired assessment comparisons and a filterable activity feed. Export progress downloads the currently loaded journey as JSON.

Recommendations follow explicit rules: choose a target role, establish an assessment baseline, address requested project changes, practise through the roadmap, obtain project review, reassess the same reviewed skill after its review date, then practise an interview. These recommendations do not predict placement. A completed roadmap records activity; it is not itself evidence of assessed proficiency.

The journey uses current submission versions and up to 15 recent activity events. It is not a complete historical audit export. Comparisons require a canonical skill mapping plus matching assessment name and maximum score. New coverage: `npm --workspace apps/api run test:journey`.
