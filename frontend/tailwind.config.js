/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // --- Core six (audit v6 design plan) ---
        cream: "#FBF9F5",
        forest: "#0C3B2E",
        // GhorerBazar dark-green nav / hero panels.
        // v7.28 (Maruf, 7 Dec): SEA GREEN, not the near-black #041F1E —
        // the navbar/footer must read green at a glance (muted, not
        // loud). #2A7D4F is a touch darker than medium sea green
        // #2E8B57 so white nav text keeps AA contrast (5.1:1); same
        // sea-green hue (~147°). Keep in sync with --fm-navgreen.
        navgreen: "#2A7D4F",
        // THE one action accent (GhorerBazar orange): prices, primary
        // buttons, View All links, active states, focus rings.
        ghorange: "#F48721",
        // Dark body text (GhorerBazar headings).
        ink: "#222831",
        // Warm off-white text used on dark surfaces.
        paper: "#EDEBE3",
        // --- Kept extras (each covers something the core six do not) ---
        // Success green — ONLY for success / done states (checkmarks,
        // steppers, success icons). Never an action or link colour.
        leaf: "#1E7A4C",
        // Light success tint (secondary buttons, badges, stat tiles).
        mint: "#E8F6EC",
        // Warm warning tint (pending / attention banners, stat tiles).
        sand: "#FDF3D7",
        // In-progress amber (status badges, nav badge, marigold button).
        marigold: "#F2A33C",
        muted: "#6C7B70",
        line: "#E7E0CC",
        // Dark-mode palette: deep green-charcoal surfaces, cream text.
        night: "#0B1F17",
        nightcard: "#12291F",
        nightline: "#1E3D2F",
        nightmuted: "#9DB3A6",
        // Retired in v6 (audit token sprawl): navy (use forest),
        // surface (use cream), savegreen (unused), ink2 (folded into
        // ink, now #222831 per the brief). Do not re-add them.
      },
      fontFamily: {
        display: ["Sora", "\"Hind Siliguri\"", "Inter", "sans-serif"],
        sans: ["\"Hind Siliguri\"", "Inter", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 3px rgba(12,59,46,0.06), 0 8px 24px rgba(12,59,46,0.06)",
        lift: "0 12px 32px rgba(12,59,46,0.14)",
      },
    },
  },
  plugins: [],
};
