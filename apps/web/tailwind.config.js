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
            colors: {
                ink: '#16232E',
                'ink-soft': '#243746',
                paper: '#F5F6F3',
                teal: '#2F6F62',
                tealHover: '#255a4f',
                tealLight: '#E4EFEC',
                coral: '#E2643C',
                coralLight: '#FBEAE3',
                amber: '#C7861A',
                amberLight: '#FBF0DC',
                border: '#DCE6E2',
                muted: '#6B776E'
            },
            letterSpacing: {
                tighter: '-0.035em',
                tight: '-0.02em',
                normal: '0',
                wide: '0.04em',
                wider: '0.08em',
                widest: '0.14em'
            }
        }
    },
    plugins: []
};
