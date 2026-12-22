/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        saxo: {
          navy: '#0B1B32',
          accent: '#0052CC',
          accentHover: '#003E99',
          accentDark: '#F5F5F5',
          canvas: '#F5F7FA',
          darkCanvas: '#111111',
          darkSurface: '#1A1A1A',
          darkElevated: '#262626',
          darkBorder: '#2E2E2E'
        }
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif']
      },
      keyframes: {
        'row-in': {
          '0%': { opacity: '0', transform: 'translateY(-4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        'cell-flash': {
          '0%': { backgroundColor: 'rgba(148, 163, 184, 0.22)' },
          '100%': { backgroundColor: 'transparent' }
        },
        'score-bump': {
          '0%': { transform: 'scale(1)' },
          '28%': { transform: 'scale(1.07)' },
          '100%': { transform: 'scale(1)' }
        },
        'toast-in': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' }
        }
      },
      animation: {
        'row-in': 'row-in 0.2s ease-out',
        'cell-flash': 'cell-flash 0.65s ease-out',
        'score-bump': 'score-bump 0.42s cubic-bezier(0.22, 1, 0.36, 1)',
        'toast-in': 'toast-in 0.2s ease-out',
        shimmer: 'shimmer 1.6s linear infinite'
      }
    }
  },
  plugins: []
};
