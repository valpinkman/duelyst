// pragma PKGS: game

/*
 * Marionette shell for <duelyst-game-player>, a player's panel in a game
 * (docs/BACKBONE_REMOVAL_PLAN.md §3.3, issue #99). It replaces
 * views/layouts/game_player.ts and its two subclasses, which only set the id
 * and the player: game.ts constructs this with `player: 1` or `player: 2`.
 *
 * The shell is what game.ts and the tools see: the id app-game-player1/2, the
 * class `player` with my-player / opponent-player / current-player /
 * show-player-details (game.scss positions on them), its transform, the
 * model's playerId and `popoverView`, which game.ts calls showEmote() on for
 * the AI. Its template is the tag, then the `.popover-region` the popover
 * shells (#94) show in; the tag is `display: contents`.
 *
 * Properties in: the shell reads the game session, the game layer's events
 * (turns, rollbacks, actions, card inspection and selection), resizes, the
 * ranked game's rank from Firebase, the opponent's connection and the
 * profile's show-player-details setting, and sets the element's properties.
 * The mana icons' state lives here (../components/game-player/mana-icons.ts).
 * The portrait's click and hover are delegated on the shell's root.
 */

'use strict';

// side-effect require: registers <duelyst-game-player>
require('../components/game-player/game-player');

var CONFIG = require('@duelyst/common/config');
var EventBus = require('@duelyst/common/eventbus');
var EVENTS = require('@duelyst/common/event_types');
var SDK = require('@duelyst/sdk');
var RSX = require('@duelyst/data/resources');
var UtilsPosition = require('@duelyst/common/utils/utils_position');
var UtilsEngine = require('@duelyst/common/utils/utils_engine');
var i18next = require('i18next');
var NetworkManager = require('../../networkManager');
var Scene = require('../../view/Scene');
var BottomDeckCardNode = require('../../view/nodes/cards/BottomDeckCardNode');
var Animations = require('../views/animations');
var { dbRef, onValue } = require('../../firebase');
var ProfileManager = require('../managers/profile_manager');
var ManaIcons = require('../components/game-player/mana-icons');
var OpponentPlayerPopoverShell = require('./opponent_player_popover_shell');
var MyPlayerPopoverShell = require('./my_player_popover_shell');

var GamePlayerShell = Backbone.Marionette.ItemView.extend({
  // app-game-player1 or app-game-player2, from the `player` option
  id: function () {
    return this.options.player === 2 ? 'app-game-player2' : 'app-game-player1';
  },

  className: 'player',

  template: function () {
    return '<duelyst-game-player></duelyst-game-player><div class="popover-region"></div>';
  },

  events: {
    'click .general-portrait': 'onGeneralPortraitClicked',
    'mouseenter .general-portrait': 'onGeneralPortraitStartHover',
    'mouseleave .general-portrait': 'onGeneralPortraitEndHover',
  },

  animateIn: Animations.fadeIn,
  animateOut: Animations.fadeOut,

  selectedCard: null, // card selected by this player
  inspectingCard: null, // card inspected by this player
  popoverView: null,

  _popoverRegion: null,
  _manaIcons: null,

  initialize: function (options) {
    // set player id before anything else in case it is used in initialization
    var gameSession = SDK.GameSession.current();
    var player =
      options && options.player === 2 ? gameSession.getPlayer2() : gameSession.getPlayer1();
    this.model.set('playerId', player.getPlayerId());
    this._manaIcons = [];
  },

  _playerEl: function () {
    return this.el.querySelector('duelyst-game-player');
  },

  /* region GETTERS */

  /**
   * @returns {Player} view player
   */
  getViewPlayer: function () {
    var gameLayer = Scene.getInstance().getGameLayer();
    return gameLayer && gameLayer.getPlayerById(this.model.get('playerId'));
  },

  /**
   * @returns {Player} sdk player
   */
  getSdkPlayer: function () {
    return SDK.GameSession.getInstance().getPlayerById(this.model.get('playerId'));
  },

  /**
   * @returns {Entity} general for player
   */
  getGeneral: function () {
    return SDK.GameSession.getInstance().getGeneralForPlayerId(this.model.get('playerId'));
  },

  /* endregion GETTERS */

  /* region LAYOUT */

  onResize: function () {
    var sdkPlayerId = this.getSdkPlayer().getPlayerId();
    var position;
    if (sdkPlayerId === SDK.GameSession.getInstance().getPlayer2().getPlayerId()) {
      position = UtilsEngine.getPlayer2FramePositionForCSS();
    } else {
      position = UtilsEngine.getPlayer1FramePositionForCSS();
    }
    this.setPosition(position);

    // when my player, show deck count under replace
    var el = this._playerEl();
    if (sdkPlayerId === SDK.GameSession.getInstance().getMyPlayerId()) {
      var cardsStartPosition = UtilsEngine.getCardsInHandStartPositionForCSS();
      var deckCountX = -position.x + cardsStartPosition.x - CONFIG.HAND_CARD_SIZE * 1.5 - 5.0;
      var deckCountY = -position.y + UtilsEngine.getGSIWinHeight() - cardsStartPosition.y + 10.0;
      el.deckTransform = 'translate(' + deckCountX / 10.0 + 'rem, ' + deckCountY / 10.0 + 'rem)';
    } else {
      el.deckTransform = '';
    }
  },

  setPosition: function (position) {
    if (!UtilsPosition.getPositionsAreEqual(this._position, position)) {
      this._position = position;
      if (position != null) {
        this.$el.css(
          'transform',
          'translate(' + position.x / 10.0 + 'rem, ' + position.y / 10.0 + 'rem)',
        );
      } else {
        this.$el.css('transform', '');
      }
    }
  },

  /* endregion LAYOUT */

  /* region LIFECYCLE */

  onRender: function () {
    var el = this._playerEl();
    el.portrait = this._portrait();

    // rebind player properties that do not require action state
    this.bindPlayerNonActionProperties();

    // rebind counts that update in response to actions
    this.bindPlayerByAction();
  },

  onShow: function () {
    if (!SDK.GameSession.getInstance().isChallenge()) {
      // setup player popover
      var PopoverShell =
        (!SDK.GameSession.getInstance().getIsSpectateMode() &&
          this.model.get('playerId') === SDK.GameSession.getInstance().getMyPlayerId()) ||
        SDK.GameSession.getInstance().isSandbox()
          ? MyPlayerPopoverShell
          : OpponentPlayerPopoverShell;
      this.popoverView = new PopoverShell({
        model: new Backbone.Model({ playerId: this.model.get('playerId') }),
      });
      this._popoverRegion = new Backbone.Marionette.Region({
        el: this.el.querySelector('.popover-region'),
      });
      this._popoverRegion.show(this.popoverView);
    }

    // listen to game events
    var scene = Scene.getInstance();
    var gameLayer = scene && scene.getGameLayer();
    if (gameLayer != null) {
      var gameEvents = gameLayer.getEventBus();
      this.listenTo(gameEvents, EVENTS.show_start_turn, this.onShowStartTurn);
      this.listenTo(gameEvents, EVENTS.show_rollback, this.onShowRollback);
      this.listenTo(gameEvents, EVENTS.before_show_action, this.onBeforeShowAction);
      this.listenTo(gameEvents, EVENTS.after_show_action, this.onAfterShowAction);
      this.listenTo(gameEvents, EVENTS.inspect_card_start, this.onInspectCardStart);
      this.listenTo(gameEvents, EVENTS.inspect_card_stop, this.onInspectCardStop);
      this.listenTo(gameEvents, EVENTS.game_selection_changed, this.onSelectionChanged);
    }

    // listen to global events
    this.listenTo(ProfileManager.getInstance().profile, 'change:showPlayerDetails', this.bindUser);
    this.listenTo(EventBus.getInstance(), EVENTS.resize, this.onResize);
    this.listenTo(
      NetworkManager.getInstance().getEventBus(),
      EVENTS.opponent_connection_status_changed,
      this.bindConnectionStatus,
    );

    // rebind player properties that do not require action state
    this.bindPlayerNonActionProperties();

    // rebind counts that update in response to actions
    this.bindPlayerByAction();
  },

  onDestroy: function () {
    // the layout's region destroyed the popover with it
    if (this._popoverRegion != null) {
      this._popoverRegion.empty();
      this._popoverRegion = null;
    }
    // remove firebase listener
    if (this._stopRankListener != null) {
      this._stopRankListener();
      this._stopRankListener = null;
    }
  },

  /* endregion LIFECYCLE */

  /* region EVENT LISTENERS */

  onShowStartTurn: function () {
    this.bindPlayerNonActionProperties();
  },

  onShowRollback: function () {
    this.bindPlayerNonActionProperties();
    this.bindPlayerByAction();
  },

  onBeforeShowAction: function (event) {
    // bind mana/deck before action for play card action
    if (event.action instanceof SDK.PlayCardAction) {
      this.bindMana();
      this.bindDeck();
    }
  },

  onAfterShowAction: function (event) {
    // rebind counts that update in response to actions
    this.bindGeneralHP();

    // bind mana/deck after action when not a play card action
    if (!(event.action instanceof SDK.PlayCardAction)) {
      this.bindMana();
      this.bindDeck();
    }
  },

  onInspectCardStart: function (event) {
    var scene = Scene.getInstance();
    var gameLayer = scene != null && scene.getGameLayer();
    if (gameLayer != null && gameLayer.getIsTurnForPlayer(this.getViewPlayer())) {
      var card;
      var isNewCard;
      if (event) {
        card = event.card;
        isNewCard = event.isNewCard;
      }

      // card has not been played yet, so is in hand
      if (card instanceof SDK.Card && !isNewCard && !card.getIsPlayed()) {
        this.inspectingCard = card;
        // show mana cost when not selecting a card and card is own
        if (!this.selectedCard && card.isOwnedBy(this.getSdkPlayer())) {
          this._showManaCost(card);
        }
      } else {
        // clear inspecting
        this.onInspectCardStop();
      }
    }
  },

  onInspectCardStop: function () {
    if (this.inspectingCard != null) {
      this.inspectingCard = null;

      // remove mana cost when not selecting a card
      if (!this.selectedCard) {
        this._removeManaCost();
      }
    }
  },

  onSelectionChanged: function (event) {
    var selection = event && event.selection;
    var showingManaCost;
    if (selection instanceof BottomDeckCardNode) {
      var card = selection.getSdkCard();
      if (card instanceof SDK.Card) {
        var scene = Scene.getInstance();
        var gameLayer = scene != null && scene.getGameLayer();
        if (gameLayer != null && gameLayer.getIsTurnForPlayer(this.getViewPlayer())) {
          // card has not been played yet, so is in hand
          if (!selection.getIsPlayed() && selection.isOwnedBy(this.getSdkPlayer())) {
            showingManaCost = true;
            this._showManaCost(card);
          }

          this.selectedCard = card;
        }
      }
    }

    if (!(selection instanceof BottomDeckCardNode) || !showingManaCost) {
      // stop showing selected card
      if (this.selectedCard != null) {
        this.selectedCard = null;
        this._removeManaCost();

        // inspect when there is a card waiting to be inspected
        if (this.inspectingCard) {
          this._showManaCost(this.inspectingCard);
        }
      }
    }
  },

  onGeneralPortraitClicked: function () {
    if (!SDK.GameSession.current().getIsSpectateMode() && this.popoverView != null) {
      this.popoverView.show();
    }
  },

  onGeneralPortraitStartHover: function () {
    this.$el.addClass('show-player-details');
  },

  onGeneralPortraitEndHover: function () {
    if (!ProfileManager.getInstance().profile.get('showPlayerDetails')) {
      this.$el.removeClass('show-player-details');
    }
  },

  /* endregion EVENT LISTENERS */

  /* region BINDING */

  /**
   * The general's portrait, as the old template resolved it: the layout's
   * `generalId` helper (the general in play when it has a portrait, else the
   * player's setup general), then generalPortraitHexImageForGeneralId and
   * imageForResourceScale.
   */
  _portrait: function () {
    var gameSession = SDK.GameSession.getInstance();
    var general = this.getGeneral();
    var generalId =
      general != null && general.getPortraitHexResource() != null
        ? general.getId()
        : gameSession.getPlayerSetupDataForPlayerId(this.model.get('playerId')).generalId;
    var generalCard = SDK.GameSession.getCardCaches().getCardById(generalId);
    var portraitHexResource = generalCard != null && generalCard.getPortraitHexResource();
    var path = portraitHexResource && portraitHexResource.img;
    return typeof path === 'string'
      ? RSX.getResourcePathForScale(path, CONFIG.resourceScaleCSS)
      : '';
  },

  /**
   * Binds all data that doesn't need action state.
   */
  bindPlayerNonActionProperties: function () {
    this.bindUser();
    this.bindIsCurrentPlayer();
    this.onResize();
  },

  /**
   * Binds all data that MAY use action state.
   */
  bindPlayerByAction: function () {
    this.bindGeneralHP();
    this.bindMana();
    this.bindDeck();
  },

  bindIsCurrentPlayer: function () {
    this.$el.toggleClass('current-player', !!this.getSdkPlayer().getIsCurrentPlayer());
  },

  bindUser: function () {
    var player = this.getSdkPlayer();
    // pull username from player or from my player
    this._playerEl().username =
      player.getUsername() || SDK.GameSession.getInstance().getMyPlayer().getUsername();

    // update my player or opponent player
    var isMine = player.getPlayerId() == SDK.GameSession.getInstance().getMyPlayerId();
    this.$el.toggleClass('opponent-player', !isMine);
    this.$el.toggleClass('my-player', isMine);

    // show or hide player details
    this.$el.toggleClass(
      'show-player-details',
      !!ProfileManager.getInstance().get('showPlayerDetails'),
    );

    this.bindRank();
    this.bindConnectionStatus();
  },

  bindRank: function () {
    if (this._stopRankListener != null) {
      this._stopRankListener();
      this._stopRankListener = null;
    }

    var el = this._playerEl();
    if (SDK.GameSession.getInstance().isRanked()) {
      // show rank for ranked games
      this._stopRankListener = onValue(
        dbRef('user-ranking', this.model.get('playerId'), 'current', 'rank'),
        function (snapshot) {
          try {
            var rank = snapshot.val();
            // jQuery's text() wrote null and undefined as nothing
            el.rank = rank == null ? '' : rank;
          } catch (error) {
            console.error('There was an error binding user ranking in-game.', error);
          }
        },
        { onlyOnce: true },
      );
    } else {
      // remove rank
      el.showRank = false;
    }
  },

  bindConnectionStatus: function () {
    var gameSession = SDK.GameSession.getInstance();
    // in non-multiplayer games or for my player, connection status is not relevant
    if (
      !SDK.GameType.isMultiplayerGameType(gameSession.getGameType()) ||
      gameSession.getIsSpectateMode() ||
      this.getSdkPlayer().getPlayerId() == gameSession.getMyPlayerId()
    ) {
      this._playerEl().connection = null;
    } else {
      var connected = !!NetworkManager.getInstance().isOpponentConnected;
      this._playerEl().connection = {
        connected: connected,
        message: i18next.t(connected ? 'game_ui.connected_label' : 'game_ui.disconnected_label'),
      };
    }
  },

  /**
   * Binds deck and hand counts at the last shown action.
   */
  bindDeck: function () {
    var scene = Scene.getInstance();
    var gameLayer = scene && scene.getGameLayer();
    var action = gameLayer && gameLayer.getLastShownSdkStateRecordingAction();
    var stateAtAction = this.getSdkPlayer().getActionStateRecord().getStateAtAction(action);
    var el = this._playerEl();
    el.deckCount = stateAtAction.numCards;
    el.deckMax = SDK.GameSession.getInstance().isGauntlet()
      ? CONFIG.MAX_DECK_SIZE_GAUNTLET
      : CONFIG.MAX_DECK_SIZE;
    el.handCount = stateAtAction.numCardsInHand;
    el.handMax = CONFIG.MAX_HAND_SIZE;
  },

  /**
   * Binds mana count and icons.
   */
  bindMana: function () {
    var sdkPlayer = this.getSdkPlayer();
    if (!sdkPlayer) return;
    var currMana;
    var currMaxMana;
    var isMine = sdkPlayer === SDK.GameSession.getInstance().getMyPlayer();

    if (isMine) {
      // for my player get mana direct from sdk
      // we don't want to delay showing my player's mana changes
      currMana = sdkPlayer.getRemainingMana();
      currMaxMana = sdkPlayer.getMaximumMana();
    } else {
      // for opponent player get mana from state at action
      var scene = Scene.getInstance();
      var gameLayer = scene && scene.getGameLayer();
      var action = gameLayer && gameLayer.getLastShownSdkStateRecordingAction();
      var stateAtAction = sdkPlayer.getActionStateRecord().getStateAtAction(action);
      currMana = stateAtAction.remainingMana;
      currMaxMana = stateAtAction.maximumMana;
    }

    var el = this._playerEl();
    el.manaCount = currMana;
    el.manaMax = sdkPlayer.getBaseMaximumMana();
    this._setManaIcons(
      ManaIcons.bindManaIcons(this._manaIcons, {
        currMana: currMana,
        currMaxMana: currMaxMana,
        maxMana: CONFIG.MAX_MANA,
        isMine: isMine,
      }),
    );
  },

  _showManaCost: function (card) {
    var sdkPlayer = this.getSdkPlayer();
    if (sdkPlayer && sdkPlayer === SDK.GameSession.getInstance().getMyPlayer()) {
      this._setManaIcons(
        ManaIcons.showManaCost(this._manaIcons, {
          currMaxMana: sdkPlayer.getMaximumMana(),
          maxMana: CONFIG.MAX_MANA,
          manaCost: card.getManaCost(),
          enoughMana: !!card.getDoesOwnerHaveEnoughManaToPlay(),
        }),
      );
    }
  },

  _removeManaCost: function () {
    this._setManaIcons(ManaIcons.clearManaCost(this._manaIcons));
  },

  _setManaIcons: function (icons) {
    this._manaIcons = icons;
    this._playerEl().manaIcons = icons;
  },

  bindGeneralHP: function () {
    var scene = Scene.getInstance();
    var gameLayer = scene && scene.getGameLayer();
    var action = gameLayer && gameLayer.getLastShownSdkStateRecordingAction();
    var general = this.getGeneral();
    var el = this._playerEl();
    if (general != null) {
      el.hp = general.getActionStateRecord().getStateAtAction(action).hp;
    } else {
      el.hp = 0;
    }
  },

  /* endregion BINDING */
});

module.exports = GamePlayerShell;
