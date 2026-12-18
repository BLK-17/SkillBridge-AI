/** @type {import('tailwindcss').Config} */
export default {
    content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
    theme: {
        extend: {
            fontFamily: {
                sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
                display: ['Fraunces', 'Georgia', 'serif'],
                mono: ['IBM Plex Mono', 'SFMono-Regular', 'Consolas', 'monospace']
            },
            fontSize: {
                'display-xl': 'var(--text-display-xl)',
                'display-lg': 'var(--text-display-lg)',
                'display-md': 'var(--text-display-md)',
                'display-sm': 'var(--text-display-sm)',
                'body': 'var(--text-body)',
                'body-sm': 'var(--text-body-sm)',
                'caption': 'var(--text-caption)'
            },
            colors: {
                ink: '#16232E',
                'ink-soft': '#243746',
                paper: '#F5F6F3',
                teal: '#2F6F62',
                tealDark: '#23554b',
                tealLight: '#E4EFEC',
                coral: '#E2643C',
                coralLight: '#FBEAE3',
                amber: '#C7861A',
                amberLight: '#FBF0DC',
                border: '#DCE6E2',
                borderSoft: '#edf2f0',
                muted: '#6B776E',
                surface: '#ffffff'
            },
            borderRadius: {
                'card': '16px',
                'btn': '12px',
                'input': '12px',
                'badge': '9999px'
            },
            letterSpacing: {
                tighter: '-0.035em',
                tight: '-0.02em',
                normal: '0',
                wide: '0.04em',
                wider: '0.08em',
                widest: '0.12em'
            }
        }
    },
    plugins: []
};
