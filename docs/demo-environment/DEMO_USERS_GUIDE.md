# SkillBridge AI — Demo Users Guide

**Local Credentials File:** `.local-runtime/demo-credentials.txt` (gitignored, mode `0600` — **never commit, share externally, or deploy**).  
**Reserved Email Domain:** `@demo.skillbridge.local` (completely synthetic identities).  
**Authentication:** Standard bcryptjs (`12` rounds) hashes verified via `POST /api/auth/login` with zero auth or RBAC bypasses.

---

## 1. Account Directory (16 Newly Provisioned Demo Accounts)

| Role | Email | Display Name | Profile Summary |
| --- | --- | --- | --- |
| `student` | `student01.demo@demo.skillbridge.local` | Aarav Kulkarni (Demo) | Computer Eng · CGPA `9.1` · 2026 · Full Stack · Consenting · Tier-1 offer extended |
| `student` | `student02.demo@demo.skillbridge.local` | Ananya Deshmukh (Demo) | IT · CGPA `8.7` · 2026 · Frontend · Consenting · Technical interview stage |
| `student` | `student03.demo@demo.skillbridge.local` | Rohan Patil (Demo) | Computer Eng · CGPA `8.3` · 2026 · Backend · Consenting · PG pooling remediation |
| `student` | `student04.demo@demo.skillbridge.local` | Priya Nair (Demo) | AI & DS · CGPA `8.9` · 2026 · ML Engineer · Consenting · HR & Offer Extended |
| `student` | `student05.demo@demo.skillbridge.local` | Siddharth Joshi (Demo) | Computer Eng · CGPA `7.6` · 2026 · Full Stack · Consenting · Shortlisted |
| `student` | `student06.demo@demo.skillbridge.local` | Meera Iyer (Demo) | E&TC · CGPA `7.4` · 2026 · Software Dev · Consenting · Applied |
| `student` | `student07.demo@demo.skillbridge.local` | Vikram Sawant (Demo) | IT · CGPA `6.8` · 2026 · **1 active backlog · Non-consenting (`talent_visible=false`)** |
| `student` | `student08.demo@demo.skillbridge.local` | Sneha More (Demo) | AI & DS · CGPA `8.1` · 2027 · Data Scientist · Consenting |
| `student` | `student09.demo@demo.skillbridge.local` | Arjun Shinde (Demo) | Computer Eng · CGPA `7.9` · 2026 · Backend · Consenting · Shortlisted |
| `student` | `student10.demo@demo.skillbridge.local` | Kavya Menon (Demo) | IT · CGPA `9.3` · 2026 · Backend · Consenting · **Tier-1 PPO Accepted** |
| `faculty` | `faculty01.demo@demo.skillbridge.local` | Dr. Rajeshwari Gokhale (Demo) | Computer Eng · Professor · `DEMO-FAC-001` |
| `faculty` | `faculty02.demo@demo.skillbridge.local` | Prof. Nikhil Bhosale (Demo) | AI & DS · Asst. Professor · `DEMO-FAC-002` |
| `college` | `tpo.demo@demo.skillbridge.local` | Dr. Sunita Pawar (Demo TPO) | Sahyadri Institute of Technology (DEMO) · `DEMO-SIT-001` |
| `industry` | `recruiter01.demo@demo.skillbridge.local` | Devika Rao (Demo Recruiter) | CloudNova Systems (DEMO) · Senior Talent Lead |
| `industry` | `recruiter02.demo@demo.skillbridge.local` | Karan Malhotra (Demo Recruiter) | FinPulse Labs (DEMO) · Campus Hiring Lead |
| `admin` | `admin.demo@demo.skillbridge.local` | SkillBridge Demo Admin | System Admin (provisioned via script, never public registration) |

> **Pre-existing Accounts Preserved:** The 3 legacy rows from `006_demo_users.sql` (`studentdemo@skillbridge.com`, `collegedemo@skillbridge.com`, `industrydemo@skillbridge.com`) are preserved completely untouched (`19` total accounts in `skillbridge`).

## 2. How to Log In & Demo Each Role

1. Retrieve the generated random password for any account from `.local-runtime/demo-credentials.txt` (do not commit or paste passwords into logs/issues).
2. Navigate to `/login` in SkillBridge AI (`http://localhost:5173/login`).
3. Key demonstration stories:
   - **Student (`student01` / `student03` / `student07` / `student10`):** Show eligible vs. backlog-restricted drives, Tier-1 PPO accepted state (`student10`), AI-assisted mock interview feedback (`student01`), remediation & office-hour booking (`student03`), and privacy protection (`student07` excluded from recruiter discovery).
   - **Faculty (`faculty01` / `faculty02`):** Inspect assigned students, published feedback vs. private faculty notes, inline resume/project/roadmap annotations, remediation tasks, and office-hour slots.
   - **TPO (`tpo`):** Manage 7 placement drives across all 7 pipeline stages, view cohort readiness & 4 drift alert severities (`critical`, `moderate`, `low`, `insufficient_data`), and inspect local-only demo webhooks & calendar feeds.
   - **Recruiter (`recruiter01` / `recruiter02`):** Browse 9 consenting candidates (`student07` hidden), manage shortlists, and open consent-verified evidence packets (shared demo passcode is listed at the bottom of `.local-runtime/demo-credentials.txt`).
   - **Admin (`admin`):** Audit `/admin/audit` (clearly labeled `DEMO` events) and `/admin/workers` (`6` simulated `background_jobs` + `6` `coding_judge_jobs` + `1` clearly labeled offline placeholder worker).
