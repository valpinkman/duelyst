/*
 * The templates the game layout and its children rendered (deleted in #103),
 * verbatim, so test/unit/client/game/game.test.ts holds <duelyst-game> to the
 * markup game.scss and the modal styles select on.
 */

// templates/layouts/game.hbs
export const GAME =
  '<div id="app-game-content">\n    <div id="app-game-player1-region"></div>\n    <div id="app-game-player2-region"></div>\n    <div id="app-game-left-region"></div>\n    <div id="app-game-middle-region"></div>\n    <div id="app-game-right-region"></div>\n    <div id="app-game-top-region"></div>\n    <div id="app-game-center-region"></div>\n    <div id="app-game-bottom-region"></div>\n</div>\n<div id="app-game-overlay">\n\t<div id="spectator_notification"><span class="message"></span></div>\n\t<div class="timer-container">\n\t\t<div class="timer-bar"></div>\n\t</div>\n\t<div id="app-game-followup-region"></div>\n\t<div id="app-game-custom-overlay-region"></div>\n</div>\n';

// templates/composite/game_bottom_bar.hbs
export const BOTTOM_BAR =
  '<div class="submit-turn">\n\t<div class="turn-type">{{localize \'battle.turn_button_label_enemy_turn\'}}</div>\n</div>\n<div class="replay-control">\n\t<div class="control-type control-type-pause"><i class="fa fa-pause"></i></div>\n\t<div class="control-type control-type-play"><i class="fa fa-play"></i></div>\n\t<div class="control-type control-type-speed">\n\t\t<i class="fa fa-forward"></i>\n\t</div>\n\t<div class="control-info control-info-speed">\n\t\t<!--<div class="control-title">Speed</div>-->\n\t\t<div class="control-value">1.0x</div>\n\t</div>\n\t<div class="control-type control-type-real-time-mode">\n\t\t<p>Real Time</p>\n\t\t<div class="switch">\n\t\t\t<input type="checkbox" id="checkbox-real-time-mode" value="">\n\t\t\t<label><i></i></label>\n\t\t</div>\n\t</div>\n</div>\n';

// templates/item/game_choose_hand.hbs
export const CHOOSE_HAND =
  '<div class="modal-dialog">\n    <div class="modal-content">\n        <div class="modal-header">\n            <h4 class="header-dashed-text modal-title">{{localize \'battle.choose_starting_hand_title\'}}</h4>\n\t\t\t<p class="modal-subtitle">{{localize \'battle.choose_starting_hand_instructions\'}}</p>\n\t\t\t<!-- <p class="modal-subtitle">Click to replace up to {{maxMulliganCount}} {{#compare maxMulliganCount "==" 1}}card{{/compare}}{{#compare maxMulliganCount ">" 1}}cards{{/compare}}.</p> -->\n        </div>\n        <div class="modal-body game-choose-hand">\n        </div>\n        <div class="modal-footer">\n            <button class="btn btn-clean btn-clean-confirm confirm"><i class="fa fa-check"></i> {{localize \'battle.choose_starting_hand_confirm_button_label\'}}</button>\n            <div class="opponent-connection">\n                <div class="opponent-connecting modal-body">{{localize \'battle.opponent_connection_status_connecting\'}} <i class="fa fa-circle"></i></div>\n                <div class="opponent-connected modal-body">{{localize \'battle.opponent_connection_status_connected\'}} <i class="fa fa-circle"></i></div>\n            </div>\n        </div>\n    </div>\n</div>\n';

// templates/item/game_starting_hand.hbs
export const STARTING_HAND =
  '<div class="modal-dialog">\n    <div class="modal-content">\n        <div class="modal-header">\n            <h4 class="header-dashed-text modal-title">{{localize \'game_setup.waiting_for_opponent_msg\'}}</h4>\n            <p class="modal-subtitle">{{localize \'game_setup.opponent_choosing_hand_msg\'}}</p>\n        </div>\n        <div class="modal-body game-choose-hand">\n        </div>\n        <div class="modal-footer">\n            <div class="opponent-connection">\n                <div class="opponent-connecting modal-body">{{localize \'game_setup.opponent_connecting_msg\'}} <i class="fa fa-circle"></i></div>\n                <div class="opponent-connected modal-body">{{localize \'game_setup.opponent_connected_msg\'}} <i class="fa fa-circle"></i></div>\n            </div>\n        </div>\n    </div>\n</div>\n';

// templates/item/game_followup.hbs
export const FOLLOWUP =
  '<div class="modal-dialog">\n    <div class="modal-content">\n        <div class="modal-header">\n            <h4 class="header-dashed-text modal-title">{{description}}</h4>\n            <p class="modal-subtitle">Click a highlighted space to complete</p>\n        </div>\n        <div class="modal-body game-choose-hand">\n        </div>\n        <div class="modal-footer">\n            <div class="btn-group">\n                <button class="btn btn-clean btn-clean-primary btn-user-cancel"><i class="fa fa-angle-double-left"></i> CANCEL</button>\n                <button class="btn btn-clean btn-clean-primary btn-user-skip">SKIP <i class="fa fa-angle-double-right"></i></button>\n            </div>\n        </div>\n    </div>\n</div>\n';

// templates/composite/game_player_profile_preview.hbs
export const PREVIEW =
  '<div class="profile-summary {{division_class}} {{#if isOpponent}}opponent{{/if}}">\n\t<img class="portrait" src="{{imageForResourceScale (profilePortraitImgForId portrait_id)}}" />\n\t<div class="user-details">\n\t\t<div class="username">{{username}}</div>\n\t\t{{#if division_name}}\n\t\t\t<div class="division">\n\t\t\t\t{{localize key=\'rank.current_division_message\' division=division_name}}\n\t\t\t\t{{#if ladder_position}}<span class="badge ladder-position">{{ladder_position}}</span>{{/if}}\n\t\t\t</div>\n\t\t{{/if}}\n\t</div>\n</div>\n<ul class="ribbons">\n\t<!-- ribbon item views go here -->\n</ul>\n';

// templates/item/game_player_profile_preview_ribbon_item.hbs
export const RIBBON =
  '<img src="{{imageForResourceScale img_src}}" data-toggle="tooltip" data-placement="bottom" title="{{description}}" />\n{{#if show_count}}<span class="count">{{count}}</span>{{/if}}\n';
