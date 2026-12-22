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
          accentDark: '#5B9BFF',
          canvas: '#F5F7FA',
          darkCanvas: '#0C1220',
          darkSurface: '#131C2E',
          darkElevated: '#1A253B',
          darkBorder: '#233048'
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
          '0%': { backgroundColor: 'rgba(0, 82, 204, 0.14)' },
          '100%': { backgroundColor: 'transparent' }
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
        'toast-in': 'toast-in 0.2s ease-out',
        shimmer: 'shimmer 1.6s linear infinite'
      }
    }
  },
  plugins: []
};
