# Round 1.162.1 research: progress paint throttle hotfix

Date: 2026-12-31. The 1.162.0 repo agent round passed its normal test step and
the browser and action-pins jobs, but the coverage run failed the same timing
test four times: `tests/unit/round140.test.js` saw four paints instead of one
for four engine progress lines. Under coverage the panel paint takes longer
than the 150 ms paint window, and `paintProgress` stamped the window at the
start of the paint, so the next progress line always painted immediately.

1.162.1 starts the window after `refreshPanel()` returns. A slow paint now
coalesces the next progress lines into one trailing paint, and the existing
progress repaint test passes without changing the test. The 1.162.0 agent
changes (`changelog_notes` -> `write_changelog_note`, the round note version
check and context exploration) are unchanged.
