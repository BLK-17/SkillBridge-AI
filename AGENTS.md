# Project delivery preference

- Keep one complete delivery archive beside this checkout: `../SkillBridge-AI-Complete.zip`.
- After project updates, refresh that same archive from the current project folder. Do not create timestamped ZIP variants or merge old archives.
- Include current source, updates, reports, configuration, dependencies and hidden project files. Take the local PostgreSQL copy while stopped and restore its previous running state promptly.
- Use `scripts/package-full-project.py --db-snapshot <offline-copy>`; it verifies file hashes/CRC and the 512 MB limit before atomically replacing the existing archive.
- Keep verification metadata inside the ZIP and do not leave extra ZIP/verification sidecar files beside the project. Preserve unrelated folders and user data.
- Do not publish this private archive externally; it includes local configuration and data.
