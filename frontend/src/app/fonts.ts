import {
  Cormorant_Garamond,
  Inter,
  Jost,
  Manrope,
  Montserrat,
  Noto_Sans_Georgian,
  Noto_Serif_Georgian,
  Playfair_Display,
  Prata,
} from "next/font/google";

// Latin + Cyrillic families. Georgian glyphs fall back to the Noto Georgian
// families listed after them in each stack (see globals.css presets).
export const cormorant = Cormorant_Garamond({
  subsets: ["latin", "latin-ext", "cyrillic"],
  weight: ["300", "400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--f-cormorant",
  display: "swap",
  preload: false,
});
export const manrope = Manrope({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--f-manrope", display: "swap" });
export const jost = Jost({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--f-jost", display: "swap", preload: false });
export const playfair = Playfair_Display({
  subsets: ["latin", "latin-ext", "cyrillic"],
  style: ["normal", "italic"],
  variable: "--f-playfair",
  display: "swap",
  preload: false,
});
export const inter = Inter({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--f-inter", display: "swap", preload: false });
export const prata = Prata({ subsets: ["latin", "cyrillic"], weight: "400", variable: "--f-prata", display: "swap", preload: false });
export const montserrat = Montserrat({
  subsets: ["latin", "latin-ext", "cyrillic"],
  variable: "--f-montserrat",
  display: "swap",
  preload: false,
});
export const notoSansKa = Noto_Sans_Georgian({ subsets: ["georgian"], variable: "--f-noto-sans-ka", display: "swap" });
export const notoSerifKa = Noto_Serif_Georgian({
  subsets: ["georgian"],
  variable: "--f-noto-serif-ka",
  display: "swap",
  preload: false,
});

export const fontVariables = [
  cormorant, manrope, jost, playfair, inter, prata, montserrat, notoSansKa, notoSerifKa,
].map((f) => f.variable).join(" ");
