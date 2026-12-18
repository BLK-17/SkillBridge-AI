# SkillBridge AI — Design System Contract (Wave 2 Reference)

## 1. Exact Component Imports

All Wave 2 feature modules may import primitives from either `../components/DesignSystem` or `../components/UI` (which preserves all legacy exports and re-exports every `DesignSystem.jsx` primitive).

```jsx
// Legacy + modern unified import:
import {
    Card,
    Header,
    Bar,
    Stat,
    QuickAction,
    Badge,
    GlassPanel,
    Tabs,
    Modal,
    Drawer,
    DataTable,
    EmptyState,
    SkeletonBlock,
    LoadingSpinner,
    ToastBanner,
    FormField,
    ActionButton,
    MetricGrid,
    ProgressRing
} from '../components/UI';

// Or direct DesignSystem import:
import {
    GlassPanel,
    Tabs,
    Modal,
    Drawer,
    DataTable,
    EmptyState,
    SkeletonBlock,
    LoadingSpinner,
    ToastBanner,
    FormField,
    ActionButton,
    MetricGrid,
    ProgressRing
} from '../components/DesignSystem';
```

> **ESLint Rule (`react-refresh/only-export-components`)**: Only export React components from `.jsx` files. Keep helper functions unexported or place pure helpers in `src/lib/`. Run ESLint with `--max-warnings 0`.

---

## 2. Component API Summary

| Component | Key Props | Accessibility & Behavior |
|---|---|---|
| `GlassPanel` | `variant` (`'default' \| 'elevated' \| 'subtle' \| 'teal'`), `padding` (`'none' \| 'sm' \| 'md' \| 'lg'`), `hover`, `as` | Translucent glassmorphism container (`backdrop-filter: blur(14px)`). |
| `Tabs` | `items` / `tabs` (`[{ key\|id\|value, label\|title, icon?, badge\|count?, disabled?, content? }]`), `activeKey` / `value`, `defaultKey`, `onChange`, `ariaLabel`, `variant` (`'pills' \| 'underline'`) | Full `role="tablist"`, `role="tab"`, `aria-selected`, `aria-controls`, `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard navigation. |
| `Modal` | `open` / `isOpen`, `onClose`, `title`, `description`, `eyebrow`, `size` (`'sm' \| 'md' \| 'lg' \| 'xl'`), `closeOnBackdrop`, `footer` | `role="dialog"`, `aria-modal="true"`, `Escape` key close, backdrop click close, focus restoration. |
| `Drawer` | `open` / `isOpen`, `onClose`, `title`, `description`, `eyebrow`, `side` (`'right' \| 'left'`), `size` (`'sm' \| 'md' \| 'lg'`), `footer` | Slide-over `role="dialog"`, `aria-modal="true"`, `Escape` + backdrop close. |
| `DataTable` | `columns` (`[{ key, label\|header, sortable?, align?, render?, sortValue?, width? }]`), `rows` / `data`, `keyField`, `rowKey`, `initialSortKey`, `initialSortDir`, `onRowClick`, `emptyState`, `emptyTitle`, `emptyDescription`, `caption`, `stickyHeader` | Sortable column headers with `aria-sort`, horizontal scroll wrapper, automatic `EmptyState` when empty. |
| `EmptyState` | `icon`, `title`, `description`, `action` (ReactNode or `{ label, onClick, variant, icon }`), `secondaryAction`, `compact` | Warm paper dashed region (`role="region"`). |
| `SkeletonBlock` | `lines`, `variant` (`'text' \| 'card' \| 'circle' \| 'rect'`), `width`, `height`, `label` | `role="status"`, `aria-busy="true"`, shimmer + `.sb-pulse-skeleton`. |
| `LoadingSpinner` | `size` (`'sm' \| 'md' \| 'lg'`), `label`, `inline` | `role="status"`, `aria-live="polite"`. |
| `ToastBanner` | `variant` / `type` (`'info' \| 'success' \| 'warning' \| 'error'`), `title`, `message`, `onDismiss`, `dismissLabel`, `action` | Uses `aria-live="assertive"` (`role="alert"`) for errors and `aria-live="polite"` (`role="status"`) otherwise. |
| `FormField` | `id`, `label`, `hint` / `helperText`, `error`, `required` | Connects `<label htmlFor>` and injects `aria-describedby` / `aria-invalid` on native single-child inputs. |
| `ActionButton` | `variant` (`'primary' \| 'secondary' \| 'outline' \| 'ghost' \| 'danger' \| 'amber'`), `size` (`'sm' \| 'md' \| 'lg'`), `loading`, `disabled`, `icon`, `iconRight`, `type` | Sets `aria-busy` and disables interaction while `loading` is true. |
| `MetricGrid` | `items` / `metrics` (`[{ id?, label, value, hint?, delta?, icon?, tone? }]`), `columns` (`2 \| 3 \| 4`) | Responsive 1 -> 2 -> N column grid with monospace `.mono` numbers. |
| `ProgressRing` | `value`, `max`, `size`, `strokeWidth`, `label`, `sublabel`, `tone` (`'teal' \| 'coral' \| 'amber' \| 'ink'`), `showValue` | `role="progressbar"` with `aria-valuenow`, `aria-valuemin`, `aria-valuemax`. |

---

## 3. Design Tokens & Utility Classes

Defined in `apps/web/src/styles/design-tokens.css` (imported by `apps/web/src/index.css`):

- **Palette**: `--sb-paper` (`#f5f6f3`), `--sb-ink` (`#16232e`), `--sb-ink-soft` (`#243746`), `--sb-teal` (`#2f6f62`), `--sb-teal-dark` (`#23554b`), `--sb-teal-light` (`#e4efec`), `--sb-coral` (`#e2643c`), `--sb-coral-light` (`#fbeae3`), `--sb-amber` (`#c7861a`), `--sb-amber-light` (`#fbf0dc`), `--sb-border` (`#dce6e2`).
- **Fonts**: `--font-sans` (`Inter`), `--font-display` (`Fraunces`), `--font-mono` (`IBM Plex Mono`).
- **Glassmorphism**: `--sb-glass-bg: rgba(255, 255, 255, 0.78)`, `--sb-glass-blur: blur(14px)`, `--sb-glass-border: rgba(220, 230, 226, 0.85)`.
- **Utility classes** (`apps/web/src/index.css`):
  - `.glass-nav`, `.glass-card`, `.glass-panel`
  - `.sb-fade-up`, `.sb-pulse-skeleton`
  - `.sb-grid-2`, `.sb-grid-3`, `.sb-grid-4`, `.sb-metric-grid`, `.sb-stack-responsive`
  - `.sb-sr-only`, `.display`, `.mono`, `.muted`, `.btn`, `.btn-primary`, `.btn-outline`

---

## 4. Mandatory UI & Accessibility Invariants

1. **Light Theme Only**: Never introduce dark-mode overrides or low-contrast muted text on glass surfaces; maintain readable `--sb-ink` / `--sb-ink-soft` foregrounds.
2. **Reduced Motion**: Respect `@media (prefers-reduced-motion: reduce)`—avoid hardcoding long non-cancellable transitions outside the token system.
3. **Keyboard & Focus**: All interactive controls must preserve visible `:focus-visible` outlines (`var(--sb-teal)`), dialogs must support `Escape`, and tablists must preserve `aria-selected`.
4. **Honest Metrics**: Never fabricate placeholder user counts, placement guarantees, or fake live telemetry in UI copy. Clearly label sample previews or AI planning estimates.
