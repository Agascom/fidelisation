/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          dark: "#102A43",
          DEFAULT: "#1B4F72",
          light: "#E8F0FA",
        },
        success: "#16653F",
        warning: "#7C5A10",
        danger: "#DC2626",
      },
      fontFamily: {
        sans: ["system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
}
