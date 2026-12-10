# PR #104 evidence: game layout on Lit (`<duelyst-game>` in `GameShell`)

Stack: `docker compose -p pr104` on .env.dev (duelyst-ci), api 3104 / sp 8104 / game 8105, no worker.
PR head e2acbe37 (+ 4c483ab3, capture fix below), base d5ef7964. Everything muted (system,
`--mute-audio`, volume 0).

- `tour/`: screen tour, **28/28 passed in 2.0 min** (GameShell landmark + `#app-game-bottombar`),
  no console errors. `summary.txt` + the 28 screenshots.
- `diff/`: `test/e2e/visual/run.mjs --before d5ef7964 --after HEAD --noise` report and strips
  (before | after | diff).
- `hand-pr/`, `hand-base/`: the same scripted hand check (`hand-check.mjs`, real mouse for the
  mulligan cards, Confirm, END TURN hover/click, MENU → Concede / End Game; view methods for
  followup and timer as the brief allows) on the PR build and on the base build, swapped into the
  same `dist/src`. `hand-check.json` has the raw data.

## Visual diff

| Screen                            | Diff     | Noise    | Limit    | Result                 |
| --------------------------------- | -------- | -------- | -------- | ---------------------- |
| 02-MainMenuItemView.dom           | 0.000 %  | 0.000 %  | 0.050 %  | ok                     |
| 02-MainMenuItemView               | 1.388 %  | 0.675 %  | 1.351 %  | over, not gated        |
| 32-GameShell-choose-hand.dom      | 0.000 %  | 0.000 %  | 0.050 %  | ok                     |
| 32-GameShell-choose-hand          | 21.522 % | 11.971 % | 23.941 % | ok, not gated          |
| 33-GameShell-profile-preview.dom  | 15.640 % | 0.000 %  | 0.050 %  | FAIL (seat, see below) |
| 33-GameShell-profile-preview      | 46.027 % | 19.127 % | 38.254 % | over, not gated        |
| 34-MyPlayerPopoverShell.dom       | 0.000 %  | 0.000 %  | 0.050 %  | ok                     |
| 34-MyPlayerPopoverShell           | 0.000 %  | 0.003 %  | 0.500 %  | ok, not gated          |
| 35-OpponentPlayerPopoverShell.dom | 0.000 %  | 0.000 %  | 0.050 %  | ok                     |
| 35-OpponentPlayerPopoverShell     | 0.000 %  | 0.000 %  | 0.500 %  | ok, not gated          |
| 38-GamePlayerShell-mine.dom       | 0.000 %  | 0.152 %  | 0.304 %  | ok                     |
| 38-GamePlayerShell-mine           | 18.533 % | 4.673 %  | 9.346 %  | over, not gated        |
| 41-GamePlayerShell-opponent.dom   | 0.000 %  | 0.140 %  | 0.281 %  | ok                     |
| 41-GamePlayerShell-opponent       | 0.239 %  | 2.345 %  | 4.691 %  | ok, not gated          |
| 42-GameShell-end-turn.dom         | 0.000 %  | 0.000 %  | 0.050 %  | ok                     |
| 42-GameShell-end-turn             | 0.030 %  | 0.027 %  | 0.500 %  | ok, not gated          |
| 43-GameShell-turn-timer.dom       | 0.000 %  | 9.076 %  | 18.151 % | ok                     |
| 43-GameShell-turn-timer           | 0.042 %  | 39.216 % | 78.431 % | ok, not gated          |
| 44-GameShell-followup.dom         | 0.000 %  | 0.180 %  | 0.360 %  | ok                     |
| 44-GameShell-followup             | 1.226 %  | 1.736 %  | 3.473 %  | ok, not gated          |

**33-GameShell-profile-preview.dom is a seat flip, not a rendering change.** The row plays a live
practice game, so my seat is random: both before captures seated me as player 2 (preview on the
right, hence 0 % noise), the after capture as player 1 (preview on the left). The strip shows the
same portrait and "YOU", mirrored. The hand check saw the same preview on both builds, in both
seats across its runs. As written, the row cannot gate while the seat is random.

Every other gated row is 0.000 % on the `.dom` image. The followup strip also shows the turn-timer
bar left from the previous row, identically on both sides.

### Capture fix pushed to mr/103-game-lit (4c483ab3)

The first run died at `GameShell-profile-preview`: `liveMulligan` went to the main menu and tried
to start a second practice game while the first was still in battle, and that game never starts
(60 s timeout on "choose starting hand"). The two live rows now share one game: a row that finds
the live mulligan already up captures it as is, and `pinnedGame` clears the flag.
Test-only: `test/e2e/visual/capture.mjs`.

## Hand check (1280×720), PR vs base

| Item                                                                                                                                                    | PR   | Base                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ----------------------------------------------------------------- |
| a. mulligan dialog, my profile preview (portrait `profile_icons/tree.jpg`, "You"), replace 1 card, Confirm, dialog fades out                             | ok   | ok                                                                |
| b. both panels, top/bottom bars, END TURN my-turn → hover (no error) → click → ENEMY TURN → END TURN again                                             | ok   | ok                                                                |
| c. AI says GLHF                                                                                                                                         | ok   | ok                                                                |
| d. followup prompt (Choose a Target, Cancel/Skip); board content and utility fade to 0, restored to 1                                                   | ok   | ok                                                                |
| e. `updateTurnTimerBar(10)` shows the bar, `hideTurnTimerBar()` hides it                                                                                | ok   | ok                                                                |
| f. inspect a mulligan card: preview fades 1 → 0, back to 1 ~400 ms after leaving                                                                        | ok   | ok                                                                |
| g. 1600×900: END TURN `translate(120.8rem, -5.45rem)`, same gap to the hand; timer follows                                                              | ok   | ok                                                                |
| h. Concede via MENU: "One moment…", game screen gone, back on the practice screen, no leftover game DOM                                                 | ok   | ok                                                                |
| i. tutorial lesson 1: intro + Start, "This is your [General]!", End Game via MENU; lesson 4: confirm hidden until card 4 picked, hidden again when unpicked, Confirm starts the game | ok   | ok                                                                |
| j. console errors                                                                                                                                       | none | one `401 (Unauthorized)` resource load in the tutorial registration step |

Measured values were the same on both builds: dialog and confirm boxes, END TURN class/text/box,
followup opacities, timer box, resize positions, dialog fade (~100 ms, gone by ~0.7 s). The only
DOM difference: the preview markup carries Lit comment markers instead of the
`<!-- ribbon item views go here -->` comment.

After conceding, both builds show "We hit a snag!" on the practice screen: expected with no worker
running (the game is never processed).
