/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './src/**/*.{ts,tsx,html}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          bg: '#101713',
          surface: '#17221B',
          card: '#1D2B23',
          accent: '#43D17D',
          accentLight: '#A5E6BD',
          highlight: '#A78BFA',
          text: '#F5F7F5',
          muted: '#A2ADA5',
          border: '#2B3A30',
          danger: '#ef4444',
          warning: '#f59e0b',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};

