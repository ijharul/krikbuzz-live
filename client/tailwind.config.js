/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        obsidian: '#070B12',
        stadium: {
          bg: '#070B12',
          surface: '#0F172A',
          card: '#131E30',
          elevated: '#18243A'
        }
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace']
      },
      boxShadow: {
        'stadium-glow': '0 0 40px -12px rgba(16, 185, 129, 0.25)',
        'wicket-glow': '0 0 36px -8px rgba(239, 68, 68, 0.4)',
        'six-glow': '0 0 36px -8px rgba(129, 140, 248, 0.38)',
        'four-glow': '0 0 32px -8px rgba(245, 158, 11, 0.35)'
      },
      keyframes: {
        'ball-in': {
          '0%': { opacity: '0', transform: 'translateY(-10px) scale(0.98)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' }
        },
        'score-flash': {
          '0%': { transform: 'scale(1)' },
          '30%': { transform: 'scale(1.045)' },
          '100%': { transform: 'scale(1)' }
        },
        'toast-in': {
          '0%': { opacity: '0', transform: 'translateY(12px) scale(0.96)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' }
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' }
        },
        'pulse-ring': {
          '0%': { transform: 'scale(0.95)', opacity: '0.8' },
          '70%': { transform: 'scale(1.65)', opacity: '0' },
          '100%': { transform: 'scale(1.65)', opacity: '0' }
        }
      },
      animation: {
        'ball-in': 'ball-in 0.32s cubic-bezier(0.16, 1, 0.3, 1)',
        'score-flash': 'score-flash 0.42s cubic-bezier(0.16, 1, 0.3, 1)',
        'toast-in': 'toast-in 0.28s cubic-bezier(0.16, 1, 0.3, 1)',
        shimmer: 'shimmer 1.8s linear infinite',
        'pulse-ring': 'pulse-ring 1.6s cubic-bezier(0.24, 0, 0.38, 1) infinite'
      }
    }
  },
  plugins: []
};
