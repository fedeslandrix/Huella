/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        cream: {
          50: '#FDFBF8',
          100: '#FAF6F0',
          200: '#F3ECE2',
          300: '#E8DDD0',
        },
        cocoa: {
          50: '#F8F4F0',
          100: '#EFE6DC',
          200: '#DFCBB8',
          300: '#C8A98E',
          400: '#AE8665',
          500: '#8F6444',
          600: '#6F4E37',
          700: '#563B29',
          800: '#3D291D',
          900: '#2A1B12',
          950: '#1B100A',
        },
      },
      boxShadow: {
        warm: '0 2px 12px -2px rgba(42, 27, 18, 0.06), 0 1px 3px rgba(42, 27, 18, 0.04)',
        'warm-lg':
          '0 14px 32px -8px rgba(42, 27, 18, 0.12), 0 4px 10px -2px rgba(42, 27, 18, 0.05)',
      },
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'sans-serif',
        ],
        serif: ['Georgia', '"Times New Roman"', 'serif'],
      },
    },
  },
  plugins: [],
};
