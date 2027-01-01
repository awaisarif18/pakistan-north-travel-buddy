import { Azeret_Mono, Noto_Nastaliq_Urdu, Shrikhand } from "next/font/google";

// The letters on the trucks (both SIL Open Font License). Shrikhand comes from hand-painted signs of South Asia; the Urdu
// font has its own range of letters, so a browser fetches it only when someone's name needs it.
const latin = Shrikhand({ weight: "400", subsets: ["latin"], variable: "--font-painter", display: "swap" });
const urdu = Noto_Nastaliq_Urdu({ weight: "700", subsets: ["arabic"], variable: "--font-painter-urdu", display: "swap", preload: false });
// The code lines at the foot of a passport, which machines read. Fetched only where there are some.
const code = Azeret_Mono({ weight: ["500", "700"], subsets: ["latin"], variable: "--font-code", display: "swap", preload: false });
export const painter = `${latin.variable} ${urdu.variable} ${code.variable}`;
