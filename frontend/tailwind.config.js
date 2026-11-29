/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Legacy vault colors kept for backward compat
        vault: {
          950: '#06090e',
          900: '#0b0f19',
          850: '#0f172a',
          800: '#1e293b',
          700: '#334155',
          600: '#475569',
          500: '#64748b',
          accent: '#06b6d4',
          accentHover: '#0891b2',
          secure: '#10b981',
          warning: '#f59e0b',
          danger: '#ef4444',
        },
        // Phase 5 brand palette
        brand: {
          bg:          '#101713',
          surface:     '#17221B',
          card:        '#1D2B23',
          accent:      '#43D17D',
          accentLight: '#A5E6BD',
          highlight:   '#A78BFA',
          text:        '#F5F7F5',
          muted:       '#A2ADA5',
          border:      '#2B3A30',
          danger:      '#ef4444',
          warning:     '#f59e0b',
        },
      },
      fontFamily: {
        sans:    ['Inter', 'Manrope', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Manrope', 'Inter', 'system-ui', 'sans-serif'],
        mono:    ['JetBrains Mono', 'Fira Code', 'Courier New', 'monospace'],
      },
      boxShadow: {
        'glow-cyan':    '0 0 20px -5px rgba(6, 182, 212, 0.3)',
        'glow-emerald': '0 0 20px -5px rgba(16, 185, 129, 0.3)',
        'glow-brand':   '0 0 24px -6px rgba(67, 209, 125, 0.35)',
        'glow-purple':  '0 0 24px -6px rgba(167, 139, 250, 0.3)',
        'card-hover':   '0 8px 32px -8px rgba(0,0,0,0.5)',
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(135deg, #101713 0%, #17221B 100%)',
        'accent-gradient':'linear-gradient(135deg, #43D17D 0%, #A5E6BD 100%)',
        'hero-radial':    'radial-gradient(ellipse at 50% 0%, rgba(67,209,125,0.12) 0%, transparent 65%)',
      },
      animation: {
        'float':      'float 6s ease-in-out infinite',
        'pulse-slow': 'pulse 4s ease-in-out infinite',
        'fade-in':    'fadeIn 0.4s ease-out',
        'slide-up':   'slideUp 0.4s ease-out',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%':      { transform: 'translateY(-12px)' },
        },
        fadeIn: {
          from: { opacity: '0' },
          to:   { opacity: '1' },
        },
        slideUp: {
          from: { opacity: '0', transform: 'translateY(16px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
      },
    },
  },
  plugins: [],
}


