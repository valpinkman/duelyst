// pragma PKGS: booster_opening

'use strict';

var Logger = require('@duelyst/common/logger');
var CONFIG = require('@duelyst/common/config');
var EventBus = require('@duelyst/common/eventbus');
var EVENTS = require('@duelyst/common/event_types');
var RSX = require('@duelyst/data/resources');
var PKGS = require('@duelyst/data/packages');
var SDK = require('@duelyst/sdk');
var Scene = require('../../../view/Scene');
var Analytics = require('@duelyst/common/analytics');
var Animations = require('../animations');
var audio_engine = require('../../../audio/audio_engine');
var BoosterPackOpeningLayer = require('../../../view/layers/booster/BoosterPackOpeningLayer');
var TransitionRegion = require('../regions/transition');
var BoosterPackCollectionLayoutTemplate = require('../../templates/layouts/booster_pack_collection.hbs');
var InventoryManager = require('../../managers/inventory_manager');
var BoosterPacksCompositeView = require('../composite/booster_packs');
var ActivityDialogShell = require('../../shells/activity_dialog_shell');
var NavigationManager = require('../../managers/navigation_manager');
var SoundEffectSequence = require('../../../audio/SoundEffectSequence');
var ErrorDialogShell = require('../../shells/error_dialog_shell');
var ShopSpiritOrbsModalShell = require('../../shells/shop_spirit_orbs_modal_shell');

// cubic-bezier equivalents of the easings velocity-animate took by name;
// velocity's default was jQuery's "swing", i.e. ease-in-out-sine
var EASE_IN_SINE = 'cubic-bezier(0.47, 0, 0.745, 0.715)';
var EASE_SWING = 'cubic-bezier(0.445, 0.05, 0.55, 0.95)';

/*
 * velocity drove the booster pack transform from a per-frame `progress` callback,
 * which the Web Animations API has no equivalent of. Sampling the same functions
 * into one keyframe per frame reproduces them: the effect easing transforms
 * progress before the keyframes are read, so keyframe i is what velocity would
 * have drawn at tweenValue i / TWEEN_STEPS.
 */
var TWEEN_STEPS = 60;

function packTransform(x, y, scale) {
  return (
    'translateX(' + Math.round(x) + 'px) translateY(' + Math.round(y) + 'px) scale(' + scale + ')'
  );
}

/** Spiral path from `radius` away at angle `theta` in to (deltaX, deltaY). */
function spiralKeyframes(deltaX, deltaY, radius, theta, spin) {
  var keyframes = [];
  for (var i = 0; i <= TWEEN_STEPS; i++) {
    var tweenValue = i / TWEEN_STEPS;
    var r = radius * (1.0 - tweenValue);
    var t = spin * tweenValue * tweenValue * tweenValue;
    keyframes.push({
      transform: packTransform(
        deltaX - r * Math.cos(theta + t),
        deltaY - r * Math.sin(theta + t),
        1.0,
      ),
    });
  }
  return keyframes;
}

/** Random shake around (deltaX, deltaY), optionally ramping the shake and scale in. */
function shakeKeyframes(deltaX, deltaY, magnitude, scaleStart, scaleEnd, rampIn) {
  var keyframes = [];
  for (var i = 0; i <= TWEEN_STEPS; i++) {
    var tweenValue = i / TWEEN_STEPS;
    var jitter = rampIn ? tweenValue : 1.0;
    keyframes.push({
      transform: packTransform(
        deltaX + (Math.random() * magnitude - magnitude * 0.5) * jitter,
        deltaY + (Math.random() * magnitude - magnitude * 0.5) * jitter,
        scaleStart + (scaleEnd - scaleStart) * tweenValue,
      ),
    });
  }
  return keyframes;
}

var BoosterPackCollectionLayout = Backbone.Marionette.LayoutView.extend({
  _resetPackPromise: null,
  _boosterPacksCompositeViews: null,
  _coreSetBoosterPacksCompositeView: null,
  _shimzarSetBoosterPacksCompositeView: null,
  _firstwatchSetBoosterPacksCompositeView: null,
  _wartechSetBoosterPacksCompositeView: null,
  _combinedUnlockablesSetBoosterPacksCompositeView: null,
  _fateSetBoosterPacksCompositeView: null,
  _unlockedBoosterPackAnimation: null,

  id: 'booster_pack_collection',

  template: BoosterPackCollectionLayoutTemplate,

  regions: {
    boosterPacksDispenserRegion: {
      selector: '.booster-packs-dispenser',
      regionClass: TransitionRegion,
    },
    boosterPacksDispenserRegion2: {
      selector: '.booster-packs-dispenser-2',
      regionClass: TransitionRegion,
    },
    boosterPacksDispenserRegion3: {
      selector: '.booster-packs-dispenser-3',
      regionClass: TransitionRegion,
    },
    boosterPacksDispenserRegion4: {
      selector: '.booster-packs-dispenser-4',
      regionClass: TransitionRegion,
    },
    boosterPacksDispenserRegion5: {
      selector: '.booster-packs-dispenser-5',
      regionClass: TransitionRegion,
    },
    boosterPacksDispenserRegion6: {
      selector: '.booster-packs-dispenser-6',
      regionClass: TransitionRegion,
    },
    boosterPacksDispenserRegion7: {
      selector: '.booster-packs-dispenser-7',
      regionClass: TransitionRegion,
    },
    boosterPacksDispenserRegion8: {
      selector: '.booster-packs-dispenser-8',
      regionClass: TransitionRegion,
    },
  },

  ui: {
    $boosterPacksControls: '.booster-packs-controls',
    $boosterPackUnlock: '.booster-pack-unlock',
    $boosterPacksDispenserRegion2: '.booster-packs-dispenser-2',
    $boosterPacksDispenserRegion3: '.booster-packs-dispenser-3',
    $boosterPacksDispenserRegion4: '.booster-packs-dispenser-4',
    $boosterPacksDispenserRegion5: '.booster-packs-dispenser-5',
    $boosterPacksDispenserRegion6: '.booster-packs-dispenser-6',
    $boosterPacksDispenserRegion7: '.booster-packs-dispenser-7',
    $boosterPacksDispenserRegion8: '.booster-packs-dispenser-8',
  },

  events: {
    'click .booster-buy': 'onClickBoosterBuy',
  },

  animateIn: Animations.fadeIn,
  animateOut: Animations.fadeOut,

  _userNavLockId: 'BoosterCollectionUserNavLockId',
  _locked: false,
  _draggingBoosterPackEl: null,

  initialize: function () {
    this._boosterPacksCompositeViews = [];
    this._resetPackPromise = Promise.resolve();
  },

  getRequiredResources: function () {
    return Backbone.Marionette.LayoutView.prototype.getRequiredResources
      .call(this)
      .concat(PKGS.getPkgForIdentifier('booster_opening'));
  },

  onShow: function () {
    // analytics call
    Analytics.page('Booster Packs', { path: '/#booster_packs' });

    this._coreSetBoosterPacksCompositeView = new BoosterPacksCompositeView({
      model: new Backbone.Model({ cardSet: SDK.CardSet.Core }),
      collection: new Backbone.Collection(),
    });
    this._boosterPacksCompositeViews.push(this._coreSetBoosterPacksCompositeView);
    this.boosterPacksDispenserRegion.show(this._coreSetBoosterPacksCompositeView);

    this._shimzarSetBoosterPacksCompositeView = new BoosterPacksCompositeView({
      model: new Backbone.Model({ cardSet: SDK.CardSet.Shimzar }),
      collection: new Backbone.Collection(),
    });
    this._boosterPacksCompositeViews.push(this._shimzarSetBoosterPacksCompositeView);
    this.boosterPacksDispenserRegion2.show(this._shimzarSetBoosterPacksCompositeView);

    // TODO: reorder indexes

    this._firstwatchSetBoosterPacksCompositeView = new BoosterPacksCompositeView({
      model: new Backbone.Model({ cardSet: SDK.CardSet.FirstWatch }),
      collection: new Backbone.Collection(),
    });
    this._boosterPacksCompositeViews.push(this._firstwatchSetBoosterPacksCompositeView);
    this.boosterPacksDispenserRegion5.show(this._firstwatchSetBoosterPacksCompositeView);

    this._wartechSetBoosterPacksCompositeView = new BoosterPacksCompositeView({
      model: new Backbone.Model({ cardSet: SDK.CardSet.Wartech }),
      collection: new Backbone.Collection(),
    });
    this._boosterPacksCompositeViews.push(this._wartechSetBoosterPacksCompositeView);
    this.boosterPacksDispenserRegion6.show(this._wartechSetBoosterPacksCompositeView);

    this._combinedUnlockablesSetBoosterPacksCompositeView = new BoosterPacksCompositeView({
      model: new Backbone.Model({ cardSet: SDK.CardSet.CombinedUnlockables }),
      collection: new Backbone.Collection(),
    });
    this._boosterPacksCompositeViews.push(this._combinedUnlockablesSetBoosterPacksCompositeView);
    this.boosterPacksDispenserRegion7.show(this._combinedUnlockablesSetBoosterPacksCompositeView);

    this._fateSetBoosterPacksCompositeView = new BoosterPacksCompositeView({
      model: new Backbone.Model({ cardSet: SDK.CardSet.Coreshatter }),
      collection: new Backbone.Collection(),
    });
    this._boosterPacksCompositeViews.push(this._fateSetBoosterPacksCompositeView);
    this.boosterPacksDispenserRegion8.show(this._fateSetBoosterPacksCompositeView);

    this.listenTo(
      InventoryManager.getInstance().boosterPacksCollection,
      'add remove',
      this.onBoosterPacksCollectionChanged,
    );
    this.onBoosterPacksCollectionChanged();

    this.setLocked(true);

    this.whenRequiredResourcesReady().then(
      function (requestId) {
        if (!this.getAreResourcesValid(requestId)) return; // resources invalidated/unloaded

        this.ui.$boosterPackUnlock.droppable({
          activate: this.onBoosterPackStartDragging.bind(this),
          deactivate: this.onBoosterPackStopDragging.bind(this),
          out: this.onBoosterPackOut.bind(this),
          over: this.onBoosterPackOver.bind(this),
          drop: this.onBoosterPackDropped.bind(this),
        });

        this.setLocked(false);
      }.bind(this),
    );
  },

  onDestroy: function () {
    // always unlock user navigation
    NavigationManager.getInstance().requestUserTriggeredNavigationUnlocked(this._userNavLockId);

    this._coreSetBoosterPacksCompositeView = null;

    if (this._unlockedBoosterPackEl != null) {
      this._stopUnlockedBoosterPackAnimation();
      this._unlockedBoosterPackEl = null;
    }
  },

  /** Replaces the old velocity-animate "stop" call on the unlocked booster pack. */
  _stopUnlockedBoosterPackAnimation: function () {
    if (this._unlockedBoosterPackAnimation != null) {
      this._unlockedBoosterPackAnimation.cancel();
      this._unlockedBoosterPackAnimation = null;
    }
  },

  setLocked: function (val) {
    if (this._locked !== val) {
      this._locked = val;
      this._updateBoosterPacksControls();
      for (var i = 0, il = this._boosterPacksCompositeViews.length; i < il; i++) {
        var boosterPackCompositeView = this._boosterPacksCompositeViews[i];
        boosterPackCompositeView.setLocked(val);
      }
    }
  },

  _updateBoosterPacksControls: function () {
    if (this._locked) {
      this.ui.$boosterPacksControls.removeClass('active');
    } else {
      this.ui.$boosterPacksControls.addClass('active');
    }
  },

  onBoosterPacksCollectionChanged: function () {
    if (InventoryManager.getInstance().getBoosterPacksBySet(SDK.CardSet.Shimzar) == 0) {
      this.ui.$boosterPacksDispenserRegion2.addClass('hide');
    } else {
      this.ui.$boosterPacksDispenserRegion2.removeClass('hide');
    }
    if (InventoryManager.getInstance().getBoosterPacksBySet(SDK.CardSet.FirstWatch) == 0) {
      this.ui.$boosterPacksDispenserRegion5.addClass('hide');
    } else {
      this.ui.$boosterPacksDispenserRegion5.removeClass('hide');
    }
    if (InventoryManager.getInstance().getBoosterPacksBySet(SDK.CardSet.Wartech) == 0) {
      this.ui.$boosterPacksDispenserRegion6.addClass('hide');
    } else {
      this.ui.$boosterPacksDispenserRegion6.removeClass('hide');
    }
    if (InventoryManager.getInstance().getBoosterPacksBySet(SDK.CardSet.CombinedUnlockables) == 0) {
      this.ui.$boosterPacksDispenserRegion7.addClass('hide');
    } else {
      this.ui.$boosterPacksDispenserRegion7.removeClass('hide');
    }
  },

  onBoosterPackStartDragging: function (e, ui) {
    if (!this._locked && this._draggingBoosterPackEl == null) {
      Logger.module('UI').log('BoosterPackCollectionLayout::onBoosterPackStartDragging');
      var boosterPack = ui.draggable;
      this._draggingBoosterPackEl = boosterPack;
      this._draggingBoosterPackEl.addClass('booster-pack-dragging');
      this.ui.$boosterPackUnlock.addClass('booster-pack-dragging');

      // reset visuals
      var scene = Scene.getInstance();
      var boosterLayer = scene && scene.getContent();
      if (boosterLayer instanceof BoosterPackOpeningLayer) {
        boosterLayer.showResetPack();
        boosterLayer.showEnergyBall();
      }

      // sfx sequence
      if (this._sfxSequence != null) {
        this._sfxSequence.stop();
        this._sfxSequence = null;
      }
      this._sfxSequence = new SoundEffectSequence();
      this._sfxSequence.addSoundEffect(RSX.sfx_ui_booster_huming_head.audio);
      this._sfxSequence.addSoundEffect(RSX.sfx_ui_booster_humming_loop.audio, true);
      this._sfxSequence.play();
    }
  },

  onBoosterPackStopDragging: function (e, ui) {
    var boosterPack = ui.draggable;
    if (!this._locked || this._draggingBoosterPackEl === boosterPack) {
      Logger.module('UI').log('BoosterPackCollectionLayout::onBoosterPackStopDragging');
      this._draggingBoosterPackEl.removeClass('booster-pack-dragging');
      this._draggingBoosterPackEl = null;
      this.ui.$boosterPackUnlock.removeClass('booster-pack-dragging');

      // end the sequence
      if (this._sfxSequence != null) {
        this._sfxSequence.stop();
        this._sfxSequence = null;
      }

      // play humming tail
      audio_engine.current().play_effect(RSX.sfx_ui_booster_huming_tail.audio);
    }
  },

  onBoosterPackOver: function (e, ui) {
    var boosterPack = ui.draggable;
    if (!this._locked || this._draggingBoosterPackEl === boosterPack) {
      Logger.module('UI').log('BoosterPackCollectionLayout::onBoosterPackOver');
      this._draggingBoosterPackEl.addClass('booster-pack-over');
      this.ui.$boosterPackUnlock.addClass('booster-pack-over');
    }
  },

  onBoosterPackOut: function (e, ui) {
    var boosterPack = ui.draggable;
    if (!this._locked || this._draggingBoosterPackEl === boosterPack) {
      Logger.module('UI').log('BoosterPackCollectionLayout::onBoosterPackOut');
      this._draggingBoosterPackEl.removeClass('booster-pack-over');
      this.ui.$boosterPackUnlock.removeClass('booster-pack-over');
    }
  },

  onBoosterPackDropped: function (e, ui) {
    var boosterPack = ui.draggable;
    if (!this._locked || this._draggingBoosterPackEl === boosterPack) {
      Logger.module('UI').log('BoosterPackCollectionLayout::onBoosterPackDropped');
      this._unlockedBoosterPackEl = this._draggingBoosterPackEl;
      var boosterPackId = this._unlockedBoosterPackEl.attr('id');

      this._unlockedBoosterPackEl
        .removeClass('booster-pack-over')
        .addClass('booster-pack-unlocked');
      this.ui.$boosterPackUnlock.removeClass('booster-pack-over').addClass('booster-pack-unlocked');

      // lock booster packs and navigation
      NavigationManager.getInstance().requestUserTriggeredNavigationLocked(this._userNavLockId);
      this.setLocked(true);

      // unlock pack immediately
      var unlockedBoosterPackCards;
      var requestUnlockPromise = InventoryManager.getInstance()
        .unlockBoosterPack(boosterPackId)
        .then(function (response) {
          var unlockedBoosterPackModel = new Backbone.Model(response);
          unlockedBoosterPackCards = unlockedBoosterPackModel.get('cards');
        })
        .catch(function (errorMessage) {
          EventBus.getInstance().trigger(EVENTS.ajax_error, errorMessage);
        });

      // show pre-unlock immediately
      var animateUnlockPromise;
      var scene = Scene.getInstance();
      var boosterLayer = scene && scene.getContent();
      if (boosterLayer instanceof BoosterPackOpeningLayer) {
        animateUnlockPromise = boosterLayer.showUnlockPack();
      } else {
        animateUnlockPromise = Promise.resolve();
      }

      // animate pack immediately
      if (this._unlockedBoosterPackEl.draggable('instance') != null) {
        this._unlockedBoosterPackEl.draggable('option', 'revert', false).draggable('disable');
      }
      var droppable = this.ui.$boosterPackUnlock;
      var droppableOffset = droppable.offset();
      var boosterPackOffset = this._unlockedBoosterPackEl.offset();
      var sourceX = boosterPackOffset.left;
      var sourceY = boosterPackOffset.top;
      var targetX =
        droppableOffset.left +
        (droppable.outerWidth(true) - this._unlockedBoosterPackEl.width()) * 0.5 -
        this.ui.$boosterPacksControls.outerWidth();
      var targetY =
        droppableOffset.top +
        (droppable.outerHeight(true) - this._unlockedBoosterPackEl.height()) * 0.5;
      var deltaX = targetX - sourceX;
      var deltaY = targetY - sourceY;
      var scaleOffset = 0.25;
      var currentScale = 1.0;
      var shakeMagnitude = 10.0;
      var rampAnimation = null;
      var animatePackPromise = new Promise(
        function (resolve, reject) {
          // spiral path to center
          var radius = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
          var theta = Math.atan2(deltaY, deltaX);
          var spin = -(Math.PI * 0.5 + Math.random() * Math.PI * 0.5);

          // el.animate() is a single element API; velocity animated the collection
          var packEl = this._unlockedBoosterPackEl[0];
          this._stopUnlockedBoosterPackAnimation();
          if (packEl == null) {
            resolve();
            return;
          }

          var spiralAnimation = packEl.animate(
            spiralKeyframes(deltaX, deltaY, radius, theta, spin),
            { duration: 500.0, easing: EASE_IN_SINE, fill: 'forwards' },
          );
          this._unlockedBoosterPackAnimation = spiralAnimation;
          spiralAnimation.onfinish = function () {
            // start shake/scale loop; velocity queued the endless shake behind the
            // ramp, so chain it explicitly or the two would run at once
            rampAnimation = packEl.animate(
              shakeKeyframes(deltaX, deltaY, shakeMagnitude, 1.0, 1.0 + scaleOffset, true),
              { duration: 1000.0, easing: EASE_IN_SINE, fill: 'forwards' },
            );
            this._unlockedBoosterPackAnimation = rampAnimation;
            rampAnimation.onfinish = function () {
              currentScale = 1.0 + scaleOffset;
              // velocity's loop:true played the tween back and forth forever
              this._unlockedBoosterPackAnimation = packEl.animate(
                shakeKeyframes(deltaX, deltaY, shakeMagnitude, currentScale, currentScale, false),
                {
                  duration: 1000.0,
                  easing: EASE_SWING,
                  iterations: Infinity,
                  direction: 'alternate',
                  fill: 'forwards',
                },
              );
            }.bind(this);

            // resolve
            resolve();
          }.bind(this);
        }.bind(this),
      );

      // show unlocked cards when ready
      Promise.all([requestUnlockPromise, animateUnlockPromise, animatePackPromise]).then(
        function () {
          // delay then remove current booster pack; velocity's progress callback kept
          // currentScale live, so when the ramp is cut short pick up the scale it reached
          if (rampAnimation != null && this._unlockedBoosterPackAnimation === rampAnimation) {
            currentScale =
              1.0 + scaleOffset * (rampAnimation.effect.getComputedTiming().progress || 0);
          }
          this._stopUnlockedBoosterPackAnimation();
          var packEl = this._unlockedBoosterPackEl != null ? this._unlockedBoosterPackEl[0] : null;
          if (packEl != null) {
            var removeAnimation = packEl.animate(
              shakeKeyframes(deltaX, deltaY, shakeMagnitude, currentScale, currentScale, false),
              { duration: 800.0, easing: EASE_SWING, fill: 'forwards' },
            );
            this._unlockedBoosterPackAnimation = removeAnimation;
            removeAnimation.onfinish = function () {
              this._unlockedBoosterPackAnimation = null;
              this._unlockedBoosterPackEl.remove();
              this._unlockedBoosterPackEl = null;
            }.bind(this);
          }

          // reveal contents of pack
          var scene = Scene.getInstance();
          var boosterLayer = scene && scene.getContent();
          if (boosterLayer instanceof BoosterPackOpeningLayer) {
            boosterLayer.showRevealPack(unlockedBoosterPackCards).then(
              function () {
                // unlock booster packs and navigation
                this.setLocked(false);
                NavigationManager.getInstance().requestUserTriggeredNavigationUnlocked(
                  this._userNavLockId,
                );
              }.bind(this),
            );
          }
        }.bind(this),
      );
    }
  },

  onClickBoosterBuy: function () {
    if (!this._locked) {
      NavigationManager.getInstance().toggleModalViewByClass(ShopSpiritOrbsModalShell, {
        model: new Backbone.Model(),
      });
    }
  },
});

// Expose the class either via CommonJS or the global object
module.exports = BoosterPackCollectionLayout;
