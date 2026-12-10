/*
 * The emote lists my general's popover shows (issue #94): what
 * views/layouts/game_my_player_popover's initialize and _updateEmoteCollections
 * built from the cosmetics, minus the Backbone collections. The shell
 * (shells/my_player_popover_shell.ts) passes in the inventory and shop as
 * callbacks, so this never imports a manager and is tested with plain data.
 */

/** one emote row, as the old emote item view's model carried it */
export interface EmoteEntry {
  id: any;
  /** art; a text-only emote has none */
  img?: string | null;
  title?: string | null;
  order?: number;
  canUse: boolean;
  canPurchase: boolean;
  saleId?: any;
  salePrice?: any;
  saleDiscountPercent?: any;
}

export interface EmoteCategory {
  id: any;
  /** the EmoteCategory key; the stylesheet upper-cases it */
  name: string;
}

export interface EmoteInventory {
  /** visible to me: owned or for sale, and for a faction emote my general's */
  canSee(emote: any): boolean;
  canUse(id: any): boolean;
  canPurchase(id: any): boolean;
  /** a faction emote every player has */
  canAlwaysUse(id: any): boolean;
  /** owned: owned emotes sort first */
  has(id: any): boolean;
  /** the active sale for a sku, as the shop's sale model's attributes, or null */
  sale(sku: any): { sale_id: any; sale_price: any; sale_discount_percent: any } | null;
}

export interface EmoteLists {
  categories: EmoteCategory[];
  emotesByCategory: Record<string, EmoteEntry[]>;
  textEmotes: EmoteEntry[];
}

function entry(emote: any, canUse: boolean, canPurchase: boolean): EmoteEntry {
  return {
    id: emote.id,
    img: emote.img,
    title: emote.title,
    order: emote.order,
    canUse,
    canPurchase,
  };
}

/**
 * @param emotes every emote cosmetic (CosmeticsFactory.cosmeticsForType(Emote))
 * @param categoryIds SDK.EmoteCategory: key -> id
 */
export function buildEmoteLists(
  emotes: any[],
  categoryIds: Record<string, any>,
  inventory: EmoteInventory,
): EmoteLists {
  const defaultId = categoryIds.Default;
  const factionId = categoryIds.Faction;

  const categories = Object.keys(categoryIds)
    .map((name) => ({ id: categoryIds[name], name }))
    // stable, as underscore's sortBy was
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const emotesByCategory: Record<string, EmoteEntry[]> = {};
  for (const category of categories) emotesByCategory[category.id] = [];

  // the default text-only emotes, always visible under the pages
  const textEmotes = emotes
    .filter((e) => e.enabled && e.category == defaultId && e.title != null && e.img == null)
    .map((e) => entry(e, true, false))
    .sort((a, b) => (a.order! < b.order! ? -1 : a.order! > b.order! ? 1 : 0));
  const textIds = new Set(textEmotes.map((e) => e.id));

  const add = (emote: any, categoryId: any, canUse: boolean, canPurchase: boolean) => {
    const row = entry(emote, canUse, canPurchase);
    if (canPurchase) {
      const sale = inventory.sale(emote.sku);
      if (sale != null) {
        row.saleId = sale.sale_id;
        row.salePrice = sale.sale_price;
        row.saleDiscountPercent = sale.sale_discount_percent;
      }
    }
    // an emote in a category SDK.EmoteCategory does not name still lands, as
    // the old per-category collections would have thrown instead
    (emotesByCategory[categoryId] ??= []).push(row);
  };

  for (const emote of emotes) {
    if (textIds.has(emote.id)) continue;
    const categoryId = emote.category;
    if (inventory.canSee(emote)) {
      add(emote, categoryId, inventory.canUse(emote.id), inventory.canPurchase(emote.id));
    }
    // special case: faction emotes that all users have by default
    if (categoryId === factionId && inventory.canAlwaysUse(emote.id)) {
      add(emote, defaultId, true, false);
    }
  }

  // owned first, then by order, then by id (the old collections' comparator)
  const owned = (e: EmoteEntry) => (inventory.has(e.id) ? 1 : 0);
  for (const id of Object.keys(emotesByCategory)) {
    emotesByCategory[id].sort(
      (a, b) => owned(b) - owned(a) || (a.order as any) - (b.order as any) || a.id - b.id,
    );
  }

  return { categories, emotesByCategory, textEmotes };
}

/** The lists with one emote's usability recomputed (the cosmetics inventory changed). */
export function withUsability(
  lists: EmoteLists,
  id: any,
  canUse: boolean,
  canPurchase: boolean,
): EmoteLists {
  const update = (rows: EmoteEntry[]) =>
    rows.some((r) => r.id === id)
      ? rows.map((r) => (r.id === id ? { ...r, canUse, canPurchase } : r))
      : rows;
  const emotesByCategory: Record<string, EmoteEntry[]> = {};
  for (const key of Object.keys(lists.emotesByCategory)) {
    emotesByCategory[key] = update(lists.emotesByCategory[key]);
  }
  return { ...lists, emotesByCategory, textEmotes: update(lists.textEmotes) };
}
