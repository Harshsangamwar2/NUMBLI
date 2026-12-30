/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        numbli: {
          bg: '#050408',
          surface: '#110f17',
          card: '#16131d',
          cardHover: '#1d1827',
          border: 'rgba(168, 85, 247, 0.18)',
          purple: '#a855f7',
          purpleDeep: '#7e22ce',
          purpleGlow: '#c084fc',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Space Grotesk', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 28px rgba(168, 85, 247, 0.35)',
        'glow-sm': '0 0 16px rgba(168, 85, 247, 0.25)',
        card: '0 8px 32px rgba(0, 0, 0, 0.45)',
      },
    },
  },
  plugins: [],
};
