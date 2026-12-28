/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // The Electron theme controls the native color scheme in every view.
        ink: 'light-dark(#20252d, #e9edf4)',
        surface: 'light-dark(#ffffff, #272c35)',
        panel: 'light-dark(#f8f9fa, #1f232a)',
        home: 'light-dark(#f7f8fa, #191c22)',
        strip: 'light-dark(#edf0f4, #191c22)',
        workspace: 'light-dark(#e9eaec, #101216)',
        edge: 'light-dark(#0000001a, #ffffff1f)',
        hover: 'light-dark(#0000000e, #ffffff13)',
        veil: 'light-dark(#ffffff8c, #101216a6)',
        active: 'light-dark(#eff6ff, #233f60)',
        action: 'light-dark(#1d4ed8, #8bc1ff)',
        marker: 'light-dark(#2563eb, #79b1ff)',
        warning: 'light-dark(#b45309, #ffbd62)',
        danger: 'light-dark(#dc2626, #ff9292)',
        gray: {
          50: 'light-dark(#fafafa, #1c2028)',
          100: 'light-dark(#f5f5f5, #343b47)',
          200: 'light-dark(#e5e5e5, #454e5b)',
          400: 'light-dark(#a3a3a3, #9098a6)',
          500: 'light-dark(#737373, #acb5c5)',
          600: 'light-dark(#525252, #c4ccd9)',
          700: 'light-dark(#404040, #d9dfe8)',
          800: 'light-dark(#262626, #394252)',
          900: 'light-dark(#171717, #f1f4fa)',
        },
        highlight: {
          yellow: '#fef08a',
          green: '#86efac',
          blue: '#93c5fd',
          pink: '#f9a8d4',
          orange: '#fdba74',
        }
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          'SF Pro Text',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif'
        ],
      },
      boxShadow: {
        'soft': '0 2px 8px rgba(0, 0, 0, 0.04), 0 1px 2px rgba(0, 0, 0, 0.06)',
        'soft-lg': '0 4px 16px rgba(0, 0, 0, 0.06), 0 2px 4px rgba(0, 0, 0, 0.08)',
        'toolbar': '0 1px 3px rgba(0, 0, 0, 0.05)',
      },
      animation: {
        'slide-in': 'slideIn 0.2s ease-out',
        'slide-out': 'slideOut 0.2s ease-in',
        'fade-in': 'fadeIn 0.15s ease-out',
        'fade-out': 'fadeOut 0.15s ease-in',
      },
      keyframes: {
        slideIn: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(0)' },
        },
        slideOut: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-100%)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        fadeOut: {
          '0%': { opacity: '1' },
          '100%': { opacity: '0' },
        },
      },
    },
  },
  plugins: [],
}
