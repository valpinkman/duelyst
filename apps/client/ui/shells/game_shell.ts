// pragma PKGS: game

/*
 * Marionette shell for <duelyst-game>, the in-game layout
 * (docs/BACKBONE_REMOVAL_PLAN.md §3.3, issue #103). It replaces
 * views/layouts/game.ts and its exclusive children (top bar, bottom bar,
 * choose / starting hand, followup, profile preview).
 *
 * The shell is what application.ts, the navigation manager and the tools see:
 * the id app-game, `animateIn` / `animateOut`, the class identity
 * application.ts shows and tests with getIsShowingContentViewClass(), and the
 * methods views/layouts/tutorial.ts extends (TutorialLayout =
 * GameShell.extend). Its template is the tag, which is `display: contents`.
 *
 * Marionette children stay Marionette: `player1Region` / `player2Region` show
 * the player panels (GamePlayerShell, #99) and `customOverlayRegion` the
 * tutorial's overlays. They are transition regions on the divs the element
 * renders, created in onShow once the element has rendered (synchronously,
 * with its renderNow()); a transition region appends its view
 * beside whatever else the div holds, so the profile previews the element
 * renders in the player regions and the panels never touch.
 *
 * Properties in, events out: the shell keeps all of the old layout's logic
 * outside the DOM (the game layer's and session's events, the mulligan flow,
 * the AI's emotes, tips and reminders, the turn timer, spectators, Razer
 * Chroma) and what the child views did (end turn, replay controls, the
 * opponent's connection, the preview's Firebase models and its Bootstrap
 * tooltips). Every fade the old regions ran, it runs on the element's markup.
 */

'use strict';

// side-effect require: registers <duelyst-game>
require('../components/game/game');

var _ = require('underscore');
var Animations = require('../views/animations');
var TransitionRegion = require('../views/regions/transition');
var Logger = require('@duelyst/common/logger');
var EventBus = require('@duelyst/common/eventbus');
var CONFIG = require('@duelyst/common/config');
var RSX = require('@duelyst/data/resources');
var audio_engine = require('../../audio/audio_engine');
var EVENTS = require('@duelyst/common/event_types');
var SDK = require('@duelyst/sdk');
var Scene = require('../../view/Scene');
var GameLayer = require('../../view/layers/game/GameLayer');
var UtilsEngine = require('@duelyst/common/utils/utils_engine');
var NewPlayerManager = require('../managers/new_player_manager');
var ProgressionManager = require('../managers/progression_manager');
var NavigationManager = require('../managers/navigation_manager');
var NetworkManager = require('../../networkManager');
var ProfileManager = require('../managers/profile_manager');
var ReplayEngine = require('../../replay/replayEngine');
var InstructionNode = require('../../view/nodes/cards/InstructionNode');
var DuelystFirebase = require('../extensions/duelyst_firebase');
var { dbRef } = require('../../firebase');
var i18next = require('i18next');
const Chroma = require('@duelyst/common/chroma');
var GamePlayerShell = require('./game_player_shell');

/** What the element renders where the old regions held views, by property. */
var PART = {
  chooseHand: '#app-game-choose-hand',
  startingHand: '#app-game-starting-hand',
  followup: '#app-followup',
  bottomBar: '#app-game-bottombar',
  topBar: '#app-game-topbar',
  preview1: '#app-game-player1-region > .app-game-player-profile-preview',
  preview2: '#app-game-player2-region > .app-game-player-profile-preview',
};

/**
 * Resolves when a fade made by views/animations finishes, or at once when it
 * made none; the old regions waited for the same callback.
 */
function whenFinished(animation) {
  return new Promise(function (resolve) {
    if (animation != null && typeof animation.cancel === 'function') {
      var onfinish = animation.onfinish;
      animation.onfinish = function () {
        if (onfinish != null) onfinish.apply(this, arguments);
        resolve(undefined);
      };
    } else {
      resolve(undefined);
    }
  });
}

/**
 * A profile preview as game_player_profile_preview's serializeModel and its
 * template resolved it, from the presence model and the ribbon collection.
 */
function previewData(model, collection) {
  var data = model.toJSON();
  var gameSession = SDK.GameSession.getInstance();
  var isOpponent = false;
  if (gameSession.isSinglePlayer()) {
    data.username = i18next.t('battle.your_name_default_label');
  } else {
    isOpponent = data.username != gameSession.getMyPlayer().getUsername();
  }

  if (
    (!gameSession.isRanked() &&
      NewPlayerManager.getInstance().getCurrentCoreStage().value <
        SDK.NewPlayerProgressionStageEnum.FirstGameDone.value) ||
    gameSession.isGauntlet() ||
    gameSession.isCasual()
  ) {
    // don't show division information until player has played first ranked game
    // never show division information in gauntlet and casual
    delete data.division_name;
    delete data.division_class;
  } else if (data.rank != null) {
    try {
      data.division_name = SDK.RankFactory.rankedDivisionNameForRank(data.rank).toUpperCase();
      data.division_class = SDK.RankFactory.rankedDivisionAssetNameForRank(data.rank).toLowerCase();
    } catch (ex) {
      console.error(ex);
    }
  }

  var scaled = function (path) {
    return typeof path === 'string'
      ? RSX.getResourcePathForScale(path, CONFIG.resourceScaleCSS)
      : '';
  };

  return {
    username: data.username == null ? '' : String(data.username),
    isOpponent: !!isOpponent,
    portrait: scaled(SDK.CosmeticsFactory.profileIconForIdentifier(data.portrait_id).img),
    divisionName: data.division_name || null,
    divisionClass: data.division_class || null,
    ladderPosition: data.ladder_position || null,
    ribbons: collection.map(function (ribbon) {
      var ribbonData = SDK.RibbonFactory.ribbonForIdentifier(ribbon.get('ribbon_id'));
      return {
        img: scaled(ribbonData.rsx.img),
        description: ribbonData.description,
        count: ribbon.get('count'),
      };
    }),
  };
}

var GameShell = Backbone.Marionette.ItemView.extend({
  id: 'app-game',

  template: function () {
    return '<duelyst-game></duelyst-game>';
  },

  animateIn: Animations.fadeIn,
  animateOut: Animations.fadeOut,

  // transition regions on the element's divs, created in onShow
  player1Region: null,
  player2Region: null,
  customOverlayRegion: null,

  _hasShownBattlePetTip: false,
  _aiHasShownGG: false,
  _aiHasShownGLHF: false,
  _numTurnsSinceSignatureCardUsed: -1,
  _remindSignatureCardTimeoutId: null,
  _numTurnsSinceReplaceUsed: -1,
  _remindReplaceCardTimeoutId: null,
  _spectatorNotificationTimeout: null,
  _chooseHandListening: false,
  _previewSources: null,
  _partTokens: null,

  /* region INITIALIZATION */

  initialize: function () {
    this._numTurnsSinceSignatureCardUsed = -1;
    this._numTurnsSinceReplaceUsed = -1;
    this._previewSources = {};
    this._partTokens = {};
    this.listenTo(this, 'game-choose-hand-confirm', this.showSubmitChosenHand);
  },

  /* endregion INITIALIZATION */

  /* region ELEMENT */

  _gameEl: function () {
    return this.el.querySelector('duelyst-game');
  },

  _part: function (name) {
    var el = this._gameEl();
    return el != null ? el.querySelector(PART[name]) : null;
  },

  /**
   * Shows a part, as the old region's show() did: rendered, then faded in when
   * the old view faded in. Resolves when it has.
   */
  _showPart: function (name, value, fadeIn) {
    var el = this._gameEl();
    this._partTokens[name] = (this._partTokens[name] || 0) + 1;
    el[name] = value;
    return el.updateComplete.then(
      function () {
        var node = this._part(name);
        if (node == null) return;
        var $node = $(node);
        // a part shown again while it was fading out is the same node
        Animations.stop.call($node);
        $node.css('visibility', '');
        if (fadeIn) return whenFinished(Animations.fadeIn.call($node));
      }.bind(this),
    );
  },

  /**
   * Removes a part, as the old region's empty() did: faded out first when the
   * old view faded out. Resolves once it is gone.
   */
  _hidePart: function (name, fadeOut) {
    var el = this._gameEl();
    if (el == null || el[name] == null || el[name] === false) return Promise.resolve();
    var token = (this._partTokens[name] = (this._partTokens[name] || 0) + 1);
    var clear = function () {
      if (this._partTokens[name] === token && !this.isDestroyed) {
        el[name] = name === 'topBar' ? false : null;
      }
    }.bind(this);
    var node = this._part(name);
    if (fadeOut && node != null) {
      return whenFinished(Animations.fadeOut.call($(node))).then(clear);
    }
    clear();
    return Promise.resolve();
  },

  _updatePart: function (name, changes) {
    var el = this._gameEl();
    if (el != null && el[name] != null) {
      el[name] = Object.assign({}, el[name], changes);
    }
  },

  /* endregion ELEMENT */

  /* region LAYOUT */

  onResize: function () {
    var startPosition = UtilsEngine.getCardsInHandStartPositionForCSS();
    var endPosition = UtilsEngine.getCardsInHandEndPositionForCSS();
    var startX = startPosition.x - CONFIG.HAND_CARD_SIZE * 0.5;
    var endX = endPosition.x;

    var el = this._gameEl();
    el.timer = Object.assign({}, el.timer, {
      containerStyle:
        'transform: translate(' +
        startX / 10.0 +
        'rem, ' +
        (-startPosition.y - CONFIG.HAND_CARD_SIZE * 0.5) / 10.0 +
        'rem); width: ' +
        (endX - startX) / 10.0 +
        'rem;',
    });

    this._positionBottomBar();
  },

  _emptyContent: function () {
    this._emptyCentralContent();
    this._emptyPlayerContent();
  },
  _emptyCentralContent: function () {
    this._hidePart('chooseHand', true);
    this._hidePart('startingHand', true);
    this._hidePart('topBar', false);
    this._hideBottomBar();
  },
  _emptyPlayerContent: function () {
    if (this.player1Region != null) this.player1Region.empty();
    if (this.player2Region != null) this.player2Region.empty();
    this._removePreviews();
  },
  _emptyOverlay: function () {
    this._hidePart('followup', true);
    if (this.customOverlayRegion != null) this.customOverlayRegion.empty();
  },

  /* endregion LAYOUT */

  /* region MARIONETTE EVENTS */

  onRender: function () {
    this.onResize();
    this.listenTo(NetworkManager.getInstance().spectators, 'add', this.onSpectatorJoined);
    this.listenTo(NetworkManager.getInstance().spectators, 'remove', this.onSpectatorLeft);
  },

  /** The element's DOM events, as the shell's own. */
  _relay: function (e) {
    this.trigger(e.type, e.detail || {});
  },

  onShow: function () {
    var el = this._gameEl();
    // the regions need the element's divs now, not a microtask later
    el.renderNow();
    this._createRegions();

    this._relayBound = this._relay.bind(this);
    [
      'game-choose-hand-confirm',
      'game-submit-turn',
      'game-submit-turn-hover',
      'game-replay-pause',
      'game-replay-play',
      'game-replay-speed',
      'game-replay-real-time',
    ].forEach(function (type) {
      this.el.addEventListener(type, this._relayBound);
    }, this);
    this.listenTo(this, 'game-submit-turn', this.onClickSubmitTurn);
    this.listenTo(this, 'game-submit-turn-hover', this.onHoverSubmitTurn);
    this.listenTo(this, 'game-replay-pause', this.onReplayPause);
    this.listenTo(this, 'game-replay-play', this.onReplayPlay);
    this.listenTo(this, 'game-replay-speed', this.onIncreaseReplaySpeed);
    this.listenTo(this, 'game-replay-real-time', this.onReplayRealTimeModeChange);

    // listen to game events
    var gameSessionEvents = SDK.GameSession.getInstance().getEventBus();
    this.listenTo(gameSessionEvents, EVENTS.status, this.onGameStatusChanged);
    this.listenTo(gameSessionEvents, EVENTS.turn_time, this.onTurnTimeChanged);
    this.listenTo(gameSessionEvents, EVENTS.end_turn, this.onSessionEndTurn);

    var scene = Scene.getInstance();
    var gameLayer = scene && scene.getGameLayer();
    if (gameLayer != null) {
      var gameEvents = gameLayer.getEventBus();
      this.listenTo(gameEvents, EVENTS.show_active_game, this.onShowActiveGame);
      this.listenTo(gameEvents, EVENTS.before_show_game_over, this.onBeforeShowGameOver);
      this.listenTo(gameEvents, EVENTS.show_game_over, this.onShowGameOver);
      this.listenTo(gameEvents, EVENTS.show_end_turn, this.onShowEndTurn);
      this.listenTo(gameEvents, EVENTS.show_start_turn, this._updateSubmitTurnState);
      this.listenTo(gameEvents, EVENTS.show_rollback, this._updateSubmitTurnState);
      this.listenTo(gameEvents, EVENTS.before_show_step, this._updateSubmitTurnState);
      this.listenTo(gameEvents, EVENTS.after_show_start_turn, this.onAfterShowStartTurn);
      this.listenTo(gameEvents, EVENTS.after_show_step, this.onAfterShowStep);
      this.listenTo(gameEvents, EVENTS.followup_card_start, this.onGameFollowupCardStart);
      this.listenTo(gameEvents, EVENTS.followup_card_stop, this.onGameFollowupCardStop);
      this.listenTo(gameEvents, EVENTS.inspect_card_start, this.onInspectCardStart);
      this.listenTo(gameEvents, EVENTS.inspect_card_stop, this.onInspectCardStop);
    }

    if (SDK.GameSession.getInstance().getIsSpectateMode()) {
      var replayEvents = ReplayEngine.getInstance().getEventBus();
      this.listenTo(replayEvents, EVENTS.replay_started, this._updateReplayControlPlaying);
      this.listenTo(replayEvents, EVENTS.replay_paused, this._updateReplayControlPlaying);
      this.listenTo(replayEvents, EVENTS.replay_resumed, this._updateReplayControlPlaying);
    }

    // the choose / starting hand dialogs' opponent connection
    this.listenTo(
      NetworkManager.getInstance().getEventBus(),
      EVENTS.opponent_connection_status_changed,
      this._updateOpponentConnection,
    );

    // listen to global events
    this.listenTo(EventBus.getInstance(), EVENTS.resize, this.onResize);

    this.showNextStepInGameSetup();

    this.onResize();
  },

  _createRegions: function () {
    var el = this._gameEl();
    var region = function (selector) {
      return new TransitionRegion({ el: el.querySelector(selector) });
    };
    this.player1Region = region('#app-game-player1-region');
    this.player2Region = region('#app-game-player2-region');
    this.customOverlayRegion = region('#app-game-custom-overlay-region');
  },

  _regions: function () {
    return [this.player1Region, this.player2Region, this.customOverlayRegion].filter(function (r) {
      return r != null;
    });
  },

  // a LayoutView prepared its regions' views for destroy; so does the shell
  prepareForDestroy: function () {
    this._regions().forEach(function (r) {
      r.prepareForDestroy();
    });
    Backbone.Marionette.ItemView.prototype.prepareForDestroy.call(this);
  },

  // and removed its regions first, with no animation (transition.ts)
  destroy: function () {
    if (!this.isDestroyed) {
      this._regions().forEach(function (r) {
        Backbone.Marionette.triggerMethodOn(r, 'before:remove');
        r.empty();
        Backbone.Marionette.triggerMethodOn(r, 'remove');
      });
    }
    return Backbone.Marionette.ItemView.prototype.destroy.apply(this, arguments);
  },

  onDestroy: function () {
    this._clearInspectCardHideProfilesTimeout();
    this._stopReminderTimeouts();
    clearTimeout(this._spectatorNotificationTimeout);
    this._removePreviews();
    if (this._relayBound != null) {
      [
        'game-choose-hand-confirm',
        'game-submit-turn',
        'game-submit-turn-hover',
        'game-replay-pause',
        'game-replay-play',
        'game-replay-speed',
        'game-replay-real-time',
      ].forEach(function (type) {
        this.el.removeEventListener(type, this._relayBound);
      }, this);
    }
    this.stopListening(
      SDK.GameSession.getInstance().getEventBus(),
      EVENTS.action,
      this.onDrawStartingHand,
    );
  },

  /* endregion MARIONETTE EVENTS */

  /* region EVENT LISTENERS */

  onGameStatusChanged: function (event) {
    // defer so the current call stack can complete
    // this allows promises to resolve before we check statuses
    _.defer(
      function () {
        // when mulligan is done and we need to go to the next step in game setup
        if (event && event.from == SDK.GameStatus.new && event.to == SDK.GameStatus.active) {
          var scene = Scene.getInstance();
          var gameLayer = scene && scene.getGameLayer();
          if (gameLayer != null) {
            // if still choosing starting hand, skip
            if (
              gameLayer.getStatus() <= GameLayer.STATUS.CHOOSE_HAND &&
              gameLayer.getStatus() !== GameLayer.STATUS.TRANSITIONING_TO_DRAW_HAND
            ) {
              this.showNextStepInGameSetup();
            } else {
              // wait until engine is at least showing starting hand
              gameLayer.whenStatus(GameLayer.STATUS.STARTING_HAND).then(
                function () {
                  this.showNextStepInGameSetup();
                }.bind(this),
              );
            }
          }
        }
      }.bind(this),
    );
  },

  onGameFollowupCardStart: function (event) {
    if (!SDK.GameSession.getInstance().getIsSpectateMode()) {
      var followupCard = event.card;
      // fade content out temporarily
      Animations.fadeOut.call($(this._gameEl().querySelector('#app-game-content')), 0.0);
      var utilityView = NavigationManager.getInstance().getUtilityView();
      if (utilityView != null) {
        Animations.fadeOut.call(utilityView, 0.0);
      }

      // show (game_followup had no animateIn)
      this._showPart(
        'followup',
        {
          description: followupCard instanceof SDK.Card ? 'Choose a Target' : '',
          // don't show skip or cancel in tutorial
          showButtons: !SDK.GameSession.getInstance().isTutorial(),
        },
        false,
      );
    }
  },

  onGameFollowupCardStop: function (event) {
    if (!SDK.GameSession.getInstance().getIsSpectateMode()) {
      // remove
      this._hidePart('followup', true);

      // restore faded regions
      Animations.fadeIn.call($(this._gameEl().querySelector('#app-game-content')));
      var utilityView = NavigationManager.getInstance().getUtilityView();
      if (utilityView != null) {
        Animations.fadeIn.call(utilityView);
      }
    }
  },

  onShowActiveGame: function () {
    var gameLayer = Scene.getInstance().getGameLayer();
    if (gameLayer != null) {
      // show bloodborn spell tip if user has never seen it
      if (!NewPlayerManager.getInstance().getHasSeenBloodbornSpellInfo()) {
        var myPlayerLayer = gameLayer.getMyPlayerLayer();
        var mySignatureCardNode = myPlayerLayer.getSignatureCardNode();
        if (!mySignatureCardNode.getIsDisabled()) {
          // flag as having seen tip
          NewPlayerManager.getInstance().setHasSeenBloodbornSpellInfo();

          // assemble text
          var owner = gameLayer.getMyPlayer().getSdkPlayer();
          var cooldown =
            SDK.GameSession.getInstance().getNumberOfPlayerTurnsUntilPlayerActivatesSignatureCard(
              owner,
              true,
            );
          var text = i18next.t('new_player_experience.bloodborn_message', { count: cooldown });

          // show instruction
          var direction =
            owner.getPlayerId() === SDK.GameSession.getInstance().getPlayer2Id()
              ? InstructionNode.DIRECTION_RIGHT
              : InstructionNode.DIRECTION_LEFT;
          gameLayer.showInstructionForSdkNode(
            mySignatureCardNode,
            text,
            null,
            CONFIG.INSTRUCTIONAL_LONG_DURATION,
            false,
            direction,
          );
        }
      }
    }
  },

  onBeforeShowGameOver: function (event) {
    this._stopReminderTimeouts();

    if (
      !Scene.getInstance().getGameLayer().getIsActive() &&
      !Scene.getInstance().getGameLayer().getIsTransitioningToActive()
    ) {
      this._emptyCentralContent();
      this._emptyOverlay();
    } else if (SDK.GameSession.getInstance().isSinglePlayer() && !this._aiHasShownGG) {
      // ai should send player gg as soon as game session is over
      this._aiHasShownGG = true;
      this.showAIEmote(SDK.CosmeticsLookup.Emote.TextGG);
    }
  },

  onShowGameOver: function (event) {
    this._emptyContent();
    this._emptyOverlay();
  },

  onShowEndTurn: function () {
    this._stopReminderTimeouts();
    this.hideTurnTimerBar();
    this._updateSubmitTurnState();
  },

  _stopReminderTimeouts: function () {
    if (this._remindSignatureCardTimeoutId != null) {
      clearTimeout(this._remindSignatureCardTimeoutId);
      this._remindSignatureCardTimeoutId = null;
    }
    if (this._remindReplaceCardTimeoutId != null) {
      clearTimeout(this._remindReplaceCardTimeoutId);
      this._remindReplaceCardTimeoutId = null;
    }
  },

  onAfterShowStartTurn: function () {
    if (CONFIG.razerChromaEnabled) {
      if (Scene.getInstance().getGameLayer().getIsMyTurn()) {
        Chroma.flashActionThrottled(CONFIG.razerChromaIdleColor, 50, 2).then(() => {
          Chroma.setAll(CONFIG.razerChromaIdleColor);
        });
      } else {
        // enemy color just white, we might want to make this dynamic based on enemy faction
        const color = new Chroma.Color('FFFFFF');
        Chroma.flashActionThrottled(color, 50, 2).then(() => {
          Chroma.setAll(color);
        });
      }
    }
    if (
      CONFIG.showInGameTips &&
      !SDK.GameSession.getInstance().getIsSpectateMode() &&
      !SDK.GameSession.getInstance().isChallenge() &&
      Scene.getInstance().getGameLayer().getIsMyTurn()
    ) {
      // increment reminder counters
      var gameLayer = Scene.getInstance().getGameLayer();
      if (gameLayer != null) {
        var myPlayer = gameLayer.getMyPlayer();
        var sdkPlayer = myPlayer.getSdkPlayer();
        if (sdkPlayer.getCurrentSignatureCard() != null && sdkPlayer.getIsSignatureCardActive()) {
          this._numTurnsSinceSignatureCardUsed++;
        } else {
          this._numTurnsSinceSignatureCardUsed = -1;
        }
        if (sdkPlayer.getDeck().getCanReplaceCardThisTurn()) {
          this._numTurnsSinceReplaceUsed++;
        } else {
          this._numTurnsSinceReplaceUsed = -1;
        }
      }

      var delay = CONFIG.REMINDER_DELAY;

      // show signature card reminder as needed
      if (
        this._remindSignatureCardTimeoutId == null &&
        this._numTurnsSinceSignatureCardUsed >=
          CONFIG.NUM_TURNS_BEFORE_SHOW_SIGNATURE_CARD_REMINDER &&
        ProgressionManager.getInstance().getGameCount() <
          CONFIG.NUM_GAMES_TO_SHOW_SIGNATURE_CARD_REMINDER
      ) {
        this._remindSignatureCardTimeoutId = setTimeout(
          function () {
            this._remindSignatureCardTimeoutId = null;
            var gameLayer = Scene.getInstance().getGameLayer();
            if (gameLayer != null && gameLayer.getIsMyTurn()) {
              var myPlayerLayer = gameLayer.getMyPlayerLayer();
              var mySignatureCardNode = myPlayerLayer.getSignatureCardNode();
              var text = 'Remember, your [Bloodbound Spell] is very powerful.';
              var direction =
                gameLayer.getMyPlayerId() === SDK.GameSession.getInstance().getPlayer2Id()
                  ? InstructionNode.DIRECTION_RIGHT
                  : InstructionNode.DIRECTION_LEFT;
              gameLayer.showInstructionForSdkNode(
                mySignatureCardNode,
                text,
                null,
                CONFIG.INSTRUCTIONAL_LONG_DURATION,
                false,
                direction,
              );
            }
          }.bind(this),
          delay * 1000.0,
        );

        // delay in case we're also showing replace reminder
        delay += CONFIG.INSTRUCTIONAL_LONG_DURATION;
      }

      // show replace reminder as needed
      if (
        this._remindReplaceCardTimeoutId == null &&
        this._numTurnsSinceReplaceUsed >= CONFIG.NUM_TURNS_BEFORE_SHOW_REPLACE_REMINDER &&
        ProgressionManager.getInstance().getGameCount() < CONFIG.NUM_GAMES_TO_SHOW_REPLACE_REMINDER
      ) {
        this._remindReplaceCardTimeoutId = setTimeout(
          function () {
            this._remindReplaceCardTimeoutId = null;
            var gameLayer = Scene.getInstance().getGameLayer();
            if (gameLayer != null && gameLayer.getIsMyTurn()) {
              var bottomDeckLayer = gameLayer.getBottomDeckLayer();
              var replaceNode = bottomDeckLayer.getReplaceNode();
              var replacePosition = replaceNode.getPosition();
              replacePosition.y += replaceNode.height * 0.55;
              var text = 'Remember, you can [Replace] cards from your action bar.';
              gameLayer.showInstructionAtPosition(
                replacePosition,
                text,
                null,
                CONFIG.INSTRUCTIONAL_LONG_DURATION,
                false,
                InstructionNode.DIRECTION_DOWN,
              );
            }
          }.bind(this),
          delay * 1000.0,
        );
      }
    }
  },

  onAfterShowStep: function (e) {
    var step = e && e.step;
    if (step != null) {
      var action = step.getAction();

      // reset reminder counters on my actions
      if (action.getOwnerId() === SDK.GameSession.getInstance().getMyPlayerId()) {
        if (action instanceof SDK.PlaySignatureCardAction) {
          this._numTurnsSinceSignatureCardUsed = -1;
        } else if (action instanceof SDK.ReplaceCardFromHandAction) {
          this._numTurnsSinceReplaceUsed = -1;
        }
      }

      // show battle pet tip once per game if user has never seen it
      var hasNotSeenBattlePetInfo = !NewPlayerManager.getInstance().getHasSeenBattlePetInfo();
      var hasNotSeenBattlePetReminder =
        !NewPlayerManager.getInstance().getHasSeenBattlePetReminder();
      var needsBattlePetTip =
        !this._hasShownBattlePetTip && (hasNotSeenBattlePetInfo || hasNotSeenBattlePetReminder);
      var gameLayer;
      var battlePetNode;
      var text;
      var direction;
      var position;
      var winRect;
      if (
        needsBattlePetTip &&
        action instanceof SDK.ApplyCardToBoardAction &&
        action.getCard().getRaceId() === SDK.Races.BattlePet
      ) {
        gameLayer = Scene.getInstance().getGameLayer();
        if (gameLayer != null) {
          battlePetNode = gameLayer.getNodeForSdkCard(action.getCard());
          if (battlePetNode != null) {
            // flag as having seen tip
            this._hasShownBattlePetTip = true;
            if (hasNotSeenBattlePetInfo) {
              NewPlayerManager.getInstance().setHasSeenBattlePetInfo();
            } else if (hasNotSeenBattlePetReminder) {
              NewPlayerManager.getInstance().setHasSeenBattlePetReminder();
            }

            // assemble text
            text =
              'This is a [Battle Pet]. At the start of' +
              (battlePetNode.getSdkCard().isOwnedByMyPlayer() ? ' your' : " its owner's") +
              ' turn, it will act on its own!';

            // show instruction
            position = battlePetNode.getPosition();
            winRect = UtilsEngine.getGSIWinRect();
            if (position.x > winRect.x + winRect.width * 0.5) {
              direction = InstructionNode.DIRECTION_RIGHT;
            } else {
              direction = InstructionNode.DIRECTION_LEFT;
            }
            gameLayer.showInstructionForSdkNode(
              battlePetNode,
              text,
              null,
              CONFIG.INSTRUCTIONAL_LONG_DURATION,
              false,
              direction,
            );
          }
        }
      } else if (
        !NewPlayerManager.getInstance().getHasSeenBattlePetActionNotification() &&
        action.getIsAutomatic() &&
        action.getSource() != null &&
        action.getSource().getRaceId() === SDK.Races.BattlePet
      ) {
        gameLayer = Scene.getInstance().getGameLayer();
        if (gameLayer != null) {
          battlePetNode = gameLayer.getNodeForSdkCard(action.getSource());
          if (battlePetNode != null) {
            // flag as having seen tip
            NewPlayerManager.getInstance().setHasSeenBattlePetActionNotification();

            // assemble text
            text = 'Remember, a [Battle Pet] will act on its own!';

            // show instruction
            position = battlePetNode.getPosition();
            winRect = UtilsEngine.getGSIWinRect();
            if (
              position.x > winRect.x + winRect.width * 0.5 ||
              action.getSourcePosition().x < action.getTargetPosition().x
            ) {
              direction = InstructionNode.DIRECTION_RIGHT;
            } else {
              direction = InstructionNode.DIRECTION_LEFT;
            }
            gameLayer.showInstructionForSdkNode(
              battlePetNode,
              text,
              null,
              CONFIG.INSTRUCTIONAL_SHORT_DURATION,
              false,
              direction,
            );
          }
        }
      }
    }
  },

  onTurnTimeChanged: function (event) {
    this.updateTurnTimerBar(event && Math.ceil(event.time));
  },

  onInspectCardStart: function () {
    this._clearInspectCardHideProfilesTimeout();
    if (!this._hidingPlayerProfilePreviews) {
      this._hidingPlayerProfilePreviews = true;
      ['preview1', 'preview2'].forEach(function (name) {
        var node = this._part(name);
        if (node != null) Animations.fadeOut.call($(node), 100);
      }, this);
    }
  },

  onInspectCardStop: function () {
    if (this._hidingPlayerProfilePreviews) {
      this._clearInspectCardHideProfilesTimeout();

      this._clearInspectCardHideProfilesTimeoutId = setTimeout(
        function () {
          this._hidingPlayerProfilePreviews = false;
          ['preview1', 'preview2'].forEach(function (name) {
            var node = this._part(name);
            if (node != null) Animations.fadeIn.call($(node), 100);
          }, this);
        }.bind(this),
        500,
      );
    }
  },

  _clearInspectCardHideProfilesTimeout: function () {
    if (this._clearInspectCardHideProfilesTimeoutId != null) {
      clearTimeout(this._clearInspectCardHideProfilesTimeoutId);
      this._clearInspectCardHideProfilesTimeoutId = null;
    }
  },

  /* endregion EVENT LISTENERS */

  /* region STATES */

  showNextStepInGameSetup: function () {
    Logger.module('UI').log('GameShell.showNextStepInGameSetup');
    if (SDK.GameSession.getInstance().isActive()) {
      return this.showActiveGame();
    } else {
      // show bottom bar for spectate mode immediately
      if (SDK.GameSession.getInstance().getIsSpectateMode()) {
        this._showBottomBar();
      }

      // highlight generals
      Scene.getInstance().getGameLayer().highlightGenerals();

      // when in sandbox mode and my player has starting hand but opponent does not
      if (SDK.GameSession.getInstance().isSandbox()) {
        var myPlayer = SDK.GameSession.current().getMyPlayer();
        var opponentPlayer = SDK.GameSession.current().getOpponentPlayer();
        if (myPlayer.getHasStartingHand() && !opponentPlayer.getHasStartingHand()) {
          // reset game layer status to new
          Scene.getInstance().getGameLayer().resetStatus();

          // swap test user id so we can mulligan for other player
          if (myPlayer.getPlayerId() !== opponentPlayer.getPlayerId()) {
            SDK.GameSession.getInstance().setUserId(opponentPlayer.getPlayerId());
          } else {
            SDK.GameSession.getInstance().setUserId(myPlayer.getPlayerId());
          }
        }
      }

      // show starting or choose hand
      if (SDK.GameSession.current().getMyPlayer().getHasStartingHand()) {
        return this.showStartingHand();
      } else {
        return this.showChooseHand();
      }
    }
  },

  /** The opponent's connection as the hand dialogs show it, or null for none. */
  _opponentConnected: function () {
    var gameSession = SDK.GameSession.getInstance();
    if (
      !SDK.GameType.isMultiplayerGameType(gameSession.getGameType()) ||
      gameSession.getIsSpectateMode()
    ) {
      // in non-multiplayer game, no need to show opponent connection status
      return null;
    }
    return !!NetworkManager.getInstance().isOpponentConnected;
  },

  _updateOpponentConnection: function () {
    var connected = this._opponentConnected();
    this._updatePart('chooseHand', { opponentConnected: connected });
    this._updatePart('startingHand', { opponentConnected: connected });
  },

  /**
   * The tutorial hides the mulligan's confirm button until the required cards
   * are picked (it called the old choose-hand view's setConfirmButtonVisibility).
   */
  setChooseHandConfirmVisibility: function (visible) {
    if (this._chooseHandListening) {
      this._updatePart('chooseHand', { confirmVisible: !!visible });
    }
  },

  showChooseHand: function () {
    Logger.module('UI').log('GameShell.showChooseHand');
    var allPromises = [];

    // always show cards for choose hand
    allPromises.push(Scene.getInstance().getGameLayer().showChooseHand());

    if (!SDK.GameSession.current().getIsSpectateMode()) {
      // listen for submit
      this._chooseHandListening = true;

      // show choose hand UI
      allPromises.push(
        this._showPart(
          'chooseHand',
          {
            opponentConnected: this._opponentConnected(),
            showConfirm: !SDK.GameSession.getInstance().getIsSpectateMode(),
            confirmVisible: true,
          },
          true,
        ),
      );
    } else {
      // spectators do not show choose hand UI
      this._chooseHandListening = false;

      // set status on game layer to assume hand was submitted
      Scene.getInstance().getGameLayer().showSubmitChosenHand();
    }

    // wait to hear from the server about new cards
    this.listenTo(
      SDK.GameSession.getInstance().getEventBus(),
      EVENTS.action,
      this.onDrawStartingHand,
    );

    var gameSession = SDK.GameSession.getInstance();
    if (SDK.GameType.isNetworkGameType(gameSession.getGameType())) {
      // my player
      var myPlayerId = gameSession.getMyPlayerId();
      var myRibbonCollection;
      if (gameSession.isGauntlet() || gameSession.isCasual()) {
        // never show ribbons information in gauntlet and casual
        myRibbonCollection = new Backbone.Collection();
      } else {
        myRibbonCollection = new DuelystFirebase.Collection(null, {
          firebase: dbRef('user-ribbons', myPlayerId),
        });
      }
      var myProfile;
      if (ProfileManager.getInstance().get('id') === myPlayerId) {
        myProfile = new Backbone.Model(ProfileManager.getInstance().profile.get('presence'));
      } else {
        myProfile = new DuelystFirebase.Model(null, {
          firebase: dbRef('users', myPlayerId, 'presence'),
        });
      }
      allPromises.push(
        this._showPreview(
          gameSession.getPlayer2Id() === myPlayerId ? 2 : 1,
          myProfile,
          myRibbonCollection,
        ),
      );

      // opponent player
      if (SDK.GameType.isMultiplayerGameType(gameSession.getGameType())) {
        var opponentPlayerId = gameSession.getOpponentPlayerId();
        var opponentRibbonCollection;
        if (gameSession.isGauntlet() || gameSession.isCasual()) {
          // never show ribbons information in gauntlet and casual
          opponentRibbonCollection = new Backbone.Collection();
        } else {
          opponentRibbonCollection = new DuelystFirebase.Collection(null, {
            firebase: dbRef('user-ribbons', opponentPlayerId),
          });
        }
        var opponentProfile = new DuelystFirebase.Model(null, {
          firebase: dbRef('users', opponentPlayerId, 'presence'),
        });
        allPromises.push(
          this._showPreview(
            gameSession.getPlayer2Id() === opponentPlayerId ? 2 : 1,
            opponentProfile,
            opponentRibbonCollection,
          ),
        );
      }
    }

    return Promise.all(allPromises);
  },

  showSubmitChosenHand: function () {
    if (!this._chooseHandListening) return;

    // create an action to set the starting hand based on selected mulligan cards
    var mulliganIndices = Scene.getInstance().getGameLayer().getMulliganIndices();
    var drawStartingHandAction = SDK.GameSession.getInstance()
      .getMyPlayer()
      .actionDrawStartingHand(mulliganIndices);

    // submit chosen hand to server to get new cards
    var submitted = SDK.GameSession.getInstance().submitExplicitAction(drawStartingHandAction);

    // update UI if submitted
    Logger.module('UI').log(
      'GameShell.showSubmitChosenHand ->',
      mulliganIndices,
      'submitted?',
      submitted,
    );
    if (submitted) {
      // stop listening for submit
      this._chooseHandListening = false;

      // remove choose hand dialog
      this._hidePart('chooseHand', true);

      // show submit chosen hand in engine
      Scene.getInstance().getGameLayer().showSubmitChosenHand();
    }
  },

  onDrawStartingHand: function (event) {
    var action = event.action;

    if (
      action instanceof SDK.DrawStartingHandAction &&
      action.ownerId === SDK.GameSession.getInstance().getMyPlayerId()
    ) {
      Logger.module('UI').log('GameShell.onDrawStartingHand', action.mulliganIndices);
      this.stopListening(
        SDK.GameSession.getInstance().getEventBus(),
        EVENTS.action,
        this.onDrawStartingHand,
      );

      // show next step once we've transitioned to starting hand
      Scene.getInstance()
        .getGameLayer()
        .showDrawStartingHand(action.mulliganIndices)
        .then(
          function () {
            this.showNextStepInGameSetup();
          }.bind(this),
        );
    }
  },

  showStartingHand: function () {
    Logger.module('UI').log('GameShell.showStartingHand');
    this.stopListening(
      SDK.GameSession.getInstance().getEventBus(),
      EVENTS.action,
      this.onDrawStartingHand,
    );

    // the middle region emptied itself first: the choose hand dialog fades out
    // while this fades in
    this._chooseHandListening = false;
    this._hidePart('chooseHand', true);
    return Promise.all([
      Scene.getInstance().getGameLayer().showStartingHand(),
      this._showPart('startingHand', { opponentConnected: this._opponentConnected() }, true),
    ]);
  },

  showActiveGame: function () {
    Logger.module('UI').log('GameShell.showActiveGame');
    this.stopListening(
      SDK.GameSession.getInstance().getEventBus(),
      EVENTS.action,
      this.onDrawStartingHand,
    );

    this._chooseHandListening = false;
    this._hidePart('chooseHand', true);
    this._hidePart('startingHand', true);

    var showActiveGamePromise;
    var gameLayer = Scene.getInstance().getGameLayer();
    if (gameLayer) {
      // when in sandbox mode, swap test user id back to profile user id
      if (SDK.GameSession.getInstance().isSandbox()) {
        gameLayer.whenIsStatusForActiveGame().then(
          function () {
            SDK.GameSession.getInstance().setUserId(
              SDK.GameSession.getInstance().getPlayer1().playerId,
            );
          }.bind(this),
        );
      }

      // show the active game
      gameLayer.showActiveGame();
      showActiveGamePromise = gameLayer
        .whenStatus(GameLayer.STATUS.ACTIVE)
        .then(
          function () {
            if (this.isDestroyed) return;
            // the panels replace the previews in the player regions
            this._removePreviews();

            // when the bottom deck (hand) is active, show the rest of the UI
            var uiPromises = [
              this.player1Region.show(
                new GamePlayerShell({
                  player: 1,
                  model: new Backbone.Model(),
                  collection: new Backbone.Collection(),
                }),
              ),
              this.player2Region.show(
                new GamePlayerShell({
                  player: 2,
                  model: new Backbone.Model(),
                  collection: new Backbone.Collection(),
                }),
              ),
              // game_top_bar had no animateIn
              this._showPart('topBar', true, false),
            ];
            if (!SDK.GameSession.getInstance().getIsSpectateMode()) {
              uiPromises.push(this._showBottomBar());
            }
            return Promise.all(uiPromises);
          }.bind(this),
        )
        .then(
          function () {
            // ai should send player glhf on show
            if (
              SDK.GameSession.getInstance().isActive() &&
              SDK.GameSession.getInstance().isSinglePlayer() &&
              !this._aiHasShownGLHF &&
              !SDK.GameSession.getInstance().getIsSpectateMode()
            ) {
              this._aiHasShownGLHF = true;
              this.showAIEmote(SDK.CosmeticsLookup.Emote.TextGLHF);
            }
          }.bind(this),
        );
    } else {
      showActiveGamePromise = Promise.resolve();
    }

    return showActiveGamePromise;
  },

  showAIEmote: function (emoteId) {
    var aiPlayerLayout;
    if (
      this.player1Region.currentView &&
      this.player1Region.currentView.model.get('playerId') === CONFIG.AI_PLAYER_ID
    ) {
      aiPlayerLayout = this.player1Region.currentView;
    } else if (
      this.player2Region.currentView &&
      this.player2Region.currentView.model.get('playerId') === CONFIG.AI_PLAYER_ID
    ) {
      aiPlayerLayout = this.player2Region.currentView;
    }
    if (aiPlayerLayout != null) {
      aiPlayerLayout.popoverView.showEmote(emoteId);
    }
  },

  /* endregion STATES */

  /* region PROFILE PREVIEWS */

  /**
   * A player's profile preview in their region, kept up to date with its
   * Firebase presence and ribbons as the old composite view re-rendered.
   */
  _showPreview: function (player, model, collection) {
    var name = 'preview' + player;
    this._stopPreview(name);
    var source = { model: model, collection: collection };
    this._previewSources[name] = source;
    var refresh = function () {
      if (this._previewSources[name] !== source) return;
      var el = this._gameEl();
      el[name] = previewData(model, collection);
      el.updateComplete.then(this._bindTooltips.bind(this, name));
    }.bind(this);
    this.listenTo(model, 'change', refresh);
    this.listenTo(collection, 'add remove reset change sort', refresh);
    refresh();
    // game_player_profile_preview had no animateIn
    return this._gameEl().updateComplete;
  },

  _bindTooltips: function (name) {
    var node = this._part(name);
    if (node != null) {
      $(node)
        .find("[data-toggle='tooltip']")
        .tooltip('destroy')
        .tooltip({ container: CONFIG.OVERLAY_SELECTOR, trigger: 'hover' });
    }
  },

  _stopPreview: function (name) {
    var source = this._previewSources[name];
    if (source != null) {
      this.stopListening(source.model);
      this.stopListening(source.collection);
      this._previewSources[name] = null;
      var node = this._part(name);
      if (node != null) $(node).find("[data-toggle='tooltip']").tooltip('destroy');
      $('.tooltip').remove();
    }
  },

  _removePreviews: function () {
    var el = this._gameEl();
    ['preview1', 'preview2'].forEach(function (name) {
      this._stopPreview(name);
      if (el != null) el[name] = null;
    }, this);
  },

  /* endregion PROFILE PREVIEWS */

  /* region BOTTOM BAR */

  _showBottomBar: function () {
    var el = this._gameEl();
    if (el.bottomBar != null && this._bottomBarShown) return Promise.resolve();
    this._bottomBarShown = true;
    var gameSession = SDK.GameSession.getInstance();
    var mode = 'turn';
    if (gameSession.getIsSpectateMode()) {
      mode = gameSession.getIsReplay() ? 'replay' : 'none';
    }
    var promise = this._showPart(
      'bottomBar',
      {
        mode: mode,
        turn: {
          label: i18next.t('battle.turn_button_label_enemy_turn'),
          myTurn: false,
          enemyTurn: false,
          finished: false,
        },
        replay: {
          playing: null,
          speed: '1.0x',
          realTime: false,
        },
        controlStyle: '',
      },
      true,
    );
    this._updateControls();
    this._positionBottomBar();
    return promise;
  },

  _hideBottomBar: function () {
    this._bottomBarShown = false;
    return this._hidePart('bottomBar', true);
  },

  _positionBottomBar: function () {
    if (!this._bottomBarShown) return;
    var endPosition = UtilsEngine.getCardsInHandEndPositionForCSS();
    var style = '';
    if (SDK.GameSession.getInstance().getIsSpectateMode()) {
      if (SDK.GameSession.getInstance().getIsReplay()) {
        style =
          'transform: translate(' +
          (endPosition.x - 60.0) / 10.0 +
          'rem, ' +
          (-endPosition.y + CONFIG.HAND_CARD_SIZE * 0.35) / 10.0 +
          'rem);';
      }
    } else {
      style =
        'transform: translate(' +
        (endPosition.x - 10.0) / 10.0 +
        'rem, ' +
        (-endPosition.y + CONFIG.HAND_CARD_SIZE * 0.35) / 10.0 +
        'rem);';
    }
    this._updatePart('bottomBar', { controlStyle: style });
  },

  _updateControls: function () {
    if (SDK.GameSession.getInstance().getIsSpectateMode()) {
      this._updateReplayControlPlaying();
      this._updateReplayControlSpeed();
      this._updateReplayRealTimeMode();
    } else {
      this._updateSubmitTurnState();
    }
  },

  _setTurnButton: function (turn) {
    var bar = this._gameEl().bottomBar;
    if (this._bottomBarShown && bar != null) {
      this._updatePart('bottomBar', { turn: Object.assign({}, bar.turn, turn) });
    }
  },

  _setReplay: function (replay) {
    var bar = this._gameEl().bottomBar;
    if (this._bottomBarShown && bar != null) {
      this._updatePart('bottomBar', { replay: Object.assign({}, bar.replay, replay) });
    }
  },

  onSessionEndTurn: function () {
    if (this._bottomBarShown) this._setSubmitTurnButtonToEnemyState();
  },

  onClickSubmitTurn: function () {
    var gameLayer = Scene.getInstance().getGameLayer();
    var gameSession = SDK.GameSession.getInstance();

    if (
      gameSession.isChallenge() &&
      gameSession.getChallenge() != null &&
      gameSession.getChallenge().usesResetTurn &&
      !gameSession.isOver()
    ) {
      audio_engine
        .current()
        .play_effect_for_interaction(RSX.sfx_ui_confirm.audio, CONFIG.CONFIRM_SFX_PRIORITY);
      gameSession.getChallenge().challengeReset();
    } else if (gameLayer && gameLayer.getIsMyTurn() && !gameLayer.getPlayerSelectionLocked()) {
      gameSession.submitExplicitAction(gameSession.actionEndTurn());
    } else {
      audio_engine
        .current()
        .play_effect_for_interaction(RSX.sfx_ui_error.audio, CONFIG.ERROR_SFX_PRIORITY);
    }
  },

  onHoverSubmitTurn: function (detail) {
    var gameLayer = Scene.getInstance().getGameLayer();
    if (detail && detail.over) {
      audio_engine.current().play_effect(RSX.sfx_ui_in_game_hover.audio);
      if (gameLayer && CONFIG.SHOW_UNUSED_ENTITIES) {
        gameLayer.tagUnusedEntities();
      }
    } else if (gameLayer && CONFIG.SHOW_UNUSED_ENTITIES) {
      gameLayer.removeUnusedEntitiesTags();
    }
  },

  onReplayPause: function () {
    if (SDK.GameSession.getInstance().getIsSpectateMode()) {
      ReplayEngine.getInstance().pause();
    }
  },

  onReplayPlay: function () {
    if (SDK.GameSession.getInstance().getIsSpectateMode()) {
      ReplayEngine.getInstance().resume();
    }
  },

  onIncreaseReplaySpeed: function () {
    if (CONFIG.replayActionSpeedModifier == 2.0) {
      CONFIG.replayActionSpeedModifier = 1.0;
    } else {
      CONFIG.replayActionSpeedModifier += 0.5;
    }

    if (this._updateAllActionsSpeedModifiersDebounced == null) {
      this._updateAllActionsSpeedModifiersDebounced = _.debounce(function () {
        cc.director
          .getActionManager()
          .setAllActionsSpeedModifiers(CONFIG.replayActionSpeedModifier);
      }, 300);
    }
    this._updateAllActionsSpeedModifiersDebounced();

    this._updateReplayControlSpeed();
  },

  onReplayRealTimeModeChange: function (detail) {
    var checked = !!(detail && detail.checked);
    CONFIG.replaysCullDeadtime = !checked;
    this._setReplay({ realTime: checked });

    // update replay timing for current step
    ReplayEngine.getInstance().updateTimeForPlayingStep();
  },

  _updateReplayControlSpeed: function () {
    if (SDK.GameSession.getInstance().getIsSpectateMode()) {
      this._setReplay({ speed: CONFIG.replayActionSpeedModifier.toFixed(1) + 'x' });
    }
  },

  _updateReplayControlPlaying: function () {
    if (SDK.GameSession.getInstance().getIsSpectateMode()) {
      this._setReplay({ playing: !!ReplayEngine.getInstance().isPlaying() });
    }
  },

  _updateReplayRealTimeMode: function () {
    if (SDK.GameSession.getInstance().getIsSpectateMode()) {
      this._setReplay({ realTime: !CONFIG.replaysCullDeadtime });
    }
  },

  _updateSubmitTurnState: function () {
    if (this._bottomBarShown && !SDK.GameSession.getInstance().getIsSpectateMode()) {
      var gameLayer = Scene.getInstance().getGameLayer();
      var gameSession = SDK.GameSession.getInstance();

      // If in a challenge with reset turn, show reset turn, else if it's my turn show my turn, else show enemy turn
      if (
        gameSession.isChallenge() &&
        gameSession.getChallenge() != null &&
        gameSession.getChallenge().usesResetTurn
      ) {
        this._setSubmitTurnButtonToResetOTKState();
      } else if (
        !(gameLayer && gameLayer.getIsMyTurn()) ||
        gameSession.getCurrentTurn().getEnded()
      ) {
        this._setSubmitTurnButtonToEnemyState();
      } else {
        this._setSubmitTurnButtonToMyState();
      }
    }
  },

  _setSubmitTurnButtonToMyState: function () {
    this._setTurnButton({
      label: i18next.t('battle.turn_button_label_end_turn'),
      myTurn: true,
      // check if player is finished (i.e. nothing left to do)
      finished: this.getIsPlayerFinished(),
      enemyTurn: false,
    });
  },

  _setSubmitTurnButtonToResetOTKState: function () {
    var gameSession = SDK.GameSession.current();
    this._setTurnButton({
      label: i18next.t('battle.turn_button_label_restart_turn'),
      myTurn: !gameSession.isOver(),
      // check if player is finished (i.e. nothing left to do)
      finished: this.getIsPlayerFinished(),
      enemyTurn: false,
    });
  },

  getIsPlayerFinished: function () {
    var player = SDK.GameSession.getInstance().getCurrentPlayer();

    // check if player can:
    // - replace a card
    // - play signature card
    // - play a card in hand
    var canUseCard = false;
    var deck = player.getDeck();
    if (deck.getCanReplaceCardThisTurn()) {
      canUseCard = true;
    } else {
      var signatureCard = player.getCurrentSignatureCard();
      if (
        signatureCard != null &&
        signatureCard.getDoesOwnerHaveEnoughManaToPlay() &&
        player.getIsSignatureCardActive()
      ) {
        canUseCard = true;
      } else {
        var handCards = deck.getCardsInHand();
        if (handCards && handCards.length > 0) {
          for (var i = 0, il = handCards.length; i < il; i++) {
            var card = handCards[i];
            if (card && card.getDoesOwnerHaveEnoughManaToPlay()) {
              canUseCard = true;
              break;
            }
          }
        }
      }
    }

    return !canUseCard && Scene.getInstance().getGameLayer().getReadyEntityNodes().length === 0;
  },

  _setSubmitTurnButtonToEnemyState: function () {
    this._setTurnButton({
      label: i18next.t('battle.turn_button_label_enemy_turn'),
      myTurn: false,
      finished: false,
      enemyTurn: true,
    });
  },

  /* endregion BOTTOM BAR */

  /* region TURN TIMER */

  updateTurnTimerBar: function (time) {
    const isOpponentTurn =
      SDK.GameSession.getInstance().getCurrentPlayer() !==
      SDK.GameSession.getInstance().getMyPlayer();
    time = Math.ceil((time || 0) - CONFIG.TURN_DURATION_LATENCY_BUFFER);
    var el = this._gameEl();
    if (time <= CONFIG.TURN_TIME_SHOW) {
      var timer = Object.assign({}, el.timer, { active: true, opponent: isOpponentTurn });

      var timePct = (time - 1.0) / CONFIG.TURN_TIME_SHOW;
      if (timePct < 0) {
        timer.barTransform = 'translateX(100%) scaleX(0)';
        el.timer = timer;
      } else {
        timer.barTransform = 'translateX(100%) scaleX(-' + timePct + ')';
        el.timer = timer;
        audio_engine.current().play_effect(RSX.sfx_ui_turn_time.audio, false);
        if (CONFIG.razerChromaEnabled) {
          // see game.scss .timer-bar for color definitions
          if (isOpponentTurn) {
            Chroma.flashTurnTimer(timePct, new Chroma.Color('E22A00'));
          } else {
            Chroma.flashTurnTimer(timePct, new Chroma.Color('00AAFD'));
          }
        }
      }
    } else {
      this.hideTurnTimerBar();
    }
  },

  hideTurnTimerBar: function () {
    var el = this._gameEl();
    if (el.timer.active) {
      el.timer = Object.assign({}, el.timer, {
        active: false,
        barTransform: 'translateX(100%) scaleX(-1)',
      });
    }
  },

  /* endregion TURN TIMER */

  /* region SPECTATORS */

  onSpectatorJoined: function (spectatorModel) {
    if (spectatorModel.get('playerId') === ProfileManager.getInstance().get('id')) {
      this.showSpectatorNotification(spectatorModel.get('username') + ' is now spectating');
    }
  },

  onSpectatorLeft: function (spectatorModel) {
    if (spectatorModel.get('playerId') === ProfileManager.getInstance().get('id')) {
      this.showSpectatorNotification(spectatorModel.get('username') + ' has left');
    }
  },

  _spectatorNode: function () {
    return this._gameEl().querySelector('#spectator_notification');
  },

  showSpectatorNotification: function (message) {
    var el = this._gameEl();
    el.spectator = { shown: true, text: message, count: null };
    el.updateComplete.then(
      function () {
        if (this.isDestroyed) return;
        this._spectatorNode().animate(
          [
            { opacity: 0.0, transform: 'translateY(-2rem)' },
            { opacity: 1.0, transform: 'translateY(0rem)' },
          ],
          {
            duration: 500,
            delay: 0.0,
            fill: 'forwards',
          },
        );
      }.bind(this),
    );
    clearTimeout(this._spectatorNotificationTimeout);
    this._spectatorNotificationTimeout = setTimeout(
      function () {
        var animation = this._spectatorNode().animate(
          [
            { opacity: 1.0, transform: 'translateY(0rem)' },
            { opacity: 0.0, transform: 'translateY(2rem)' },
          ],
          {
            duration: 300,
            delay: 0.0,
            fill: 'forwards',
          },
        );

        animation.onfinish = this.showSpectatorStatus.bind(this);
      }.bind(this),
      3000,
    );
  },

  showSpectatorStatus: function () {
    if (this.isDestroyed) return;
    var count = NetworkManager.getInstance().spectators.length;
    if (count > 0) {
      var el = this._gameEl();
      el.spectator = { shown: true, text: '', count: count };
      this._spectatorNode().animate(
        [
          { opacity: 0.0, transform: 'translateY(-2rem)' },
          { opacity: 1.0, transform: 'translateY(0rem)' },
        ],
        {
          duration: 100,
          delay: 0.0,
          fill: 'forwards',
        },
      );
    }
  },

  /* endregion SPECTATORS */
});

module.exports = GameShell;
