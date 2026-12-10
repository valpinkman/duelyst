import { describe, expect, it } from 'vitest';
import {
  buildEmoteLists,
  withUsability,
} from '../../../../apps/client/ui/components/player-popover/emote-lists';

const CATEGORY = { Faction: 2, Default: 0, Other: 1 };

const emote = (id: number, category: number, extra: Record<string, any> = {}) => ({
  id,
  category,
  enabled: true,
  img: `e${id}.png`,
  title: `E${id}`,
  order: 0,
  sku: `sku${id}`,
  ...extra,
});

const EMOTES = [
  // text-only defaults: always visible, by order
  emote(1, 0, { img: null, order: 2 }),
  emote(2, 0, { img: null, order: 1 }),
  emote(3, 0, { img: null, enabled: false }),
  // art defaults
  emote(10, 0, { order: 1 }),
  emote(11, 0, { order: 1 }),
  emote(12, 0, { order: 0 }),
  // faction: 20 is my general's, 21 another's but always usable
  emote(20, 2, { generalId: 'mine' }),
  emote(21, 2, { generalId: 'theirs' }),
  // for sale
  emote(30, 1),
  emote(31, 1),
];

const inventory = {
  canSee: (e: any) =>
    e.enabled && e.id !== 31 && (e.category !== CATEGORY.Faction || e.generalId === 'mine'),
  canUse: (id: any) => id !== 30,
  canPurchase: (id: any) => id === 30,
  canAlwaysUse: (id: any) => id === 21,
  has: (id: any) => id === 11,
  sale: (sku: any) =>
    sku === 'sku30' ? { sale_id: 'x', sale_price: 40, sale_discount_percent: 20 } : null,
};

describe('buildEmoteLists', () => {
  const lists = buildEmoteLists(EMOTES, CATEGORY, inventory);

  it('lists the categories by id, named by their key', () => {
    expect(lists.categories).toEqual([
      { id: 0, name: 'Default' },
      { id: 1, name: 'Other' },
      { id: 2, name: 'Faction' },
    ]);
  });

  it('keeps the enabled text-only defaults apart, by order', () => {
    expect(lists.textEmotes.map((e) => e.id)).toEqual([2, 1]);
    expect(lists.textEmotes.every((e) => e.canUse && !e.canPurchase)).toBe(true);
  });

  it('sorts each category owned first, then by order, then by id', () => {
    // 21 is another general's faction emote everyone has: it joins Default
    expect(lists.emotesByCategory[0].map((e) => e.id)).toEqual([11, 12, 21, 10]);
    expect(lists.emotesByCategory[2].map((e) => e.id)).toEqual([20]);
  });

  it('carries usability and, for purchasable emotes, the active sale', () => {
    expect(lists.emotesByCategory[1]).toEqual([
      {
        id: 30,
        img: 'e30.png',
        title: 'E30',
        order: 0,
        canUse: false,
        canPurchase: true,
        saleId: 'x',
        salePrice: 40,
        saleDiscountPercent: 20,
      },
    ]);
  });

  it('recomputes one emote everywhere it appears when the inventory changes', () => {
    const next = withUsability(lists, 30, true, false);
    expect(next.emotesByCategory[1][0]).toMatchObject({ id: 30, canUse: true, canPurchase: false });
    expect(next.emotesByCategory[0]).toBe(lists.emotesByCategory[0]);
    expect(lists.emotesByCategory[1][0].canUse).toBe(false);
  });
});
