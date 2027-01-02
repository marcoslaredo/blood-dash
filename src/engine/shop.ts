export type CoinCurrency = "free" | "silver" | "gold";

export interface SkinDef {
  id: number;
  key: string;
  currency: CoinCurrency;
  price: number;
  body: string | null;
  glow: string | null;
  eye: string | null;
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

export const SKINS: readonly SkinDef[] = [
  { id: 0, key: "classic", currency: "free", price: 0, body: null, glow: null, eye: null },
  { id: 1, key: "frost", currency: "silver", price: 15, body: "#38bdf8", glow: "#7dd3fc", eye: "#0c4a6e" },
  { id: 2, key: "ember", currency: "silver", price: 30, body: "#fb923c", glow: "#fdba74", eye: "#431407" },
  { id: 3, key: "venom", currency: "silver", price: 50, body: "#4ade80", glow: "#86efac", eye: "#052e16" },
  { id: 4, key: "amethyst", currency: "gold", price: 8, body: "#c084fc", glow: "#e879f9", eye: "#3b0764" },
  { id: 5, key: "solar", currency: "gold", price: 18, body: "#facc15", glow: "#fef08a", eye: "#422006" },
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
