# PR #89 evidence (notifications overlay on Lit), head 99f6dc69 vs base 037d4fd7

Stack: .env.dev (duelyst-ci), compose project pr89 (api on 3300, game 8001, sp 8000, db, redis), no worker; migrations run by hand.

- `tour/`: screen tour, 26/26 screens, zero console errors (1.9 min)
- `diff/`: run.mjs before/after strips + report (MainMenuItemView, NotificationsShell, BuddiesShell, --noise): 6/6 ok
- `hand/after/`, `hand/before/`: hand check (a-f) on the PR build and on the base build, screenshots + `hand-check.json` (15/15 pass on both)
- `scripts/`: the throwaway spec, playwright config (adds --mute-audio) and compose port override
- `logs/`: run logs
