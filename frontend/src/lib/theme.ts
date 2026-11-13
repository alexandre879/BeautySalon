import type { CSSProperties } from "react";

import type { Brand } from "./types";

function luminance(hex: string): number {
  const v = hex.replace("#", "");
  const rgb = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

/** Black or white text, whichever reads better on `hex`. */
export function readableOn(hex: string): string {
  try {
    return luminance(hex) > 0.42 ? "#16130f" : "#ffffff";
  } catch {
    return "#ffffff";
  }
}

export function isDark(hex: string): boolean {
  try {
    return luminance(hex) < 0.2;
  } catch {
    return false;
  }
}

export function brandStyle(brand: Brand): CSSProperties {
  const c = brand.colors;
  return {
    "--brand-primary": c.primary,
    "--brand-accent": c.accent,
    "--brand-bg": c.background,
    "--brand-surface": c.surface,
    "--brand-text": c.text,
    "--brand-on-primary": readableOn(c.primary),
    "--brand-radius": brand.rounded ? "14px" : "0px",
  } as CSSProperties;
}
