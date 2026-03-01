/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        border: "#1E293B", // slate-800
        input: "#1E293B", // slate-800
        ring: "#64748B", // slate-500
        background: "#0F172A", // slate-900
        foreground: "#F8FAFC", // slate-50
        primary: {
          DEFAULT: "#F8FAFC", // slate-50
          foreground: "#0F172A", // slate-900
        },
        secondary: {
          DEFAULT: "#1E293B", // slate-800
          foreground: "#F8FAFC", // slate-50
        },
        destructive: {
          DEFAULT: "#EF4444", // red-500
          foreground: "#F8FAFC", // slate-50
        },
        muted: {
          DEFAULT: "#1E293B", // slate-800
          foreground: "#94A3B8", // slate-400
        },
        accent: {
          DEFAULT: "#1E293B", // slate-800
          foreground: "#F8FAFC", // slate-50
        },
      },
      borderRadius: {
        lg: "0.5rem",
        md: `calc(0.5rem - 2px)`,
        sm: "calc(0.5rem - 4px)",
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
    },
  },
  plugins: [],
}
