/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        turf: {
          DEFAULT: '#009270',
          dark: '#007559',
          deep: '#005A45',
          soft: '#EBF5F2'
        },
        canvas: '#F0F2F5',
        charcoal: {
          bg: '#121417',
          surface: '#1B1F24',
          muted: '#232830',
          border: '#2D333B'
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
        'score-tick': {
          '0%': { backgroundColor: 'rgba(0, 146, 112, 0.16)' },
          '100%': { backgroundColor: 'transparent' }
        },
        'toast-in': {
          '0%': { opacity: '0', transform: 'translateY(-6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' }
        }
      },
      animation: {
        'row-in': 'row-in 0.22s ease-out',
        'score-tick': 'score-tick 0.9s ease-out',
        'toast-in': 'toast-in 0.18s ease-out',
        shimmer: 'shimmer 1.6s linear infinite'
      }
    }
  },
  plugins: []
};
