> Historical 22 October audit ledger. Superseded by [final remediation report](readiness-final-remediation-report.md), section D: optional Pillow/Streamlit were upgraded and both final Python audits report zero findings. The Node development advisory remains. Original evidence is retained below.

# Remaining dependency advisories

## Optional Python runtime

| Package | Installed | Advisory | Fixed versions reported by audit |
|---|---|---|---|
| pillow | 12.3.0 | [CVE-2026-112895](https://osv.dev/vulnerability/CVE-2026-112895) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112400](https://osv.dev/vulnerability/CVE-2026-112400) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112397](https://osv.dev/vulnerability/CVE-2026-112397) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112896](https://osv.dev/vulnerability/CVE-2026-112896) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112897](https://osv.dev/vulnerability/CVE-2026-112897) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112395](https://osv.dev/vulnerability/CVE-2026-112395) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112404](https://osv.dev/vulnerability/CVE-2026-112404) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112899](https://osv.dev/vulnerability/CVE-2026-112899) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112402](https://osv.dev/vulnerability/CVE-2026-112402) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112900](https://osv.dev/vulnerability/CVE-2026-112900) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112893](https://osv.dev/vulnerability/CVE-2026-112893) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112392](https://osv.dev/vulnerability/CVE-2026-112392) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112891](https://osv.dev/vulnerability/CVE-2026-112891) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112405](https://osv.dev/vulnerability/CVE-2026-112405) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112390](https://osv.dev/vulnerability/CVE-2026-112390) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112401](https://osv.dev/vulnerability/CVE-2026-112401) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112901](https://osv.dev/vulnerability/CVE-2026-112901) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112391](https://osv.dev/vulnerability/CVE-2026-112391) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112894](https://osv.dev/vulnerability/CVE-2026-112894) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112406](https://osv.dev/vulnerability/CVE-2026-112406) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112399](https://osv.dev/vulnerability/CVE-2026-112399) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112892](https://osv.dev/vulnerability/CVE-2026-112892) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112393](https://osv.dev/vulnerability/CVE-2026-112393) | 13.0.0 |
| pillow | 12.3.0 | [CVE-2026-112396](https://osv.dev/vulnerability/CVE-2026-112396) | 13.0.0 |

Pillow 13.0.0 is reported as the fix, but the current registry resolves latest 12.3.0 and Streamlit 1.65.0 requires Pillow <13. No force override or advisory suppression was applied. Old setuptools findings were removed by updating the isolated environment.

## Node development packages

| Package | Installed dependency path | Underlying advisory |
|---|---|---|
| braces 3.0.3 | Tailwind 3.4.19 → chokidar 3.6.0 / micromatch 4.0.8 → braces | [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm) |
| chokidar 3.6.0 | Tailwind 3.4.19 → chokidar | Same underlying advisory |
| micromatch 4.0.8 | Tailwind 3.4.19 → micromatch | Same underlying advisory |
| fast-glob 3.3.3 | Tailwind 3.4.19 → fast-glob → micromatch | Same underlying advisory |
| tailwindcss 3.4.19 | Web development build tool | Same underlying advisory |

Only repository-controlled build globs reach these tools; they are absent from the shipped static web runtime. This limits exposure but does not fix the advisory. npm suggests Tailwind 4, requiring a separately validated CSS migration. Production npm audit reports zero vulnerabilities.
