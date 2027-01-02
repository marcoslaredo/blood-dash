export type CoinCurrency = "free" | "silver" | "gold";
export type SpriteSheetId = "animals" | "nature" | "rpg" | "vikings";
export type SkinCategory = "basic" | SpriteSheetId;

export interface SkinSpriteRef {
  sheet: SpriteSheetId;
  /** Relative URL served from public/skins/<sheet>.jpeg */
  path: `./public/skins/${SpriteSheetId}.jpeg`;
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
        path: `./public/skins/${sheet}.jpeg`,
        row: Math.floor(i / 5),
        col: i % 5,
        gridSize: 5,
      },
    });
  }
  return out;
}

const ANIMAL_COLORS = [
  "#f59e0b", "#fb923c", "#94a3b8", "#a16207", "#f97316",
  "#38bdf8", "#eab308", "#d97706", "#64748b", "#f43f5e",
  "#84cc16", "#22c55e", "#0ea5e9", "#c084fc", "#facc15",
  "#fb7185", "#14b8a6", "#a855f7", "#e11d48", "#06b6d4",
  "#f59e0b", "#6366f1", "#10b981", "#ec4899", "#fbbf24",
] as const;

const NATURE_COLORS = [
  "#22c55e", "#10b981", "#84cc16", "#16a34a", "#4ade80",
  "#38bdf8", "#06b6d4", "#0ea5e9", "#2dd4bf", "#14b8a6",
  "#facc15", "#f59e0b", "#fb923c", "#f97316", "#eab308",
  "#f472b6", "#ec4899", "#e879f9", "#a855f7", "#c084fc",
  "#34d399", "#60a5fa", "#fb7185", "#a3e635", "#fde047",
] as const;

const VIKING_COLORS = [
  "#ef4444", "#dc2626", "#38bdf8", "#64748b", "#f59e0b",
  "#b91c1c", "#0284c7", "#475569", "#d97706", "#f97316",
  "#e11d48", "#2563eb", "#94a3b8", "#ca8a04", "#0ea5e9",
  "#f43f5e", "#1d4ed8", "#cbd5e1", "#eab308", "#14b8a6",
  "#fbbf24", "#7c3aed", "#06b6d4", "#f87171", "#facc15",
] as const;

const RPG_COLORS = [
  "#8b5cf6", "#6366f1", "#3b82f6", "#ef4444", "#10b981",
  "#a855f7", "#ec4899", "#0ea5e9", "#f97316", "#22c55e",
  "#c084fc", "#f43f5e", "#06b6d4", "#f59e0b", "#14b8a6",
  "#7c3aed", "#e11d48", "#2563eb", "#eab308", "#4ade80",
  "#d946ef", "#38bdf8", "#fb7185", "#facc15", "#a78bfa",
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
