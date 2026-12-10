# PR #98 real-stack evidence

Dialog kit part 2 (issue #91): the form prompts on Lit.
Base 5b5d6a65. Checked at 9723d3e0 (first full run) and at e5fc3c84 (the battle-map hint fix). The current head, 16d9fa4a, is a rebase onto 955198cb and changes no form code since e5fc3c84.
Stack `pr98` (api 3098, sp 8098, game 8099) on duelyst-ci, fresh DB, no worker.

- `tour-9723d3e0/`, `tour-e5fc3c84/`: screen tour screenshots (36/36 each)
- `diff-9723d3e0-forms/`, `diff-9723d3e0-registration/`, `diff-9723d3e0-registration-invalid/`: before/after strips and `report.md` (run.mjs --noise). Registration ran separately because capture.mjs timed out in a full run.
- `diff-e5fc3c84-battlemap/`: before/after for ChangeBattleMapShell and MainMenuItemView after the fix
- `diff-table.md`: the first run's table
- `measure-9723d3e0/`, `measure-e5fc3c84/`: battle-map popover and registration tooltip boxes at steady state, with screenshots
- `hand-check-9723d3e0/`: hand-check screenshots and `hand-check.json`
- `scripts/`: hand-check spec, battle-map spec, measure scripts, playwright override
- `logs/`: tour, diff, hand-check, build and migrate logs
