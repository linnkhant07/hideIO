// Renderer-only dressing for the mall (owner: Dev 2). Pure data + tiny helpers, no sim imports.
// The renderer derives ShopDress entries from zone names (see SIGNS / archetypeFor) when `shops` has no entry for a zone,
// so geometry ids can change without breaking the look.
import type { LevelDressing, ShopArchetype, SignDef } from "./types";

/** Texture slot ids -> files in public/assets/mats (ambientCG, CC0). */
export const MAT_FILES = {
  marble: "Marble012", terrazzo: "Terrazzo013", wall: "PaintedPlaster017", carpet: "Carpet016",
  wood: "WoodFloor051", ceiling: "OfficeCeiling001", metal: "Metal032", concrete: "Concrete034",
} as const;
/** Physical size in metres of one texture tile (repeat = 1 / size). */
export const MAT_TILE: Record<keyof typeof MAT_FILES, number> = { marble: 3.6, terrazzo: 4.0, wall: 2.0, carpet: 1.6, wood: 1.6, ceiling: 1.2, metal: 1.2, concrete: 2.0 };

export const ARCHETYPE_KEYWORDS: [RegExp, ShopArchetype][] = [
  [/beauty|cosmetic/i, "beauty"], [/cafe|bakery|dessert|coffee/i, "cafe"], [/bbq|hot pot|noodle|restaurant|kitchen|food/i, "restaurant"],
  [/electronic|tech|phone|mobile|games?$/i, "electronics"], [/book|stationery/i, "books"], [/toy|hobby/i, "toys"],
  [/sport|outdoor|gym|spa/i, "sports"], [/jewel|watch/i, "jewellery"], [/arcade|karaoke|billiard|bowling|escape/i, "arcade"],
  [/cinema|projection/i, "cinemaLobby"], [/kids/i, "kids"], [/bank|pharmacy|photo|pet|gift|detention|lounge/i, "service"],
  [/fashion|wear|shoes|department|store/i, "fashion"], [/market|grocery|convenience/i, "supermarket"],
];
export const archetypeFor = (name: string): ShopArchetype => ARCHETYPE_KEYWORDS.find(([re]) => re.test(name))?.[1] ?? "generic";

/** Floor finish + wall accent colour per archetype (restrained palette; signage is the colour source). */
export const ARCHETYPE_LOOK: Record<ShopArchetype, { floor: "wood" | "carpet" | "terrazzo" | "marble"; accent: number; tint: number }> = {
  fashion: { floor: "wood", accent: 0xd9c7b0, tint: 0xfff4e6 }, beauty: { floor: "terrazzo", accent: 0xf0c9c9, tint: 0xfff0f0 },
  electronics: { floor: "carpet", accent: 0x3a4658, tint: 0xeef3ff }, cafe: { floor: "wood", accent: 0xb98b62, tint: 0xffecd6 },
  restaurant: { floor: "wood", accent: 0x8c5a3c, tint: 0xffe8d0 }, supermarket: { floor: "terrazzo", accent: 0xe9efe3, tint: 0xf4fff4 },
  books: { floor: "carpet", accent: 0x6d5b4a, tint: 0xfff0dc }, toys: { floor: "carpet", accent: 0xf2c94c, tint: 0xfff8e0 },
  sports: { floor: "terrazzo", accent: 0x4c6fa5, tint: 0xf0f5ff }, jewellery: { floor: "marble", accent: 0x20262e, tint: 0xfff6e8 },
  arcade: { floor: "carpet", accent: 0x2b2147, tint: 0xe9e0ff }, cinemaLobby: { floor: "carpet", accent: 0x4a1f2b, tint: 0xffe6e6 },
  gym: { floor: "terrazzo", accent: 0x384450, tint: 0xf0f4f8 }, kids: { floor: "carpet", accent: 0x7cc4a4, tint: 0xf4fff8 },
  service: { floor: "terrazzo", accent: 0xcfd6dc, tint: 0xf4f6f8 }, generic: { floor: "terrazzo", accent: 0xdcd6cc, tint: 0xfff8f0 },
};

type SignSpec = Pick<SignDef, "text" | "lang" | "style" | "colour">;
const S = (text: string, lang: "ko" | "en", style: SignDef["style"], colour: number): SignSpec => ({ text, lang, style, colour });
/** Sign text by zone name (Korean/English mall signage). Unknown names fall back to the zone name. */
export const SIGNS: Record<string, SignSpec> = {
  "K-Beauty": S("K-뷰티", "ko", "neon", 0xff5fa2), "Cafe & Bakery": S("카페 & 베이커리", "ko", "backlit", 0xffb55a), "Department Store": S("백화점", "ko", "backlit", 0xe8d08a),
  Electronics: S("전자랜드", "ko", "neon", 0x4fb8ff), Bank: S("은행 BANK", "ko", "painted", 0x5a8fd6), Pharmacy: S("약국", "ko", "neon", 0x3ddc84),
  "Photo Studio": S("포토스튜디오", "ko", "backlit", 0xc89bff), "Tech Flagship": S("TECH 플래그십", "ko", "neon", 0x59e0ff), "Detention Room": S("DETENTION", "en", "painted", 0xff6a4d),
  Shoes: S("슈즈", "ko", "backlit", 0xff8a4d), "Catcher Lounge": S("CATCHER LOUNGE", "en", "painted", 0xff4d5e), Convenience: S("편의점 24", "ko", "neon", 0x62e08a),
  Books: S("서점", "ko", "backlit", 0xe0b878), Stationery: S("문구 STATIONERY", "ko", "backlit", 0xffd24d), "Kids Stage": S("키즈 스테이지", "ko", "neon", 0x6fe7c8), Toys: S("장난감 TOYS", "ko", "neon", 0xffd24d),
  Sports: S("스포츠", "ko", "backlit", 0x5aa0ff), Outdoor: S("아웃도어", "ko", "backlit", 0x7bd66f), Fashion: S("패션 FASHION", "ko", "backlit", 0xf0e0c8),
  Jewellery: S("쥬얼리", "ko", "neon", 0xffd98a), Watches: S("워치 WATCH", "en", "neon", 0xe8e8f0), Menswear: S("맨즈웨어", "ko", "backlit", 0xb8c4d6),
  Womenswear: S("우먼즈", "ko", "backlit", 0xffb3c8), Hobby: S("하비", "ko", "backlit", 0xffa65a), Games: S("게임 GAMES", "en", "neon", 0xa06bff), Gifts: S("기프트", "ko", "backlit", 0xff8fb8),
  Arcade: S("오락실 ARCADE", "ko", "neon", 0xff4fa8), "Projection Room": S("PROJECTION", "en", "painted", 0xff6a6a), "Cinema Lobby": S("CINEMA 시네마", "ko", "neon", 0xff5a5a), Bowling: S("볼링", "ko", "neon", 0x4fe0ff),
  Karaoke: S("노래방", "ko", "neon", 0xff4fd8), Billiards: S("당구장", "ko", "neon", 0x62e08a), "Escape Rooms": S("방탈출", "ko", "neon", 0xa6ff3d),
  Gym: S("헬스 GYM", "ko", "backlit", 0x59a0ff), Spa: S("스파 SPA", "ko", "backlit", 0x9fe0d8), "Pet Shop": S("펫샵", "ko", "backlit", 0xffc27a),
  "Korean BBQ": S("고깃집 BBQ", "ko", "neon", 0xff6a3d), "Hot Pot": S("훠궈", "ko", "neon", 0xff3b30), Noodles: S("국수 누들", "ko", "neon", 0xffb12e), Dessert: S("디저트", "ko", "neon", 0xff9ec7),
};

export const mallDressing: LevelDressing = { shops: [], lights: [], materialsByZone: {}, hdri: "colorful_studio_512.hdr" };
