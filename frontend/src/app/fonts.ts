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
import localFont from "next/font/local";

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

// Georgian "Mtavruli" faces: the Noto Georgian fonts with every Mkhedruli letter
// drawn as its Mtavruli capital (all letters one height). Built with fontTools by
// remapping the cmap only (SIL OFL 1.1, see fonts/OFL.txt); text stays normal Georgian.
export const kaCapsSans = localFont({
  src: "./fonts/ka-caps-sans.woff2",
  weight: "100 900",
  variable: "--f-ka-caps-sans",
  display: "swap",
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+10A0-10FF, U+1C90-1CBF, U+2D00-2D2F" }],
});
export const kaCapsSerif = localFont({
  src: "./fonts/ka-caps-serif.woff2",
  weight: "100 900",
  variable: "--f-ka-caps-serif",
  display: "swap",
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+10A0-10FF, U+1C90-1CBF, U+2D00-2D2F" }],
});

export const fontVariables = [
  cormorant, manrope, jost, playfair, inter, prata, montserrat, notoSansKa, notoSerifKa, kaCapsSans, kaCapsSerif,
].map((f) => f.variable).join(" ");
