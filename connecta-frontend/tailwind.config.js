/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        connecta: {
          purple: {
            50: '#F5F3FF',
            100: '#EDE9FE',
            500: '#8B5CF6',
            600: '#7C3AED',
            700: '#6D28D9',
            900: '#4C1D95',
          },
          pink: {
            50: '#FDF2F8',
            100: '#FCE7F3',
            500: '#EC4899',
            600: '#DB2777',
            700: '#BE185D',
          },
          rose: {
            500: '#F43F5E',
            600: '#E11D48',
          },
        },
      },
      backgroundImage: {
        'gradient-connecta': 'linear-gradient(135deg, #7C3AED 0%, #EC4899 100%)',
        'gradient-connecta-hover': 'linear-gradient(135deg, #6D28D9 0%, #DB2777 100%)',
      },
      boxShadow: {
        'connecta-sm': '0 2px 8px -1px rgba(124, 58, 237, 0.08), 0 1px 4px -1px rgba(236, 72, 153, 0.06)',
        'connecta-md': '0 8px 24px -4px rgba(124, 58, 237, 0.12), 0 4px 12px -2px rgba(236, 72, 153, 0.08)',
      },
    },
  },
  plugins: [],
};
