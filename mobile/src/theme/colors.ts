export const colors = {
  bg: "#0b0b2b",
  surface: "#14143b",
  surfaceAlt: "#1d1a4f",
  border: "rgba(255, 255, 255, 0.14)",
  text: "#f8fafc",
  textMuted: "#94a3b8",
  primary: "#ec4899",
  primaryMuted: "rgba(236, 72, 153, 0.18)",
  accent: "#7c3aed",
  danger: "#f43f5e",
  success: "#10b981",
  warning: "#f59e0b",
} as const;

export type ColorToken = keyof typeof colors;

