import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
    "./src/features/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#eef4ff",
          100: "#d9e6ff",
          200: "#b4ccff",
          300: "#85a8ff",
          400: "#5a82ff",
          500: "#3a5dff",
          600: "#2b44e6",
          700: "#2334b3",
          800: "#1d2a8a",
          900: "#17216b",
        },
        nydrax: {
          purple: "#4A148C",
          pink: "#D81B60",
          orange: "#FF7043",
          canvas: "#F7F8FC",
          ink: "#212121",
          success: "#4CAF50",
          warning: "#FFC107",
          info: "#2196F3",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
