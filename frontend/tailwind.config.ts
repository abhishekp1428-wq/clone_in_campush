import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Every whole-number opacity step (0–100), so modifiers like `bg-primary/12` work.
      opacity: Object.fromEntries(
        Array.from({ length: 101 }, (_, i) => [i, `${i / 100}`]),
      ),
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 4px)",
        sm: "calc(var(--radius) - 8px)",
      },
      colors: {
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        gold: "hsl(var(--gold))",
        plum: "hsl(var(--plum))",
        // The aubergine of the board, for words on bright paper.
        ink: "hsl(var(--ink))",
        // The blush sheet, and marigold under its own name.
        paper: "hsl(var(--paper))",
        marigold: "hsl(var(--gold))",
        success: "hsl(var(--success))",
      },
      // Anek Latin has a smaller eye than most UI faces, so the named sizes sit
      // a step above Tailwind's defaults.
      fontSize: {
        xs: ["0.8125rem", { lineHeight: "1.15rem" }],
        sm: ["0.9375rem", { lineHeight: "1.3rem" }],
        base: ["1.0625rem", { lineHeight: "1.5rem" }],
        lg: ["1.2rem", { lineHeight: "1.65rem" }],
        xl: ["1.35rem", { lineHeight: "1.8rem" }],
        "2xl": ["1.6rem", { lineHeight: "2rem" }],
        "3xl": ["2rem", { lineHeight: "2.35rem" }],
      },
      fontFamily: {
        heading: ["var(--font-heading)"],
        body: ["var(--font-body)"],
        display: ["var(--font-display)"],
        mono: ["var(--font-mono)"],
      },
    },
  },
  plugins: [animate],
} satisfies Config;
