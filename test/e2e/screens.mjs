/*
 * The screen census for the screen tour (issue #2, decision D5).
 *
 * Every `Backbone.Marionette.LayoutView.extend` site under apps/client/ui
 * appears here exactly once, with what the tour does about it. Two screens
 * that are not LayoutViews (crafting, the main menu) are toured too, and the
 * two abstract bases name the concrete subclasses that are toured instead.
 *
 * test/unit/misc/screen_census.js holds this list against the source: a
 * LayoutView added later that nobody tours fails there, before anyone has to
 * notice the tour stayed green without looking at it. That test also checks
 * each landmark's id/className is still declared in the named file.
 *
 * status:
 *   toured   - visited by screen-tour.spec.mjs; `landmark` is what it asserts
 *   abstract - a base class that never renders as itself; `concrete` lists
 *              the toured subclasses
 *   skipped  - documented skip (decision D3); `reason` says why
 *   dropped  - dead code; `reason` says why
 *
 * `attached: true` marks a landmark asserted as present rather than visible:
 * the view is mounted but legitimately hidden or zero-sized until used.
 *
 * `visible` names a child that must be visible when the view's own root has
 * no box (zero-sized container, content sized or positioned elsewhere): the
 * root is then asserted present and the child visible. `visibleDeclaredIn`
 * is the template that declares the child.
 *
 * `kind: 'Shell'` marks a Marionette shell around a Lit component
 * (docs/BACKBONE_REMOVAL_PLAN.md §3.3, apps/client/ui/shells/). A shell's
 * landmark is its own root, which renders even when the component never
 * registered (an un-upgraded tag is not an error), so every shell also names
 * a `visible` child that only the component renders, declared in the
 * component's file. A component with no DOM (#12 D3) names its tag as
 * `registered` instead, with `registeredIn` the file that defines it, and the
 * tour asserts `customElements.get(tag)`.
 */

const UI = 'apps/client/ui';

export const SCREENS = [
  // --- reached on a fresh account's own path -------------------------------
  {
    name: 'TutorialLessonsShell',
    kind: 'Shell',
    file: `${UI}/shells/tutorial_lessons_shell.ts`,
    status: 'toured',
    landmark: '#app-tutorial',
    // only <duelyst-tutorial-lessons> renders the lesson row
    visible: 'duelyst-tutorial-lessons .lessons',
    visibleDeclaredIn: `${UI}/components/tutorial/tutorial-lessons.ts`,
  },
  {
    name: 'MainMenuItemView',
    kind: 'ItemView',
    file: `${UI}/views/item/main_menu.ts`,
    status: 'toured',
    // the class declares no id/className; the root of its template does
    landmark: '.panel-menu.main-menu',
    declaredIn: `${UI}/templates/item/main_menu.hbs`,
  },
  {
    name: 'NotificationsShell',
    kind: 'Shell',
    file: `${UI}/shells/notifications_shell.ts`,
    status: 'toured',
    // always mounted by the navigation manager; empty until a notification,
    // so its own root has no box
    landmark: '#app-notifications',
    // only <duelyst-notifications> renders the region divs, which fill the
    // notifications layer
    visible: 'duelyst-notifications #app-main-notifications-region',
    visibleDeclaredIn: `${UI}/components/notifications/notifications.ts`,
  },

  // --- modals over the main menu -------------------------------------------
  {
    name: 'QuestLogShell',
    kind: 'Shell',
    file: `${UI}/shells/quest_log_shell.ts`,
    status: 'toured',
    landmark: '#quest-log',
    // the shell renders #quest-log whether or not its Lit component ever
    // registered; only <duelyst-quest-log> renders this child
    visible: 'duelyst-quest-log .modal-dialog',
    visibleDeclaredIn: `${UI}/components/quests/quest-log.ts`,
  },
  {
    name: 'ProfileShell',
    kind: 'Shell',
    file: `${UI}/shells/profile_shell.ts`,
    status: 'toured',
    landmark: '#app-profile',
    // only <duelyst-profile> renders the tab bar
    visible: 'duelyst-profile #profile_tabs',
    visibleDeclaredIn: `${UI}/components/profile/profile.ts`,
  },
  {
    name: 'BuddiesShell',
    kind: 'Shell',
    file: `${UI}/shells/buddies_shell.ts`,
    status: 'toured',
    landmark: '#app-buddies',
    // only <duelyst-buddies> renders the list's controls
    visible: 'duelyst-buddies .buddy-controls',
    visibleDeclaredIn: `${UI}/components/buddies/buddies.ts`,
  },
  {
    // shown by BuddiesShell when a buddy is picked: the tour seeds a second
    // account as the tour account's buddy first (#12 D8)
    name: 'BuddySelectionShell',
    kind: 'Shell',
    file: `${UI}/shells/buddy_selection_shell.ts`,
    status: 'toured',
    landmark: '#app-buddies .buddy-selection-shell',
    landmarkDeclares: '.buddy-selection-shell',
    // only <duelyst-buddy-selection> renders the buddy's header
    visible: 'duelyst-buddy-selection .buddy-profile',
    visibleDeclaredIn: `${UI}/components/buddies/buddy-selection.ts`,
  },

  // --- the shared dialogs (#90, dialog kit part 1) --------------------------
  // shown over the main menu in the navigation manager's overlay region
  {
    name: 'ErrorDialogShell',
    kind: 'Shell',
    file: `${UI}/shells/error_dialog_shell.ts`,
    status: 'toured',
    landmark: '#app-error-dialog',
    // only <duelyst-error-dialog> renders the dialog box
    visible: 'duelyst-error-dialog .modal-dialog',
    visibleDeclaredIn: `${UI}/components/dialogs/error-dialog.ts`,
  },
  {
    name: 'ActivityDialogShell',
    kind: 'Shell',
    file: `${UI}/shells/activity_dialog_shell.ts`,
    status: 'toured',
    landmark: '#app-activity-dialog',
    // only <duelyst-activity-dialog> renders the spinner and its label
    visible: 'duelyst-activity-dialog .dialog-content',
    visibleDeclaredIn: `${UI}/components/dialogs/activity-dialog.ts`,
  },
  {
    name: 'ConfirmDialogShell',
    kind: 'Shell',
    file: `${UI}/shells/confirm_dialog_shell.ts`,
    status: 'toured',
    landmark: '#app-confirm-dialog',
    // only <duelyst-confirm-dialog> renders the dialog box
    visible: 'duelyst-confirm-dialog .modal-dialog',
    visibleDeclaredIn: `${UI}/components/dialogs/confirm-dialog.ts`,
  },

  // --- the forms (#91, dialog kit part 2) -----------------------------------
  // shown over the main menu, each the way its caller shows it
  {
    name: 'FormPromptShell',
    kind: 'Shell',
    file: `${UI}/shells/form_prompt_shell.ts`,
    status: 'abstract',
    concrete: [
      'ChangeUsernameShell',
      'SelectUsernameShell',
      'ChangePortraitShell',
      'ChangeBattleMapShell',
      'RedeemGiftCodeShell',
      'AccountInventoryResetShell',
      'RegistrationShell',
    ],
  },
  {
    name: 'ChangeUsernameShell',
    kind: 'Shell',
    file: `${UI}/shells/change_username_shell.ts`,
    status: 'toured',
    landmark: '#app-change-username',
    // only <duelyst-change-username> renders the name field
    visible: 'duelyst-change-username .form-control.username',
    visibleDeclaredIn: `${UI}/components/forms/change-username.ts`,
  },
  {
    name: 'SelectUsernameShell',
    kind: 'Shell',
    file: `${UI}/shells/select_username_shell.ts`,
    status: 'toured',
    landmark: '#app-change-username',
    // only <duelyst-select-username> renders the name field
    visible: 'duelyst-select-username .form-control.username',
    visibleDeclaredIn: `${UI}/components/forms/select-username.ts`,
  },
  {
    name: 'ChangePortraitShell',
    kind: 'Shell',
    file: `${UI}/shells/change_portrait_shell.ts`,
    status: 'toured',
    landmark: '#app-change-portrait',
    // only <duelyst-change-portrait> renders the avatars
    visible: 'duelyst-change-portrait .portrait-container',
    visibleDeclaredIn: `${UI}/components/forms/change-portrait.ts`,
  },
  {
    name: 'ChangeBattleMapShell',
    kind: 'Shell',
    file: `${UI}/shells/change_battle_map_shell.ts`,
    status: 'toured',
    landmark: '#app-change-battlemap',
    // only <duelyst-change-battle-map> renders the "random" button
    visible: 'duelyst-change-battle-map .fa-question',
    visibleDeclaredIn: `${UI}/components/forms/change-battle-map.ts`,
  },
  {
    name: 'RedeemGiftCodeShell',
    kind: 'Shell',
    file: `${UI}/shells/redeem_gift_code_shell.ts`,
    status: 'toured',
    landmark: '#app-redeem-gift-code',
    // only <duelyst-redeem-gift-code> renders the code field
    visible: 'duelyst-redeem-gift-code .form-control.gift-code',
    visibleDeclaredIn: `${UI}/components/forms/redeem-gift-code.ts`,
  },
  {
    name: 'AccountInventoryResetShell',
    kind: 'Shell',
    file: `${UI}/shells/account_inventory_reset_shell.ts`,
    status: 'toured',
    landmark: '#app-account-wipe',
    // only <duelyst-account-inventory-reset> renders the password field
    visible: 'duelyst-account-inventory-reset .form-control.password',
    visibleDeclaredIn: `${UI}/components/forms/account-inventory-reset.ts`,
  },
  {
    name: 'RegistrationShell',
    kind: 'Shell',
    file: `${UI}/shells/registration_shell.ts`,
    status: 'toured',
    landmark: '#app-registration',
    // only <duelyst-registration> renders the referral button
    visible: 'duelyst-registration #show_friend_referral_code_button',
    visibleDeclaredIn: `${UI}/components/forms/registration.ts`,
  },

  // --- play ----------------------------------------------------------------
  {
    name: 'PlayLayout',
    file: `${UI}/views/layouts/play.ts`,
    status: 'toured',
    landmark: '#app-play',
  },
  {
    name: 'ArenaShell',
    kind: 'Shell',
    file: `${UI}/shells/arena_shell.ts`,
    status: 'toured',
    landmark: '#app-arena duelyst-arena',
    landmarkDeclares: '#app-arena',
    // no DOM (#12 D3): the Gauntlet screen is drawn entirely by cocos, so the
    // census asserts the element registered instead of a visible child, and
    // the tour waits for the element's ArenaLayer
    attached: true,
    registered: 'duelyst-arena',
    registeredIn: `${UI}/components/arena/arena.ts`,
  },
  {
    name: 'RiftShell',
    kind: 'Shell',
    file: `${UI}/shells/rift_shell.ts`,
    status: 'toured',
    landmark: '#app-rift',
    // RiftRunShell shares #app-rift; on a fresh account only <duelyst-rift-runs>
    // renders the runs list's empty state, once the runs have loaded
    visible: 'duelyst-rift-runs .rift-runs-empty-view',
    visibleDeclaredIn: `${UI}/components/rift/rift-runs.ts`,
  },
  {
    name: 'RiftRunShell',
    kind: 'Shell',
    file: `${UI}/shells/rift_run_shell.ts`,
    status: 'toured',
    // the tour account claims its free first run from RiftShell (D8), which
    // shows this shell inside its own #app-rift
    landmark: '#app-rift #app-rift duelyst-rift-run',
    landmarkDeclares: '#app-rift',
    // no DOM (#12 D3): the element renders nothing and everything visible is
    // cocos, so the census asserts the element registered instead of a
    // visible child, and the tour waits for the element's RiftLayer
    attached: true,
    registered: 'duelyst-rift-run',
    registeredIn: `${UI}/components/rift/rift-run.ts`,
  },

  // --- collection and its modes --------------------------------------------
  {
    name: 'CollectionLayout',
    file: `${UI}/views2/collection/collection.ts`,
    status: 'toured',
    landmark: '#app-collection',
  },
  {
    name: 'SelectedCardLayout',
    file: `${UI}/views2/collection/selected_card.ts`,
    status: 'toured',
    landmark: '#app-selected-card',
  },
  {
    name: 'CraftingCompositeView',
    kind: 'CompositeView',
    file: `${UI}/views2/collection/crafting.ts`,
    status: 'toured',
    landmark: '#app-crafting',
  },
  {
    name: 'DeckLayout',
    file: `${UI}/views2/collection/deck.ts`,
    status: 'toured',
    landmark: '#app-deck',
  },
  {
    name: 'DeckCardBackSelectView',
    file: `${UI}/views2/collection/deck_card_back_select.ts`,
    status: 'toured',
    landmark: '#app-deck-card-back-select',
  },

  // --- the other main-menu destinations ------------------------------------
  {
    name: 'CodexShell',
    kind: 'Shell',
    file: `${UI}/shells/codex_shell.ts`,
    status: 'toured',
    landmark: '#app-codex',
    // only <duelyst-codex> renders the chapter carousel, once the codex
    // package has loaded
    visible: 'duelyst-codex .codex-chapter-select',
    visibleDeclaredIn: `${UI}/components/codex/codex.ts`,
  },
  {
    name: 'ShopLayout',
    file: `${UI}/views2/shop/shop_layout.ts`,
    status: 'toured',
    landmark: '.shop-layout',
  },
  {
    name: 'ShopSpiritOrbsCollectionShell',
    kind: 'Shell',
    file: `${UI}/shells/shop_spirit_orbs_collection_shell.ts`,
    status: 'toured',
    // the shop's default category, in its product region (#105)
    landmark: '.shop-layout .shop-spirit-orbs-container',
    landmarkDeclares: '.shop-spirit-orbs-container',
    // only <duelyst-spirit-orbs> renders the card-set tabs
    visible: 'duelyst-spirit-orbs .sub-category-menu',
    visibleDeclaredIn: `${UI}/components/shop/spirit-orbs.ts`,
  },
  {
    name: 'WatchShell',
    kind: 'Shell',
    file: `${UI}/shells/watch_shell.ts`,
    status: 'toured',
    landmark: '#app_watch',
    // only <duelyst-watch> renders the division tabs
    visible: 'duelyst-watch #watch_tabs_division',
    visibleDeclaredIn: `${UI}/components/watch/watch.ts`,
  },
  {
    name: 'BoosterPackCollectionLayout',
    file: `${UI}/views/layouts/booster_pack_collection.ts`,
    status: 'toured',
    landmark: '#booster_pack_collection',
    // the root is zero-sized; its content is positioned absolutely
    visible: '.booster-buy',
    visibleDeclaredIn: `${UI}/templates/layouts/booster_pack_collection.hbs`,
  },
  {
    name: 'ShopSpiritOrbsModalShell',
    kind: 'Shell',
    file: `${UI}/shells/shop_spirit_orbs_modal_shell.ts`,
    status: 'toured',
    landmark: '.shop-spirit-orbs-modal',
    // shop.scss sizes only the dialog, so the root has no box of its own;
    // only <duelyst-spirit-orbs-modal> renders it (#105)
    visible: 'duelyst-spirit-orbs-modal .modal-dialog',
    visibleDeclaredIn: `${UI}/components/shop/spirit-orbs-modal.ts`,
  },

  // --- in game -------------------------------------------------------------
  {
    name: 'GameShell',
    kind: 'Shell',
    file: `${UI}/shells/game_shell.ts`,
    status: 'toured',
    landmark: '#app-game',
    // only <duelyst-game> renders the bottom bar (#103), which holds the
    // end-turn button once the game is active
    visible: '#app-game-bottombar',
    visibleDeclaredIn: `${UI}/components/game/game.ts`,
  },
  {
    // both panels: game.ts shows one per player (#99); the tour checks the
    // second one itself, since a census entry names one landmark
    name: 'GamePlayerShell',
    kind: 'Shell',
    file: `${UI}/shells/game_player_shell.ts`,
    status: 'toured',
    // the id comes from the `player` option, so the census holds the class
    landmark: '#app-game-player1-region > .player',
    landmarkDeclares: '.player',
    // only <duelyst-game-player> renders the portrait
    visible: '.general-portrait',
    visibleDeclaredIn: `${UI}/components/game-player/game-player.ts`,
  },
  {
    // game_player_shell.ts shows it for my own player; the tour opens it the way a
    // click on the general's portrait does (popoverView.show())
    name: 'MyPlayerPopoverShell',
    kind: 'Shell',
    file: `${UI}/shells/my_player_popover_shell.ts`,
    status: 'toured',
    // .my-player is also toggled on the player panel itself (game_player_shell.ts),
    // so scope to the popover region
    landmark: '.popover-region > .player-popover.my-player',
    landmarkDeclares: '.player-popover.my-player',
    // only <duelyst-player-popover> renders the categories, and the closed
    // popover is visibility: hidden, so this also proves show() opened it
    visible: '.emotes-categories',
    visibleDeclaredIn: `${UI}/components/player-popover/player-popover.ts`,
  },
  {
    name: 'OpponentPlayerPopoverShell',
    kind: 'Shell',
    file: `${UI}/shells/opponent_player_popover_shell.ts`,
    status: 'toured',
    landmark: '.popover-region > .player-popover.opponent-player',
    landmarkDeclares: '.player-popover.opponent-player',
    // the Mute row: rendered only by the component, visible only once opened
    visible: '.emotes-list-region',
    visibleDeclaredIn: `${UI}/components/player-popover/player-popover.ts`,
  },
];

export const screen = (name) => {
  const entry = SCREENS.find((s) => s.name === name);
  if (!entry) throw new Error(`no screen named ${name} in test/e2e/screens.mjs`);
  return entry;
};
