/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#0A0E14',
          900: '#0D1220',
          800: '#10151F',
          700: '#161C29',
          600: '#212836',
          500: '#2C3444',
        },
        signal: {
          amber: '#FFB454',
          teal: '#5EEAD4',
          sky: '#7DD3FC',
          green: '#4ADE80',
          red: '#FF6B6B',
          violet: '#B9A6FF',
        },
        ash: {
          100: '#E6E9EF',
          300: '#C3C9D6',
          500: '#8891A3',
          700: '#5B6272',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        panel: '0 1px 0 0 rgba(255,255,255,0.03) inset, 0 8px 24px -12px rgba(0,0,0,0.6)',
      },
    },
  },
  plugins: [],
};
