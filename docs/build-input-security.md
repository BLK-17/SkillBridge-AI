# Build-input security — current verification

Status: **Verified Working** for the current dependency audit scope.

On 23 October 2026, GitHub withdrew [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm), explaining that it is not a practically exploitable vulnerability. The GitHub API records withdrawal at 12:53:02 UTC; exact retrieved metadata is in `verified-advisory-status.json`. Fresh unfiltered npm full and production audits both exit 0 with zero findings (`verified-full-audit.json`, `verified-production-audit.json`). Earlier five-entry findings are historical; no package override, advisory suppression or audit exclusion was applied.

The registry still lists braces 3.0.3 and the compatible Tailwind 3 line 3.4.19. Dependency versions were not changed. Withdrawal of one advisory does not certify all future package behavior. A major Tailwind migration is not required to remove a current audit finding.

Retain build-input protections:

- Use fixed content patterns in `apps/web/tailwind.config.js`: `./index.html` and `./src/**/*.{js,ts,jsx,tsx}`. Never accept uploaded/user-supplied glob patterns or build configuration.
- Keep resumes and application data outside the web source/build input tree. Static deployment does not execute Tailwind or braces.
- Review package, lockfile, Tailwind/PostCSS/Vite and CI changes before privileged builds; CI token remains restricted to `contents: read`.
- Keep local configuration, databases and virtual environments outside Docker build contexts.
- Continue fresh full/production audits, lint, build and regression. React to actual new advisories without suppressing findings.

A first build on this memory-constrained host failed in the native bundler. A repeat with `RAYON_NUM_THREADS=1` and the existing bounded Node heap passed; the verification runner now defaults to one native worker while respecting an explicitly configured worker count. This is a resource bound, not a security setting.
