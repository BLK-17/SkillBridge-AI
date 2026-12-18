# Tailwind migration assessment — current status

**No security-driven major migration is currently required.** Fresh full and production npm audits are clean after the advisory publisher withdrew GHSA-vfj7-8cjw-p6xm on 23 October 2026. See `verified-advisory-status.json` and `build-input-security.md`. No dependencies, overrides or audit policies were changed to obtain this result. Tailwind 3.4.19 and braces 3.0.3 remain installed.

The earlier migration investigation below is retained as historical planning; its statement that the advisory is active is superseded by this status. A future elective Tailwind 4 migration still requires CSS/theme/rendered/responsive review and a rollback checkpoint.

---

# Tailwind migration assessment — 23 October 2026

Status: **Partially Working** security remediation. No dependency suppression or unverified override was applied.

Fresh npm metadata lists braces **3.0.3** as latest and Tailwind 3 **3.4.19** as the current compatible line. [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm) lists braces <=3.0.3 as affected and no patched version. The full audit still has five high affected development-package entries; production audit has zero. Exact paths are in `release-dependency-paths.txt`.

The installed Vite **8.3.5** is within the published peer range of `@tailwindcss/vite` **4.3.3** (`^5.2.0 || ^6 || ^7 || ^8`). Node **22.23.2** satisfies the upgrade tool's Node 20+ prerequisite. This establishes tool compatibility only; it does not prove stylesheet equivalence.

The current `tailwind.config.js` extends font families, CSS-variable font sizes, colors, radii and letter spacing; no custom Tailwind plugin is configured. Existing component styles and layout rely heavily on v3 utility semantics and preflight defaults.

A supported migration must:

1. Preserve a source/lockfile checkpoint and representative screenshots of student, college and industry views at desktop, tablet and phone widths. Keep trusted build-input restrictions during migration.
2. Use the official Vite plugin in an isolated candidate, remove the v3 PostCSS Tailwind plugin, and review whether autoprefixer is still needed by other CSS. Retain the React Vite plugin and API proxy.
3. Replace the three v3 Tailwind directives with the v4 CSS import. Explicitly load the existing JS theme configuration or convert its tokens carefully; compare every custom font, color, font-size variable, spacing and radius token.
4. Review shadow/radius/blur utility renames, `outline-none`, ring width, border defaults, placeholder/preflight changes and deprecated opacity utilities. Inspect arbitrary values and responsive variants; do not use a blind global string replacement.
5. Run clean install, dependency tree, full/production audit, regression, lint and production build. Verify that braces and its advisory paths are actually absent rather than ignored.
6. Compare representative rendered workflows and interactive states; require no new overflow or focus loss. V4 requires Safari 16.4+, Chrome 111+, Firefox 128+; document the browser support decision before release.

The [official upgrade guide](https://tailwindcss.com/docs/upgrade-guide) explicitly recommends reviewing the diff and browser testing. Supported local browser use is disabled in Work settings in this pass. Therefore a major migration cannot be visually validated here and was not applied to the working release. No browser restriction was bypassed. This is an assessed migration path, not a claimed patched release.

Evidence: `release-braces-registry.json`, `release-tailwind3-registry.json`, `release-tailwind4-vite-registry.json`, `release-final-full-audit.txt`, `release-final-production-audit.txt`. Existing protections remain documented in `build-input-security.md`.
