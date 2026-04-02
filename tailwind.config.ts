import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        game: {
          bg: "#0f0f23",
          surface: "#1a1a2e",
          accent: "#e94560",
          "accent-purple": "#7b2ff7",
          text: "#eeeeee",
          muted: "#888888",
          success: "#00c853",
          warning: "#ffd600",
        },
      },
      animation: {
        "pulse-glow": "pulse-glow 2s ease-in-out infinite",
        "fade-in": "fade-in 0.3s ease-out forwards",
        "slide-up": "slide-up 0.4s ease-out forwards",
        "bounce-in":
          "bounce-in 0.5s cubic-bezier(0.68, -0.55, 0.265, 1.55) forwards",
      },
      keyframes: {
        "pulse-glow": {
          "0%, 100%": {
            boxShadow:
              "0 0 0 0 rgba(233, 69, 96, 0.4), 0 0 10px rgba(233, 69, 96, 0.2)",
          },
          "50%": {
            boxShadow:
              "0 0 0 8px rgba(233, 69, 96, 0), 0 0 30px rgba(233, 69, 96, 0.4)",
          },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(20px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "bounce-in": {
          from: { opacity: "0", transform: "scale(0.3)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
      },
      borderRadius: {
        game: "12px",
      },
    },
  },
  plugins: [],
};

export default config;
