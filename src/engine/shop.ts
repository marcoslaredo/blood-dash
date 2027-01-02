export type CoinCurrency = "free" | "silver" | "gold";
export type SpriteSheetId = "animals" | "nature" | "rpg" | "vikings";

export interface SkinSpriteRef {
  sheet: SpriteSheetId;
  /** Path under public/skins/<sheet>.jpeg */
  path: `public/skins/${SpriteSheetId}.jpeg`;
  col: number;
  row: number;
}

export interface SkinDef {
  id: number;
  key: string;
  label: string;
  currency: CoinCurrency;
  price: number;
  /** Dominant hex color used by both cube avatar and movement rune trail (null = biome default). */
  primary: string | null;
  body: string | null;
  glow: string | null;
  eye: string | null;
  /** Optional future sprite-sheet reference (Animals/Nature: 30-60S, Vikings/RPG: 60-100S). */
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

export const SKINS: readonly SkinDef[] = [
  // Original 6 skins (IDs 0..5 preserved for existing saves)
  { id: 0, key: "classic", label: "Classic", currency: "free", price: 0, primary: null, body: null, glow: null, eye: null },
  { id: 1, key: "frost", label: "Frostbite", currency: "silver", price: 15, primary: "#38bdf8", body: "#38bdf8", glow: "#7dd3fc", eye: "#0c4a6e" },
  { id: 2, key: "ember", label: "Ember", currency: "silver", price: 20, primary: "#fb923c", body: "#fb923c", glow: "#fdba74", eye: "#431407" },
  { id: 3, key: "venom", label: "Venom", currency: "silver", price: 25, primary: "#4ade80", body: "#4ade80", glow: "#86efac", eye: "#052e16" },
  { id: 4, key: "amethyst", label: "Amethyst", currency: "gold", price: 5, primary: "#c084fc", body: "#c084fc", glow: "#e879f9", eye: "#3b0764" },
  { id: 5, key: "solar", label: "Solar Crown", currency: "gold", price: 7, primary: "#facc15", body: "#facc15", glow: "#fef08a", eye: "#422006" },
  // 19 additional basic skins (15-35 Silver or 3-7 Gold; 1 Gold = 5 Silver)
  { id: 6, key: "crimson", label: "Crimson", currency: "silver", price: 15, primary: "#f43f5e", body: "#f43f5e", glow: "#fda4af", eye: "#4c0519" },
  { id: 7, key: "cobalt", label: "Cobalt", currency: "silver", price: 15, primary: "#3b82f6", body: "#3b82f6", glow: "#93c5fd", eye: "#172554" },
  { id: 8, key: "mint", label: "Mint", currency: "silver", price: 15, primary: "#2dd4bf", body: "#2dd4bf", glow: "#99f6e4", eye: "#134e4a" },
  { id: 9, key: "coral", label: "Coral", currency: "silver", price: 15, primary: "#fb7185", body: "#fb7185", glow: "#fecdd3", eye: "#4c0519" },
  { id: 10, key: "lime", label: "Lime", currency: "silver", price: 20, primary: "#a3e635", body: "#a3e635", glow: "#d9f99d", eye: "#1a2e05" },
  { id: 11, key: "indigo", label: "Indigo", currency: "silver", price: 20, primary: "#6366f1", body: "#6366f1", glow: "#a5b4fc", eye: "#1e1b4b" },
  { id: 12, key: "amber", label: "Amber", currency: "silver", price: 20, primary: "#f59e0b", body: "#f59e0b", glow: "#fcd34d", eye: "#451a03" },
  { id: 13, key: "orchid", label: "Orchid", currency: "silver", price: 25, primary: "#e879f9", body: "#e879f9", glow: "#f5d0fe", eye: "#4a044e" },
  { id: 14, key: "aqua", label: "Aqua", currency: "silver", price: 25, primary: "#06b6d4", body: "#06b6d4", glow: "#67e8f9", eye: "#083344" },
  { id: 15, key: "ruby", label: "Ruby", currency: "silver", price: 25, primary: "#dc2626", body: "#dc2626", glow: "#f87171", eye: "#450a0a" },
  { id: 16, key: "jade", label: "Jade", currency: "silver", price: 30, primary: "#10b981", body: "#10b981", glow: "#6ee7b7", eye: "#022c22" },
  { id: 17, key: "magenta", label: "Magenta", currency: "silver", price: 30, primary: "#ec4899", body: "#ec4899", glow: "#f9a8d4", eye: "#500724" },
  { id: 18, key: "obsidian", label: "Obsidian", currency: "silver", price: 30, primary: "#475569", body: "#334155", glow: "#94a3b8", eye: "#f8fafc" },
  { id: 19, key: "pearl", label: "Pearl", currency: "silver", price: 35, primary: "#e2e8f0", body: "#f1f5f9", glow: "#ffffff", eye: "#0f172a" },
  { id: 20, key: "tangerine", label: "Tangerine", currency: "gold", price: 3, primary: "#f97316", body: "#f97316", glow: "#fdba74", eye: "#431407" },
  { id: 21, key: "sapphire", label: "Sapphire", currency: "gold", price: 4, primary: "#2563eb", body: "#2563eb", glow: "#60a5fa", eye: "#eff6ff" },
  { id: 22, key: "rose", label: "Rose", currency: "gold", price: 5, primary: "#e11d48", body: "#e11d48", glow: "#fb7185", eye: "#fff1f2" },
  { id: 23, key: "aurora", label: "Aurora", currency: "gold", price: 6, primary: "#14b8a6", body: "#14b8a6", glow: "#5eead4", eye: "#042f2e" },
  { id: 24, key: "celestial", label: "Celestial", currency: "gold", price: 7, primary: "#8b5cf6", body: "#8b5cf6", glow: "#c4b5fd", eye: "#faf5ff" },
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
