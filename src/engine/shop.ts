export type CoinCurrency = "free" | "silver" | "gold";
export type SpriteSheetId = "animals" | "nature" | "rpg" | "vikings";
export type SkinCategory = "basic" | SpriteSheetId;

export interface SkinSpriteRef {
  sheet: SpriteSheetId;
  /** Relative URL to centered 128x128 transparent PNG under public/skins/<sheet>/<1..25>.png */
  path: `./public/skins/${SpriteSheetId}/${number}.png`;
  row: number;
  col: number;
  gridSize: 5;
}

export interface SkinDef {
  id: number;
  key: string;
  label: string;
  category: SkinCategory;
  currency: CoinCurrency;
  price: number;
  /** Dominant hex color used by both cube avatar fallback and movement rune trail (null = biome default). */
  primary: string | null;
  body: string | null;
  glow: string | null;
  eye: string | null;
  sprite?: SkinSpriteRef;
}

export interface WalletState {
  silver: number;
  gold: number;
  ownedSkins: number[];
  equippedSkin: number;
}

export interface ShopActionResult {
  ok: boolean;
  reason?: "not_found" | "already_owned" | "insufficient_funds" | "not_owned";
  wallet: WalletState;
}

/** Standard conversion rate: 1 Gold = 5 Silver. */
export const GOLD_TO_SILVER = 5;

/** Pricing bands (in Silver; divide by GOLD_TO_SILVER for Gold). */
export const SKIN_TIER_PRICING = {
  basic: { minSilver: 15, maxSilver: 35, minGold: 3, maxGold: 7 },
  animals: { minSilver: 30, maxSilver: 60, minGold: 6, maxGold: 12 },
  nature: { minSilver: 30, maxSilver: 60, minGold: 6, maxGold: 12 },
  vikings: { minSilver: 60, maxSilver: 100, minGold: 12, maxGold: 20 },
  rpg: { minSilver: 60, maxSilver: 100, minGold: 12, maxGold: 20 },
} as const;

const BASIC_SKINS: readonly SkinDef[] = [
  // Original 6 skins (IDs 0..5 preserved for existing saves)
  { id: 0, key: "classic", label: "Classic", category: "basic", currency: "free", price: 0, primary: null, body: null, glow: null, eye: null },
  { id: 1, key: "frost", label: "Frostbite", category: "basic", currency: "silver", price: 15, primary: "#38bdf8", body: "#38bdf8", glow: "#7dd3fc", eye: "#0c4a6e" },
  { id: 2, key: "ember", label: "Ember", category: "basic", currency: "silver", price: 20, primary: "#fb923c", body: "#fb923c", glow: "#fdba74", eye: "#431407" },
  { id: 3, key: "venom", label: "Venom", category: "basic", currency: "silver", price: 25, primary: "#4ade80", body: "#4ade80", glow: "#86efac", eye: "#052e16" },
  { id: 4, key: "amethyst", label: "Amethyst", category: "basic", currency: "gold", price: 5, primary: "#c084fc", body: "#c084fc", glow: "#e879f9", eye: "#3b0764" },
  { id: 5, key: "solar", label: "Solar Crown", category: "basic", currency: "gold", price: 7, primary: "#facc15", body: "#facc15", glow: "#fef08a", eye: "#422006" },
  // 19 additional basic skins (15-35 Silver or 3-7 Gold; 1 Gold = 5 Silver)
  { id: 6, key: "crimson", label: "Crimson", category: "basic", currency: "silver", price: 15, primary: "#f43f5e", body: "#f43f5e", glow: "#fda4af", eye: "#4c0519" },
  { id: 7, key: "cobalt", label: "Cobalt", category: "basic", currency: "silver", price: 15, primary: "#3b82f6", body: "#3b82f6", glow: "#93c5fd", eye: "#172554" },
  { id: 8, key: "mint", label: "Mint", category: "basic", currency: "silver", price: 15, primary: "#2dd4bf", body: "#2dd4bf", glow: "#99f6e4", eye: "#134e4a" },
  { id: 9, key: "coral", label: "Coral", category: "basic", currency: "silver", price: 15, primary: "#fb7185", body: "#fb7185", glow: "#fecdd3", eye: "#4c0519" },
  { id: 10, key: "lime", label: "Lime", category: "basic", currency: "silver", price: 20, primary: "#a3e635", body: "#a3e635", glow: "#d9f99d", eye: "#1a2e05" },
  { id: 11, key: "indigo", label: "Indigo", category: "basic", currency: "silver", price: 20, primary: "#6366f1", body: "#6366f1", glow: "#a5b4fc", eye: "#1e1b4b" },
  { id: 12, key: "amber", label: "Amber", category: "basic", currency: "silver", price: 20, primary: "#f59e0b", body: "#f59e0b", glow: "#fcd34d", eye: "#451a03" },
  { id: 13, key: "orchid", label: "Orchid", category: "basic", currency: "silver", price: 25, primary: "#e879f9", body: "#e879f9", glow: "#f5d0fe", eye: "#4a044e" },
  { id: 14, key: "aqua", label: "Aqua", category: "basic", currency: "silver", price: 25, primary: "#06b6d4", body: "#06b6d4", glow: "#67e8f9", eye: "#083344" },
  { id: 15, key: "ruby", label: "Ruby", category: "basic", currency: "silver", price: 25, primary: "#dc2626", body: "#dc2626", glow: "#f87171", eye: "#450a0a" },
  { id: 16, key: "jade", label: "Jade", category: "basic", currency: "silver", price: 30, primary: "#10b981", body: "#10b981", glow: "#6ee7b7", eye: "#022c22" },
  { id: 17, key: "magenta", label: "Magenta", category: "basic", currency: "silver", price: 30, primary: "#ec4899", body: "#ec4899", glow: "#f9a8d4", eye: "#500724" },
  { id: 18, key: "obsidian", label: "Obsidian", category: "basic", currency: "silver", price: 30, primary: "#475569", body: "#334155", glow: "#94a3b8", eye: "#f8fafc" },
  { id: 19, key: "pearl", label: "Pearl", category: "basic", currency: "silver", price: 35, primary: "#e2e8f0", body: "#f1f5f9", glow: "#ffffff", eye: "#0f172a" },
  { id: 20, key: "tangerine", label: "Tangerine", category: "basic", currency: "gold", price: 3, primary: "#f97316", body: "#f97316", glow: "#fdba74", eye: "#431407" },
  { id: 21, key: "sapphire", label: "Sapphire", category: "basic", currency: "gold", price: 4, primary: "#2563eb", body: "#2563eb", glow: "#60a5fa", eye: "#eff6ff" },
  { id: 22, key: "rose", label: "Rose", category: "basic", currency: "gold", price: 5, primary: "#e11d48", body: "#e11d48", glow: "#fb7185", eye: "#fff1f2" },
  { id: 23, key: "aurora", label: "Aurora", category: "basic", currency: "gold", price: 6, primary: "#14b8a6", body: "#14b8a6", glow: "#5eead4", eye: "#042f2e" },
  { id: 24, key: "celestial", label: "Celestial", category: "basic", currency: "gold", price: 7, primary: "#8b5cf6", body: "#8b5cf6", glow: "#c4b5fd", eye: "#faf5ff" },
];

const MID_SILVER_PRICES = [30, 30, 35, 35, 35, 40, 40, 40, 45, 45, 45, 50, 50, 50, 55, 55, 60, 60];
const MID_GOLD_PRICES = [6, 7, 8, 9, 10, 11, 12];
const HIGH_SILVER_PRICES = [60, 60, 65, 65, 70, 70, 75, 75, 80, 80, 85, 85, 90, 90, 95, 95, 100, 100];
const HIGH_GOLD_PRICES = [12, 13, 14, 15, 16, 18, 20];

function buildSpriteSheetSkins(
  startId: number,
  sheet: SpriteSheetId,
  prefix: string,
  colors: readonly string[],
  highTier: boolean
): SkinDef[] {
  const sPrices = highTier ? HIGH_SILVER_PRICES : MID_SILVER_PRICES;
  const gPrices = highTier ? HIGH_GOLD_PRICES : MID_GOLD_PRICES;
  const out: SkinDef[] = [];
  for (let i = 0; i < 25; i++) {
    const isGold = i >= 18;
    const primary = colors[i];
    out.push({
      id: startId + i,
      key: `${sheet}_${i + 1}`,
      label: `${prefix} #${i + 1}`,
      category: sheet,
      currency: isGold ? "gold" : "silver",
      price: isGold ? gPrices[i - 18] : sPrices[i],
      primary,
      body: primary,
      glow: primary,
      eye: "#0f172a",
      sprite: {
        sheet,
        path: `./public/skins/${sheet}/${i + 1}.png`,
        row: Math.floor(i / 5),
        col: i % 5,
        gridSize: 5,
      },
    });
  }
  return out;
}

const ANIMAL_COLORS = [
  "#e2503c", "#9cce48", "#b86f40", "#b86b40", "#ec535d",
  "#b84047", "#c67f45", "#4093b8", "#f38330", "#b87240",
  "#efb54f", "#b87040", "#ec832d", "#9aa4b8", "#80c645",
  "#b87a33", "#4084b8", "#7140b8", "#eba252", "#ee6a53",
  "#72b840", "#f2752d", "#8440b8", "#7240b8", "#40b868",
] as const;

const NATURE_COLORS = [
  "#df444a", "#e7a02c", "#89b840", "#ec536f", "#e95287",
  "#8a4cd9", "#4ad3c0", "#e65d42", "#88b840", "#e57130",
  "#6cb840", "#70b840", "#f45d55", "#e04ece", "#f8d957",
  "#8bb840", "#e07325", "#b8713c", "#4db840", "#e3a82d",
  "#f45f55", "#6fb840", "#40b888", "#52b0ea", "#dc9230",
] as const;

const VIKING_COLORS = [
  "#b86638", "#b83a34", "#daab4c", "#dcab47", "#7740b8",
  "#b86e40", "#3a6cb8", "#49d1be", "#b83c39", "#4dafdd",
  "#8db840", "#b8873e", "#b83b33", "#b88040", "#d4644a",
  "#406bb8", "#b88540", "#40b86b", "#d4a44a", "#b86740",
  "#7040b8", "#d5a74b", "#e2b44b", "#4087b8", "#4dddce",
] as const;

const RPG_COLORS = [
  "#e3b14f", "#7040b8", "#72b840", "#e1884f", "#4048b8",
  "#b84087", "#b86040", "#6b40b8", "#90b840", "#40b8a9",
  "#9fb840", "#dfb14e", "#6eb840", "#e5a846", "#cd443c",
  "#e89751", "#b87240", "#f1ac4a", "#e4507f", "#54d6f0",
  "#f37328", "#7340b8", "#b88c40", "#b82a33", "#e0534e",
] as const;

export const SKINS: readonly SkinDef[] = [
  ...BASIC_SKINS,
  ...buildSpriteSheetSkins(25, "animals", "Animal", ANIMAL_COLORS, false),
  ...buildSpriteSheetSkins(50, "nature", "Nature", NATURE_COLORS, false),
  ...buildSpriteSheetSkins(75, "vikings", "Viking", VIKING_COLORS, true),
  ...buildSpriteSheetSkins(100, "rpg", "RPG", RPG_COLORS, true),
];

export function getSkinById(skinId: number): SkinDef | undefined {
  return SKINS.find((s) => s.id === skinId);
}

export function normalizeWallet(raw: Partial<WalletState> | null | undefined): WalletState {
  const silver = Math.max(0, Math.floor(Number(raw?.silver) || 0));
  const gold = Math.max(0, Math.floor(Number(raw?.gold) || 0));
  const ownedSet = new Set<number>([0]);
  if (Array.isArray(raw?.ownedSkins)) {
    for (const id of raw.ownedSkins) {
      const n = Math.floor(Number(id));
      if (getSkinById(n)) ownedSet.add(n);
    }
  }
  const ownedSkins = Array.from(ownedSet).sort((a, b) => a - b);
  const reqEquip = Math.floor(Number(raw?.equippedSkin) || 0);
  const equippedSkin = ownedSet.has(reqEquip) ? reqEquip : 0;
  return { silver, gold, ownedSkins, equippedSkin };
}

export function purchaseSkin(wallet: WalletState, skinId: number): ShopActionResult {
  const w = normalizeWallet(wallet);
  const skin = getSkinById(skinId);
  if (!skin) return { ok: false, reason: "not_found", wallet: w };
  if (w.ownedSkins.includes(skin.id)) return { ok: false, reason: "already_owned", wallet: w };
  if (skin.currency === "silver" && w.silver < skin.price) {
    return { ok: false, reason: "insufficient_funds", wallet: w };
  }
  if (skin.currency === "gold" && w.gold < skin.price) {
    return { ok: false, reason: "insufficient_funds", wallet: w };
  }
  const next: WalletState = {
    silver: skin.currency === "silver" ? w.silver - skin.price : w.silver,
    gold: skin.currency === "gold" ? w.gold - skin.price : w.gold,
    ownedSkins: [...w.ownedSkins, skin.id].sort((a, b) => a - b),
    equippedSkin: skin.id,
  };
  return { ok: true, wallet: next };
}

export function equipSkin(wallet: WalletState, skinId: number): ShopActionResult {
  const w = normalizeWallet(wallet);
  const skin = getSkinById(skinId);
  if (!skin) return { ok: false, reason: "not_found", wallet: w };
  if (!w.ownedSkins.includes(skin.id)) return { ok: false, reason: "not_owned", wallet: w };
  return { ok: true, wallet: { ...w, equippedSkin: skin.id } };
}
