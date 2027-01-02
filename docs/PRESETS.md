# Presets

CHESS WRAITH ships ready-to-use presets for its real settings. Pick one in
Tune, under Presets: the choice is saved with the rest of the settings and
the active preset comes back on reload. Editing a setting by hand switches
the label to `custom`. Saved settings can also start from a preset with
`{"preset":"blitz"}`; explicit keys next to it still win.

These tables are generated from `PRESET_FEATURES` and `PRESETS` in
`src/10-config.js`. A preset may only set features from the real feature
list; the tests and the repo agent check (`preset_features`) fail if a
preset names a feature that does not exist or if this table is stale. The
`sync the preset docs` action (`sync_preset_docs`) rewrites the block.

<!-- presets:start -->
### Presets

| Preset | What it does |
| --- | --- |
| `balanced` | the default human-paced play |
| `study` | more lines and arrows for review |
| `club` | slower, looser moves like a club player |
| `sharp` | deeper search and tighter moves |
| `bullet` | the fastest search and delays for bullet |
| `blitz` | fast search and short delays for blitz |
| `rapid` | a steady search and normal delays for rapid |
| `classical` | deep search and long delays for classical games |
| `afk` | unattended night session with no stop caps |

### Feature matrix

| Feature | Setting | Range | Default | `balanced` | `study` | `club` | `sharp` | `bullet` | `blitz` | `rapid` | `classical` | `afk` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| target Elo | `targetElo` | 0..3190 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| depth | `maxDepth` | 4..20 | 18 | 18 | 18 | 16 | 20 | 10 | 12 | 16 | 20 | 18 |
| search ms | `moveTimeMs` | 150..5000 | 1200 | 1200 | 1500 | 1000 | 2000 | 250 | 350 | 1500 | 2500 | 1200 |
| lines searched | `multiPv` | 1..10 | 8 | 8 | 8 | 6 | 8 | 3 | 4 | 6 | 8 | 8 |
| slack cp | `humanSlackCp` | 0..300 | 40 | 40 | 25 | 60 | 15 | 70 | 60 | 35 | 20 | 40 |
| blunder shield | `blunderShield` | on / off | on | on | on | on | on | on | on | on | on | on |
| level play | `levelPlay` | on / off | on | on | on | on | off | on | on | on | on | on |
| min delay | `minThinkMs` | 250..6000 | 700 | 700 | 1200 | 900 | 500 | 250 | 250 | 900 | 1500 | 900 |
| max delay | `maxThinkMs` | 400..15000 | 4200 | 4200 | 4200 | 5200 | 2800 | 600 | 900 | 4500 | 6000 | 5200 |
| clock floor | `clockFloorSeconds` | 3..120 | 12 | 12 | 12 | 15 | 10 | 4 | 6 | 15 | 20 | 12 |
| lines shown | `showLines` | 1..4 | 3 | 3 | 4 | 2 | 4 | 2 | 2 | 3 | 4 | 3 |
| board arrows | `arrows` | on / off | on | on | on | on | on | on | on | on | on | on |
| reply arrow | `replyArrow` | on / off | on | on | on | on | on | on | on | on | on | on |
| candidate arrows | `candidateArrows` | on / off | on | on | on | off | on | off | off | on | on | on |
| arrow scores | `arrowScores` | on / off | on | on | on | off | on | off | off | on | on | on |
| move badge | `moveBadge` | on / off | on | on | on | on | on | on | on | on | on | on |
| threat marks | `threatMarks` | on / off | on | on | on | on | on | on | on | on | on | on |
| keep-alive | `afkKeepAlive` | on / off | on | on | on | on | on | on | on | on | on | on |
| play while hidden | `pauseWhenHidden` (shown inverted) | on / off | on | on | on | on | on | on | on | on | on | on |
| auto-save PGN | `autoSavePgn` | on / off | on | on | on | on | on | on | on | on | on | on |
| tilt guard | `stopAfterLosses` | 0..50 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 3 | 0 |
| game cap | `sessionMaxGames` | 0..200 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
<!-- presets:end -->
