import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { MemoryRouter } from 'react-router-dom';
import { Rocket } from 'lucide-react';

const WEB_ROOT = fileURLToPath(new URL('../../', import.meta.url));

let server;
let UI;
let DesignSystem;
let Landing;

test.before(async () => {
    server = await createServer({
        root: WEB_ROOT,
        server: { middlewareMode: true },
        appType: 'custom'
    });
    UI = await server.ssrLoadModule('/src/components/UI.jsx');
    DesignSystem = await server.ssrLoadModule('/src/components/DesignSystem.jsx');
    ({ default: Landing } = await server.ssrLoadModule('/src/pages/Landing.jsx'));
});

test.after(async () => {
    await server?.close();
});

test('CSS tokens, glassmorphism utilities, and workspace shell preserve backwards compatibility', () => {
    const tokensCss = readFileSync(new URL('../styles/design-tokens.css', import.meta.url), 'utf8');
    const indexCss = readFileSync(new URL('../index.css', import.meta.url), 'utf8');
    const shellCss = readFileSync(new URL('../components/workspace-shell.css', import.meta.url), 'utf8');
    const landingCss = readFileSync(new URL('../pages/landing.css', import.meta.url), 'utf8');

    assert.match(tokensCss, /--sb-paper:\s*#f5f6f3/i);
    assert.match(tokensCss, /--sb-ink:\s*#16232e/i);
    assert.match(tokensCss, /--sb-teal:\s*#2f6f62/i);
    assert.match(tokensCss, /--sb-coral:\s*#e2643c/i);
    assert.match(tokensCss, /--sb-amber:\s*#c7861a/i);
    assert.match(tokensCss, /--sb-glass-bg:\s*rgba\(255,\s*255,\s*255,\s*0\.78\)/);
    assert.match(tokensCss, /--sb-glass-blur:\s*blur\(14px\)/);
    assert.match(tokensCss, /--sb-glass-border:/);
    assert.match(tokensCss, /color-scheme:\s*light/);
    assert.match(tokensCss, /prefers-reduced-motion:\s*reduce/);

    assert.match(indexCss, /@import\s+['"]\.\/styles\/design-tokens\.css['"]/);
    assert.match(indexCss, /\.glass-nav\b/);
    assert.match(indexCss, /\.glass-card\b/);
    assert.match(indexCss, /\.glass-panel\b/);
    assert.match(indexCss, /@keyframes\s+sb-fade-up/);
    assert.match(indexCss, /@keyframes\s+sb-pulse-skeleton/);
    assert.match(indexCss, /:focus-visible/);
    assert.match(indexCss, /\.workspace-header\b/);
    assert.match(indexCss, /\.btn-primary\b/);

    assert.match(shellCss, /backdrop-filter:\s*blur\(14px\)/);
    assert.match(shellCss, /\.product-workspace\b/);
    assert.match(shellCss, /\.product-sidebar\b/);
    assert.match(shellCss, /\.workspace-topbar\b/);
    assert.match(shellCss, /\.workspace-demo-bar\b/);
    assert.match(shellCss, /\.workspace-nav-link\b/);

    assert.match(landingCss, /\.landing-nav\b/);
    assert.match(landingCss, /\.landing-hero\b/);
    assert.match(landingCss, /\.landing-preview-shell\b/);
    assert.match(landingCss, /prefers-reduced-motion:\s*reduce/);
});

test('UI.jsx preserves legacy exports and re-exports all DesignSystem primitives', () => {
    const expectedLegacy = ['Card', 'Header', 'Bar', 'Stat', 'QuickAction', 'Badge'];
    const expectedNew = [
        'GlassPanel',
        'Tabs',
        'Modal',
        'Drawer',
        'DataTable',
        'EmptyState',
        'SkeletonBlock',
        'LoadingSpinner',
        'ToastBanner',
        'FormField',
        'ActionButton',
        'MetricGrid',
        'ProgressRing'
    ];

    for (const name of [...expectedLegacy, ...expectedNew]) {
        assert.equal(typeof UI[name], 'function', `UI.jsx must export ${name}`);
    }
    for (const name of expectedNew) {
        assert.equal(typeof DesignSystem[name], 'function', `DesignSystem.jsx must export ${name}`);
    }

    const legacyHtml = renderToStaticMarkup(
        createElement(
            UI.Card,
            null,
            createElement(UI.Header, { eyebrow: 'OVERVIEW', title: 'Workspace', description: 'Summary' }),
            createElement(UI.Bar, { value: 65, need: 100 }),
            createElement(UI.Stat, { value: '82%', label: 'Coverage', hint: 'Recorded syllabus' }),
            createElement(UI.QuickAction, { Icon: Rocket, label: 'Start', description: 'Open tool' }),
            createElement(UI.Badge, { variant: 'amber' }, 'Pending')
        )
    );

    assert.match(legacyHtml, /class="card workspace-card/);
    assert.match(legacyHtml, /role="progressbar"/);
    assert.match(legacyHtml, /aria-valuenow="65"/);
    assert.match(legacyHtml, /workspace-stat/);
    assert.match(legacyHtml, /quick-action/);
    assert.match(legacyHtml, /Pending/);
});

test('DesignSystem primitives render accessible markup and interactive semantics', () => {
    const {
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
    } = DesignSystem;

    const glassHtml = renderToStaticMarkup(
        createElement(GlassPanel, { hover: true }, 'Glass body')
    );
    assert.match(glassHtml, /glass-card/);
    assert.match(glassHtml, /Glass body/);

    const tabsHtml = renderToStaticMarkup(
        createElement(Tabs, {
            activeKey: 'two',
            ariaLabel: 'Portal tabs',
            items: [
                { key: 'one', label: 'First', content: 'First body' },
                { key: 'two', label: 'Second', badge: '2', content: 'Second body' }
            ]
        })
    );
    assert.match(tabsHtml, /role="tablist"/);
    assert.match(tabsHtml, /aria-label="Portal tabs"/);
    assert.match(tabsHtml, /role="tab"[^>]*aria-selected="true"[^>]*>.*Second/s);
    assert.match(tabsHtml, /role="tabpanel"[^>]*>Second body/);

    const closedModalHtml = renderToStaticMarkup(
        createElement(Modal, { open: false, title: 'Hidden' }, 'Secret')
    );
    assert.equal(closedModalHtml, '');

    const openModalHtml = renderToStaticMarkup(
        createElement(Modal, { open: true, title: 'Confirm Action', description: 'Check details' }, 'Modal content')
    );
    assert.match(openModalHtml, /role="dialog"/);
    assert.match(openModalHtml, /aria-modal="true"/);
    assert.match(openModalHtml, /Confirm Action/);
    assert.match(openModalHtml, /aria-label="Close dialog"/);

    const drawerHtml = renderToStaticMarkup(
        createElement(Drawer, { open: true, title: 'Filter Panel' }, 'Drawer body')
    );
    assert.match(drawerHtml, /role="dialog"/);
    assert.match(drawerHtml, /aria-modal="true"/);
    assert.match(drawerHtml, /Filter Panel/);

    const tableHtml = renderToStaticMarkup(
        createElement(DataTable, {
            initialSortKey: 'score',
            initialSortDir: 'desc',
            columns: [
                { key: 'skill', label: 'Skill' },
                { key: 'score', label: 'Score' }
            ],
            rows: [
                { id: '1', skill: 'Node.js', score: 90 },
                { id: '2', skill: 'SQL', score: 75 }
            ]
        })
    );
    assert.match(tableHtml, /<table/);
    assert.match(tableHtml, /aria-sort="descending"/);
    assert.match(tableHtml, /Node\.js/);

    const emptyTableHtml = renderToStaticMarkup(
        createElement(DataTable, {
            columns: [{ key: 'skill', label: 'Skill' }],
            rows: [],
            emptyTitle: 'No skills recorded'
        })
    );
    assert.match(emptyTableHtml, /No skills recorded/);

    const emptyHtml = renderToStaticMarkup(
        createElement(EmptyState, {
            title: 'No drives scheduled',
            description: 'Create a campus drive to begin.',
            action: { label: 'New drive' }
        })
    );
    assert.match(emptyHtml, /No drives scheduled/);
    assert.match(emptyHtml, /New drive/);

    const skeletonHtml = renderToStaticMarkup(createElement(SkeletonBlock, { lines: 2 }));
    assert.match(skeletonHtml, /aria-busy="true"/);
    assert.match(skeletonHtml, /sb-pulse-skeleton/);

    const spinnerHtml = renderToStaticMarkup(createElement(LoadingSpinner, { label: 'Syncing records' }));
    assert.match(spinnerHtml, /role="status"/);
    assert.match(spinnerHtml, /Syncing records/);

    const errorToastHtml = renderToStaticMarkup(
        createElement(ToastBanner, { variant: 'error', title: 'Failed', message: 'Check network' })
    );
    assert.match(errorToastHtml, /role="alert"/);
    assert.match(errorToastHtml, /aria-live="assertive"/);

    const successToastHtml = renderToStaticMarkup(
        createElement(ToastBanner, { variant: 'success', message: 'Saved cleanly' })
    );
    assert.match(successToastHtml, /role="status"/);
    assert.match(successToastHtml, /aria-live="polite"/);

    const fieldHtml = renderToStaticMarkup(
        createElement(
            FormField,
            { id: 'target-role', label: 'Target Role', required: true, error: 'Role is required' },
            createElement('input', { type: 'text' })
        )
    );
    assert.match(fieldHtml, /for="target-role"/);
    assert.match(fieldHtml, /aria-invalid="true"/);
    assert.match(fieldHtml, /role="alert"/);

    const btnHtml = renderToStaticMarkup(
        createElement(ActionButton, { loading: true }, 'Submitting')
    );
    assert.match(btnHtml, /disabled=""/);
    assert.match(btnHtml, /aria-busy="true"/);

    const metricHtml = renderToStaticMarkup(
        createElement(MetricGrid, {
            columns: 2,
            items: [{ label: 'Modules', value: '12', delta: 'Ready' }]
        })
    );
    assert.match(metricHtml, /sb-grid-2/);
    assert.match(metricHtml, /Modules/);

    const ringHtml = renderToStaticMarkup(
        createElement(ProgressRing, { value: 72, label: 'Readiness' })
    );
    assert.match(ringHtml, /role="progressbar"/);
    assert.match(ringHtml, /aria-valuenow="72"/);
    assert.match(ringHtml, /72%/);
});

test('Landing.jsx renders editorial hero, navigation, portal switcher, and Maharashtra alignment cleanly', () => {
    const html = renderToStaticMarkup(
        createElement(
            MemoryRouter,
            { initialEntries: ['/'] },
            createElement(Landing)
        )
    );

    assert.match(html, /<header class="landing-nav"/);
    assert.match(html, /<main id="main-content"/);
    assert.match(html, /<footer class="landing-footer"/);

    for (const label of ['Platform', 'Portals', 'AI Engine', 'Verify Certificate', 'Sign In', 'Get Started']) {
        assert.match(html, new RegExp(label));
    }

    for (const tab of ['Student', 'College', 'Industry', 'Coding', 'Mock Interview']) {
        assert.match(html, new RegExp(`role="tab"[^>]*>.*${tab}`, 's'));
    }

    assert.match(html, /Maharashtra/i);
    assert.match(html, /Pune/);
    assert.match(html, /Mumbai/);
    assert.match(html, /Interactive capability preview/);
});
