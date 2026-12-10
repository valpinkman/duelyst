/*
 * The mana icons under a player panel (issue #99): which of the MAX_MANA
 * icons are `inactive`, `empty`, `select` or `invalid`. These are the rules
 * views/layouts/game_player.ts applied to its `.mana-icon` divs with jQuery,
 * kept as pure functions over an array so the shell can hold the state and
 * <duelyst-game-player> only renders it.
 *
 * The old code walked the icons reversed, from the last one: so the icons
 * past this turn's maximum are the last ones, then the spent ones, and the
 * remaining mana is the first icons.
 */

export interface ManaIcon {
  inactive: boolean;
  empty: boolean;
  select: boolean;
  invalid: boolean;
}

export interface ManaState {
  /** remaining mana */
  currMana: number;
  /** maximum mana this turn */
  currMaxMana: number;
  /** CONFIG.MAX_MANA */
  maxMana: number;
  /** only my own player's icons follow the mana after they are created */
  isMine: boolean;
}

const icon = (inactive: boolean): ManaIcon => ({
  inactive,
  empty: false,
  select: false,
  invalid: false,
});

/** The classes an icon renders with, after `mana-icon`. */
export function manaIconClass(i: ManaIcon) {
  return ['mana-icon']
    .concat(i.inactive ? ['inactive'] : [])
    .concat(i.empty ? ['empty'] : [])
    .concat(i.select ? ['select'] : [])
    .concat(i.invalid ? ['invalid'] : [])
    .join(' ');
}

/**
 * bindMana: (re)creates the icons when there are not maxMana of them, from
 * the remaining mana; then, for my player only, marks the icons past this
 * turn's maximum inactive and the spent ones empty. The opponent's icons keep
 * the state they were created with, as before.
 */
export function bindManaIcons(icons: readonly ManaIcon[], s: ManaState): ManaIcon[] {
  const next =
    icons.length !== s.maxMana
      ? Array.from({ length: s.maxMana }, (_, i) => icon(!(i < s.currMana)))
      : icons.map((i) => ({ ...i }));

  if (s.isMine) {
    const reversed = next.slice().reverse();
    const missingMana = s.currMaxMana - s.currMana;
    const missingMaxMana = s.maxMana - s.currMaxMana;
    for (let i = 0; i < s.maxMana; i++) {
      const manaIcon = reversed[i];
      if (manaIcon == null) continue;
      if (i < missingMaxMana) {
        // `empty` is left as it was, as the old code left it
        manaIcon.inactive = true;
      } else {
        manaIcon.inactive = false;
        manaIcon.empty = i < missingMaxMana + missingMana;
      }
    }
  }
  return next;
}

/** _removeManaCost: no icon `select` or `invalid`. */
export function clearManaCost(icons: readonly ManaIcon[]): ManaIcon[] {
  return icons.map((i) => ({ ...i, select: false, invalid: false }));
}

/**
 * _showManaCost: for a card my player is looking at, the icons it would
 * spend turn `select`, or, when there is not enough mana, the first `manaCost`
 * icons turn `invalid`. An index outside the icons still counts towards the
 * cost, as it did when jQuery wrapped `undefined`.
 */
export function showManaCost(
  icons: readonly ManaIcon[],
  c: { currMaxMana: number; maxMana: number; manaCost: number; enoughMana: boolean },
): ManaIcon[] {
  const next = clearManaCost(icons);
  const reversed = next.slice().reverse();
  if (!c.enoughMana) {
    for (let i = Math.max(0, c.maxMana - c.manaCost); i < c.maxMana; i++) {
      if (reversed[i] != null) reversed[i].invalid = true;
    }
  } else {
    let manaToShow = c.manaCost;
    for (let i = c.maxMana - c.currMaxMana; i < c.maxMana && manaToShow > 0; i++) {
      const manaIcon = reversed[i];
      if (manaIcon == null || (!manaIcon.empty && !manaIcon.inactive)) {
        if (manaIcon != null) manaIcon.select = true;
        manaToShow--;
      }
    }
  }
  return next;
}
