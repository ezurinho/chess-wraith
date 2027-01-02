const ICON = {
  mark: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3c-1.4 0-2.4.9-2.4 2 0 .8.4 1.3 1 1.7-1.3 1-2 2.6-2 4.4 0 1.7.6 2.8 1.5 3.6-1.2.8-2 2-2 3.4 0 1.5.9 2.7 2.2 3.3L9 24h6l-1.3-2.6c1.3-.6 2.2-1.8 2.2-3.3 0-1.4-.8-2.6-2-3.4.9-.8 1.5-1.9 1.5-3.6 0-1.8-.7-3.4-2-4.4.6-.4 1-.9 1-1.7 0-1.1-1-2-2.4-2Z" fill="currentColor"/></svg>',
  live: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12h3l3-7 3 14 3-9 3 4h3"/></svg>',
  tune: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M18.4 5.6l-1.9 1.9M7.5 16.5l-1.9 1.9"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.4v.2"/></svg>',
  min: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  hide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 12h16M12 4v16"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="none"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>'
};

const PANEL_HTML = `
<div class="head" data-el="head">
  <span class="mark" aria-hidden="true">${ICON.mark}<i class="dot" data-el="dot"></i></span>
  <div class="brand">
    <span class="title">CHESS WRAITH</span>
    <span class="sub"><span data-el="engine">starting</span> · <b>v${VERSION}</b></span>
  </div>
  <span class="state-pill" data-el="statePill" data-state="idle" title="Panel state"><span data-el="stateText">waiting</span></span>
  <button class="upd" data-el="update" type="button" hidden title="check for updates" aria-label="check for updates"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M8 11l4 4 4-4M5 20h14"/></svg><span>updates</span></button>
  <button class="txtbtn stop" type="button" data-el="stop" title="Stop AUTO (Alt+Shift+S)" aria-label="Stop AUTO">Stop</button>
  <button class="txtbtn" type="button" data-el="min" title="Collapse (double-click the title)" aria-label="Collapse panel">Min</button>
  <button class="txtbtn" type="button" data-el="hide" title="Hide (Alt+Shift+H)" aria-label="Hide panel">Hide</button>
</div>
<div class="body">
  <div class="mode-bar">
    <button class="mode-toggle" type="button" data-el="mode" aria-pressed="false" title="Simple shows the eval, best move, lines and on/off. Advanced shows every control and stat."><span class="mode-track" aria-hidden="true"><i></i></span><span class="mode-k">view</span><span class="mode-v" data-el="modeTxt">SIMPLE</span></button>
    <span class="mode-hint" aria-hidden="true"></span>
  </div>
  <div class="chips">
    <button class="chip auto" type="button" data-el="auto" aria-pressed="true" title="AUTO is always on; click to resume if stopped"><i class="chip-dot" aria-hidden="true"></i><span class="k">AUTO</span><span data-el="autoTxt">ON</span></button>
    <button class="chip afk" type="button" data-el="afk" aria-pressed="false"><span class="k">AFK</span><span data-el="afkTxt">OFF</span></button>
    <span class="chip legit" data-el="styleChip" style="cursor:default" title="One way to play: never the engine's raw best, always inside a human band">LEGIT</span>
    <span class="pace" data-el="clock">—</span>
  </div>
  <div class="race-line" aria-hidden="true"><i data-el="fill"></i></div>
  <div class="tabs" data-el="rail" data-index="0">
    <button class="tab" type="button" data-tab-btn="live" aria-label="Live">Live</button>
    <button class="tab" type="button" data-tab-btn="tune" aria-label="Tune">Tune</button>
    <button class="tab" type="button" data-tab-btn="info" aria-label="Info">Info</button>
    <button class="tab" type="button" data-tab-btn="stats" aria-label="Stats">Stats</button>
  </div>
  <div class="main">
    <div class="views">
      <div class="view v-live">
        <div class="move-status" data-el="moveStatus" role="status" aria-live="polite">
          <span class="move-dot" aria-hidden="true"></span>
          <b data-el="moveState">no board</b>
          <span class="move-detail" data-el="moveDetail">open a game</span>
        </div>
        <div class="verdict" data-el="verdict" data-state="idle" role="img" aria-label="Position verdict: waiting for a board">
          <div class="verdict-h"><span>position</span><b data-el="verdictSide">Waiting</b><b class="verdict-cp" data-el="verdictCp">–</b></div>
          <div class="verdict-bar" aria-hidden="true"><i data-el="verdictFill"></i><span class="verdict-mid"></span></div>
          <div class="verdict-ends" aria-hidden="true"><span>white</span><span>black</span></div>
          <div class="verdict-f"><span data-el="verdictText">Open a game to read the position.</span></div>
          <div class="verdict-x" data-el="explain">open a game to read the move</div>
          <div class="verdict-m" data-el="verdictMaterial">material · –</div>
        </div>
        <div class="evalgraph adv-card" data-el="evalGraph" data-state="idle" role="group" tabindex="0" aria-keyshortcuts="ArrowLeft ArrowRight Home End Escape J K N Shift+N Shift+ArrowLeft Shift+ArrowRight" aria-label="Winning chances over the game: waiting for a board">
          <div class="eg-h"><span>winning chances</span><b data-el="egNow">–</b></div>
          <svg class="eg-svg" data-el="egSvg" viewBox="0 0 200 46" preserveAspectRatio="none" aria-hidden="true">
            <line class="eg-mid" x1="0" y1="23" x2="200" y2="23"></line>
            <path class="eg-area" data-el="egArea" d=""></path>
            <polyline class="eg-line" data-el="egLine" points=""></polyline>
            <line class="eg-cursor" data-el="egCursor" x1="0" y1="0" x2="0" y2="46"></line>
            <g class="eg-marks" data-el="egMarks" aria-hidden="true"></g>
            <circle class="eg-dot" data-el="egDot" r="2.4" cx="0" cy="0"></circle>
          </svg>
          <div class="eg-pick" data-el="egPick" aria-live="polite" hidden></div>
          <div class="eg-moments" data-el="egMoments" hidden></div>
        </div>
        <div class="hero">
          <div class="stat"><b data-el="eval">–</b><span>Eval</span></div>
          <span class="sep" aria-hidden="true"></span>
          <div class="stat"><b class="mid" data-el="best">–</b><span>Best</span></div>
        </div>
        <div class="band adv-card">
          <div class="band-h"><span>Target</span><b data-el="target2">–</b></div>
          <div class="band-bar"><i data-el="bandFill"></i></div>
          <div class="band-f"><span>loss/move <b data-el="acpl2">–</b></span><span>band <b data-el="bandCap">–</b></span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Lines</span><span class="card-s live" data-el="engineTag">waiting</span><span class="card-age" data-el="depth">–</span></div>
          <div class="lines" data-el="lines"><div class="empty">Open a game to see the best moves.</div></div>
          <div class="conf" data-el="confidence" data-state="empty" role="status" aria-live="polite">confidence · waiting for a second line</div>
          <div class="wdl" data-el="wdl" data-state="empty" role="status" aria-live="polite">chances · waiting for the engine</div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyFen" title="Copy the position as FEN; a move list adds castling and en passant">copy FEN</button>
            <button class="act" type="button" data-el="copyPgn" title="Copy the moves played as PGN; a mid-game board has no history to export">copy PGN</button>
          </div>
        </div>
        <div class="card adv-card" data-el="moveLogCard">
          <div class="card-h"><span class="card-t">Moves</span><span class="card-s" data-el="moveLogCount">graded live</span></div>
          <div class="mlacc" data-el="moveAcc">
            <div class="mlacc-row"><span>accuracy · you</span><b data-el="accYou">–</b></div>
            <div class="mlacc-row"><span>accuracy · rival</span><b data-el="accOpp">–</b></div>
          </div>
          <div class="mlsum" data-el="moveLogSummary" data-state="empty" role="status" aria-live="polite" title="clean 10 cp or less, good 11 to 25, inaccuracy 26 to 50, mistake 51 to 100, blunder over 100. Tricky: a good move that the opponent answered with a blunder. The worst move is the one that lost the most.">no graded move yet</div>
          <div class="movelog" data-el="moveLog" role="list" aria-label="Your graded moves in this game"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyAnnotated" title="Copy the game as PGN with the centipawns and mark of every graded move">copy annotated PGN</button>
            <button class="act" type="button" data-el="exportPgn" title="Save the game as a .pgn file with the marked errors">export PGN</button>
          </div>
          <div class="mlsum" data-el="pgnAuto" data-state="idle" role="status" aria-live="polite">PGN auto-save on · saved in browser</div>
        </div>
        <div class="card adv-card">
          <div class="card-h"><span class="card-t">Session</span><span class="card-s" data-el="turn">–</span></div>
          <div class="rows">
            <div class="row"><span>Opponent</span><b data-el="opp">–</b></div>
            <div class="row"><span>Playing at</span><b data-el="target">–</b></div>
            <div class="row"><span>Your pace</span><b data-el="pace">–</b></div>
            <div class="row"><span>Their tempo</span><b data-el="tempoRow">–</b></div>
            <div class="row"><span>Your last</span><b data-el="lastQuality" title="Centipawns lost on your last move">–</b></div>
            <div class="row"><span>Last move</span><b data-el="lastMove" title="The last move on the board, in coordinates">–</b></div>
            <div class="row"><span>Plan</span><b data-el="plan" title="The move AUTO will play and how long until it plays">–</b></div>
            <div class="row"><span>Fair play</span><b data-el="fairPlayInfo">–</b></div>
            <div class="row"><span>Games</span><b data-el="games">–</b></div>
            <div class="row"><span>Rest</span><b data-el="rest">–</b></div>
            <div class="row"><span>Opening</span><b data-el="openingBook">–</b></div>
            <div class="row"><span>Book</span><b data-el="bookMoves" title="Moves the offline book knows from this position">–</b></div>
          </div>
        </div>
        <div class="card clock-card adv-card" data-el="clockCard">
          <div class="card-h"><span class="card-t">clock</span><span class="card-s" data-el="clockState">no clock</span></div>
          <div class="rows">
            <div class="row"><span>left</span><b data-el="clockLeftCard">–</b></div>
            <div class="row"><span>move budget</span><b data-el="clockBudget">–</b></div>
            <div class="row"><span>reserve</span><b data-el="clockReserve">–</b></div>
            <div class="row"><span>time class</span><b data-el="clockClass">–</b></div>
          </div>
          <button class="clock-preset" type="button" data-el="clockPreset" hidden></button>
        </div>
        <div class="card adv-card" data-el="threatCard">
          <div class="card-h"><span class="card-t">Threats</span><span class="card-s" data-el="threatState">no board</span></div>
          <div class="rows">
            <div class="row"><span>Hanging</span><b data-el="threatMine" title="Your pieces attacked and not defended, or attacked by something cheaper, by the best capture sequence">–</b></div>
            <div class="row"><span>Their loose</span><b data-el="threatTheirs" title="Their pieces attacked and not defended, or attacked by something cheaper, by the best capture sequence">–</b></div>
            <div class="row"><span>Pinned</span><b data-el="threatPins" title="Your pieces pinned to the king or a more valuable piece">–</b></div>
          </div>
        </div>
        <div class="card adv-card" data-el="scoutCard">
          <div class="card-h"><span class="card-t">Scout</span><span class="card-s" data-el="scoutState">no rival</span></div>
          <div class="rows">
            <div class="row"><span>Rival</span><b data-el="scoutRival">–</b></div>
            <div class="row"><span>Public games</span><b data-el="scoutRecord">–</b></div>
            <div class="row"><span>As white</span><b data-el="scoutWhite">–</b></div>
            <div class="row"><span>As black</span><b data-el="scoutBlack">–</b></div>
            <div class="row"><span>Weak spot</span><b data-el="scoutWeak">–</b></div>
            <div class="row"><span>Head to head</span><b data-el="scoutH2h">–</b></div>
          </div>
        </div>
        <div class="card adv-card">
          <div class="card-h"><span class="card-t">Account</span><span class="card-s">profile only</span></div>
          <div class="rows">
            <div class="row"><span>User</span><b data-el="account">anonymous</b></div>
            <div class="row"><span>Rating</span><b data-el="rating">–</b></div>
            <div class="row"><span>Session</span><b><span data-el="sessionLen">–</span> <span data-el="sessionScore" class="score"></span></b></div>
            <div class="row"><span>Guard</span><b data-el="guard">off</b></div>
          </div>
        </div>
      </div>
      <div class="view v-tune">
        <div class="view-head"><span>Tune</span><b>changes save as you go</b></div>
        <div class="card presets-card" data-el="presetsCard">
          <div class="card-h"><span class="card-t">Presets</span><span class="card-s" data-el="presetState" role="status" aria-live="polite">balanced</span></div>
          <p class="preset-hint" data-el="presetHint">One click sets the engine, pacing, board and session controls. You can still change any setting after; Alt+Shift+P cycles presets.</p>
          <div class="presets" data-el="presets" role="group" aria-label="Ready-to-use presets"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Engine</span><span class="card-s">local, no server</span></div>
          <div class="set"><span class="set-lbl">Target Elo<i>0 = your own rating</i></span><span class="set-val"><input class="num" type="number" data-el="elo" min="0" max="3190" step="10"></span></div>
          <div class="set"><span class="set-lbl">Depth</span><span class="set-val"><input class="num" type="number" data-el="depthInput" min="4" max="20" step="1"></span></div>
          <div class="set"><span class="set-lbl">Search ms</span><span class="set-val"><input class="num" type="number" data-el="movetime" min="150" max="5000" step="50"></span></div>
          <div class="set"><span class="set-lbl">Slack cp<i>how far from best it may drift</i></span><span class="set-val"><input class="num" type="number" data-el="slack" min="0" max="300" step="5"></span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Pacing</span><span class="card-s">human window</span></div>
          <div class="set"><span class="set-lbl">Min delay</span><span class="set-val"><input class="num" type="number" data-el="mint" min="250" max="6000" step="50"></span></div>
          <div class="set"><span class="set-lbl">Max delay</span><span class="set-val"><input class="num" type="number" data-el="maxt" min="400" max="15000" step="100"></span></div>
          <div class="set"><span class="set-lbl">Lines shown</span><span class="set-val"><input class="num" type="number" data-el="showLines" min="1" max="4" step="1"></span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Board</span><span class="card-s">drawn on the page</span></div>
          <div class="set"><span class="set-lbl">Board arrows<i>best move and the reply, on the squares</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="arrows" aria-checked="true" aria-label="Board arrows"></button></span></div>
          <div class="set"><span class="set-lbl">Reply arrow<i>opponent's best answer, thinner in red</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="replyArrow" aria-checked="true" aria-label="Reply arrow"></button></span></div>
          <div class="set"><span class="set-lbl">Candidate arrows<i>second and third best moves, thinner with their score</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="candidateArrows" aria-checked="true" aria-label="Candidate arrows"></button></span></div>
          <div class="set"><span class="set-lbl">Arrow scores<i>the score next to each arrow</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="arrowScores" aria-checked="true" aria-label="Arrow scores"></button></span></div>
          <div class="set"><span class="set-lbl">Move badge<i>?! ? or ?? on the square of a bad move</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="moveBadge" aria-checked="true" aria-label="Move badge"></button></span></div>
          <div class="set"><span class="set-lbl">Threat marks<i>red: your loose piece · gold: theirs · blue: your pin</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="threatMarks" aria-checked="true" aria-label="Threat marks"></button></span></div>
          <div class="set"><span class="set-lbl">Blunder shield<i>no loose move that throws the result</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="blunderShield" aria-checked="true" aria-label="Blunder shield"></button></span></div>
          <div class="set"><span class="set-lbl">Level play<i>below 1320, play at your own loss rate</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="levelPlay" aria-checked="true" aria-label="Level play"></button></span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">AFK</span><span class="card-s">unattended session</span></div>
          <div class="set"><span class="set-lbl">AUTO<i>always on; Stop pauses this tab only</i></span><span class="set-val"><span class="set-on">ON</span></span></div>
          <div class="set"><span class="set-lbl">Next game<i>automatic when a game ends</i></span><span class="set-val"><span class="set-on">ON</span></span></div>
          <div class="set"><span class="set-lbl">Keep-alive<i>near-silent audio, starts on the first click</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="afkKeepAlive" aria-checked="false" aria-label="Keep alive"></button></span></div>
          <div class="set"><span class="set-lbl">Play while hidden<i>on by default; Chrome may freeze tabs</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="playHidden" aria-checked="true" aria-label="Play while hidden"></button></span></div>
          <div class="set"><span class="set-lbl">Auto-save PGN<i>every finished game is saved in this browser</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="autoSavePgn" aria-checked="true" aria-label="Auto-save PGN"></button></span></div>
          <div class="mlsum" data-el="fullAuto" data-state="playing" role="status" aria-live="polite">full auto · next game armed</div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Session</span><span class="card-s">next game, never rematch</span></div>
          <div class="set"><span class="set-lbl">Tilt guard<i>0 = off; losses in a row that stop AUTO</i></span><span class="set-val"><input class="num" type="number" data-el="stopLosses" min="0" max="50" step="1"></span></div>
          <div class="set"><span class="set-lbl">Game cap<i>0 = off; games in one run</i></span><span class="set-val"><input class="num" type="number" data-el="sessionGames" min="0" max="200" step="1"></span></div>
          <div class="mlsum" data-el="sessionToday" data-state="idle" role="status" aria-live="polite">today · no finished games yet</div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyDay" title="Copy today's finished games as one line of text">copy day</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Theme</span><span class="card-s" data-el="themeName">Carbon</span></div>
          <div class="themes" data-el="themes">
            <div class="theme-tools">
              <button class="act theme-toggle" type="button" data-el="themeToggle" aria-pressed="false">light theme</button>
              <button class="act theme-toggle" type="button" data-el="rgbSpeed" title="RGB skin cycle speed: normal 6 s, fast 3 s, slow 12 s">rgb: normal</button>
            </div>
            <div class="theme-row">
              <button class="theme th-paper" type="button" data-theme-btn="paper" aria-label="Paper" title="Paper"><i></i></button>
              <button class="theme th-carbon" type="button" data-theme-btn="carbon" aria-label="Carbon" title="Carbon"><i></i></button>
              <button class="theme th-aurora" type="button" data-theme-btn="aurora" aria-label="Aurora" title="Aurora"><i></i></button>
              <button class="theme th-sunset" type="button" data-theme-btn="sunset" aria-label="Sunset" title="Sunset"><i></i></button>
              <button class="theme th-ice" type="button" data-theme-btn="ice" aria-label="Ice" title="Ice"><i></i></button>
              <button class="theme th-violet" type="button" data-theme-btn="violet" aria-label="Violet" title="Violet"><i></i></button>
              <button class="theme th-rgb" type="button" data-theme-btn="rgb" aria-label="RGB" title="RGB"><i></i></button>
            </div>
          </div>
        </div>
      </div>
      <div class="view v-info">
        <div class="view-head"><span>Info</span><b>one tab, no server</b></div>
        <div class="card">
          <div class="card-h"><span class="card-t">Setup check</span><span class="card-s">read only</span></div>
          <div class="doctor-line" data-el="doctorLine" role="status" aria-live="polite" hidden><span data-el="doctorSummary">Setup not checked</span></div>
          <div class="rows" id="cw-doctor-rows" data-el="doctorRows" role="status" aria-live="polite" hidden></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="doctorBtn" aria-expanded="false" aria-controls="cw-doctor-rows">Check my setup</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Build</span><span class="card-s" data-el="build">–</span></div>
          <div class="info-row"><span>Engine</span><b data-el="engineInfo">–</b></div>
          <div class="info-row"><span>Keep-alive</span><b data-el="kaInfo">off</b></div>
          <div class="info-row"><span>First moves</span><b data-el="openingInfo">–</b></div>
          <div class="info-row"><span>Source</span><a href="https://github.com/ezurinho/chess-wraith" target="_blank" rel="noopener noreferrer">github.com/ezurinho/chess-wraith</a></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyReport">copy report</button>
          </div>
        </div>
        <div class="card agent-card" data-el="agentCard">
          <div class="card-h"><span class="card-t">Repo agent</span><span class="card-s" data-el="agentMeta" role="status" aria-live="polite">no runs yet</span></div>
          <div class="agent-line" data-el="agentLine" data-state="idle" role="status" aria-live="polite">agent: nothing to do · hit rate 0% (0/0) · 0 blocked</div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Backup</span><span class="card-s" data-el="backupState" role="status" aria-live="polite">reading…</span></div>
          <p class="upd-note" data-el="backupHint" title="Every saved chess-wraith key as one JSON object. Restore adds the keys of a valid backup and never deletes what is already stored.">Copy or restore every saved key as JSON. Restore keeps what is already stored; reload the tab to apply.</p>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyBackup" title="Copy all saved chess-wraith data as JSON">copy backup</button>
            <button class="act" type="button" data-el="restoreBackup" title="Restore a chess-wraith backup from the clipboard without deleting existing keys">restore backup</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">PGN archive</span><span class="card-s" data-el="pgnArchiveState" role="status" aria-live="polite">no games saved yet</span></div>
          <p class="upd-note" data-el="pgnArchiveHint" title="Every finished game is archived in this browser with no click. export PGN also writes a copy to a folder you pick once.">Every finished game is archived here with no click. Copy them all or add a folder copy with export PGN.</p>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyArchive" title="Copy every archived PGN on the clipboard">copy archive</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Last game</span><span class="card-s" data-el="reportAt">none yet</span></div>
          <div class="rows">
            <div class="row"><span>Result</span><b data-el="reportResult">–</b></div>
            <div class="row"><span>You</span><b data-el="reportYou">–</b></div>
            <div class="row"><span>Rival</span><b data-el="reportRival">–</b></div>
            <div class="row"><span>Account</span><b data-el="reportAccount">–</b></div>
          </div>
        </div>
        <div class="card" data-el="reviewCard">
          <div class="card-h"><span class="card-t">Game review</span><span class="card-s" data-el="reviewGame">none yet</span></div>
          <div class="rows">
            <div class="row"><span>Errors</span><b data-el="reviewErrors">–</b></div>
            <div class="row"><span>Accuracy</span><b data-el="reviewAccuracy">–</b></div>
            <div class="row"><span>Accuracy · rival</span><b data-el="reviewAccuracyOpp">–</b></div>
            <div class="row"><span>Opening</span><b data-el="reviewOpening">–</b></div>
            <div class="row"><span>Costliest pattern</span><b data-el="reviewPattern">–</b></div>
            <div class="row"><span>Worst move</span><b data-el="reviewWorst">–</b></div>
            <div class="row"><span>Peak lead</span><b data-el="reviewPeak">–</b></div>
            <div class="row"><span>Time trouble</span><b data-el="reviewTimeTrouble">–</b></div>
          </div>
          <p class="review-tip" data-el="reviewTip" hidden></p>
          <div class="review-flags" data-el="reviewFlags" role="list" aria-label="No flagged moves yet"></div>
          <div class="eval-chart" data-el="evalChart" role="img" aria-label="Evaluation graph: no graded moves yet"></div>
          <div class="review-strip" data-el="reviewHistory" role="img" aria-label="No reviewed games yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">updates</span><span class="card-s" data-el="updateState" role="status" aria-live="polite">checking…</span></div>
          <div class="rows">
            <div class="row"><span>installed</span><b data-el="installed">–</b></div>
            <div class="row"><span>latest</span><b data-el="latest">–</b></div>
            <div class="row"><span>manifest</span><b data-el="updateVerified">unverified</b></div>
            <div class="row"><span>checked</span><b data-el="checked">never</b></div>
          </div>
          <p class="upd-note" data-el="updateNote" hidden></p>
          <div class="card-actions">
            <button class="act" type="button" data-el="checkNow">check now</button>
            <a class="act" data-el="updateNotes" href="${UPDATE_PAGE_URL}" target="_blank" rel="noopener noreferrer">release notes</a>
            <a class="act" data-el="updateInstall" href="${UPDATE_DOWNLOAD_URL}" target="_blank" rel="noopener noreferrer" hidden>install</a>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Keys</span><span class="card-s">while the tab is focused</span></div>
          <div class="info-row"><span>Resume AUTO</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">A</span></span></div>
          <div class="info-row"><span>AFK</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">F</span></span></div>
          <div class="info-row"><span>Play one move</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">M</span></span></div>
          <div class="info-row"><span>Hide panel</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">H</span></span></div>
          <div class="info-row"><span>Stop AUTO</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">S</span></span></div>
        </div>
      </div>
      <div class="view v-stats">
        <div class="view-head"><span>Stats</span><b>last 20 games</b></div>
        <nav class="stats-nav" data-el="statsNav" aria-label="Jump to a stats group">
          <button class="stats-jump" type="button" data-jump="form">Form</button>
          <button class="stats-jump" type="button" data-jump="openings">Openings</button>
          <button class="stats-jump" type="button" data-jump="mistakes">Mistakes</button>
          <button class="stats-jump" type="button" data-jump="drills">Drills</button>
          <button class="stats-jump" type="button" data-jump="records">Records</button>
        </nav>
        <div class="stats-sum" role="group" aria-label="Stats summary">
          <div><b data-el="statsScore">–</b><span>score</span></div>
          <div><b data-el="statsAcpl">–</b><span>loss / move</span></div>
          <div><b data-el="statsGames">–</b><span>games</span></div>
        </div>
        <div class="stats-record"><span data-el="statsRecord">–</span><span>draw = half</span></div>
        <div class="next" data-el="nextBand" data-state="empty" role="group" aria-label="Next study">
          <div class="next-main">
            <span class="next-kicker">Next study</span>
            <b class="next-name" data-el="nextName">No study target yet</b>
            <span class="next-meta" data-el="nextMeta">Play 2 games on one opening.</span>
          </div>
          <button class="next-act" type="button" data-el="nextBtn" aria-label="No study target yet" disabled>Study this</button>
        </div>
        <div class="filter-line" data-el="filterLine" hidden>
          <span>Filtered to <b data-el="filterName">all</b></span>
          <button class="filter-clear" type="button" data-el="filterClear">clear filter</button>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Form</span><span class="card-s" data-el="statsForm">no games yet</span></div>
          <div class="stats-filter">
            <label>Side<select data-el="statsColor"><option value="all">all</option><option value="white">white</option><option value="black">black</option></select></label>
            <label>Opening<select data-el="statsOpening"><option value="all">all</option></select></label>
          </div>
          <div class="chart-cap"><span>centipawns, lower is better</span><span>last 20</span></div>
          <div class="chart-wrap">
            <div class="chart-y" aria-hidden="true"><span>100</span><span>50</span><span>0</span></div>
            <div class="chart" data-el="chart" role="img" aria-label="No games yet"></div>
          </div>
          <div class="chart-x" aria-hidden="true"><span>oldest</span><span>newest</span></div>
          <div class="chart-cap hour-cap"><span>score by time window</span><span>local</span></div>
          <div class="hour-strip" data-el="hourStrip" role="img" aria-label="No games yet"></div>
          <div class="rows">
            <div class="row"><span>Rival loss / move</span><b data-el="statsOpp">–</b></div>
            <div class="row"><span>Plays like</span><b data-el="statsPerf">–</b></div>
            <div class="row"><span>Best game</span><b data-el="statsBest">–</b></div>
            <div class="row"><span>Blunders</span><b data-el="statsBlunders">–</b></div>
            <div class="row"><span>Costly pattern</span><b data-el="statsPattern">–</b></div>
            <div class="row"><span>Game length</span><b data-el="statsLength">–</b></div>
            <div class="row"><span>Recent form</span><b data-el="statsTrend">–</b></div>
            <div class="row"><span>Win streak</span><b data-el="statsStreak">–</b></div>
            <div class="row"><span>Best streak</span><b data-el="statsBestStreak">–</b></div>
            <div class="row"><span>Last games</span><b data-el="statsFormLine">–</b></div>
            <div class="row"><span>Best weekday</span><b data-el="statsWeekday">–</b></div>
            <div class="row"><span>Worst weekday</span><b data-el="statsWorstWeekday">–</b></div>
            <div class="row"><span>Best hour</span><b data-el="statsHour">–</b></div>
            <div class="row"><span>Worst hour</span><b data-el="statsWorstHour">–</b></div>
            <div class="row"><span>After a loss</span><b data-el="statsAfterLoss">–</b></div>
            <div class="row"><span>Saved from lost</span><b data-el="statsBehind">–</b></div>
            <div class="row"><span>Vs higher rated</span><b data-el="statsStronger">–</b></div>
            <div class="row"><span>Rated gap</span><b data-el="statsGap">–</b></div>
            <div class="row"><span>Move avg</span><b data-el="statsMove">–</b></div>
            <div class="row"><span>Clock left</span><b data-el="statsClock">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Period report</span><span class="card-s" data-el="periodSamples">two periods</span></div>
          <div class="spread-cap"><span>this period vs the one before</span><b data-el="periodVerdict">–</b></div>
          <div class="rows">
            <div class="row"><span>Score</span><b data-el="periodScore">–</b></div>
            <div class="row"><span>Accuracy</span><b data-el="periodAccuracy">–</b></div>
            <div class="row"><span>Loss / move</span><b data-el="periodAcpl">–</b></div>
            <div class="row"><span>Blunders / game</span><b data-el="periodBlunders">–</b></div>
            <div class="row"><span>Errors / game</span><b data-el="periodErrors">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Spread</span><span class="card-s" data-el="spreadSamples">consistency</span></div>
          <div class="spread-cap"><span>games by loss / move</span><b data-el="spreadSummary">–</b></div>
          <div class="spread-chart" data-el="spread" role="img" aria-label="No games yet"></div>
          <div class="spread-axis" aria-hidden="true"><span>0–19</span><span>20–39</span><span>40–59</span><span>60–79</span><span>80–99</span><span>100+</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Length</span><span class="card-s" data-el="lengthSamples">endgame</span></div>
          <div class="spread-cap"><span>score by full moves</span><b data-el="lengthSummary">–</b></div>
          <div class="length-chart" data-el="lengthChart" role="img" aria-label="No games yet"></div>
          <div class="length-axis" aria-hidden="true"><span>under 20</span><span>20–39</span><span>40+</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Blocks</span><span class="card-s" data-el="blockSamples">five games each</span></div>
          <div class="spread-cap"><span>score by five games</span><b data-el="blockSummary">–</b></div>
          <div class="block-chart" data-el="blockChart" role="img" aria-label="No saved games yet"></div>
          <div class="block-axis" aria-hidden="true"><span>older</span><span>newer</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Sessions</span><span class="card-s" data-el="sessionSamples">30 min gaps</span></div>
          <div class="spread-cap"><span>score by session</span><b data-el="sessionSummary">–</b></div>
          <div class="session-chart" data-el="sessionChart" role="img" aria-label="No sessions yet"></div>
          <div class="block-axis" aria-hidden="true"><span>older</span><span>newer</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Level check</span><span class="card-s" data-el="levelSamples">performance - rating</span></div>
          <div class="spread-cap"><span>play vs account</span><b data-el="levelMedian">-</b></div>
          <div class="level-chart" data-el="levelChart" role="img" aria-label="No rated games yet"></div>
          <div class="block-axis" aria-hidden="true"><span>below</span><span>level</span><span>above</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Rivals</span><span class="card-s" data-el="rivalSamples">opponent - account</span></div>
          <div class="spread-cap"><span>score by rival strength</span><b data-el="rivalSummary">–</b></div>
          <div class="rival-chart" data-el="rivalChart" role="img" aria-label="No rated rivals yet"></div>
          <div class="block-axis" aria-hidden="true"><span>stronger</span><span>even</span><span>weaker</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Conversion</span><span class="card-s" data-el="convSamples">led by 3+ pawns</span></div>
          <div class="spread-cap"><span>won after leading</span><b data-el="convSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Winning leads</span><b data-el="convLeads">–</b></div>
            <div class="row"><span>Converted</span><b data-el="convWon">–</b></div>
            <div class="row"><span>Blown</span><b data-el="convBlown">–</b></div>
            <div class="row"><span>Worst slip</span><b data-el="convWorst">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Punishing</span><span class="card-s" data-el="punishSamples">opponent blunders</span></div>
          <div class="spread-cap"><span>punished after a blunder</span><b data-el="punishSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Chances</span><b data-el="punishChances">–</b></div>
            <div class="row"><span>Punished</span><b data-el="punishDone">–</b></div>
            <div class="row"><span>Gave back</span><b data-el="punishBack">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Phases</span><span class="card-s" data-el="phaseSamples">opening · middle · endgame</span></div>
          <div class="spread-cap"><span>loss by phase</span><b data-el="phaseSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Opening</span><b data-el="phaseOpening">–</b></div>
            <div class="row"><span>Middle game</span><b data-el="phaseMiddle">–</b></div>
            <div class="row"><span>Endgame</span><b data-el="phaseEndgame">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Castling</span><span class="card-s" data-el="castleSamples">reviewed games</span></div>
          <div class="spread-cap"><span>castled share</span><b data-el="castleSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Castled</span><b data-el="castleCastled">–</b></div>
            <div class="row"><span>Score castled</span><b data-el="castleScore">–</b></div>
            <div class="row"><span>Score not castled</span><b data-el="castleNoneScore">–</b></div>
            <div class="row"><span>Short / long</span><b data-el="castleSides">–</b></div>
            <div class="row"><span>Average move</span><b data-el="castleMove">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Endgames</span><span class="card-s" data-el="endgameSamples">reviewed games</span></div>
          <div class="spread-cap"><span>score by endgame type</span><b data-el="endgameSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Queen</span><b data-el="endgameQueen">–</b></div>
            <div class="row"><span>Rook</span><b data-el="endgameRook">–</b></div>
            <div class="row"><span>Bishop</span><b data-el="endgameBishop">–</b></div>
            <div class="row"><span>Knight</span><b data-el="endgameKnight">–</b></div>
            <div class="row"><span>Pawn</span><b data-el="endgamePawn">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Pieces</span><span class="card-s" data-el="pieceSamples">loss by piece moved</span></div>
          <div class="spread-cap"><span>loss by piece moved</span><b data-el="pieceSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Pawn</span><b data-el="piecePawn">–</b></div>
            <div class="row"><span>Knight</span><b data-el="pieceKnight">–</b></div>
            <div class="row"><span>Bishop</span><b data-el="pieceBishop">–</b></div>
            <div class="row"><span>Rook</span><b data-el="pieceRook">–</b></div>
            <div class="row"><span>Queen</span><b data-el="pieceQueen">–</b></div>
            <div class="row"><span>King</span><b data-el="pieceKing">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Accuracy</span><span class="card-s" data-el="statAccSamples">reviewed games</span></div>
          <div class="spread-cap"><span>mean accuracy</span><b data-el="statAccSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Mean</span><b data-el="statAccMean">–</b></div>
            <div class="row"><span>Last 5</span><b data-el="statAccRecent">–</b></div>
            <div class="row"><span>Best game</span><b data-el="statAccBest">–</b></div>
            <div class="row"><span>Worst game</span><b data-el="statAccWorst">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Accuracy edge</span><span class="card-s" data-el="edgeSamples">reviewed games</span></div>
          <div class="spread-cap"><span>you vs the rival</span><b data-el="edgeSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Your accuracy</span><b data-el="edgeMine">–</b></div>
            <div class="row"><span>Rival accuracy</span><b data-el="edgeRival">–</b></div>
            <div class="row"><span>Outplayed rival</span><b data-el="edgeWon">–</b></div>
            <div class="row"><span>Best edge</span><b data-el="edgeBest">–</b></div>
            <div class="row"><span>Worst edge</span><b data-el="edgeWorst">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Accuracy by result</span><span class="card-s" data-el="resultSamples">reviewed games</span></div>
          <div class="spread-cap"><span>mean accuracy in wins and losses</span><b data-el="resultSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Wins</span><b data-el="resultWins">–</b></div>
            <div class="row"><span>Draws</span><b data-el="resultDraws">–</b></div>
            <div class="row"><span>Losses</span><b data-el="resultLosses">–</b></div>
            <div class="row"><span>Wins vs losses</span><b data-el="resultGap">–</b></div>
            <div class="row"><span>Most accurate</span><b data-el="resultBest">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Composure</span><span class="card-s" data-el="compSamples">rated reviews</span></div>
          <div class="spread-cap"><span>accuracy by rival strength</span><b data-el="compSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Vs stronger</span><b data-el="compStronger">–</b></div>
            <div class="row"><span>Vs even</span><b data-el="compEven">–</b></div>
            <div class="row"><span>Vs weaker</span><b data-el="compWeaker">–</b></div>
            <div class="row"><span>Stronger vs rest</span><b data-el="compGap">–</b></div>
            <div class="row"><span>Best band</span><b data-el="compBest">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Move quality</span><span class="card-s" data-el="qualitySamples">graded moves</span></div>
          <div class="spread-cap"><span>share of graded moves</span><b data-el="qualitySummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Clean</span><b data-el="qualityClean">–</b></div>
            <div class="row"><span>Good</span><b data-el="qualityGood">–</b></div>
            <div class="row"><span>Inaccuracy</span><b data-el="qualityInaccuracy">–</b></div>
            <div class="row"><span>Mistake</span><b data-el="qualityMistake">–</b></div>
            <div class="row"><span>Blunder</span><b data-el="qualityBlunder">–</b></div>
            <div class="row"><span>Top error</span><b data-el="qualityTop">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Worst moves</span><span class="card-s" data-el="worstMoveSamples">from your reviews</span></div>
          <div class="spread-cap"><span>costliest move each game</span><b data-el="worstMoveSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Worst move</span><b data-el="worstMoveTop">–</b></div>
            <div class="row"><span>Average worst</span><b data-el="worstMoveAvg">–</b></div>
            <div class="row"><span>Over 100 cp</span><b data-el="worstMoveOver">–</b></div>
            <div class="row"><span>Clean worst</span><b data-el="worstMoveClean">–</b></div>
            <div class="row"><span>Last worst</span><b data-el="worstMoveLast">–</b></div>
          </div>
          <div class="worst-list" data-el="worstMoveList" aria-label="No reviewed moves yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Eval swings</span><span class="card-s" data-el="swingSamples">eval curves</span></div>
          <div class="spread-cap"><span>your biggest eval drop each game</span><b data-el="swingSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Biggest swing</span><b data-el="swingTop">–</b></div>
            <div class="row"><span>Average swing</span><b data-el="swingAvg">–</b></div>
            <div class="row"><span>Games 300+</span><b data-el="swingOver">–</b></div>
            <div class="row"><span>Calm games</span><b data-el="swingCalm">–</b></div>
            <div class="row"><span>Deepest hole</span><b data-el="swingDeep">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Stamina</span><span class="card-s" data-el="staminaSamples">reviewed games</span></div>
          <div class="spread-cap"><span>accuracy by game length</span><b data-el="staminaSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Under 20</span><b data-el="staminaShort">–</b></div>
            <div class="row"><span>20–39</span><b data-el="staminaMid">–</b></div>
            <div class="row"><span>40+</span><b data-el="staminaLong">–</b></div>
            <div class="row"><span>Long vs short</span><b data-el="staminaGap">–</b></div>
            <div class="row"><span>Best band</span><b data-el="staminaBest">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Time trouble</span><span class="card-s" data-el="timePressureSamples">timed moves</span></div>
          <div class="spread-cap time-cap"><span>under 30 seconds</span><b data-el="timePressureSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Under 30 s</span><b data-el="timePressureLow">–</b></div>
            <div class="row"><span>Under 15 s</span><b data-el="timePressureTight">–</b></div>
          </div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyReviews" title="Copy every reviewed game as CSV">copy reviews</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Worst games</span><span class="card-s">by errors</span></div>
          <div class="worst-list" data-el="worstGames" aria-label="No reviewed games yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Mistakes to review</span><span class="card-s">your moves</span></div>
          <div class="worst-list" data-el="mistakeFeed" aria-label="No marked mistakes yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Mistake themes</span><span class="card-s" data-el="themeSamples">from your reviews</span></div>
          <div class="spread-cap"><span>what you repeat</span><b data-el="themeSummary">–</b></div>
          <div class="worst-list" data-el="themeList" aria-label="No mistake themes yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Mates</span><span class="card-s" data-el="mateSamples">from your reviews</span></div>
          <div class="spread-cap"><span>missed and allowed</span><b data-el="mateSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Missed</span><b data-el="mateMissed">–</b></div>
            <div class="row"><span>Allowed</span><b data-el="mateAllowed">–</b></div>
            <div class="row"><span>Mate in 1</span><b data-el="mateOne">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Mistake squares</span><span class="card-s" data-el="squareSamples">from your reviews</span></div>
          <div class="spread-cap"><span>where mistakes land</span><b data-el="squareSummary">–</b></div>
          <div class="heat-grid" data-el="squareHeat" role="img" aria-label="No flagged moves with a square yet"></div>
          <div class="heat-list" data-el="squareRows" aria-label="No flagged moves yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Move number</span><span class="card-s" data-el="bandSamples">from your reviews</span></div>
          <div class="spread-cap"><span>errors by move</span><b data-el="bandSummary">–</b></div>
          <div class="heat-list" data-el="bandRows" aria-label="No flagged moves yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">First mistake</span><span class="card-s" data-el="firstSamples">from your reviews</span></div>
          <div class="spread-cap"><span>when the game first slips</span><b data-el="firstSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>First error</span><b data-el="firstAvg">–</b></div>
            <div class="row"><span>First blunder</span><b data-el="firstBlunder">–</b></div>
            <div class="row"><span>Early (1-10)</span><b data-el="firstEarly">–</b></div>
            <div class="row"><span>Late (11+)</span><b data-el="firstLate">–</b></div>
            <div class="row"><span>Latest first error</span><b data-el="firstLatest">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Tricky moves</span><span class="card-s" data-el="trickySamples">from your reviews</span></div>
          <div class="spread-cap"><span>moves that tricked the opponent</span><b data-el="trickySummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Tricky moves</span><b data-el="trickyMoves">–</b></div>
            <div class="row"><span>Games with a trap</span><b data-el="trickyGames">–</b></div>
            <div class="row"><span>Best trap</span><b data-el="trickyBest">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Study plan</span><span class="card-s" data-el="planSamples">from your games</span></div>
          <div class="spread-cap"><span>next actions</span><b data-el="planSummary">–</b></div>
          <div class="plan-list" data-el="studyPlan" aria-label="No study plan yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Drill queue</span><span class="card-s" data-el="drillSamples">from your games</span></div>
          <div class="spread-cap"><span>spaced review</span><b data-el="drillSummary">–</b></div>
          <div class="drill-forecast" data-el="drillForecast" role="img" aria-label="No drills due in the next seven days">
            <div class="drill-forecast-bars" data-el="drillForecastBars"></div>
            <div class="drill-forecast-caption"><span data-el="drillForecastLine">–</span><span data-el="drillForecastWeek">–</span></div>
          </div>
          <div class="drill-list" data-el="drillList" aria-label="No drills yet"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyDrills" title="Copy the drill queue as a plain-text checklist">copy plan</button>
          </div>
        </div>
        <div class="card retry-card">
          <div class="card-h"><span class="card-t">Retry</span><span class="card-s" data-el="retrySamples">your mistakes</span></div>
          <div class="spread-cap"><span>puzzles from your games</span><b data-el="retrySummary">–</b></div>
          <div class="retry-prompt" data-el="retryPrompt">–</div>
          <div class="retry-board" data-el="retryBoard" role="group" aria-label="Retry board" hidden></div>
          <div class="retry-msg" data-el="retryMsg" aria-live="polite"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="retryShow" title="Show the best move and why">show answer</button>
            <button class="act" type="button" data-el="retryNext" title="Skip to the next puzzle">next</button>
          </div>
        </div>
        <div class="card retry-card threat-card">
          <div class="card-h"><span class="card-t">Threat check</span><span class="card-s" data-el="threatSamples">your last look</span></div>
          <div class="spread-cap"><span>spot the threat first</span><b data-el="threatSummary">–</b></div>
          <div class="retry-prompt" data-el="threatPrompt">–</div>
          <div class="retry-board" data-el="threatBoard" role="group" aria-label="Threat board" hidden></div>
          <div class="retry-msg" data-el="threatMsg" aria-live="polite"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="threatNo" title="Nothing is hanging">no threat</button>
            <button class="act" type="button" data-el="threatShow" title="Show the threat">show answer</button>
            <button class="act" type="button" data-el="threatNext" title="Skip to the next position">next</button>
          </div>
        </div>
        <div class="card retry-card safe-card">
          <div class="card-h"><span class="card-t">Blunder check</span><span class="card-s" data-el="safeSamples">your moves</span></div>
          <div class="spread-cap"><span>safe or blunder?</span><b data-el="safeSummary">–</b></div>
          <div class="retry-prompt" data-el="safePrompt">–</div>
          <div class="retry-board safe-board" data-el="safeBoard" role="group" aria-label="Blunder check board" hidden></div>
          <div class="retry-msg" data-el="safeMsg" aria-live="polite"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="safeSafe" title="This move is safe">safe</button>
            <button class="act" type="button" data-el="safeBlunder" title="This move is a blunder">blunder</button>
            <button class="act" type="button" data-el="safeShow" title="Show the answer">show answer</button>
            <button class="act" type="button" data-el="safeNext" title="Skip to the next check">next</button>
          </div>
        </div>
        <div class="card retry-card safe-card book-card">
          <div class="card-h"><span class="card-t">Book check</span><span class="card-s" data-el="bookSamples">your openings</span></div>
          <div class="spread-cap"><span>your next move</span><b data-el="bookSummary">–</b></div>
          <div class="retry-prompt" data-el="bookPrompt">–</div>
          <div class="retry-board safe-board" data-el="bookBoard" role="group" aria-label="Book check board" hidden></div>
          <div class="retry-msg" data-el="bookMsg" aria-live="polite"></div>
          <div class="book-options" data-el="bookOptions" role="group" aria-label="Pick your next move" hidden></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="bookShow" title="Show your move">show answer</button>
            <button class="act" type="button" data-el="bookNext" title="Skip to the next position">next</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Clean games</span><span class="card-s" data-el="cleanSamples">reviewed games</span></div>
          <div class="spread-cap"><span>blunder-free streak</span><b data-el="cleanSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Current</span><b data-el="cleanCurrent">–</b></div>
            <div class="row"><span>Best</span><b data-el="cleanBest">–</b></div>
            <div class="row"><span>Last clean</span><b data-el="cleanLast">–</b></div>
          </div>
          <div class="worst-list" data-el="bestGames" aria-label="No reviewed games yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Time controls</span><span class="card-s" data-el="tcSamples">saved clock class</span></div>
          <div class="spread-cap"><span>score by time class</span><b data-el="tcSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Bullet</span><b data-el="tcBullet">–</b></div>
            <div class="row"><span>Blitz</span><b data-el="tcBlitz">–</b></div>
            <div class="row"><span>Rapid</span><b data-el="tcRapid">–</b></div>
            <div class="row"><span>Daily</span><b data-el="tcDaily">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Records</span><span class="card-s">saved games</span></div>
          <div class="spread-cap"><span>personal bests</span><b data-el="recSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Win streak</span><b data-el="recStreak">–</b></div>
            <div class="row"><span>Unbeaten</span><b data-el="recUnbeaten">–</b></div>
            <div class="row"><span>Best game</span><b data-el="recBestAcpl">–</b></div>
            <div class="row"><span>Best accuracy</span><b data-el="recBestAcc">–</b></div>
            <div class="row"><span>Best day</span><b data-el="recBestDay">–</b></div>
            <div class="row"><span>Biggest upset</span><b data-el="recUpset">–</b></div>
            <div class="row"><span>Win rate by side</span><b data-el="recColor">–</b></div>
            <div class="row"><span>Vs rated</span><b data-el="recSide">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Rating</span><span class="card-s">saved games</span></div>
          <div class="rating-card">
            <div class="rating-head"><span>Rating path</span><b data-el="ratingChange">–</b></div>
            <div class="rating-path" data-el="ratingPath" role="img" aria-label="No rating samples"></div>
            <div class="rating-meta"><span>start <b data-el="ratingStart">–</b></span><span>peak <b data-el="ratingPeak">–</b></span><span>now <b data-el="ratingNow">–</b></span></div>
            <div class="rating-pace"><span class="rp-k">Pace</span><b data-el="ratingPaceValue">–</b><span class="rp-note" data-el="ratingPaceNote">three rated games fill this line</span></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Openings</span><span class="card-s">click one to filter</span></div>
          <div class="side-list" data-el="statsSides" aria-label="Record by side"></div>
          <div class="opening-colors" data-el="statsOpeningColors" aria-label="Best opening by side"></div>
          <div class="opening-cap"><span data-el="openingCap">Biggest leaks · loss per move</span><button class="opening-sort" type="button" data-el="openingSort" data-mode="leaks" aria-pressed="false" title="Switch between loss per move and score, where a draw is half a point">by score</button></div>
          <div class="opening-list" data-el="statsOpenings" aria-label="Openings by loss per move, worst first"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyStats" title="Copy the last 20 games as CSV">copy stats</button>
            <button class="act" type="button" data-el="copyStatsJson" title="Copy the stats view for this filter as JSON">copy json</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Opening leaks</span><span class="card-s">2+ games · by losses</span></div>
          <div class="opening-leaks" data-el="openingLeaks" aria-label="No opening pattern with two games yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Opening tree</span><span class="card-s" data-el="treeSamples">no lines yet</span></div>
          <div class="tree-line" data-el="treeLine">start of the tree</div>
          <div class="row"><span>Here</span><b data-el="treeSummary">–</b></div>
          <div class="tree-bar">
            <button class="act" type="button" data-el="treeBack" title="Go back one move in the tree" disabled>back</button>
            <button class="act" type="button" data-el="treeStart" title="Go back to the start of the tree" disabled>start</button>
            <span class="tree-hint">click a move to walk the tree</span>
          </div>
          <div class="tree-moves" data-el="treeMoves" aria-label="No opening lines yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Book exit</span><span class="card-s" data-el="exitSamples">no lines yet</span></div>
          <div class="spread-cap"><span>where you leave the book</span><b data-el="exitSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Stayed 6+ plies</span><b data-el="exitDeep">–</b></div>
            <div class="row"><span>Left early</span><b data-el="exitEarly">–</b></div>
            <div class="row"><span>Average exit</span><b data-el="exitAvg">–</b></div>
            <div class="row"><span>Last exit</span><b data-el="exitLast">–</b></div>
          </div>
          <div class="heat-list" data-el="exitRows" aria-label="No book exits yet"></div>
        </div>
      </div>
    </div>
  </div>
  <div class="history" data-el="history" hidden></div>
  <div class="foot"><span data-el="foot">waiting</span><span class="warnline" data-el="warn"></span><span class="made">${PROFILE.credit}</span></div>
  <span class="size-hint" data-el="sizeHint" role="status" aria-live="polite" aria-label="Panel size while resizing" hidden></span>
  <div class="resize" data-el="resize" role="separator" aria-orientation="horizontal" tabindex="0" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown" aria-label="Resize the panel. Drag the corner, use the arrow keys, or double-click to fit it again." title="Drag or use the arrow keys to resize. Home or double-click resets the size."></div>
</div>
`;
