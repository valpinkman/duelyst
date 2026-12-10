import { describe, expect, it } from 'vitest';
import {
  bindManaIcons,
  clearManaCost,
  manaIconClass,
  showManaCost,
  type ManaIcon,
} from '../../../../apps/client/ui/components/game-player/mana-icons';

/*
 * The rules views/layouts/game_player.ts (deleted in #99) applied with jQuery
 * to its `.mana-icon` divs. Icons are listed in DOM order; the old code walked
 * them reversed.
 */
const classes = (icons: ManaIcon[]) =>
  icons.map((i) => manaIconClass(i).replace('mana-icon', '').trim() || '-');

describe('mana icons (#99)', () => {
  it('creates MAX_MANA icons, inactive past the remaining mana', () => {
    const icons = bindManaIcons([], { currMana: 2, currMaxMana: 2, maxMana: 9, isMine: false });
    expect(classes(icons)).toEqual(['-', '-', ...Array(7).fill('inactive')]);
  });

  it('keeps the opponent icons as they were created', () => {
    const first = bindManaIcons([], { currMana: 0, currMaxMana: 2, maxMana: 9, isMine: false });
    const later = bindManaIcons(first, { currMana: 6, currMaxMana: 6, maxMana: 9, isMine: false });
    expect(classes(later)).toEqual(classes(first));
  });

  it('marks my icons inactive past this turn (last) and empty once spent (next)', () => {
    const icons = bindManaIcons([], { currMana: 2, currMaxMana: 5, maxMana: 9, isMine: true });
    expect(classes(icons)).toEqual([
      '-',
      '-',
      'empty',
      'empty',
      'empty',
      'inactive',
      'inactive',
      'inactive',
      'inactive',
    ]);
  });

  it('leaves `empty` on an icon that turns inactive, as the old code did', () => {
    const spent = bindManaIcons([], { currMana: 0, currMaxMana: 3, maxMana: 9, isMine: true });
    const shrunk = bindManaIcons(spent, { currMana: 1, currMaxMana: 1, maxMana: 9, isMine: true });
    // 3 max, all spent: icons 0-2 empty; then 1 max: 1-2 turn inactive, still empty
    expect(classes(spent).slice(0, 4)).toEqual(['empty', 'empty', 'empty', 'inactive']);
    expect(classes(shrunk)).toEqual([
      '-',
      'inactive empty',
      'inactive empty',
      ...Array(6).fill('inactive'),
    ]);
  });

  it('selects the icons a card would spend, skipping spent ones', () => {
    const icons = bindManaIcons([], { currMana: 3, currMaxMana: 5, maxMana: 9, isMine: true });
    const shown = showManaCost(icons, {
      currMaxMana: 5,
      maxMana: 9,
      manaCost: 2,
      enoughMana: true,
    });
    // walking back from this turn's last crystal: the two spent ones are skipped
    expect(classes(shown)).toEqual([
      '-',
      'select',
      'select',
      'empty',
      'empty',
      ...Array(4).fill('inactive'),
    ]);
  });

  it('marks manaCost icons invalid, the first ones, when there is not enough mana', () => {
    const icons = bindManaIcons([], { currMana: 1, currMaxMana: 2, maxMana: 9, isMine: true });
    const shown = showManaCost(icons, {
      currMaxMana: 2,
      maxMana: 9,
      manaCost: 4,
      enoughMana: false,
    });
    expect(shown.map((i) => i.invalid)).toEqual([...Array(4).fill(true), ...Array(5).fill(false)]);
  });

  it('clears a shown cost before showing another, and on clearManaCost', () => {
    const icons = bindManaIcons([], { currMana: 5, currMaxMana: 5, maxMana: 9, isMine: true });
    const five = showManaCost(icons, { currMaxMana: 5, maxMana: 9, manaCost: 5, enoughMana: true });
    const one = showManaCost(five, { currMaxMana: 5, maxMana: 9, manaCost: 1, enoughMana: true });
    expect(one.filter((i) => i.select)).toHaveLength(1);
    expect(clearManaCost(one).some((i) => i.select || i.invalid)).toBe(false);
  });

  it('does not change the array it was given', () => {
    const icons = bindManaIcons([], { currMana: 5, currMaxMana: 5, maxMana: 9, isMine: true });
    const before = JSON.stringify(icons);
    showManaCost(icons, { currMaxMana: 5, maxMana: 9, manaCost: 2, enoughMana: true });
    bindManaIcons(icons, { currMana: 0, currMaxMana: 5, maxMana: 9, isMine: true });
    expect(JSON.stringify(icons)).toBe(before);
  });
});
