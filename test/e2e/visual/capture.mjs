#!/usr/bin/env node
/*
 * Screenshot a list of screens from a running client, for the before/after
 * comparison every screen port carries (issue #71, docs/BACKBONE_REMOVAL_PLAN.md
 * §3.5). ./run.mjs drives it for two refs; it can also be run by hand:
 *
 *   node test/e2e/visual/capture.mjs --base-url http://localhost:3000 \
 *        --user vis1a2b3c --out /tmp/vis/before [--screens WatchShell,CodexLayout]
 *   node test/e2e/visual/capture.mjs --base-url ... --user vis1a2b3c --setup [--no-rift-run]
 *   node test/e2e/visual/capture.mjs --base-url ... --user vis1a2b3c --record-game /tmp/vis/game.json
 *   node test/e2e/visual/capture.mjs --base-url ... --user vis1a2b3c --out /tmp/vis/before \
 *        --game /tmp/vis/game.json --screens GamePlayerShell-mine,MyPlayerPopoverShell
 *
 * `--setup` registers the account, skips the tutorial, claims its free rift
 * run and gives it a buddy (a second account, `<user>bd`, left offline), so
 * that every later capture logs in to the same state. Captures
 * then only log in: the before and after builds see the same account, the
 * same collection and the same rift run, on the same stack.
 *
 * `--record-game <file>` plays one practice game to the start of the
 * account's first turn and writes its serialized session there. The in-game
 * rows (`game: true`) replay that file with --game instead of playing: a
 * live game differs on every run (#101), the recording is the same board on
 * both builds.
 *
 * The script lives in the checkout that runs it, not in the build under test:
 * only the client bundle served at --base-url changes between captures. So
 * navigation goes through what both sides of a port share - the dev-only
 * `window.__duelystE2E` seam's `App` and `Scene`, and the NavigationManager -
 * and never through a class that the port renamed.
 *
 * Every screen is written twice: `<NN>-<Screen>.png` is the whole frame, and
 * `<NN>-<Screen>.dom.png` hides the cocos canvas. The canvas animates (the
 * main-menu backdrop never stops), so the DOM image is where a Lit port's
 * markup and styling show; the full frame is where a port that owns a cocos
 * layer (the rift run, D3) shows. Capture the before build twice and pass the
 * second as `--noise` to compare.mjs to see how much of a diff is animation.
 *
 * Determinism: fixed 1280x720 viewport at DPR 1, every *_DURATION/_DELAY
 * CONFIG key zeroed (as the screen tour does), CSS animations and the caret
 * disabled by Playwright, fonts and images awaited, and the network idle for
 * SETTLE_MS before each shot. Audio is muted at the browser (--mute-audio,
 * headless) and in game (master volume 0).
 *
 * Use a development build on a stack pointed at .env.dev, never .env: the
 * account and rift run are written to whatever Firebase/Postgres it uses.
 */

import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices } from '@playwright/test';
import {
  addBuddy,
  register,
  skipTutorialToMainMenu,
  waitForClientBoot,
} from '../helpers/session.mjs';

export const VIEWPORT = { width: 1280, height: 720 };
const PASSWORD = 'e2e-duelyst-pw';
const TIMING_KEY = /_(DURATION|DELAY)$/;
// the network must be quiet this long before a shot
const SETTLE_MS = 1_500;
// and then this much longer, for the frame after the last asset decoded
const AFTER_IDLE_MS = 750;
/**
 * Painted over in every shot, on both sides of a comparison. Card art is a
 * sprite sheet stepped by script, not a CSS animation, so `animations:
 * 'disabled'` does not stop it, and two captures of one build catch each
 * card on a different frame (1.3 % of the collection on its own). Same for
 * the zodiac canvases on the main-menu buttons.
 */
const MASK = [
  '.card-sprite .sprite',
  '.signature-card-sprite .sprite',
  // the main-menu buttons each draw an animated constellation on a canvas
  '.zodiac-symbol-canvas',
];
const MASK_COLOR = '#ff00ff';

/** Run `fn` in the page with the seam as its first argument (see screen-tour.spec.mjs). */
function inApp(page, fn, arg) {
  return page.evaluate(
    ([source, value]) => {
      const run = new Function(`return (${source})`)();
      return run(window.__duelystE2E, value);
    },
    [fn.toString(), arg],
  );
}

const closeModal = (page) =>
  inApp(page, () => window.NavigationManager.getInstance().destroyModalView());

const mainMenu = async (page) => {
  await closeModal(page);
  await inApp(page, (seam) => seam.App._showMainMenu());
};

/** A modal the utility menu opens over the main menu, via its own toggle. */
const utilityModal = (method) => async (page) => {
  await mainMenu(page);
  await inApp(
    page,
    (_seam, toggle) => window.NavigationManager.getInstance().getUtilityView()[toggle](),
    method,
  );
};

const show =
  (method, ...args) =>
  async (page) => {
    await closeModal(page);
    await inApp(
      page,
      (seam, [m, a]) =>
        seam.App[m](...a.map((x) => (x && x.playMode ? window.SDK.PlayModes[x.playMode] : x))),
      [method, args],
    );
  };

/** The collection, freshly shown, then one of its modes via the layout's own handlers. */
const collectionMode = (mode) => async (page) => {
  // showCollection rejects while the collection is already up: leave it first
  await mainMenu(page);
  await show('showCollection')(page);
  await page.waitForFunction(() => {
    const view = window.NavigationManager.getInstance().getContentView();
    return view?.cardsCollectionCompositeView?.children?.length > 0;
  });
  if (!mode) return;
  await inApp(
    page,
    (_seam, which) => {
      const view = window.NavigationManager.getInstance().getContentView();
      if (which === 'selected-card') {
        view.onSelectCard(view.cardsCollectionCompositeView.children.first());
      } else if (which === 'crafting') {
        view.startCraftingMode();
      } else if (which === 'new-deck') {
        view.onNewDeck();
      } else if (which === 'card-back') {
        view.onNewDeck();
        view.startDeckCardBackSelectingMode(view._deck);
      }
    },
    mode,
  );
};

/**
 * The shop, freshly shown, on one category clicked in its menu (#107); the
 * markup is the same on both sides of the port.
 */
const shop = (category) => async (page) => {
  await mainMenu(page);
  await show('showShop')(page);
  await page.waitForSelector('.shop-layout .shop-menu');
  if (!category) return;
  await page.locator(`.shop-layout .shop-menu button[data-value='${category}']`).click();
  await page.waitForSelector('.shop-layout .product-list .shop-product-item');
};

/** Back to browsing: discards the empty new deck the way the app does. */
const backToBrowsing = (page) =>
  inApp(page, () => window.NavigationManager.getInstance().getContentView()?.startBrowsingMode?.());

/**
 * The rift screen inside the play layout, once its runs list has loaded:
 * the Marionette composite in the layout's region before #77, the
 * <duelyst-rift-runs> element of RiftShell after.
 */
async function riftLayout(page) {
  await show('showPlay', { playMode: 'Rift' })(page);
  await page.waitForFunction(() => {
    const play = window.NavigationManager.getInstance().getContentView();
    const rift = play?.modeRegion?.currentView;
    if (rift?.runsCollection == null) return false;
    return (
      rift.contentRegion?.currentView != null ||
      rift.el?.querySelector('duelyst-rift-runs')?.ready === true
    );
  });
}

/**
 * The account's rift run: resumed from the runs list the way a click on it
 * does, or (in --setup only) claimed as the free first run. Works on builds
 * from before and after the rift run port (#65): both use the same layout.
 */
const riftRun = (claim) => async (page) => {
  await riftLayout(page);
  await inApp(
    page,
    (_seam, mayClaim) => {
      const rift = window.NavigationManager.getInstance().getContentView().modeRegion.currentView;
      const run = rift.runsCollection.first();
      if (run != null) {
        const list = rift.contentRegion?.currentView;
        if (list != null) list.trigger('select', run);
        // after #77: a click on the run's panel, as the player does
        else rift.el.querySelector('li.rift-run-deck').click();
        return null;
      }
      if (!mayClaim) throw new Error('the account has no rift run: run capture.mjs --setup first');
      return rift.startNewRiftRunWithExisting();
    },
    claim,
  );
  // the run screen is a cocos layer: wait for RiftRunShell, which both sides
  // show inside the rift screen's own #app-rift
  await page.waitForFunction(() => document.querySelector('#app-rift #app-rift') != null);
};

/**
 * The profile modal on one of its tabs. Both sides of the profile port (#80)
 * render the same tab bar, so a click on its item works on either; then wait
 * for the tab's region to show something other than its loading view.
 */
const profileTab = (tab) => async (page) => {
  await utilityModal('toggleProfile')(page);
  const content = '#app-profile .content-region > *';
  await page.waitForSelector(content);
  if (tab != null) await page.click(`#profile_tabs li[data-value="${tab}"]`);
  await page.waitForFunction((selector) => {
    const shown = document.querySelector(selector);
    return shown != null && shown.querySelector('.loading') == null;
  }, content);
};

/** The buddy --setup registers for `user`: a name of its own, at most 18 characters. */
const buddyName = (user) => `${user.slice(0, 16)}bd`;

/**
 * The buddy list with the account's buddy picked, through
 * BuddiesShell.selectBuddy(), which both sides of the buddy selection port
 * (#83) share; then wait for the conversation, which shows once chat is up.
 */
async function buddySelection(page) {
  await utilityModal('toggleBuddyList')(page);
  await page
    .waitForFunction(
      () => window.ChatManager.getInstance().getBuddiesCollection().getPresenceCollection().length,
      null,
      { timeout: 30_000 },
    )
    .catch(() => {
      throw new Error('the account has no buddy: run capture.mjs --setup again');
    });
  await inApp(page, () => {
    const presence = window.ChatManager.getInstance()
      .getBuddiesCollection()
      .getPresenceCollection();
    window.NavigationManager.getInstance().getModalView().selectBuddy(presence.first().userId);
  });
  await page.waitForSelector('#app-buddies .buddy-selection .conversation');
}

/**
 * The notifications overlay over the main menu, with one row of each kind:
 * a main notification with a call to action, a buddy invite (shown in the
 * main list, after it), a buddy message sharing a replay, and a quest
 * progress banner. They go straight into the manager's collections, which
 * both sides of the notifications port (#88) render from, and the zeroed
 * auto-dismiss timings are lifted first so the message and the banner stay.
 */
async function notifications(page) {
  await mainMenu(page);
  await inApp(page, () => {
    window.CONFIG.BUDDY_MESSAGES_PREVIEW_DURATION = 600;
    window.CONFIG.QUEST_NOTIFICATION_DURATION = 600;
    const manager = window.NotificationsManager.getInstance();
    manager.getMainNotifications().add({ message: 'Visual check: a main notification' });
    manager.getBuddyInviteNotifications().add({
      type: 'buddy_invite',
      message: 'visbuddy wants to be your buddy',
      ctaTitle: 'Accept',
    });
    manager.getBuddyMessageNotifications().add({
      type: 'buddy_message',
      body: 'Watch this game, it was a close one',
      fromId: 'visual-check-buddy',
      gameId: 'visual-check-game',
      generalId: window.SDK.Cards.Faction1.General,
    });
    manager.getQuestProgressNotifications().add({
      type: 'quest_progress',
      title: 'Visual Check',
      quest_instructions: 'Win 2 games with any faction',
      progress: 1,
      params: { completionProgress: 2 },
    });
  });
  await page.waitForSelector('#app-quest-notifications .quest-notification');
}

const leaveNotifications = (page) =>
  inApp(page, () => {
    window.NotificationsManager.getInstance().dismissAllNotifications();
    window.CONFIG.BUDDY_MESSAGES_PREVIEW_DURATION = 0;
    window.CONFIG.QUEST_NOTIFICATION_DURATION = 0;
  });

/**
 * The shared dialogs (#90): error, activity, confirm. The port renamed their
 * classes (views/item/*_dialog became shells/*_dialog_shell), and the seam
 * never exposed the old ones, so both sides are reached the same way: the
 * first call records each dialog's constructor, by the id its root keeps,
 * while the app shows it - the confirm dialog through
 * NavigationManager.showDialogForConfirmation(), the error dialog through
 * App._error(), the activity dialog while the Gauntlet screen loads - and
 * then each capture shows a fresh one over the main menu with fixed options.
 */
async function recordDialogClasses(page) {
  const have = await page.evaluate(() => window.__visDialogs != null);
  if (have) return;
  await mainMenu(page);
  await inApp(page, () => {
    const nav = window.NavigationManager.getInstance();
    const classes = {};
    const original = nav.showDialogView;
    nav.showDialogView = function (view) {
      if (view?.id && !classes[view.id]) classes[view.id] = view.constructor;
      return original.apply(this, arguments);
    };
    window.__visDialogs = classes;
    window.__visDialogsRestore = () => {
      nav.showDialogView = original;
    };
    nav.showDialogForConfirmation('record').catch(() => {});
  });
  await inApp(page, () => window.NavigationManager.getInstance().destroyDialogView());
  await inApp(page, (seam) => seam.App._error('record'));
  await inApp(page, () => window.NavigationManager.getInstance().destroyDialogView());
  await show('showPlay', { playMode: 'Gauntlet' })(page);
  await page.waitForFunction(() => window.__visDialogs['app-activity-dialog'] != null);
  await inApp(page, () => {
    window.__visDialogsRestore();
    return window.NavigationManager.getInstance().destroyDialogView();
  });
  const missing = await page.evaluate(() =>
    ['app-error-dialog', 'app-activity-dialog', 'app-confirm-dialog'].filter(
      (id) => window.__visDialogs[id] == null,
    ),
  );
  if (missing.length) throw new Error(`dialog class(es) not seen: ${missing.join(', ')}`);
}

/** One of the shared dialogs over the main menu, built with `options`. */
const dialog = (id, options) => async (page) => {
  await recordDialogClasses(page);
  await mainMenu(page);
  await inApp(
    page,
    (_seam, [which, opts]) => {
      const Dialog = window.__visDialogs[which];
      const nav = window.NavigationManager.getInstance();
      return nav.destroyDialogView().then(() => nav.showDialogView(new Dialog(opts)));
    },
    [id, options],
  );
};

const closeDialog = (page) =>
  inApp(page, () => window.NavigationManager.getInstance().destroyDialogView());

/**
 * A practice game against the first AI with the Lyonar starter deck, as the
 * screen tour starts one, then past the mulligan. Only --record-game plays
 * one: a live game is random from its first draw (seat, who goes first, the
 * hands, draw timing), so two captures of it never show the same board
 * (#101). The captures replay the recording instead (pinnedGame).
 */
async function practiceGame(page) {
  await mainMenu(page);
  await inApp(page, (seam) => seam.App.showPlay(window.SDK.PlayModes.Practice));
  await page.locator('li.deck-preview.f1.starter').click();
  await page.locator('li.ai-opponent').first().click();
  await page.getByRole('button', { name: /play practice/i }).click();
  await page.waitForFunction(() => window.SDK.GameSession.getInstance().gameId !== 'N/A', null, {
    timeout: 120_000,
  });
  await page.getByText(/choose starting hand/i).waitFor({ timeout: 60_000 });
  await page
    .getByRole('button', { name: /confirm/i })
    .locator('visible=true')
    .first()
    .click();
  await page.waitForFunction(
    () => window.SDK.GameSession.getInstance().getStatus() === 'active',
    null,
    { timeout: 60_000 },
  );
}

/** What --record-game writes and the game rows replay. */
export const GAME_FILE_VERSION = 1;

/**
 * Play a practice game to the start of my first turn and write the client's
 * game session, serialized the way the SDK snapshots it, to `file`. The AI
 * may move first; the state is taken once my turn has begun and the session
 * has stopped changing for STABLE_MS, so no step is still arriving.
 */
async function recordGame(page, file) {
  await practiceGame(page);
  await page.waitForFunction(
    () => {
      const gs = window.SDK.GameSession.getInstance();
      return gs.isActive() && gs.isMyTurn();
    },
    null,
    { timeout: 180_000 },
  );
  const STABLE_MS = 3_000;
  let last = null;
  let since = Date.now();
  const deadline = Date.now() + 60_000;
  for (;;) {
    const now = await page.evaluate(() => {
      const gs = window.SDK.GameSession.getInstance();
      return gs.isMyTurn() ? gs.serializeToJSON(gs) : null;
    });
    if (now == null) throw new Error('my turn ended before the game could be recorded');
    if (now !== last) {
      last = now;
      since = Date.now();
    } else if (Date.now() - since >= STABLE_MS) break;
    if (Date.now() > deadline) throw new Error('the game session never stopped changing');
    await page.waitForTimeout(250);
  }
  const userId = await page.evaluate(() => window.ProfileManager.getInstance().get('id'));
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(
    file,
    JSON.stringify({
      version: GAME_FILE_VERSION,
      userId,
      recordedAt: new Date().toISOString(),
      session: last,
    }),
  );
  return { userId, bytes: last.length };
}

/** Read a game file written by recordGame, refusing one of another format. */
export function readGameFile(file) {
  const game = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (game.version !== GAME_FILE_VERSION || typeof game.session !== 'string') {
    throw new Error(
      `${file} is not a version ${GAME_FILE_VERSION} game recording: record it again`,
    );
  }
  return game;
}

/**
 * The recorded game, started in the client from its serialized session the
 * way App._startGameWithData() starts a joined one (and the AI-vs-AI tool a
 * simulated one): reset, deserialize, set me as the user, load both
 * factions, App._startGame(). Nothing connects to a game server, so no step
 * arrives afterwards and the board is the recording's on every build and
 * every run: same seat, same hands, same deck counts. Started once per
 * capture; the game rows only open popovers or move the mouse inside it.
 */
async function pinnedGame(page, ctx) {
  if (ctx?.game == null) {
    throw new Error('the game rows need a recorded game: pass --game <file> (see --record-game)');
  }
  const shown = await page.evaluate(
    () => window.__visPinnedGame === true && window.SDK.GameSession.getInstance().isActive(),
  );
  if (shown) return;
  await mainMenu(page);
  await inApp(
    page,
    async (seam, [session, recordedFor]) => {
      const { SDK, ProfileManager, PackageManager } = window;
      const me = ProfileManager.getInstance().get('id');
      if (me !== recordedFor) {
        throw new Error(
          `the game was recorded for user ${recordedFor}, not ${me}: record it again`,
        );
      }
      SDK.GameSession.reset();
      const gs = SDK.GameSession.getInstance();
      gs.deserializeSessionFromFirebase(JSON.parse(session));
      gs.setUserId(me);
      const factions = gs.getPlayers().map((p) => gs.getGeneralForPlayer(p).factionId);
      await PackageManager.getInstance().loadGamePackageWithoutActivation(factions);
      window.__visPinnedGame = true;
      window.__visLiveMulligan = false;
      await seam.App._startGame();
    },
    [ctx.game.session, ctx.game.userId],
  );
  await page.waitForFunction(
    () => window.__duelystE2E.Scene.getInstance().getGameLayer()?.getIsGameActive() === true,
    null,
    { timeout: 60_000 },
  );
}

/**
 * A live practice game held at the mulligan (#103): the choose-hand dialog is
 * the game screen's own DOM, and the canvas under it is hidden in the .dom
 * image, so the row gates even though the hand is random. A second practice game cannot start while the
 * first is still in battle, so a live row that finds the mulligan already up
 * captures it as is. The pinned rows after it reset the session themselves.
 */
const liveMulligan = async (page) => {
  const up = await page.evaluate(
    () =>
      window.__visLiveMulligan === true &&
      window.SDK.GameSession.getInstance().isNew() &&
      document.querySelector('#app-game-choose-hand') != null,
  );
  if (up) {
    await page.mouse.move(2, 2);
    return;
  }
  await mainMenu(page);
  await inApp(page, (seam) => seam.App.showPlay(window.SDK.PlayModes.Practice));
  await page.locator('li.deck-preview.f1.starter').click();
  await page.locator('li.ai-opponent').first().click();
  await page.getByRole('button', { name: /play practice/i }).click();
  await page.waitForFunction(() => window.SDK.GameSession.getInstance().gameId !== 'N/A', null, {
    timeout: 120_000,
  });
  await page.getByText(/choose starting hand/i).waitFor({ timeout: 60_000 });
  await page.evaluate(() => {
    window.__visPinnedGame = false;
    window.__visLiveMulligan = true;
  });
  await page.mouse.move(2, 2);
};

/**
 * The game layout's own methods, which both sides of the game port (#103)
 * share by name: the turn timer, a followup prompt.
 */
const inGameView = (fn, arg) => async (page, ctx) => {
  await pinnedGame(page, ctx);
  await page.mouse.move(2, 2);
  await inApp(page, fn, arg);
};

const leaveGameView = (fn) => (page) => inApp(page, fn);

/** The player panel whose popover is `my-player` or `opponent-player`. */
const playerPanel = (page, which) =>
  page
    .locator('#app-game-player1, #app-game-player2')
    .filter({ has: page.locator(`.popover-region > .player-popover.${which}`) });

/**
 * A general's popover opened by a click on its portrait, which both sides of
 * the popover port (#94) handle in game_player_shell.ts.
 */
const playerPopover = (which) => async (page, ctx) => {
  await pinnedGame(page, ctx);
  await page.mouse.click(2, 2);
  await playerPanel(page, which).locator('.general-portrait').first().dispatchEvent('click');
  await page.waitForSelector(`.player-popover.${which} .player-popover-container.active`);
};

/**
 * An emote bubble on my general: the player layout's popoverView.showEmote(),
 * which both sides share (game.ts calls it for the AI), with the zeroed
 * EMOTE_DURATION lifted so it stays.
 */
const emoteBubble = (emote) => async (page, ctx) => {
  await pinnedGame(page, ctx);
  await page.mouse.click(2, 2);
  await inApp(
    page,
    (_seam, key) => {
      window.CONFIG.EMOTE_DURATION = 600;
      const game = window.NavigationManager.getInstance().getContentView();
      const mine = [game.player1Region, game.player2Region]
        .map((r) => r.currentView)
        .find((v) => v.popoverView?.el.classList.contains('my-player'));
      mine.popoverView.showEmote(window.SDK.CosmeticsLookup.Emote[key]);
    },
    emote,
  );
  await page.waitForSelector('.player-popover.my-player .emote-region > .emote.active');
};

/**
 * The player panels themselves (#99): the board at the start of my first
 * turn, with the mouse off both portraits, or hovering mine, which shows the
 * hand and deck counts.
 */
const playerPanels =
  ({ hover = false } = {}) =>
  async (page, ctx) => {
    await pinnedGame(page, ctx);
    await page.mouse.click(2, 2);
    if (hover) await page.locator('.player.my-player .general-portrait').first().hover();
    else await page.mouse.move(2, 2);
  };

const leavePlayerPanels = (page) => page.mouse.move(2, 2);

// what a panel shows, not its `.deck`, which game_player_shell.ts moves under
// the hand for my player, nor the (display: contents) component box
const panelParts = (which, parts = '.user-details, .hand, .mana, .general-portrait') =>
  parts
    .split(', ')
    .map((part) => `.player.${which} ${part}`)
    .join(', ');

const leaveEmoteBubble = (page) =>
  inApp(page, () => {
    const game = window.NavigationManager.getInstance().getContentView();
    for (const r of [game.player1Region, game.player2Region]) {
      r.currentView?.popoverView?.stopShowingEmote();
    }
    window.CONFIG.EMOTE_DURATION = 0;
  });

/**
 * The forms (#91): the port renamed every class (views/item/* became
 * shells/*_shell) and the seam exposes none of the old ones, so, as for the
 * dialogs above, the first call records each form's constructor while the
 * app opens it the way the player does - the profile's avatar and username
 * buttons, the settings menu's gift-code and collection-reset buttons, deck
 * select's battle-map button - and each capture then shows a fresh one over
 * the main menu.
 */
const FORM_ROUTES = {
  portrait: { modal: 'toggleProfile', call: 'onChangePortraitClick' },
  username: { modal: 'toggleProfile', call: 'onChangeUsernameClicked' },
  giftCode: { modal: 'toggleSettingsMenu', call: 'onRedeemGiftCodePressed' },
  reset: { modal: 'toggleSettingsMenu', call: 'onResetAccountInventoryPressed' },
};

async function recordFormClasses(page) {
  const have = await page.evaluate(() => window.__visForms != null);
  if (have) return;
  await inApp(page, () => {
    const nav = window.NavigationManager.getInstance();
    const forms = {};
    window.__visForms = forms;
    window.__visFormLabel = null;
    for (const method of ['showDialogView', 'showModalView']) {
      const original = nav[method];
      nav[method] = function (view) {
        const label = window.__visFormLabel;
        if (label && !forms[label] && view?.id && view.id.startsWith('app-')) {
          forms[label] = { Form: view.constructor, method };
        }
        return original.apply(this, arguments);
      };
    }
  });
  for (const [label, route] of Object.entries(FORM_ROUTES)) {
    await mainMenu(page);
    await inApp(
      page,
      (_seam, [toggle, call, which]) => {
        const nav = window.NavigationManager.getInstance();
        nav.getUtilityView()[toggle]();
        window.__visFormLabel = which;
        nav.getModalView()[call]();
        window.__visFormLabel = null;
      },
      [route.modal, route.call, label],
    );
    await inApp(page, () => window.NavigationManager.getInstance().destroyDialogView());
  }
  // the battle map is deck select's
  await mainMenu(page);
  await show('showPlay', { playMode: 'Ranked' })(page);
  await page.waitForFunction(
    () =>
      window.NavigationManager.getInstance().getContentView()?.modeRegion?.currentView
        ?.onChangeBattleMapPressed != null,
  );
  await inApp(page, () => {
    const play = window.NavigationManager.getInstance().getContentView();
    window.__visFormLabel = 'battleMap';
    play.modeRegion.currentView.onChangeBattleMapPressed();
    window.__visFormLabel = null;
    return window.NavigationManager.getInstance().destroyDialogView();
  });
  const missing = await page.evaluate(
    (labels) => labels.filter((l) => window.__visForms[l] == null),
    [...Object.keys(FORM_ROUTES), 'battleMap'],
  );
  if (missing.length) throw new Error(`form class(es) not seen: ${missing.join(', ')}`);
}

/**
 * One of the forms over the main menu, as its caller builds it; `then`
 * drives it further (fills a field to show a validation tooltip).
 */
const form =
  (label, then = null) =>
  async (page) => {
    await recordFormClasses(page);
    await mainMenu(page);
    await inApp(
      page,
      (_seam, which) => {
        const { Form, method } = window.__visForms[which];
        const nav = window.NavigationManager.getInstance();
        const options =
          which === 'username'
            ? { model: window.ProfileManager.getInstance().profile }
            : which === 'portrait' || which === 'battleMap'
              ? { model: new window.Backbone.Model() }
              : undefined;
        return nav.destroyDialogView().then(() => nav[method](new Form(options)));
      },
      label,
    );
    await page.waitForSelector('.prompt-modal .prompt-form.active');
    if (then) await then(page);
  };

/** Type `text` into the form control `cls` and leave it: its validation shows. */
const typeAndBlur = (cls, text) => async (page) => {
  const input = page.locator(`.prompt-modal .form-control.${cls}`);
  await input.fill(text);
  await input.blur();
};

const closeForm = (page) =>
  inApp(page, async () => {
    const nav = window.NavigationManager.getInstance();
    await nav.destroyDialogView();
    await nav.destroyModalView();
  });

/**
 * The registration form, which only the login screen opens: log out (once),
 * then open it the way a player does. Keep these entries last - every
 * capture after them would find the login screen.
 */
const registration =
  (then = null) =>
  async (page) => {
    if (await page.evaluate(() => window.__duelystE2E.App.getIsLoggedIn())) {
      await closeForm(page);
      await closeModal(page);
      await page.evaluate(() => window.Session.logout());
    }
    await page.locator('#app-login').waitFor();
    await inApp(page, () => window.NavigationManager.getInstance().destroyModalView());
    await page.getByRole('button', { name: /create account/i }).click();
    await page.waitForSelector('#app-registration .prompt-form.active');
    if (then) await then(page);
  };

/**
 * The screens, in the screen tour's order, with names from its census
 * (test/e2e/screens.mjs). `go` brings the screen up from anywhere, so any
 * subset can be captured; `leave` undoes state the next screen must not see;
 * `mask` adds selectors to MASK for that screen only; `holdMs` waits that much
 * longer after settling, for a cocos animation the zeroed timings do not reach;
 * `frameGate: false` lists the whole-frame image in <out>/capture.json as
 * informational, so compare.mjs reports it without failing on it.
 * The rows marked `game: true` are taken inside a recorded practice game
 * (pinnedGame, #101), so they need --game and are captured only when named
 * in --screens; `clip` shoots only the union of what that selector matches.
 */
export const SCREENS = [
  { name: 'TutorialLessonsShell', go: show('_showTutorialLessons') },
  // the new-player hint bubbles are placed by script against buttons that are
  // still revealing, and land a pixel or two apart from one capture to the
  // next; the main-menu backdrop (lanterns, the sun glow) animates on the
  // cocos canvas at its own pace, so its whole frame differs between any two
  // captures: reported, not gated (#97). The .dom row gates these screens.
  { name: 'MainMenuItemView', go: mainMenu, mask: ['.popover'], frameGate: false },
  {
    name: 'NotificationsShell',
    go: notifications,
    leave: leaveNotifications,
    mask: ['.popover'],
    frameGate: false,
  },
  { name: 'QuestLogShell', go: utilityModal('toggleQuestLog'), leave: closeModal },
  { name: 'ProfileShell', go: profileTab(null), leave: closeModal },
  { name: 'ProfileShell-faction-levels', go: profileTab('faction_levels'), leave: closeModal },
  { name: 'ProfileShell-rank-history', go: profileTab('rank_history'), leave: closeModal },
  { name: 'ProfileShell-match-history', go: profileTab('match_history'), leave: closeModal },
  { name: 'BuddiesShell', go: utilityModal('toggleBuddyList'), leave: closeModal },
  { name: 'BuddySelectionShell', go: buddySelection, leave: closeModal },
  {
    name: 'ErrorDialogShell',
    go: dialog('app-error-dialog', { message: 'Something went <b>wrong</b>.' }),
    leave: closeDialog,
  },
  {
    name: 'ErrorDialogShell-title-background',
    go: dialog('app-error-dialog', {
      title: 'A custom title',
      message: 'With a background.',
      background: 'rgba(80, 0, 0, 0.9)',
    }),
    leave: closeDialog,
  },
  { name: 'ActivityDialogShell', go: dialog('app-activity-dialog', {}), leave: closeDialog },
  {
    name: 'ActivityDialogShell-cancel',
    go: dialog('app-activity-dialog', { title: 'Loading things', allowCancel: true }),
    leave: closeDialog,
  },
  {
    name: 'ConfirmDialogShell',
    go: dialog('app-confirm-dialog', {
      title: 'Remove this buddy?',
      message: 'They will be gone.',
    }),
    leave: closeDialog,
  },
  {
    name: 'ConfirmDialogShell-label',
    go: dialog('app-confirm-dialog', { title: 'No message here', buttonLabel: 'Do it' }),
    leave: closeDialog,
  },
  { name: 'ChangePortraitShell', go: form('portrait'), leave: closeForm },
  { name: 'ChangeUsernameShell', go: form('username'), leave: closeForm },
  {
    name: 'ChangeUsernameShell-invalid',
    go: form('username', typeAndBlur('username', 'a!')),
    leave: closeForm,
  },
  { name: 'RedeemGiftCodeShell', go: form('giftCode'), leave: closeForm },
  {
    name: 'RedeemGiftCodeShell-invalid',
    go: form('giftCode', typeAndBlur('gift-code', 'ab')),
    leave: closeForm,
  },
  { name: 'AccountInventoryResetShell', go: form('reset'), leave: closeForm },
  {
    name: 'AccountInventoryResetShell-invalid',
    go: form('reset', typeAndBlur('password', 'abc')),
    leave: closeForm,
  },
  // its "used when you are player one" popover shows a second in
  { name: 'ChangeBattleMapShell', go: form('battleMap'), leave: closeForm },
  { name: 'PlayLayout', go: show('showPlay', '') },
  { name: 'ArenaShell', go: show('showPlay', { playMode: 'Gauntlet' }) },
  { name: 'RiftShell', go: riftLayout },
  // the hover look of the first run (an account set up without a run shows
  // the empty state here instead, and the hover finds nothing)
  {
    name: 'RiftShell.hover',
    go: async (page) => {
      await riftLayout(page);
      const panel = page.locator('#app-rift li.rift-run-deck').first();
      if (await panel.count()) await panel.hover();
    },
    leave: (page) => page.mouse.move(0, 0),
  },
  // the general cards deal in on the cocos layer one by one, over ~3 s, at
  // their own pace: without the hold, captures caught one to three of four
  { name: 'RiftRunShell', go: riftRun(false), holdMs: 6_000 },
  { name: 'CollectionLayout', go: collectionMode(null) },
  { name: 'SelectedCardLayout', go: collectionMode('selected-card') },
  { name: 'CraftingCompositeView', go: collectionMode('crafting'), leave: backToBrowsing },
  { name: 'DeckLayout', go: collectionMode('new-deck'), leave: backToBrowsing },
  { name: 'DeckCardBackSelectView', go: collectionMode('card-back'), leave: backToBrowsing },
  { name: 'CodexLayout', go: show('showCodex') },
  // the shop opens on its spirit orbs category, the orb hint shown a second later
  { name: 'ShopShell', go: shop() },
  // every other category, picked from the menu the way a player does (#107)
  { name: 'ShopShell-emotes', go: shop('emotes') },
  { name: 'ShopShell-profile-icons', go: shop('profile-icons') },
  { name: 'ShopShell-card-backs', go: shop('card-backs') },
  { name: 'ShopShell-card-skins', go: shop('card-skins') },
  { name: 'ShopShell-battle-maps', go: shop('battle-maps') },
  { name: 'ShopShell-bundles', go: shop('bundles') },
  {
    name: 'ShopShell-subcategory',
    go: async (page) => {
      await shop('emotes')(page);
      await page.locator('.shop-layout .sub-category-menu li').nth(2).click();
    },
  },
  {
    name: 'ShopShell-search',
    go: async (page) => {
      await shop('profile-icons')(page);
      await page.locator('.shop-layout .search-input-field').pressSequentially('lyo');
      // the field filters half a second after the last key
      await page.waitForTimeout(1_000);
    },
  },
  { name: 'WatchShell', go: show('showWatch') },
  { name: 'BoosterPackCollectionLayout', go: show('showBoosterPackUnlock') },
  {
    name: 'ShopSpiritOrbsModalShell',
    go: async (page) => {
      // like showCollection, this rejects while its layout is already up
      await mainMenu(page);
      await show('showBoosterPackUnlock')(page);
      // the layout ignores the buy button while its reveal animation runs
      await page.waitForFunction(() => {
        const view = window.NavigationManager.getInstance().getContentView();
        return view != null && !view._locked;
      });
      await inApp(page, () =>
        window.NavigationManager.getInstance().getContentView().onClickBoosterBuy(),
      );
    },
    leave: closeModal,
  },
  // the same modal on its second tab, clicked the way a player does (#105)
  {
    name: 'ShopSpiritOrbsModalShell-tab',
    go: async (page) => {
      await SCREENS.find((s) => s.name === 'ShopSpiritOrbsModalShell').go(page);
      await page.locator('.shop-spirit-orbs-modal .sub-category-menu li').nth(1).click();
      await page.waitForSelector('.shop-spirit-orbs-modal .card-set-link-out-btn:not(.hide)');
    },
    leave: closeModal,
  },
  // the main menu's set promo opens it on a named tab
  {
    name: 'ShopSpiritOrbsModalShell-promo',
    go: async (page) => {
      await mainMenu(page);
      await inApp(page, () =>
        window.NavigationManager.getInstance().getContentView().onClickShopCardsetPromo(),
      );
      await page.waitForSelector('.shop-spirit-orbs-modal .modal-dialog');
    },
    leave: closeModal,
  },
  // --- in the recorded game, only when named (see pinnedGame) -------------
  // The board under these clips is the battle map's cocos backdrop, which
  // moves at its own pace: on the real stack a same-build pair measured up to
  // 2.8 % (and 28.9 % once) on the whole frame, 0.000 % on every .dom image.
  // So the .dom rows gate and the whole frames are reported only (#101).
  // the live mulligan first: the pinned rows below start their own game
  {
    name: 'GameShell-choose-hand',
    game: true,
    frameGate: false,
    go: liveMulligan,
    clip: '#app-game-choose-hand .modal-dialog',
  },
  // no profile-preview row: a live game seats me at random, and the preview
  // mirrors with the seat, so its before/after pair failed on seat alone
  // (PR #104); the unit tests and the hand check cover it
  {
    name: 'MyPlayerPopoverShell',
    game: true,
    frameGate: false,
    go: playerPopover('my-player'),
    clip: '.player-popover.my-player .player-popover-container',
  },
  {
    name: 'OpponentPlayerPopoverShell',
    game: true,
    frameGate: false,
    go: playerPopover('opponent-player'),
    clip: '.player-popover.opponent-player .player-popover-container',
  },
  {
    name: 'MyPlayerPopoverShell-text-emote',
    game: true,
    frameGate: false,
    go: emoteBubble('TextGG'),
    leave: leaveEmoteBubble,
    clip: '.player-popover.my-player .emote-region > .emote',
  },
  {
    name: 'MyPlayerPopoverShell-art-emote',
    game: true,
    frameGate: false,
    go: emoteBubble('Faction1Taunt'),
    leave: leaveEmoteBubble,
    clip: '.player-popover.my-player .emote-region > .emote',
  },
  {
    name: 'GamePlayerShell-mine',
    game: true,
    frameGate: false,
    go: playerPanels(),
    clip: panelParts('my-player'),
  },
  {
    name: 'GamePlayerShell-mine-deck',
    game: true,
    frameGate: false,
    go: playerPanels(),
    clip: '.player.my-player .deck',
  },
  {
    name: 'GamePlayerShell-mine-hover',
    game: true,
    frameGate: false,
    go: playerPanels({ hover: true }),
    leave: leavePlayerPanels,
    clip: panelParts('my-player'),
  },
  {
    name: 'GamePlayerShell-opponent',
    game: true,
    frameGate: false,
    go: playerPanels(),
    clip: panelParts('opponent-player', '.user-details, .hand, .deck, .mana, .general-portrait'),
  },
  // the game layout itself (#103)
  {
    name: 'GameShell-end-turn',
    game: true,
    frameGate: false,
    go: playerPanels(),
    clip: '#app-game-bottombar .submit-turn',
  },
  {
    name: 'GameShell-turn-timer',
    game: true,
    frameGate: false,
    go: inGameView(() => {
      const { CONFIG } = window;
      window.NavigationManager.getInstance()
        .getContentView()
        .updateTurnTimerBar(CONFIG.TURN_TIME_SHOW / 2 + CONFIG.TURN_DURATION_LATENCY_BUFFER);
    }),
    leave: leaveGameView(() =>
      window.NavigationManager.getInstance().getContentView().hideTurnTimerBar(),
    ),
    clip: '.timer-container',
  },
  {
    name: 'GameShell-followup',
    game: true,
    frameGate: false,
    go: inGameView(() => {
      const card = window.SDK.GameSession.getInstance().getMyPlayer().getDeck().getCardsInHand()[0];
      window.NavigationManager.getInstance().getContentView().onGameFollowupCardStart({ card });
    }),
    leave: leaveGameView(() =>
      window.NavigationManager.getInstance().getContentView().onGameFollowupCardStop({}),
    ),
    clip: '#app-followup .modal-dialog',
  },
  // last: these log out (#91)
  { name: 'RegistrationShell', go: registration() },
  {
    name: 'RegistrationShell-invalid',
    go: registration(typeAndBlur('password', 'short')),
    leave: closeModal,
  },
];

/**
 * Wait until no request has been in flight for SETTLE_MS, then until every
 * <img> has decoded and the fonts are in. Websockets are not requests, so the
 * Firebase and game-server connections do not keep this open.
 */
async function settle(page, inflight) {
  const deadline = Date.now() + 30_000;
  let quietSince = Date.now();
  while (Date.now() < deadline) {
    if (inflight.size > 0) quietSince = Date.now();
    else if (Date.now() - quietSince >= SETTLE_MS) break;
    await page.waitForTimeout(100);
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].filter((i) => !i.complete).map((i) => i.decode().catch(() => {})),
    );
  });
  await page.waitForTimeout(AFTER_IDLE_MS);
}

/**
 * From the login screen to the main menu, clicking through whatever pops up.
 *
 * The client races here: now and then the session logs in and every manager
 * comes up, but App.main() still leaves the login screen in place (seen on
 * roughly half of headless logins). So once the managers are ready, a login
 * screen that is still showing gets App.main() run again, which is what the
 * login handler would have done.
 */
async function login(page, username) {
  const form = page.locator('#app-login');
  await form.locator('.login-username').fill(username);
  await form.locator('.login-password').fill(PASSWORD);
  await form.locator('button.login').click();
  await page.waitForFunction(() => window.__duelystE2E.App.getIsLoggedIn(), null, {
    timeout: 120_000,
  });
  await page.evaluate(() => window.__duelystE2E.App.managersReadyDeferred.promise);
  const play = page.getByRole('button', { name: 'Play', exact: true });
  const deadline = Date.now() + 120_000;
  let nudgeAt = Date.now() + 10_000;
  while (!(await play.isVisible().catch(() => false))) {
    if (Date.now() > deadline) throw new Error(`login as ${username} never reached the main menu`);
    const gotIt = page.getByRole('button', { name: /got it|^ok$/i }).locator('visible=true');
    if (await gotIt.count()) {
      await gotIt
        .first()
        .click()
        .catch(() => {});
    } else if (Date.now() > nudgeAt && (await form.isVisible().catch(() => false))) {
      console.log('logged in but still on the login screen: running App.main() again');
      await inApp(page, (seam) => (seam.App._mainPromise == null ? seam.App.main() : null));
      nudgeAt = Date.now() + 10_000;
    }
    await page.waitForTimeout(1_000);
  }
}

/** Boot the client: mute it, zero its timings, check it is a dev build. */
async function boot(page, baseUrl) {
  await page.addInitScript(() => {
    // in-game master volume 0, set the moment the bundle publishes CONFIG
    let config;
    Object.defineProperty(window, 'CONFIG', {
      configurable: true,
      get: () => config,
      set: (value) => {
        config = value;
        if (value && typeof value === 'object') value.DEFAULT_MASTER_VOLUME = 0;
      },
    });
  });
  await page.goto(baseUrl);
  await waitForClientBoot(page);
  const ok = await page.evaluate((pattern) => {
    if (window.__duelystE2E == null) return false;
    const re = new RegExp(pattern);
    for (const k of Object.keys(window.CONFIG)) {
      if (re.test(k) && typeof window.CONFIG[k] === 'number') window.CONFIG[k] = 0;
    }
    window.CONFIG.DEFAULT_MASTER_VOLUME = 0;
    return true;
  }, TIMING_KEY.source);
  if (!ok) throw new Error('window.__duelystE2E is missing: capture needs a development build');
}

/** The page-space box around everything `selector` matches, rounded out to whole pixels. */
async function clipOf(page, selector) {
  const box = await page.evaluate((sel) => {
    const rects = [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect());
    if (!rects.length) return null;
    const x = Math.floor(Math.min(...rects.map((r) => r.left)));
    const y = Math.floor(Math.min(...rects.map((r) => r.top)));
    const right = Math.ceil(Math.max(...rects.map((r) => r.right)));
    const bottom = Math.ceil(Math.max(...rects.map((r) => r.bottom)));
    return { x, y, width: right - x, height: bottom - y };
  }, selector);
  if (box == null || box.width <= 0 || box.height <= 0) {
    throw new Error(`nothing to clip: ${selector} matched no box`);
  }
  return box;
}

/** Capture `screens` (names) into `out`. Returns [{ name, files }]. */
export async function capture({
  baseUrl,
  user,
  out,
  screens,
  setup = false,
  riftRunAtSetup = true,
  headed = false,
  gameFile = null,
  recordGameTo = null,
}) {
  const browser = await chromium.launch({
    headless: !headed,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--mute-audio',
    ],
  });
  // the Desktop Chrome profile, as the e2e suite uses: its user agent does not
  // say "Headless", which the client rejects as an unsupported browser
  const context = await browser.newContext({
    ...devices['Desktop Chrome'],
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const inflight = new Set();
  page.on('request', (r) => inflight.add(r));
  page.on('requestfinished', (r) => inflight.delete(r));
  page.on('requestfailed', (r) => inflight.delete(r));
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  try {
    await boot(page, baseUrl);
    if (setup) {
      await register(page, user, PASSWORD);
      await skipTutorialToMainMenu(page);
      // without a run the rift screen shows its empty state (--no-rift-run)
      if (riftRunAtSetup) await riftRun(true)(page);
      await mainMenu(page);
      const buddy = await addBuddy(page, {
        url: baseUrl,
        contextOptions: { ...devices['Desktop Chrome'], viewport: VIEWPORT, deviceScaleFactor: 1 },
        username: buddyName(user),
        password: PASSWORD,
      });
      // offline from here on, so every capture shows the same buddy status
      await buddy.close();
      await settle(page, inflight);
      console.log(
        `set up ${user}: registered, tutorial skipped, ${riftRunAtSetup ? 'rift run claimed' : 'no rift run'}, buddy ${buddyName(user)} added`,
      );
      return [];
    }
    await login(page, user);
    if (recordGameTo) {
      const { bytes } = await recordGame(page, recordGameTo);
      console.log(`recorded a practice game for ${user} (${bytes} bytes) -> ${recordGameTo}`);
      return [];
    }

    fs.mkdirSync(out, { recursive: true });
    const wanted = screens?.length ? screens : SCREENS.filter((s) => !s.game).map((s) => s.name);
    const unknown = wanted.filter((n) => !SCREENS.some((s) => s.name === n));
    if (unknown.length) throw new Error(`unknown screen(s): ${unknown.join(', ')}`);
    const needsGame = SCREENS.some((s) => s.game && wanted.includes(s.name));
    const ctx = { game: needsGame && gameFile ? readGameFile(gameFile) : null };
    const written = [];
    for (const entry of SCREENS.filter((s) => wanted.includes(s.name))) {
      const index = String(SCREENS.indexOf(entry) + 1).padStart(2, '0');
      const base = path.join(out, `${index}-${entry.name}`);
      await entry.go(page, ctx);
      await settle(page, inflight);
      if (entry.holdMs) await page.waitForTimeout(entry.holdMs);
      const shot = {
        animations: 'disabled',
        caret: 'hide',
        scale: 'css',
        mask: [...MASK, ...(entry.mask ?? [])].map((selector) => page.locator(selector)),
        maskColor: MASK_COLOR,
      };
      if (entry.clip) shot.clip = await clipOf(page, entry.clip);
      await page.screenshot({ ...shot, path: `${base}.png` });
      await page.screenshot({
        ...shot,
        path: `${base}.dom.png`,
        style: '#app-gamecanvas { visibility: hidden !important; }',
      });
      if (entry.leave) await entry.leave(page);
      written.push({ name: entry.name, files: [`${base}.png`, `${base}.dom.png`] });
      console.log(`captured ${entry.name}`);
    }
    const info = written
      .filter((w) => SCREENS.find((e) => e.name === w.name).frameGate === false)
      .map((w) => path.basename(w.files[0], '.png'));
    fs.writeFileSync(path.join(out, 'capture.json'), JSON.stringify({ info }, null, 2));
    if (pageErrors.length) console.warn(`page errors during capture:\n${pageErrors.join('\n')}`);
    return written;
  } finally {
    await browser.close();
  }
}

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '');
    if (key === 'setup' || key === 'headed' || key === 'no-rift-run') flags[key] = true;
    else flags[key] = argv[++i];
  }
  return flags;
}

if (import.meta.url === new URL(`file://${path.resolve(process.argv[1] ?? '')}`).href) {
  const flags = parseArgs(process.argv.slice(2));
  if (!flags.user || (!flags.setup && !flags.out && !flags['record-game'])) {
    console.error(
      'usage: capture.mjs --user <name> (--setup | --record-game <file> | --out <dir>) ' +
        '[--base-url URL] [--screens A,B] [--game <file>]',
    );
    process.exit(2);
  }
  capture({
    baseUrl: flags['base-url'] ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    user: flags.user,
    out: flags.out,
    screens: flags.screens ? flags.screens.split(',') : null,
    setup: !!flags.setup,
    riftRunAtSetup: !flags['no-rift-run'],
    headed: !!flags.headed,
    gameFile: flags.game ?? null,
    recordGameTo: flags['record-game'] ?? null,
  }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
