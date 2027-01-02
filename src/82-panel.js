function clockText(ms) {
  const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(total % 60).padStart(2, '0')}`;
}

const THEME_NAMES = { paper: 'Paper', carbon: 'Carbon', aurora: 'Aurora', sunset: 'Sunset', ice: 'Ice', violet: 'Violet', rgb: 'RGB' };

// Retry board glyphs: the filled shapes for both colours, white painted white
// with a dark edge in CSS so the piece reads on light and dark squares.
const RETRY_GLYPHS = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
const RETRY_NAMES = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };

// @property inside a shadow root is ignored by Chrome: --nt-hue would jump
// from 0 to 360 instead of easing, and the RGB skin would flash red to red.
// CSS.registerProperty registers it on the document, where the shadow tree
// inherits it, and does not depend on injected styles or the page CSP.
function registerThemeProperties() {
  try {
    if (window.__cwThemeProps || !window.CSS || typeof window.CSS.registerProperty !== 'function') return;
    window.CSS.registerProperty({ name: '--nt-hue', syntax: '<number>', inherits: true, initialValue: '0' });
    window.__cwThemeProps = true;
  } catch { /* already registered or browser unsupported */ }
}

class WraithPanel {
  constructor(cfg, handlers) {
    registerThemeProperties();
    this.cfg = cfg;
    this.handlers = handlers;
    this.host = document.createElement('div');
    this.host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483000;';
    this.shadow = this.host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = PANEL_CSS;
    this.shadow.appendChild(style);

    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Chess Wraith control panel');
    panel.style.pointerEvents = 'auto';
    panel.innerHTML = PANEL_HTML;
    panel.dataset.mode = 'auto';
    this.shadow.appendChild(panel);
    this.panel = panel;
    this.el = {};
    for (const node of panel.querySelectorAll('[data-el]')) this.el[node.dataset.el] = node;
    this.#buildPresets();

    this.hidden = false;
    // Retry card state: the puzzle on screen, whether its answer is shown,
    // the selected square and the wrong tries of the current puzzle.
    this.retryId = '';
    this.retryShown = false;
    this.retrySolved = false;
    this.retrySelected = '';
    this.retryMisses = 0;
    this.retryKey = '';
    this.retryCards = [];
    this.retryCurrent = null;
    // Threat check card state: the position on screen, whether its answer is
    // shown, the selected attacker square, the wrong tries and the last miss.
    this.threatId = '';
    this.threatShown = false;
    this.threatSolved = false;
    this.threatSelected = '';
    this.threatMisses = 0;
    this.threatMissKind = '';
    this.threatHint = '';
    this.threatKey = '';
    this.threatCards = [];
    this.threatCurrent = null;
    // Blunder check card state: the question on screen, whether the answer is
    // shown, the pick and whether it was right.
    this.safeId = '';
    this.safeShown = false;
    this.safeSolved = false;
    this.safePick = '';
    this.safeKey = '';
    this.safeCards = [];
    this.safeCurrent = null;
    // Book check card state: the opening question on screen, whether the
    // answer is shown, the picked move, the wrong tries and whether it was right.
    this.bookId = '';
    this.bookShown = false;
    this.bookSolved = false;
    this.bookPick = '';
    this.bookMisses = 0;
    this.bookKey = '';
    this.bookCards = [];
    this.bookCurrent = null;
    // Stats report cache: the archive array, the filter and its size name one
    // pass of the report reads, reused by every repaint that changes nothing.
    this.statsMemo = null;
    // Opening tree walk: the SAN moves from the start, and the last painted
    // keys of the tree list and the mistake heatmap.
    this.treePath = [];
    this.treeKey = null;
    this.squareHeatKey = null;
    this.squareRowsKey = null;
    this.bandRowsKey = null;
    this.exitRowsKey = null;
    this.#wire();
    this.setTab(cfg.panelTab, false);
    this.setMode(cfg.panelMode, false);
    this.setTheme(cfg.theme || 'carbon');
    this.setRgbSpeed(cfg.rgbSpeed);
    this.panel.dataset.collapsed = String(Boolean(cfg.panelCollapsed));
    this.#restorePosition();
    this.#restoreSize();
    // An alt-tab, a zoom change or a rotated screen can shrink the viewport
    // under a saved corner; reclamp without rewriting the stored value.
    window.addEventListener('resize', () => {
      if (Number.isFinite(this.cfg.panelW)) this.#previewSize(this.cfg.panelW, this.cfg.panelH);
      // The clamp is visual only: a temporary shrink must not rewrite the
      // corner the user chose, or growing the window back loses it.
      if (Number.isFinite(this.cfg.panelX)) this.#placePanel(this.cfg.panelX, this.cfg.panelY, false);
    });
    this.render();
  }

  mount() {
    if (!this.host.isConnected) (document.body || document.documentElement).appendChild(this.host);
  }

  unmount() {
    if (this.host.isConnected) this.host.remove();
  }

  paintRatingPath(path) {
    const box = this.el.ratingPath;
    if (!box) return;
    const change = this.el.ratingChange;
    const start = this.el.ratingStart;
    const peak = this.el.ratingPeak;
    const now = this.el.ratingNow;
    if (!path || !path.games) {
      change.textContent = '–';
      start.textContent = '–';
      peak.textContent = '–';
      now.textContent = '–';
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no rating samples yet';
      box.replaceChildren(empty);
      box.setAttribute('aria-label', 'No rating samples');
      this.ratingKey = '';
      return;
    }
    const delta = path.change > 0 ? `+${path.change}` : String(path.change);
    change.textContent = `${delta} pts`;
    change.title = 'Change from the first to the last saved game in this filter.';
    start.textContent = String(path.start);
    peak.textContent = String(path.peak);
    now.textContent = String(path.end);
    box.setAttribute('aria-label', `Rating path over ${path.games} game${path.games === 1 ? '' : 's'}. Start ${path.start}. Peak ${path.peak}. Now ${path.end}. ${delta} points.`);
    const key = path.points.map((point) => point.rating).join(',');
    if (this.ratingKey === key) return;
    this.ratingKey = key;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'rating-svg');
    svg.setAttribute('viewBox', '0 0 100 40');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    for (const y of [4, 20, 36]) {
      const grid = document.createElementNS(ns, 'line');
      grid.setAttribute('class', 'grid');
      grid.setAttribute('x1', '0');
      grid.setAttribute('x2', '100');
      grid.setAttribute('y1', String(y));
      grid.setAttribute('y2', String(y));
      svg.appendChild(grid);
    }
    const low = Math.min(...path.points.map((point) => point.rating));
    const high = Math.max(...path.points.map((point) => point.rating));
    const flat = high === low;
    const span = high - low || 1;
    const x = (index) => path.games === 1 ? 50 : (index / (path.games - 1)) * 100;
    const y = (rating) => flat ? 20 : 36 - ((rating - low) / span) * 32;
    if (path.games > 1) {
      const line = document.createElementNS(ns, 'polyline');
      line.setAttribute('class', 'line');
      line.setAttribute('points', path.points.map((point, index) => `${x(index).toFixed(2)},${y(point.rating).toFixed(2)}`).join(' '));
      svg.appendChild(line);
    }
    // A point per rated game: the line shows the shape, the points let a
    // reader see each game without a second table. The chart stays aria-hidden;
    // the full sentence above it is the screen-reader copy.
    path.points.forEach((point, index) => {
      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('class', 'point');
      dot.setAttribute('cx', String(x(index)));
      dot.setAttribute('cy', String(y(point.rating)));
      dot.setAttribute('r', '.8');
      const title = document.createElementNS(ns, 'title');
      title.textContent = `Game ${index + 1} of ${path.games}: ${point.rating} (${point.result})`;
      dot.appendChild(title);
      svg.appendChild(dot);
    });
    const last = document.createElementNS(ns, 'circle');
    last.setAttribute('class', 'dot');
    last.setAttribute('cx', String(x(path.games - 1)));
    last.setAttribute('cy', String(y(path.end)));
    last.setAttribute('r', '1.8');
    svg.appendChild(last);
    if (path.peakIndex !== path.games - 1) {
      const top = document.createElementNS(ns, 'circle');
      top.setAttribute('class', 'peak');
      top.setAttribute('cx', String(x(path.peakIndex)));
      top.setAttribute('cy', String(y(path.peak)));
      top.setAttribute('r', '1.6');
      svg.appendChild(top);
    }
    box.replaceChildren(svg);
  }

  paintRatingPace(pace) {
    const value = this.el.ratingPaceValue;
    const note = this.el.ratingPaceNote;
    if (!value || !note) return;
    value.classList.remove('down', 'flat');
    if (!pace || !pace.games) {
      value.textContent = '–';
      note.textContent = 'No rated games yet.';
      return;
    }
    if (pace.samples < 3) {
      value.textContent = '–';
      note.textContent = `${pace.samples} rated game${pace.samples === 1 ? '' : 's'} · three are needed.`;
      return;
    }
    const sign = pace.slope > 0 ? '+' : '';
    value.textContent = `${sign}${pace.slope.toFixed(1)} / game`;
    value.title = 'Change per rated game over the newest samples in this filter.';
    if (pace.direction === 'up') {
      note.textContent = `last ${pace.samples} rated · ${pace.toTarget} pts to ${pace.target} · about ${pace.gamesToTarget > 99 ? '100+' : pace.gamesToTarget} games`;
    } else if (pace.direction === 'down') {
      value.classList.add('down');
      note.textContent = `last ${pace.samples} rated · next 25 at ${pace.target}`;
    } else {
      value.classList.add('flat');
      note.textContent = `last ${pace.samples} rated · flat · next 25 at ${pace.target}`;
    }
    note.title = `From ${pace.from} to ${pace.to} over ${pace.samples} rated games.`;
  }

  // Six bands over the filtered games. The label carries the same facts as the
  // bars, and an unchanged archive does not rebuild the chart on every tick.
  paintSpread(spread) {
    const box = this.el.spread;
    if (!box) return;
    const data = spread || reportAcplSpread([]);
    const summary = this.el.spreadSummary;
    const samples = this.el.spreadSamples;
    const key = `${data.games}|${data.median}|${data.p25}|${data.p75}|${data.bins.map((bin) => bin.count).join(',')}`;
    box.setAttribute('aria-label', data.games < 3
      ? `Loss per move spread needs three games. ${data.games} saved.`
      : `Loss per move spread over ${data.games} games. Median ${data.median} centipawns. Half the games sit between ${data.p25} and ${data.p75}. Most games: ${data.peak ? data.peak.label : 'none'} centipawns.`);
    if (this.spreadKey === key) return;
    this.spreadKey = key;
    if (summary) {
      summary.textContent = data.games < 3
        ? (data.games ? `${data.games} of 3 games` : '3 games fill this')
        : `median ${data.median} · half ${data.p25}–${data.p75}`;
    }
    if (samples) samples.textContent = data.games ? `${data.games} game${data.games === 1 ? '' : 's'}` : 'consistency';
    const nodes = data.bins.map((bin) => {
      const cell = document.createElement('div');
      cell.className = `spread-cell${bin.count ? '' : ' zero'}`;
      cell.title = `${bin.label} cp · ${bin.count} game${bin.count === 1 ? '' : 's'}`;
      cell.setAttribute('aria-hidden', 'true');
      const count = document.createElement('b');
      count.textContent = String(bin.count);
      const bar = document.createElement('i');
      bar.style.height = `${bin.count && data.max ? Math.max(6, Math.round((bin.count / data.max) * 76)) : 0}%`;
      cell.append(count, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Three length bands. The bar is the score, so a taller bar is a better
  // result in that band; the count and the games go in the label and title.
  paintLength(length) {
    const box = this.el.lengthChart;
    if (!box) return;
    const data = length || reportLengthBuckets([]);
    const summary = this.el.lengthSummary;
    const samples = this.el.lengthSamples;
    const key = `${data.games}|${data.rows.map((row) => `${row.games}:${row.score}`).join(',')}`;
    const parts = data.rows.map((row) => `${row.label} moves: ${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'}`);
    box.setAttribute('aria-label', data.games
      ? `Score by game length over ${data.games} games. ${parts.join('. ')}.`
      : 'No games with a move count yet');
    if (this.lengthKey === key) return;
    this.lengthKey = key;
    if (summary) summary.textContent = data.best
      ? `best ${data.best.label} · ${data.best.score}%`
      : '3 games fill this';
    if (samples) samples.textContent = data.games ? `${data.games} game${data.games === 1 ? '' : 's'}` : 'endgame';
    const nodes = data.rows.map((row) => {
      const cell = document.createElement('div');
      cell.className = `length-cell${row.games ? '' : ' zero'}`;
      cell.title = `${row.label} moves · ${row.games ? `${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'}` : 'no games'}`;
      cell.setAttribute('aria-hidden', 'true');
      const score = document.createElement('b');
      score.textContent = row.games ? `${row.score}%` : '–';
      const bar = document.createElement('i');
      bar.style.height = `${row.games ? Math.max(3, Math.round(row.score * 0.5)) : 1}px`;
      cell.append(score, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Four blocks of five games. The key stops a two-second repaint from
  // rebuilding the bars when the archive did not change.
  paintBlocks(blocks) {
    const box = this.el.blockChart;
    if (!box) return;
    const data = blocks || reportBlocks([]);
    const summary = this.el.blockSummary;
    const samples = this.el.blockSamples;
    const key = `${data.games}|${data.blocks.map((block) => `${block.games}:${block.score}`).join(',')}`;
    const parts = data.blocks.map((block, index) =>
      `block ${index + 1}: ${block.score}% in ${block.games} game${block.games === 1 ? '' : 's'}`);
    box.setAttribute('aria-label', data.games
      ? `Score by five games over ${data.games} games. ${parts.join('. ')}.`
      : 'No saved games yet');
    if (this.blockKey === key) return;
    this.blockKey = key;
    if (summary) {
      summary.textContent = data.best && data.last
        ? `best ${data.best.score}% · last ${data.last.score}%`
        : 'five games fill a block';
    }
    if (samples) samples.textContent = data.games ? `${data.games} game${data.games === 1 ? '' : 's'}` : 'five games each';
    const nodes = data.blocks.map((block, index) => {
      const cell = document.createElement('div');
      const full = block.games === data.size;
      cell.className = `block-cell${block.games ? (full ? '' : ' partial') : ' zero'}`;
      cell.title = block.games
        ? `Block ${index + 1} · ${block.score}% in ${block.games} game${block.games === 1 ? '' : 's'}`
        : `Block ${index + 1} · no games`;
      cell.setAttribute('aria-hidden', 'true');
      const score = document.createElement('b');
      score.textContent = block.games ? `${block.score}%` : '–';
      const bar = document.createElement('i');
      bar.style.height = block.games ? `${Math.max(3, Math.round(block.score * 0.5))}px` : '1px';
      cell.append(score, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Six session bars. The key stops a two-second repaint from rebuilding
  // them when the archive did not change.
  paintSessions(sessions) {
    const box = this.el.sessionChart;
    if (!box) return;
    const data = sessions || reportSessions([]);
    const parts = data.sessions.map((row, index) =>
      `session ${index + 1}: ${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'}`);
    box.setAttribute('aria-label', data.sessions.length
      ? `Score by session over ${data.count} session${data.count === 1 ? '' : 's'}. ${parts.join('. ')}.`
      : 'No sessions yet');
    const key = `${data.count}|${data.sessions.map((row) => `${row.games}:${row.score}`).join(',')}`;
    if (this.sessionKey === key) return;
    this.sessionKey = key;
    if (this.el.sessionSummary) {
      this.el.sessionSummary.textContent = data.last
        ? `last ${data.last.score}% · ${data.last.games} game${data.last.games === 1 ? '' : 's'}`
        : '30-min gaps';
    }
    if (this.el.sessionSamples) {
      this.el.sessionSamples.textContent = data.count
        ? `${data.count} session${data.count === 1 ? '' : 's'}`
        : '30 min gaps';
    }
    const nodes = data.sessions.map((row, index) => {
      const cell = document.createElement('div');
      cell.className = `block-cell${row.games ? '' : ' zero'}`;
      cell.title = row.games
        ? `Session ${index + 1} · ${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'}`
        : `Session ${index + 1} · no games`;
      cell.setAttribute('aria-hidden', 'true');
      const score = document.createElement('b');
      score.textContent = row.games ? `${row.score}%` : '–';
      const bar = document.createElement('i');
      bar.style.height = row.games ? `${Math.max(3, Math.round(row.score * 0.5))}px` : '1px';
      cell.append(score, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Five fixed bands of performance minus rating. The median is the headline;
  // a game without a rating or five assessed moves is not a band.
  paintLevel(level) {
    const box = this.el.levelChart;
    if (!box) return;
    const data = level || reportLevel([]);
    const max = data.rows.reduce((most, row) => Math.max(most, row.count), 0);
    if (this.el.levelMedian) {
      this.el.levelMedian.textContent = data.games
        ? `median ${data.median > 0 ? '+' : ''}${data.median} · ${data.games} game${data.games === 1 ? '' : 's'}`
        : 'no rated games';
    }
    if (this.el.levelSamples) {
      this.el.levelSamples.textContent = data.games ? `${data.above} above · ${data.below} below` : 'performance - rating';
    }
    box.setAttribute('aria-label', data.games
      ? `Play versus account rating over ${data.games} game${data.games === 1 ? '' : 's'}. Median ${data.median > 0 ? 'plus ' : ''}${data.median}. ` + data.rows.map((row) => `${row.label}: ${row.count}`).join('. ')
      : 'No rated games yet. A game needs an account rating and five assessed moves.');
    const key = `${data.games}|${data.median}|${data.rows.map((row) => row.count).join(',')}`;
    if (this.levelKey === key) return;
    this.levelKey = key;
    const nodes = data.rows.map((row) => {
      const cell = document.createElement('div');
      cell.className = `block-cell${row.count ? '' : ' zero'}`;
      cell.title = `${row.label}: ${row.count} game${row.count === 1 ? '' : 's'} (${row.share}%)`;
      cell.setAttribute('aria-hidden', 'true');
      const count = document.createElement('b');
      count.textContent = String(row.count);
      const bar = document.createElement('i');
      bar.style.height = row.count && max ? `${Math.max(4, Math.round((row.count / max) * 34))}px` : '2px';
      cell.append(count, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Three bands of rival strength against the account rating. The bar is the
  // score in that band; the count and the games go in the label and the title.
  // A game missing either rating is not a band, it is an unrated rival.
  paintRivals(rivals) {
    const box = this.el.rivalChart;
    if (!box) return;
    const data = rivals || reportRivals([]);
    if (this.el.rivalSummary) {
      this.el.rivalSummary.textContent = data.games ? data.label : 'stronger or weaker';
    }
    if (this.el.rivalSamples) {
      this.el.rivalSamples.textContent = data.games
        ? `${data.games} game${data.games === 1 ? '' : 's'}`
        : 'opponent - account';
    }
    box.setAttribute('aria-label', data.games
      ? `Score by opponent strength over ${data.games} game${data.games === 1 ? '' : 's'}. ${data.detail} Rivals average ${data.average > 0 ? '+' : ''}${data.average} rating points.`
      : 'No rated rivals yet. A game needs both ratings and a result.');
    const key = `${data.games}|${data.rows.map((row) => `${row.games}:${row.score}`).join(',')}`;
    if (this.rivalKey === key) return;
    this.rivalKey = key;
    const nodes = data.rows.map((row) => {
      const cell = document.createElement('div');
      cell.className = `block-cell${row.games ? '' : ' zero'}`;
      const record = `${row.wins}W ${row.draws}D ${row.losses}L`;
      cell.title = row.games
        ? `${row.label} · ${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'} (${record})`
        : `${row.label} · no games`;
      cell.setAttribute('aria-hidden', 'true');
      const score = document.createElement('b');
      score.textContent = row.games ? `${row.score}%` : '–';
      const bar = document.createElement('i');
      bar.style.height = row.games ? `${Math.max(3, Math.round(row.score * 0.5))}px` : '1px';
      cell.append(score, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Blown wins: only games with a recorded peak count. A lead of three pawns
  // or more that did not end in a win is the number the card is named for.
  paintConversion(data) {
    const d = data || reportConversion([]);
    if (this.el.convSamples) {
      this.el.convSamples.textContent = d.games
        ? `${d.games} game${d.games === 1 ? '' : 's'} read`
        : 'led by 3+ pawns';
    }
    if (this.el.convSummary) {
      this.el.convSummary.textContent = d.leads ? `${d.rate}%` : '–';
      this.el.convSummary.title = d.leads
        ? `Won ${d.won} of ${d.leads} games that reached a winning lead. ${d.detail}`
        : 'A game needs a recorded peak of +3.00 or more on your turn.';
    }
    if (this.el.convLeads) {
      this.el.convLeads.textContent = d.leads ? String(d.leads) : '–';
      this.el.convLeads.title = 'Games in this filter where your side led by three pawns or more on your own turn.';
    }
    if (this.el.convWon) {
      this.el.convWon.textContent = d.leads ? `${d.won} · ${d.rate}%` : '–';
      this.el.convWon.title = 'Winning leads converted into a win.';
    }
    if (this.el.convBlown) {
      this.el.convBlown.textContent = d.leads ? `${d.blown}${d.blown ? ` (${d.drew}D ${d.lost}L)` : ''}` : '–';
      this.el.convBlown.title = 'Games led by three pawns or more and drawn or lost.';
    }
    if (this.el.convWorst) {
      this.el.convWorst.textContent = d.worst ? `${leadText(d.worst.peakCp)} ${d.worst.result}` : '–';
      this.el.convWorst.title = d.worst
        ? `Biggest lead given away: ${leadText(d.worst.peakCp)}, finished ${d.worst.result}.`
        : 'No winning lead given away in this filter.';
    }
  }

  // Errors by phase: the reviewed games in the filter add up their phase rows.
  // A phase with no graded move reads as zero loss, not as a missing sample.
  paintPhases(data) {
    const d = data || reportPhases([]);
    if (this.el.phaseSamples) {
      this.el.phaseSamples.textContent = d.games
        ? `${d.games} reviewed`
        : 'opening · middle · endgame';
    }
    if (this.el.phaseSummary) {
      this.el.phaseSummary.textContent = d.games ? (d.worst ? d.label : 'no loss') : '–';
      this.el.phaseSummary.title = d.games ? d.detail : 'Finish a game with graded moves to see the phase breakdown.';
    }
    const cells = [
      [this.el.phaseOpening, d.rows[0]],
      [this.el.phaseMiddle, d.rows[1]],
      [this.el.phaseEndgame, d.rows[2]]
    ];
    for (const [el, row] of cells) {
      if (!el || !row) continue;
      const graded = d.games > 0 && row.moves > 0;
      el.textContent = graded
        ? `${row.lost} cp · ${row.errors} err · ${row.share ?? 0}%`
        : (d.games ? 'no loss' : '–');
      el.title = graded
        ? `${row.label}: ${row.lost} centipawns lost over ${row.moves} graded move${row.moves === 1 ? '' : 's'}, ${row.errors} error${row.errors === 1 ? '' : 's'}, ${row.share ?? 0}% of the total loss.`
        : `No graded move in the ${row.label} across the reviewed games.`;
    }
  }

  // Period report: the last N games against the N before them. Each row shows
  // the current value, the previous value and the change, colored by whether
  // the change is good for that metric (more score and accuracy is good,
  // fewer centipawns, blunders and errors is good).
  paintPeriod(data) {
    const d = data || reportPeriod([]);
    const el = this.el;
    if (el.periodSamples) el.periodSamples.textContent = d.size ? d.label : 'two periods';
    if (el.periodVerdict) {
      el.periodVerdict.textContent = d.verdict || '–';
      el.periodVerdict.className = d.verdict === 'better' ? 'good' : d.verdict === 'worse' ? 'bad' : d.verdict === 'even' ? 'even' : '';
      el.periodVerdict.title = d.detail;
    }
    const row = (node, key, show, unit, high, limit) => {
      if (!node) return;
      const cur = d.current ? d.current[key] : null;
      const prev = d.previous ? d.previous[key] : null;
      const delta = d.deltas ? d.deltas[key] : null;
      if (cur === null || prev === null || delta === null) {
        node.textContent = '–';
        node.className = '';
        node.title = d.detail;
        return;
      }
      const sign = delta > 0 ? '+' : '';
      node.textContent = `${show(cur)} vs ${show(prev)} · ${sign}${delta}${unit}`;
      const good = high ? delta >= limit : delta <= -limit;
      const bad = high ? delta <= -limit : delta >= limit;
      node.className = good ? 'good' : bad ? 'bad' : '';
      node.title = d.detail;
    };
    row(el.periodScore, 'score', (v) => `${v}%`, '%', true, 5);
    row(el.periodAccuracy, 'accuracy', (v) => `${v}%`, '%', true, 1);
    row(el.periodAcpl, 'acpl', (v) => `${v} cp`, ' cp', false, 5);
    row(el.periodBlunders, 'blunders', (v) => String(v), '', false, 0.2);
    row(el.periodErrors, 'errors', (v) => String(v), '', false, 0.2);
  }

  // Castling habits across the reviewed games in the filter: how often you
  // castle, the score with and without it, short or long, and the average
  // move number. An older review without the castling read stays out.
  paintCastling(data) {
    const d = data || reportCastling([]);
    const el = this.el;
    if (el.castleSamples) el.castleSamples.textContent = d.total ? `${d.total} reviewed` : 'reviewed games';
    if (el.castleSummary) {
      el.castleSummary.textContent = d.total ? `${d.share}% castled` : '–';
      el.castleSummary.title = d.detail;
    }
    if (el.castleCastled) {
      el.castleCastled.textContent = d.total ? `${d.castled} of ${d.total}` : '–';
      el.castleCastled.title = d.detail;
    }
    const compare = (mine, other) => (mine === null || other === null ? '' : mine > other ? 'good' : mine < other ? 'bad' : '');
    if (el.castleScore) {
      el.castleScore.textContent = d.castledScore === null ? '–' : `${d.castledScore}%`;
      el.castleScore.className = compare(d.castledScore, d.noneScore);
      el.castleScore.title = 'Score in games where you castled.';
    }
    if (el.castleNoneScore) {
      el.castleNoneScore.textContent = d.noneScore === null ? '–' : `${d.noneScore}%`;
      el.castleNoneScore.className = compare(d.noneScore, d.castledScore);
      el.castleNoneScore.title = 'Score in games where you did not castle (after 10 graded moves).';
    }
    if (el.castleSides) {
      el.castleSides.textContent = d.castled ? `${d.short} / ${d.long}` : '–';
      el.castleSides.title = 'Short castling / long castling.';
    }
    if (el.castleMove) {
      el.castleMove.textContent = d.avgMove === null ? '–' : `move ${d.avgMove}`;
      el.castleMove.title = 'Average move number when you castled.';
    }
  }

  // Endgame profile across the reviewed games in the filter: the games that
  // reached an endgame, split by the biggest piece left. A type with no game
  // reads as a dash, never zero percent.
  paintEndgames(data) {
    const d = data || reportEndgames([]);
    const el = this.el;
    if (el.endgameSamples) el.endgameSamples.textContent = d.games ? `${d.games} reviewed` : 'reviewed games';
    if (el.endgameSummary) {
      el.endgameSummary.textContent = d.games ? `${d.score}% score` : '–';
      el.endgameSummary.title = d.detail;
    }
    const cells = [
      [el.endgameQueen, d.rows[0]],
      [el.endgameRook, d.rows[1]],
      [el.endgameBishop, d.rows[2]],
      [el.endgameKnight, d.rows[3]],
      [el.endgamePawn, d.rows[4]]
    ];
    for (const [node, row] of cells) {
      if (!node) continue;
      if (!row || !row.games) {
        node.textContent = '–';
        node.className = '';
        node.title = d.detail;
        continue;
      }
      node.textContent = `${row.games} · ${row.score}%`;
      const split = d.best && d.worst && d.best.key !== d.worst.key && d.best.score !== d.worst.score;
      node.className = split && row.key === d.best.key ? 'good' : split && row.key === d.worst.key ? 'bad' : '';
      node.title = `${row.label} endings: ${row.games} game${row.games === 1 ? '' : 's'}, ${row.score}% score.`;
    }
  }

  // Punishing: opponent blunders and whether our next move kept the gain.
  paintPunish(data) {
    const d = data || reportPunish([]);
    const el = this.el;
    if (el.punishSamples) el.punishSamples.textContent = d.games ? `${d.games} reviewed` : 'opponent blunders';
    if (el.punishSummary) {
      el.punishSummary.textContent = d.chances ? `${d.share}% punished` : '–';
      el.punishSummary.className = d.chances ? (d.share >= 60 ? 'good' : d.share <= 30 ? 'bad' : '') : '';
      el.punishSummary.title = d.detail;
    }
    if (el.punishChances) {
      el.punishChances.textContent = d.chances ? String(d.chances) : '–';
      el.punishChances.title = d.detail;
    }
    if (el.punishDone) {
      el.punishDone.textContent = d.chances ? `${d.punished} of ${d.chances}` : '–';
      el.punishDone.title = d.detail;
    }
    if (el.punishBack) {
      el.punishBack.textContent = d.chances ? String(d.gaveBack) : '–';
      el.punishBack.title = d.detail;
    }
  }

  // Mates from the stored reasons on the flagged rows.
  paintMates(data) {
    const d = data || reportMates([]);
    const el = this.el;
    if (el.mateSamples) el.mateSamples.textContent = d.games ? `${d.games} reviewed` : 'from your reviews';
    if (el.mateSummary) {
      el.mateSummary.textContent = d.total ? `${d.missed} missed · ${d.allowed} allowed` : '–';
      el.mateSummary.className = d.total ? 'bad' : '';
      el.mateSummary.title = d.detail;
    }
    if (el.mateMissed) {
      el.mateMissed.textContent = d.total ? String(d.missed) : '–';
      el.mateMissed.title = d.detail;
    }
    if (el.mateAllowed) {
      el.mateAllowed.textContent = d.total ? String(d.allowed) : '–';
      el.mateAllowed.title = d.detail;
    }
    if (el.mateOne) {
      el.mateOne.textContent = d.total ? String(d.mateInOne) : '–';
      el.mateOne.title = d.detail;
    }
  }

  // Mistake squares: where the flagged moves of the reviewed games land. The
  // heat board shows the hot squares; the top list names them with count and
  // cost. An older review with no flagged square stays out.
  paintMistakeSquares(data) {
    const d = data || reportMistakeSquares([]);
    const el = this.el;
    if (el.squareSamples) el.squareSamples.textContent = d.label;
    if (el.squareSummary) {
      el.squareSummary.textContent = d.top
        ? `${d.top.square} · ${d.top.moves} move${d.top.moves === 1 ? '' : 's'}`
        : '–';
      el.squareSummary.title = d.detail;
    }
    const board = el.squareHeat;
    if (board) {
      const key = `${d.moves}|${d.max}|${d.rows.map((row) => `${row.square}:${row.moves}:${row.loss}`).join(';')}`;
      if (this.squareHeatKey !== key) {
        this.squareHeatKey = key;
        const nodes = [];
        const bySquare = new Map(d.rows.map((row) => [row.square, row]));
        for (let rank = 8; rank >= 1; rank -= 1) {
          for (const file of 'abcdefgh') {
            const square = `${file}${rank}`;
            const row = bySquare.get(square);
            const cell = document.createElement('span');
            const light = (file.charCodeAt(0) - 97 + rank) % 2 === 0;
            cell.className = `heat-cell ${light ? 'light' : 'dark'}`;
            if (row) {
              const level = row.moves === d.max ? 3 : row.moves >= d.max * 0.6 ? 2 : 1;
              cell.classList.add(`h${level}`);
              cell.textContent = String(row.moves);
              cell.title = `${square}: ${row.moves} move${row.moves === 1 ? '' : 's'}, -${row.loss} cp.`;
              cell.setAttribute('aria-label', cell.title);
            }
            nodes.push(cell);
          }
        }
        board.replaceChildren(...nodes);
        board.setAttribute('aria-label', d.top
          ? `Mistake heatmap: most flagged moves land on ${d.top.square}, ${d.top.moves} move${d.top.moves === 1 ? '' : 's'}.`
          : 'No flagged moves with a square yet');
      }
    }
    const list = el.squareRows;
    if (list) {
      const key = d.rows.slice(0, 4).map((row) => `${row.square}:${row.moves}:${row.loss}`).join(';');
      if (this.squareRowsKey !== key) {
        this.squareRowsKey = key;
        const nodes = [];
        for (const row of d.rows.slice(0, 4)) {
          const line = document.createElement('div');
          line.className = 'heat-row';
          const name = document.createElement('span');
          name.textContent = row.square;
          const count = document.createElement('b');
          count.textContent = `${row.moves} move${row.moves === 1 ? '' : 's'}`;
          const cost = document.createElement('i');
          cost.textContent = `-${row.loss} cp`;
          line.append(name, count, cost);
          nodes.push(line);
        }
        if (!nodes.length) {
          const empty = document.createElement('div');
          empty.className = 'empty';
          empty.textContent = 'no flagged moves yet';
          nodes.push(empty);
        }
        list.replaceChildren(...nodes);
      }
    }
  }

  // Move number: the flagged moves split by the move they were played on.
  // Each row is one band with its errors, cost and share of all flagged moves.
  paintMoveBands(data) {
    const d = data || reportMoveBands([]);
    const el = this.el;
    if (el.bandSamples) el.bandSamples.textContent = d.label;
    if (el.bandSummary) {
      el.bandSummary.textContent = d.worst ? `moves ${d.worst.band}` : '–';
      el.bandSummary.title = d.detail;
    }
    const list = el.bandRows;
    if (!list) return;
    const key = d.rows.map((row) => `${row.band}:${row.moves}:${row.loss}:${row.share}`).join(';');
    if (this.bandRowsKey === key) return;
    this.bandRowsKey = key;
    const nodes = [];
    for (const row of d.rows) {
      const line = document.createElement('div');
      line.className = 'heat-row';
      const name = document.createElement('span');
      name.textContent = `Moves ${row.band}`;
      const count = document.createElement('b');
      count.textContent = `${row.moves} err · -${row.loss} cp`;
      const share = document.createElement('i');
      share.textContent = `${row.share}%`;
      line.append(name, count, share);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no flagged moves yet';
      nodes.push(empty);
    }
    list.replaceChildren(...nodes);
    list.setAttribute('aria-label', d.worst
      ? `Errors by move number: most loss in moves ${d.worst.band}, ${d.worst.moves} error${d.worst.moves === 1 ? '' : 's'}.`
      : 'No flagged moves yet');
  }

  // First mistake: when the first flagged error of each reviewed game lands,
  // the first blunder and the score when the game slips early or late.
  paintFirstMistake(data) {
    const d = data || reportFirstMistake([]);
    const el = this.el;
    if (el.firstSamples) el.firstSamples.textContent = d.games ? `${d.games} reviewed` : 'from your reviews';
    if (el.firstSummary) {
      el.firstSummary.textContent = d.games ? d.label : '–';
      el.firstSummary.title = d.detail;
    }
    if (el.firstAvg) {
      el.firstAvg.textContent = d.games ? `move ${d.avgMove}` : '–';
      el.firstAvg.title = d.games
        ? `Average move number of the first flagged error over ${d.games} reviewed game${d.games === 1 ? '' : 's'}.`
        : 'No flagged move with a move number yet.';
    }
    if (el.firstBlunder) {
      el.firstBlunder.textContent = d.blunderGames ? `move ${d.avgBlunder}` : '–';
      el.firstBlunder.title = d.blunderGames
        ? `Average move number of the first blunder over ${d.blunderGames} reviewed game${d.blunderGames === 1 ? '' : 's'}.`
        : 'No blunder in your reviewed games yet.';
    }
    if (el.firstEarly) {
      el.firstEarly.textContent = d.early.games ? `${d.early.games} game${d.early.games === 1 ? '' : 's'} · ${d.early.score}%` : '–';
      el.firstEarly.title = d.early.games
        ? `First error on move 10 or sooner: ${d.early.games} game${d.early.games === 1 ? '' : 's'}, ${d.early.score}% score.`
        : 'No game slipped on move 10 or sooner yet.';
    }
    if (el.firstLate) {
      el.firstLate.textContent = d.late.games ? `${d.late.games} game${d.late.games === 1 ? '' : 's'} · ${d.late.score}%` : '–';
      el.firstLate.title = d.late.games
        ? `First error after move 10: ${d.late.games} game${d.late.games === 1 ? '' : 's'}, ${d.late.score}% score.`
        : 'No game kept the first error past move 10 yet.';
    }
    if (el.firstLatest) {
      el.firstLatest.textContent = d.latest ? `move ${d.latest.move} · ${d.latest.san || '–'}` : '–';
      el.firstLatest.title = d.latest
        ? `Latest first error: move ${d.latest.move} (${d.latest.san || 'move'}, ${d.latest.label}, -${d.latest.loss} cp) in ${d.latest.opening}, ${d.latest.result}.`
        : 'No flagged move with a move number yet.';
    }
  }

  // Tricky moves: our good moves that the opponent answered with a blunder.
  // The card counts them across the reviewed games and names the best trap.
  paintTricky(data) {
    const d = data || reportTricky([]);
    const el = this.el;
    if (el.trickySamples) el.trickySamples.textContent = d.games ? `${d.games} reviewed` : 'from your reviews';
    if (el.trickySummary) {
      el.trickySummary.textContent = d.moves ? d.label : '–';
      el.trickySummary.title = d.detail;
    }
    if (el.trickyMoves) {
      el.trickyMoves.textContent = d.moves ? String(d.moves) : '–';
      el.trickyMoves.title = d.detail;
    }
    if (el.trickyGames) {
      el.trickyGames.textContent = d.moves ? `${d.withTrap} of ${d.games}` : '–';
      el.trickyGames.title = d.detail;
    }
    if (el.trickyBest) {
      el.trickyBest.textContent = d.best
        ? `${moveNumberLabel(d.best.ply, d.best.side)} ${d.best.san || '–'} · -${d.best.oppLoss} cp`
        : '–';
      el.trickyBest.title = d.best
        ? `Best trap: ${moveNumberLabel(d.best.ply, d.best.side)} ${d.best.san || 'move'} in ${d.best.opening}, the opponent lost ${d.best.oppLoss} centipawns.`
        : 'No tricky move yet.';
    }
  }

  // Opening tree: walk the stored opening lines one move at a time. Each row
  // is a branch with its games and score; back and start move the walk.
  paintOpeningTree(data) {
    const d = data || reportOpeningTree([], []);
    const el = this.el;
    this.treePath = d.path.slice();
    if (el.treeSamples) el.treeSamples.textContent = d.label;
    if (el.treeLine) {
      el.treeLine.textContent = d.line || 'start of the tree';
      el.treeLine.title = d.detail;
    }
    if (el.treeSummary) {
      el.treeSummary.textContent = d.node.games
        ? `${d.node.games} game${d.node.games === 1 ? '' : 's'} · ${d.node.wins}W ${d.node.draws}D ${d.node.losses}L · ${d.node.score}% score`
        : '–';
      el.treeSummary.title = d.detail;
    }
    if (el.treeBack) el.treeBack.disabled = !d.path.length;
    if (el.treeStart) el.treeStart.disabled = !d.path.length;
    const box = el.treeMoves;
    if (!box) return;
    const key = `${d.path.join(' ')}|${d.games}|${d.children.map((c) => `${c.san}:${c.games}:${c.score}`).join(';')}`;
    if (this.treeKey === key) return;
    this.treeKey = key;
    const nodes = [];
    for (const child of d.children) {
      const line = document.createElement('button');
      line.type = 'button';
      line.className = 'tree-move';
      line.dataset.san = child.san;
      line.setAttribute('aria-label', `Walk ${child.san}: ${child.games} game${child.games === 1 ? '' : 's'}, ${child.score}% score`);
      line.title = `${child.san}: ${child.games} game${child.games === 1 ? '' : 's'}, ${child.wins}W ${child.draws}D ${child.losses}L, ${child.score}% score. Click to walk this branch.`;
      const san = document.createElement('span');
      san.textContent = child.san;
      const score = document.createElement('b');
      score.textContent = `${child.score}%`;
      score.className = child.games >= 2 && child.score >= 60 ? 'good' : child.games >= 2 && child.score <= 40 ? 'bad' : '';
      const sample = document.createElement('i');
      sample.textContent = `${child.games} game${child.games === 1 ? '' : 's'}`;
      line.append(san, score, sample);
      line.addEventListener('click', () => {
        this.treePath = d.path.concat([child.san]);
        this.render(this.lastView);
        const next = this.el.treeMoves.querySelector('.tree-move') || this.el.treeBack;
        if (next) next.focus();
      });
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = d.games ? 'end of line' : 'no opening lines yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', d.children.length
      ? `Next moves in your opening tree: ${d.children.slice(0, 4).map((c) => `${c.san} ${c.games} games ${c.score}%`).join(', ')}`
      : d.games ? 'End of the stored opening line' : 'No opening lines yet');
  }

  // Book exit: where the stored opening lines leave the offline book. The rows
  // compare deep games with early exits, and the list names the openings that
  // leave the book most.
  paintBookExit(data) {
    const d = data || reportBookExit([]);
    const el = this.el;
    if (el.exitSamples) el.exitSamples.textContent = d.games ? `${d.games} game${d.games === 1 ? '' : 's'}` : 'no lines yet';
    if (el.exitSummary) {
      el.exitSummary.textContent = d.games ? `avg ${d.avgInBook} plies in book` : '–';
      el.exitSummary.title = d.detail;
    }
    const scoreText = (row) => (row.games
      ? `${row.games} game${row.games === 1 ? '' : 's'}${row.score === null ? '' : ` · ${row.score}%`}`
      : '0 games');
    if (el.exitDeep) {
      el.exitDeep.textContent = d.games ? scoreText(d.deep) : '–';
      el.exitDeep.title = d.detail;
    }
    if (el.exitEarly) {
      el.exitEarly.textContent = d.games ? scoreText(d.early) : '–';
      el.exitEarly.title = d.detail;
    }
    if (el.exitAvg) {
      el.exitAvg.textContent = d.avgExit === null ? '–' : `ply ${d.avgExit}`;
      el.exitAvg.title = d.leftGames
        ? `Average ply where the line left the book across ${d.leftGames} game${d.leftGames === 1 ? '' : 's'}.`
        : 'No game left the book yet.';
    }
    if (el.exitLast) {
      const side = d.last && d.last.ply % 2 === 1 ? 'w' : 'b';
      el.exitLast.textContent = d.last ? `${d.last.opening} · ${moveNumberLabel(d.last.ply, side)} ${d.last.san || '–'}` : '–';
      el.exitLast.title = d.last
        ? `Last exit: left the book at ply ${d.last.ply} with ${d.last.san || 'a move'}.${d.last.book.length ? ` Book moves: ${d.last.book.join(', ')}.` : ' No book move here.'}`
        : 'No game left the book yet.';
    }
    const list = el.exitRows;
    if (!list) return;
    const key = d.rows.map((row) => `${row.opening}:${row.left}:${row.avgExit}:${row.score}`).join(';');
    if (this.exitRowsKey === key) return;
    this.exitRowsKey = key;
    const nodes = [];
    for (const row of d.rows) {
      const line = document.createElement('div');
      line.className = 'heat-row exit-row';
      const name = document.createElement('span');
      name.textContent = row.opening;
      const count = document.createElement('b');
      count.textContent = `${row.left} left · ply ${row.avgExit}`;
      const score = document.createElement('i');
      score.textContent = `${row.score}%`;
      line.append(name, count, score);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no book exits yet';
      nodes.push(empty);
    }
    list.replaceChildren(...nodes);
    list.setAttribute('aria-label', d.rows.length
      ? `Book exits by opening: ${d.rows.map((row) => `${row.opening} left ${row.left} time${row.left === 1 ? '' : 's'} at ply ${row.avgExit}`).join('; ')}.`
      : 'No book exits yet');
  }

  // Errors by the piece that moved, added up across the reviewed games in the
  // filter. A piece with no graded move reads as no moves, never as a clean one.
  paintPieces(data) {
    const d = data || reportPieces([]);
    if (this.el.pieceSamples) {
      this.el.pieceSamples.textContent = d.games ? `${d.games} reviewed` : 'loss by piece moved';
    }
    if (this.el.pieceSummary) {
      this.el.pieceSummary.textContent = d.games ? d.label : '–';
      this.el.pieceSummary.title = d.detail;
    }
    const cells = [
      [this.el.piecePawn, d.rows[0]],
      [this.el.pieceKnight, d.rows[1]],
      [this.el.pieceBishop, d.rows[2]],
      [this.el.pieceRook, d.rows[3]],
      [this.el.pieceQueen, d.rows[4]],
      [this.el.pieceKing, d.rows[5]]
    ];
    for (const [el, row] of cells) {
      if (!el || !row) continue;
      const graded = d.games > 0 && row.moves > 0;
      el.textContent = graded
        ? `${row.lost} cp · ${row.errors} err · ${row.share ?? 0}%`
        : (d.games ? 'no moves' : '–');
      el.title = graded
        ? `${row.label}: ${row.lost} centipawns lost over ${row.moves} graded move${row.moves === 1 ? '' : 's'}, ${row.errors} error${row.errors === 1 ? '' : 's'}, ${row.share ?? 0}% of the total loss.`
        : `No graded ${row.label.replace(/ moves$/, '')} move in the reviewed games.`;
    }
  }

  // Loose pieces on the current board: what the opponent can take from us and
  // what we can take from them, plus our pinned pieces. No readable board reads
  // as no board, never as a clean position.
  paintThreats(data) {
    const has = Boolean(data && (Array.isArray(data.you) || Array.isArray(data.them)));
    const you = has && Array.isArray(data.you) ? data.you : [];
    const them = has && Array.isArray(data.them) ? data.them : [];
    const pins = has && Array.isArray(data.pins) ? data.pins : [];
    if (this.el.threatCard) this.el.threatCard.dataset.state = has ? (you.length ? 'watch' : 'ok') : 'none';
    if (this.el.threatState) {
      this.el.threatState.textContent = has
        ? (you.length ? `${you.length} hanging` : 'none hanging')
        : 'no board';
    }
    const detail = (rows) => rows
      .map((row) => `${row.name} ${row.square} (${row.loss} for a ${row.attacker}, ${row.defended ? 'defended' : 'undefended'}${row.pinned ? `, pinned to the ${row.pinned}` : ''})`)
      .join('; ');
    if (this.el.threatMine) {
      this.el.threatMine.textContent = has ? threatSummary(you) : '–';
      this.el.threatMine.className = has ? (you.length ? 'warn' : 'good') : '';
      this.el.threatMine.title = !has
        ? 'Open a game to read the threats.'
        : you.length
          ? `Attacked and not held: ${detail(you)}.`
          : 'No loose piece on your side of the board.';
    }
    if (this.el.threatTheirs) {
      this.el.threatTheirs.textContent = has ? threatSummary(them) : '–';
      this.el.threatTheirs.className = has && them.length ? 'good' : '';
      this.el.threatTheirs.title = !has
        ? 'Open a game to read the threats.'
        : them.length
          ? `Loose on their side: ${detail(them)}.`
          : 'No loose piece on their side of the board.';
    }
    if (this.el.threatPins) {
      this.el.threatPins.textContent = has ? threatPinSummary(pins) : '–';
      this.el.threatPins.className = has ? (pins.length ? 'warn' : 'good') : '';
      this.el.threatPins.title = !has
        ? 'Open a game to read the threats.'
        : pins.length
          ? `Pinned: ${pins.map((row) => `${row.name} ${row.square} to the ${row.target} (${row.by})`).join('; ')}.`
          : 'No pinned piece on your side of the board.';
    }
  }

  // The rival's public games: what they open with, where they score worst and
  // the record against this account. A missing name or a failed read is said in
  // words, never filled with a guess.
  paintScout(view) {
    const card = this.el.scoutCard;
    if (!card) return;
    const rival = view && view.rival ? String(view.rival) : '';
    const data = view && view.data ? view.data : null;
    const pending = Boolean(view && view.pending);
    const error = view && view.error ? String(view.error) : '';
    card.dataset.state = !rival ? 'none' : data ? 'ready' : error ? 'error' : 'loading';
    if (this.el.scoutState) {
      this.el.scoutState.textContent = !rival
        ? 'no rival'
        : data
          ? `${data.games} public games`
          : pending
            ? 'reading…'
            : error
              ? 'no public games'
              : 'waiting';
    }
    if (this.el.scoutRival) this.el.scoutRival.textContent = rival || '–';
    const blank = (el, text, title) => {
      if (!el) return;
      el.textContent = text;
      el.className = '';
      el.title = title;
    };
    if (!data) {
      const why = !rival
        ? 'Open a game to read the rival.'
        : pending
          ? 'Reading the rival public games from the Chess.com public API.'
          : error
            ? `No public games read for this rival (${error}).`
            : 'Waiting for the rival public games.';
      blank(this.el.scoutRecord, '–', why);
      blank(this.el.scoutWhite, '–', why);
      blank(this.el.scoutBlack, '–', why);
      blank(this.el.scoutWeak, '–', why);
      blank(this.el.scoutH2h, '–', why);
      return;
    }
    const pct = (value) => (Number.isFinite(Number(value)) ? `${Math.round(Number(value))}%` : '–');
    const line = (row) => (row ? `${row.san} ${pct(row.share)} · ${pct(row.score)}` : '–');
    const record = `${data.games} · ${data.wins}W ${data.draws}D ${data.losses}L · ${pct(data.score)}`;
    const white = data.white && data.white.top ? line(data.white.top) : '–';
    const answer = data.black && Array.isArray(data.black.answers) && data.black.answers[0]
      ? data.black.answers[0]
      : null;
    const black = answer && answer.moves && answer.moves[0]
      ? `vs ${answer.to}: ${line(answer.moves[0])}`
      : data.black && data.black.top
        ? line(data.black.top)
        : '–';
    const weak = data.weak ? `${data.weak.label} · ${pct(data.weak.score)} · ${data.weak.games}g` : 'none yet';
    const h2h = data.h2h
      ? `${data.h2h.wins}W ${data.h2h.draws}D ${data.h2h.losses}L · ${pct(data.h2h.score)}`
      : 'first meeting';
    const full = typeof scoutText === 'function' ? scoutText(data) : '';
    const set = (el, text, title, tone) => {
      if (!el) return;
      el.textContent = text;
      el.className = tone || '';
      el.title = title;
    };
    set(this.el.scoutRecord, record, `${data.games} public games: ${data.wins} wins, ${data.draws} draws, ${data.losses} losses. ${full}`, data.score >= 50 ? 'good' : 'warn');
    set(this.el.scoutWhite, white, data.white && data.white.top
      ? `As white: ${data.white.top.san} in ${pct(data.white.top.share)} of games, ${pct(data.white.top.score)} score over ${data.white.top.games} games.`
      : 'No white game read for this rival.', '');
    set(this.el.scoutBlack, black, answer && answer.moves && answer.moves[0]
      ? `As black against ${answer.to}: ${answer.moves[0].san} in ${pct(answer.moves[0].share)} of games, ${pct(answer.moves[0].score)} score over ${answer.moves[0].games} games.`
      : data.black && data.black.top
        ? `As black: ${data.black.top.san} in ${pct(data.black.top.share)} of games, ${pct(data.black.top.score)} score.`
        : 'No black game read for this rival.', '');
    set(this.el.scoutWeak, weak, data.weak
      ? `Lowest score with two or more games: ${data.weak.label}, ${pct(data.weak.score)} over ${data.weak.games} games.`
      : 'No line with two or more games scores under 50% yet.', data.weak ? 'good' : '');
    set(this.el.scoutH2h, h2h, data.h2h
      ? `Games against this account: ${data.h2h.wins} wins, ${data.h2h.draws} draws, ${data.h2h.losses} losses.`
      : 'No game against this account in the public archive.', '');
  }

  // Accuracy across the reviewed games in the filter. The trend compares the
  // last five reviewed games with the five before them; a short archive shows
  // the mean and a dash instead of an invented direction.
  paintAccuracyCard(data) {
    const d = data || reportAccuracy([]);
    if (this.el.statAccSamples) {
      this.el.statAccSamples.textContent = d.games ? `${d.games} reviewed` : 'reviewed games';
    }
    if (this.el.statAccSummary) {
      this.el.statAccSummary.textContent = d.mean === null ? '–' : d.label;
      this.el.statAccSummary.title = d.detail;
    }
    if (this.el.statAccMean) {
      this.el.statAccMean.textContent = d.mean === null ? '–' : `${d.mean}%`;
      this.el.statAccMean.className = d.mean === null ? '' : (d.mean >= 80 ? 'good' : d.mean < 60 ? 'warn' : '');
      this.el.statAccMean.title = 'Mean of the per-game accuracy over the reviewed games in this filter.';
    }
    if (this.el.statAccRecent) {
      this.el.statAccRecent.textContent = d.recent === null
        ? '–'
        : d.trend === null ? `${d.recent}%` : `${d.recent}% (${d.trend > 0 ? '+' : ''}${d.trend})`;
      this.el.statAccRecent.className = d.trend === null ? '' : (d.trend > 0 ? 'good' : d.trend < 0 ? 'bad' : '');
      this.el.statAccRecent.title = d.trend === null
        ? `Mean accuracy of the last ${ACCURACY_WINDOW} reviewed games.`
        : `Last ${ACCURACY_WINDOW} averaged ${d.recent}%, the ${ACCURACY_WINDOW} before ${d.prior}% (${d.trend > 0 ? '+' : ''}${d.trend}).`;
    }
    if (this.el.statAccBest) {
      this.el.statAccBest.textContent = d.best ? `${d.best.accuracy}% · ${d.best.result}` : '–';
      this.el.statAccBest.title = d.best
        ? `Most accurate reviewed game: ${d.best.accuracy}%, ${d.best.result}.` : 'No reviewed game yet.';
    }
    if (this.el.statAccWorst) {
      this.el.statAccWorst.textContent = d.worst ? `${d.worst.accuracy}% · ${d.worst.result}` : '–';
      this.el.statAccWorst.title = d.worst
        ? `Least accurate reviewed game: ${d.worst.accuracy}%, ${d.worst.result}.` : 'No reviewed game yet.';
    }
  }

  // Accuracy edge: your accuracy against the rival's accuracy in the same
  // reviewed games. Both numbers come from the review; a game missing either
  // one stays out instead of reading as a zero.
  paintAccuracyEdge(data) {
    const d = data || reportAccuracyEdge([]);
    const el = this.el;
    const signed = (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
    if (el.edgeSamples) el.edgeSamples.textContent = d.games ? `${d.games} reviewed` : 'reviewed games';
    if (el.edgeSummary) {
      el.edgeSummary.textContent = d.edge === null ? '–' : d.label;
      el.edgeSummary.className = d.edge === null ? '' : (d.edge < 0 ? 'bad' : d.edge === 0 ? 'even' : '');
      el.edgeSummary.title = d.detail;
    }
    if (el.edgeMine) {
      el.edgeMine.textContent = d.meanMine === null ? '–' : `${d.meanMine}%`;
      el.edgeMine.title = 'Mean of your accuracy over the reviewed games with both accuracies.';
    }
    if (el.edgeRival) {
      el.edgeRival.textContent = d.meanRival === null ? '–' : `${d.meanRival}%`;
      el.edgeRival.title = 'Mean of the rival accuracy over the reviewed games with both accuracies.';
    }
    if (el.edgeWon) {
      el.edgeWon.textContent = d.games ? `${d.outplayed} of ${d.games}` : '–';
      el.edgeWon.title = d.games
        ? `Your accuracy beat the rival in ${d.outplayed} of ${d.games} reviewed games; the rival beat you in ${d.behind} and ${d.tied} were even.`
        : 'No reviewed game has both accuracies yet.';
    }
    if (el.edgeBest) {
      el.edgeBest.textContent = d.best ? `${signed(d.best.gap)} · ${d.best.result}` : '–';
      el.edgeBest.title = d.best
        ? `Best accuracy edge: ${signed(d.best.gap)} (${d.best.mine}% vs ${d.best.rival}%) in ${d.best.opening}, ${d.best.result}.`
        : 'No reviewed game has both accuracies yet.';
    }
    if (el.edgeWorst) {
      el.edgeWorst.textContent = d.worst ? `${signed(d.worst.gap)} · ${d.worst.result}` : '–';
      el.edgeWorst.title = d.worst
        ? `Worst accuracy edge: ${signed(d.worst.gap)} (${d.worst.mine}% vs ${d.worst.rival}%) in ${d.worst.opening}, ${d.worst.result}.`
        : 'No reviewed game has both accuracies yet.';
    }
  }

  // Accuracy by result: wins, draws and losses each get their mean accuracy.
  // A game without a reviewed accuracy stays out; the gap compares wins with
  // losses and needs a sample in both.
  paintAccuracyByResult(data) {
    const d = data || reportAccuracyByResult([]);
    const el = this.el;
    const signed = (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
    if (el.resultSamples) el.resultSamples.textContent = d.games ? `${d.games} reviewed` : 'reviewed games';
    if (el.resultSummary) {
      el.resultSummary.textContent = d.games ? d.label : '–';
      el.resultSummary.className = d.gap === null ? '' : d.gap < 0 ? 'bad' : d.gap === 0 ? 'even' : '';
      el.resultSummary.title = d.detail;
    }
    const cells = [
      [el.resultWins, d.win],
      [el.resultDraws, d.draw],
      [el.resultLosses, d.loss]
    ];
    for (const [node, row] of cells) {
      if (!node) continue;
      node.textContent = row.games ? `${row.accuracy}% · ${row.games} game${row.games === 1 ? '' : 's'}` : '–';
      node.title = row.games
        ? `Mean accuracy in ${row.label}: ${row.accuracy}% over ${row.games} game${row.games === 1 ? '' : 's'}.`
        : `No reviewed ${row.label} yet.`;
    }
    if (el.resultGap) {
      el.resultGap.textContent = d.gap === null ? '–' : signed(d.gap);
      el.resultGap.className = d.gap === null ? '' : d.gap < 0 ? 'bad' : d.gap === 0 ? 'even' : 'good';
      el.resultGap.title = d.gap === null
        ? 'A win and a loss with a reviewed accuracy are needed to compare them.'
        : d.gap === 0
          ? 'Accuracy is the same in wins and losses.'
          : `Accuracy in wins is ${Math.abs(d.gap)} points ${d.gap > 0 ? 'higher' : 'lower'} than in losses.`;
    }
    if (el.resultBest) {
      el.resultBest.textContent = d.best ? `${d.best.label} · ${d.best.accuracy}%` : '–';
      el.resultBest.title = d.best
        ? `Most accurate result: ${d.best.label} at ${d.best.accuracy}% over ${d.best.games} game${d.best.games === 1 ? '' : 's'}.`
        : 'No reviewed game with an accuracy yet.';
    }
  }

  // Composure: accuracy against stronger, even and weaker rivals. The bands
  // match the Rivals card; a game without both ratings or an accuracy stays out.
  paintComposure(data) {
    const d = data || reportComposure([]);
    const el = this.el;
    const signed = (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
    if (el.compSamples) el.compSamples.textContent = d.games ? `${d.games} rated` : 'rated reviews';
    if (el.compSummary) {
      el.compSummary.textContent = d.games ? d.label : '–';
      el.compSummary.className = d.gap === null ? '' : d.gap < 0 ? 'bad' : d.gap === 0 ? 'even' : '';
      el.compSummary.title = d.detail;
    }
    const cells = [
      [el.compStronger, d.stronger, 'Stronger rivals (100 or more above your rating)'],
      [el.compEven, d.even, 'Even rivals (within 99 points of your rating)'],
      [el.compWeaker, d.weaker, 'Weaker rivals (100 or more below your rating)']
    ];
    for (const [node, row, title] of cells) {
      if (!node) continue;
      node.textContent = row.games ? `${row.accuracy}% · ${row.games} game${row.games === 1 ? '' : 's'}` : '–';
      node.title = row.games
        ? `${title}: ${row.accuracy}% mean accuracy over ${row.games} game${row.games === 1 ? '' : 's'}.`
        : `${title}: no reviewed game yet.`;
    }
    if (el.compGap) {
      el.compGap.textContent = d.gap === null ? '–' : signed(d.gap);
      el.compGap.className = d.gap === null ? '' : d.gap < 0 ? 'bad' : d.gap === 0 ? 'even' : 'good';
      el.compGap.title = d.gap === null
        ? 'A reviewed game against a stronger rival and another rated rival are needed to compare.'
        : d.gap === 0
          ? 'Accuracy is the same against stronger rivals as against the rest.'
          : `Accuracy against stronger rivals is ${Math.abs(d.gap)} points ${d.gap > 0 ? 'higher' : 'lower'} than against the rest.`;
    }
    if (el.compBest) {
      el.compBest.textContent = d.best ? `${d.best.label} · ${d.best.accuracy}%` : '–';
      el.compBest.title = d.best
        ? `Best band: ${d.best.label} rivals at ${d.best.accuracy}% over ${d.best.games} game${d.best.games === 1 ? '' : 's'}.`
        : 'No rated reviewed game yet.';
    }
  }

  // Move quality: the clean, good, inaccuracy, mistake and blunder counts of
  // every reviewed game in the filter, with each band's share of graded moves.
  paintMoveQuality(data) {
    const d = data || reportMoveQuality([]);
    const el = this.el;
    if (el.qualitySamples) el.qualitySamples.textContent = d.moves ? `${d.moves} moves` : 'graded moves';
    if (el.qualitySummary) {
      el.qualitySummary.textContent = d.moves ? d.label : '–';
      el.qualitySummary.title = d.detail;
    }
    const cells = [
      [el.qualityClean, d.rows[0]],
      [el.qualityGood, d.rows[1]],
      [el.qualityInaccuracy, d.rows[2]],
      [el.qualityMistake, d.rows[3]],
      [el.qualityBlunder, d.rows[4]]
    ];
    for (const [node, row] of cells) {
      if (!node) continue;
      node.textContent = d.moves ? `${row.moves} · ${row.share}%` : '–';
      node.title = d.moves
        ? `${row.label}: ${row.moves} of ${d.moves} graded moves (${row.share}%).`
        : 'No graded moves in your reviewed games yet.';
    }
    if (el.qualityTop) {
      const plural = { inaccuracy: 'inaccuracies', mistake: 'mistakes', blunder: 'blunders' };
      el.qualityTop.textContent = d.top ? `${d.top.label.toLowerCase()} · ${d.top.moves}` : '–';
      el.qualityTop.title = d.top
        ? `Most common error: ${d.top.moves} ${d.top.moves === 1 ? d.top.label.toLowerCase() : plural[d.top.key]} (${d.top.share}% of graded moves).`
        : 'No flagged error in your reviewed games yet.';
    }
  }

  // Worst moves: the costliest move of your own side in each reviewed game.
  // The list ranks the costliest worst moves across the filter; a row with a
  // known opening filters Stats by it, like the Worst games rows.
  paintWorstMoves(data, opening) {
    const d = data || reportWorstMoves([]);
    const el = this.el;
    const moveText = (row) => (row
      ? `${row.ply > 0 ? `${moveNumberLabel(row.ply, row.side)} ` : ''}${row.san || '–'}`
      : '–');
    const lossText = (loss) => (loss > 0 ? `-${loss} cp` : '0 cp');
    if (el.worstMoveSamples) el.worstMoveSamples.textContent = d.games ? `${d.games} reviewed` : 'from your reviews';
    if (el.worstMoveSummary) {
      el.worstMoveSummary.textContent = d.games ? d.label : '–';
      el.worstMoveSummary.title = d.detail;
    }
    if (el.worstMoveTop) {
      el.worstMoveTop.textContent = d.top ? `${moveText(d.top)} · ${lossText(d.top.loss)}` : '–';
      el.worstMoveTop.title = d.top
        ? `Costliest worst move: ${moveText(d.top)} lost ${d.top.loss} centipawns (${d.top.label}) in ${d.top.opening}, ${d.top.result}.`
        : 'No reviewed move of your side yet.';
    }
    if (el.worstMoveAvg) {
      el.worstMoveAvg.textContent = d.avgLoss === null ? '–' : lossText(d.avgLoss);
      el.worstMoveAvg.title = d.avgLoss === null
        ? 'No reviewed move of your side yet.'
        : `Mean loss of the worst move of your side over ${d.games} reviewed game${d.games === 1 ? '' : 's'}: ${d.avgLoss} centipawns.`;
    }
    if (el.worstMoveOver) {
      el.worstMoveOver.textContent = d.games ? `${d.over100} of ${d.games}` : '–';
      el.worstMoveOver.title = d.games
        ? `${d.over100} of ${d.games} reviewed games had a worst move over 100 centipawns (a blunder).`
        : 'No reviewed game yet.';
    }
    if (el.worstMoveClean) {
      el.worstMoveClean.textContent = d.games ? `${d.cleanWorst} of ${d.games}` : '–';
      el.worstMoveClean.title = d.games
        ? `${d.cleanWorst} of ${d.games} reviewed games had a worst move of 25 centipawns or less (clean or good).`
        : 'No reviewed game yet.';
    }
    if (el.worstMoveLast) {
      el.worstMoveLast.textContent = d.last ? `${moveText(d.last)} · ${lossText(d.last.loss)}` : '–';
      el.worstMoveLast.title = d.last
        ? `Worst move of your side in the newest reviewed game: ${moveText(d.last)} lost ${d.last.loss} centipawns in ${d.last.opening}, ${d.last.result}.`
        : 'No reviewed move of your side yet.';
    }
    const box = el.worstMoveList;
    if (!box) return;
    const rows = Array.isArray(d.rows) ? d.rows : [];
    const key = `${opening || 'all'}|${JSON.stringify(rows)}`;
    if (this.worstMoveKey === key) return;
    this.worstMoveKey = key;
    const nodes = [];
    for (const row of rows) {
      const line = document.createElement('button');
      line.type = 'button';
      line.className = 'worst-row';
      line.dataset.opening = row.opening;
      line.dataset.label = row.label;
      const known = row.opening && row.opening !== 'unknown';
      if (!known) line.dataset.unknown = 'true';
      if (known && opening === row.opening) line.setAttribute('aria-current', 'true');
      const move = moveText(row);
      line.title = `${move} ${row.label}, ${row.loss} centipawns lost in ${row.opening}, ${row.result}${known ? ` · click to filter by ${row.opening}` : ''}`;
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const name = document.createElement('b');
      name.textContent = move;
      const detail = document.createElement('span');
      detail.textContent = `${row.opening} · ${row.result}`;
      head.append(name, detail);
      main.appendChild(head);
      const hint = document.createElement('i');
      hint.textContent = row.label;
      main.appendChild(hint);
      const meta = document.createElement('span');
      meta.className = 'wr-meta';
      meta.textContent = lossText(row.loss);
      line.append(main, meta);
      if (known) {
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
          this.render(this.lastView);
        });
      }
      line.setAttribute('aria-label', `${move}, ${row.label}, ${row.loss} centipawns lost, ${row.opening}, ${row.result}${known ? ', click to filter' : ''}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no reviewed moves yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', rows.length
      ? `Costliest worst moves: ${rows.slice(0, 3).map((row) => `${moveText(row)} ${row.loss} centipawns`).join(', ')}`
      : 'No reviewed moves yet');
  }

  // Eval swings: the biggest single drop on your own moves in each reviewed
  // game, read from the stored eval curve, and the lowest point the curve
  // reached for your side.
  paintSwings(data) {
    const d = data || reportSwings([]);
    const el = this.el;
    const moveText = (row) => (row
      ? `${row.ply > 0 ? `${moveNumberLabel(row.ply, row.side)} ` : ''}${row.san || '–'}`
      : '–');
    if (el.swingSamples) el.swingSamples.textContent = d.games ? `${d.games} curve${d.games === 1 ? '' : 's'}` : 'eval curves';
    if (el.swingSummary) {
      el.swingSummary.textContent = d.games ? d.label : '–';
      el.swingSummary.title = d.detail;
    }
    if (el.swingTop) {
      el.swingTop.textContent = d.top ? `${moveText(d.top)} · ${d.top.loss} cp` : '–';
      el.swingTop.title = d.top
        ? `Biggest own-move swing: ${moveText(d.top)} lost ${d.top.loss} centipawns in ${d.top.opening}, ${d.top.result}.`
        : 'No reviewed game with an eval curve yet.';
    }
    if (el.swingAvg) {
      el.swingAvg.textContent = d.avgSwing === null ? '–' : `${d.avgSwing} cp`;
      el.swingAvg.title = d.avgSwing === null
        ? 'No reviewed game with an eval curve yet.'
        : `Mean of the biggest own-move swing per reviewed game: ${d.avgSwing} centipawns.`;
    }
    if (el.swingOver) {
      el.swingOver.textContent = d.games ? `${d.over300} of ${d.games}` : '–';
      el.swingOver.title = d.games
        ? `${d.over300} of ${d.games} reviewed games had an own-move swing of 300 centipawns or more.`
        : 'No reviewed game with an eval curve yet.';
    }
    if (el.swingCalm) {
      el.swingCalm.textContent = d.games ? `${d.calm} of ${d.games}` : '–';
      el.swingCalm.title = d.games
        ? `${d.calm} of ${d.games} reviewed games stayed calm: biggest own-move swing under 100 centipawns.`
        : 'No reviewed game with an eval curve yet.';
    }
    if (el.swingDeep) {
      el.swingDeep.textContent = d.deepest ? `${leadText(d.deepest.cp)} · ${moveText(d.deepest)}` : '–';
      el.swingDeep.title = d.deepest
        ? `Deepest hole: ${leadText(d.deepest.cp)} after ${moveText(d.deepest)} in ${d.deepest.opening}, ${d.deepest.result}.`
        : 'No reviewed game with an eval curve yet.';
    }
  }

  // Stamina: mean accuracy by game length with the same bands as the Length
  // card. A game needs a move count and a real accuracy; the gap compares
  // long games with short ones.
  paintStamina(data) {
    const d = data || reportStamina([]);
    const el = this.el;
    const signed = (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
    if (el.staminaSamples) el.staminaSamples.textContent = d.games ? `${d.games} reviewed` : 'reviewed games';
    if (el.staminaSummary) {
      el.staminaSummary.textContent = d.games ? d.label : '–';
      el.staminaSummary.className = d.gap === null ? '' : d.gap < 0 ? 'bad' : d.gap === 0 ? 'even' : '';
      el.staminaSummary.title = d.detail;
    }
    const cells = [
      [el.staminaShort, d.short],
      [el.staminaMid, d.mid],
      [el.staminaLong, d.long]
    ];
    for (const [node, row] of cells) {
      if (!node) continue;
      node.textContent = row.games ? `${row.accuracy}% · ${row.games} game${row.games === 1 ? '' : 's'}` : '–';
      node.title = row.games
        ? `Mean accuracy in games of ${row.label} moves: ${row.accuracy}% over ${row.games} game${row.games === 1 ? '' : 's'}.`
        : `No reviewed game of ${row.label} moves yet.`;
    }
    if (el.staminaGap) {
      el.staminaGap.textContent = d.gap === null ? '–' : signed(d.gap);
      el.staminaGap.className = d.gap === null ? '' : d.gap < 0 ? 'bad' : d.gap === 0 ? 'even' : 'good';
      el.staminaGap.title = d.gap === null
        ? 'A short game and a long game with a reviewed accuracy are needed to compare them.'
        : d.gap === 0
          ? 'Accuracy is the same in long games as in short games.'
          : `Accuracy in long games (40+ moves) is ${Math.abs(d.gap)} points ${d.gap > 0 ? 'higher' : 'lower'} than in short games (under 20 moves).`;
    }
    if (el.staminaBest) {
      el.staminaBest.textContent = d.best ? `${d.best.label} · ${d.best.accuracy}%` : '–';
      el.staminaBest.title = d.best
        ? `Best length band: ${d.best.label} moves at ${d.best.accuracy}% over ${d.best.games} game${d.best.games === 1 ? '' : 's'}.`
        : 'No reviewed game with a move count and an accuracy yet.';
    }
  }

  // Time trouble across the reviewed games in the filter. Moves under 30 s
  // and under 15 s show their count, accuracy and errors; no timed moves reads
  // as an honest empty state instead of a perfect score.
  paintTimePressure(data) {
    const d = data || reportTimePressure([]);
    if (this.el.timePressureSamples) {
      this.el.timePressureSamples.textContent = d.games
        ? `${d.games} reviewed · ${d.timed} timed`
        : 'timed moves';
    }
    if (this.el.timePressureSummary) {
      this.el.timePressureSummary.textContent = d.games ? d.label : '–';
      this.el.timePressureSummary.title = d.detail;
    }
    const cells = [
      [this.el.timePressureLow, d.under30],
      [this.el.timePressureTight, d.under15]
    ];
    for (const [el, row] of cells) {
      if (!el) continue;
      const has = d.games > 0 && row.moves > 0;
      el.textContent = has
        ? `${row.moves} move${row.moves === 1 ? '' : 's'} · ${row.accuracy === null ? '–' : `${row.accuracy}%`} · ${row.errors} err`
        : (d.games ? 'no moves' : '–');
      el.className = has ? (row.errors > 0 ? 'warn' : 'good') : '';
      el.title = has
        ? `${row.lost} centipawns lost over ${row.moves} graded move${row.moves === 1 ? '' : 's'}, ${row.errors} error${row.errors === 1 ? '' : 's'}, ${row.blunders} blunder${row.blunders === 1 ? '' : 's'}.`
        : (d.games ? 'No graded move with the clock this low.' : 'Finish a game with graded moves and a clock to see time trouble.');
    }
  }

  // Worst reviewed games in the filter: error count, accuracy and the pattern
  // that hurt. A row with a known opening is a filter button, matching the
  // opening rows above.
  paintWorstGames(rows, opening) {
    const box = this.el.worstGames;
    if (!box) return;
    const list = Array.isArray(rows) ? rows : [];
    const key = `${opening || 'all'}|${JSON.stringify(list)}`;
    if (this.worstKey === key) return;
    this.worstKey = key;
    const nodes = [];
    for (const row of list) {
      const line = document.createElement('button');
      line.type = 'button';
      line.className = 'worst-row';
      line.dataset.opening = row.opening;
      const known = row.opening && row.opening !== 'unknown';
      if (!known) line.dataset.unknown = 'true';
      if (known && opening === row.opening) line.setAttribute('aria-current', 'true');
      line.title = known
        ? `Filter Stats by ${row.opening}`
        : 'No opening label stored for this game';
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const name = document.createElement('b');
      name.textContent = row.opening;
      const detail = document.createElement('span');
      detail.textContent = `${row.result} · ${row.accuracy === null ? '–' : `${row.accuracy}%`} · ${row.errors} err`;
      head.append(name, detail);
      main.appendChild(head);
      if (row.pattern) {
        const pattern = document.createElement('i');
        pattern.textContent = row.pattern;
        main.appendChild(pattern);
      }
      const meta = document.createElement('span');
      meta.className = 'wr-meta';
      meta.textContent = `${row.errors} err`;
      line.append(main, meta);
      if (known) {
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
          this.render(this.lastView);
        });
      }
      line.setAttribute('aria-label', `${row.opening}, ${row.result}, ${row.accuracy === null ? 'no accuracy' : `${row.accuracy}% accuracy`}, ${row.errors} errors${row.pattern ? `, ${row.pattern}` : ''}${known ? ', click to filter' : ''}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no reviewed games yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', list.length
      ? `Worst reviewed games by errors: ${list.slice(0, 3).map((row) => `${row.opening} ${row.errors} err`).join(', ')}`
      : 'No reviewed games yet');
  }

  // Your own marked mistakes across the reviewed games in the filter, newest
  // game first and the costliest move first. A row with a known opening is a
  // filter button, matching the Worst games card above.
  paintMistakeFeed(rows, opening) {
    const box = this.el.mistakeFeed;
    if (!box) return;
    const list = Array.isArray(rows) ? rows : [];
    const key = `${opening || 'all'}|${JSON.stringify(list)}`;
    if (this.mistakeKey === key) return;
    this.mistakeKey = key;
    const nodes = [];
    for (const row of list) {
      const line = document.createElement('button');
      line.type = 'button';
      line.className = 'worst-row mistake-row';
      line.dataset.opening = row.opening;
      line.dataset.label = row.label;
      const known = row.opening && row.opening !== 'unknown';
      if (!known) line.dataset.unknown = 'true';
      if (known && opening === row.opening) line.setAttribute('aria-current', 'true');
      const move = `${moveNumberLabel(row.ply, row.side)} ${row.san || '–'}`;
      line.title = `${move} ${row.label}, ${row.loss} centipawns lost${row.best ? `; best move ${row.best}` : ''}${row.why ? `; ${row.why}` : ''}${known ? ` · click to filter by ${row.opening}` : ''}`;
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const name = document.createElement('b');
      name.textContent = move;
      const detail = document.createElement('span');
      detail.textContent = row.opening;
      head.append(name, detail);
      main.appendChild(head);
      const hint = document.createElement('i');
      hint.textContent = `${row.label}${row.best ? ` · best ${row.best}` : ''}${row.why ? ` · ${row.why}` : ''}`;
      main.appendChild(hint);
      const meta = document.createElement('span');
      meta.className = 'wr-meta';
      meta.textContent = `-${row.loss} cp`;
      line.append(main, meta);
      if (known) {
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
          this.render(this.lastView);
        });
      }
      line.setAttribute('aria-label', `${move}, ${row.label}, ${row.loss} centipawns lost${row.best ? `, best move ${row.best}` : ''}${row.why ? `, ${row.why}` : ''}, ${row.opening}${known ? ', click to filter' : ''}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no marked mistakes yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', list.length
      ? `Your marked mistakes to review: ${list.slice(0, 3).map((row) => `${row.label} ${row.san}`).join(', ')}`
      : 'No marked mistakes yet');
  }

  // Mistake themes: the flagged moves of the filter grouped by their plain
  // reason. A row with a retry puzzle is a button that opens that puzzle in
  // the Retry card; a row without one is plain text.
  paintThemes(data) {
    const d = data || reportMistakeThemes([]);
    if (this.el.themeSamples) this.el.themeSamples.textContent = d.rows.length ? `${d.rows.length} theme${d.rows.length === 1 ? '' : 's'}` : 'from your reviews';
    if (this.el.themeSummary) {
      this.el.themeSummary.textContent = d.total ? d.label : '–';
      this.el.themeSummary.title = d.detail;
    }
    const box = this.el.themeList;
    if (!box) return;
    const rows = Array.isArray(d.rows) ? d.rows : [];
    const key = JSON.stringify(rows);
    if (this.themeKey === key) return;
    this.themeKey = key;
    const nodes = [];
    for (const row of rows) {
      const line = document.createElement(row.puzzleId ? 'button' : 'div');
      if (row.puzzleId) line.type = 'button';
      line.className = 'worst-row theme-item';
      line.dataset.theme = row.key;
      if (!row.puzzleId) line.dataset.static = 'true';
      line.title = `${row.label}: ${row.count} flagged move${row.count === 1 ? '' : 's'} over ${row.games} game${row.games === 1 ? '' : 's'}, ${row.loss} centipawns lost.${row.puzzleId ? ' Click to open the worst one in Retry.' : ''}`;
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const name = document.createElement('b');
      name.textContent = row.label;
      const detail = document.createElement('span');
      detail.textContent = `${row.games} game${row.games === 1 ? '' : 's'}`;
      head.append(name, detail);
      main.appendChild(head);
      const hint = document.createElement('i');
      hint.textContent = `${row.count} move${row.count === 1 ? '' : 's'}${row.puzzleId ? ' · click to retry the worst one' : ''}`;
      main.appendChild(hint);
      const meta = document.createElement('span');
      meta.className = 'wr-meta';
      meta.textContent = `-${row.loss} cp`;
      line.append(main, meta);
      if (row.puzzleId) {
        line.addEventListener('click', () => {
          this.retryId = row.puzzleId;
          this.retryShown = false;
          this.retrySolved = false;
          this.retrySelected = '';
          this.retryMisses = 0;
          this.retryKey = '';
          this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
          const card = this.el.retryBoard ? this.el.retryBoard.closest('.card') : null;
          const views = card ? card.closest('.views') : null;
          if (views && card) views.scrollTop += card.getBoundingClientRect().top - views.getBoundingClientRect().top - 6;
        });
      }
      line.setAttribute('aria-label', `${row.label}, ${row.count} flagged move${row.count === 1 ? '' : 's'} over ${row.games} game${row.games === 1 ? '' : 's'}, ${row.loss} centipawns lost${row.puzzleId ? ', click to retry the worst one' : ''}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no themes yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', rows.length
      ? `Mistake themes: ${rows.slice(0, 3).map((row) => `${row.label} ${row.count}`).join(', ')}`
      : 'No mistake themes yet');
  }

  // Next study actions from the filter's own games. Rows with an opening
  // filter Stats, matching the leak and worst-game rows; the rest are text.
  paintStudyPlan(data, opening) {
    const d = data || reportStudyPlan([]);
    if (this.el.planSamples) this.el.planSamples.textContent = d.reviewed ? `${d.reviewed} reviewed` : 'from your games';
    if (this.el.planSummary) {
      this.el.planSummary.textContent = d.label;
      this.el.planSummary.title = d.detail;
    }
    const box = this.el.studyPlan;
    if (!box) return;
    const items = Array.isArray(d.items) ? d.items : [];
    const key = `${opening || 'all'}|${JSON.stringify(items)}|${d.label}`;
    if (this.planKey === key) return;
    this.planKey = key;
    const nodes = [];
    for (const item of items) {
      const line = document.createElement(item.opening ? 'button' : 'div');
      line.className = 'worst-row plan-row';
      if (item.opening) {
        line.type = 'button';
        line.dataset.opening = item.opening;
        if (opening === item.opening) line.setAttribute('aria-current', 'true');
        line.title = `Filter Stats by ${item.opening}`;
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === item.opening ? 'all' : item.opening;
          this.render(this.lastView);
        });
      } else {
        line.dataset.unknown = 'true';
      }
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const title = document.createElement('b');
      title.textContent = item.title;
      head.appendChild(title);
      const detail = document.createElement('i');
      detail.textContent = item.detail;
      main.append(head, detail);
      line.appendChild(main);
      line.setAttribute('aria-label', `${item.title}. ${item.detail}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = d.reviewed ? 'no repeated leak yet' : 'finish a reviewed game to build a plan';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', items.length
      ? `Study plan: ${items.map((item) => item.title).join(', ')}`
      : 'No study plan yet');
  }

  // Seven-day due forecast under the Drill queue header: one column per day
  // from today, counted from the queue's own due dates. Columns scale to the
  // tallest day, so a quiet week reads as an empty strip, not an invented one.
  paintDrillForecast(queue, now) {
    const bars = this.el.drillForecastBars;
    const line = this.el.drillForecastLine;
    const week = this.el.drillForecastWeek;
    const wrap = this.el.drillForecast;
    if (!bars) return;
    // The same clock the queue was built with: a fresh drill is due at that
    // instant, and reading Date.now() again a few ms later would count every
    // new drill as late.
    const f = reportDrillForecast(queue, now);
    const cards = queue && Array.isArray(queue.cards) ? queue.cards : [];
    const key = `${cards.length}|${f.days.join(',')}`;
    if (this.forecastKey !== key) {
      this.forecastKey = key;
      const max = Math.max(1, ...f.days);
      const nodes = [];
      for (let i = 0; i < f.days.length; i += 1) {
        const n = f.days[i];
        const col = document.createElement('div');
        col.className = n ? 'drill-forecast-col' : 'drill-forecast-col zero';
        if (i === 0) col.dataset.today = '1';
        col.setAttribute('aria-label', `${i === 0 ? 'today' : `in ${i}d`}: ${n} drill${n === 1 ? '' : 's'}`);
        const count = document.createElement('b');
        count.textContent = n ? String(n) : '';
        const bar = document.createElement('i');
        bar.style.height = n ? `${Math.max(3, Math.round((n / max) * 18))}px` : '2px';
        col.append(count, bar);
        nodes.push(col);
      }
      bars.replaceChildren(...nodes);
    }
    if (line) line.textContent = f.label;
    if (week) {
      const late = f.late ? ` · ${f.late} late` : '';
      week.textContent = cards.length ? `peak day +${f.peak}d${late}` : '';
      week.title = cards.length
        ? `${f.total} drill${f.total === 1 ? '' : 's'} in the next seven days; peak day is ${f.peak === 0 ? 'today' : `in ${f.peak}d`}.`
        : 'No drills in the next seven days.';
    }
    if (wrap) {
      wrap.setAttribute('aria-label', cards.length
        ? `Next seven days: ${f.days.map((n, i) => `${i === 0 ? 'today' : `in ${i}d`} ${n}`).join(', ')}`
        : 'No drills due in the next seven days');
    }
  }

  // Spaced drills from the same filtered leaks as the Study plan. Each row
  // persists a due date and box per account; done advances the interval and
  // again resets the drill to today. Opening rows also filter Stats.
  paintDrills(data, opening, account, now) {
    const d = data || reportDrillQueue([]);
    if (this.el.drillSamples) this.el.drillSamples.textContent = d.total ? d.label : 'from your games';
    if (this.el.drillSummary) {
      const next = (d.cards || []).find((card) => card.status === 'scheduled');
      this.el.drillSummary.textContent = d.total
        ? (d.due ? `${d.due} due now` : (next ? `next ${next.dueLabel}` : '–'))
        : '–';
      this.el.drillSummary.title = d.detail;
    }
    this.paintDrillForecast(d, now);
    const box = this.el.drillList;
    if (!box) return;
    const cards = Array.isArray(d.cards) ? d.cards : [];
    const key = `${account || ''}|${opening || 'all'}|${JSON.stringify(cards)}`;
    if (this.drillKey === key) return;
    this.drillKey = key;
    const nodes = [];
    for (const card of cards) {
      const row = document.createElement('div');
      row.className = 'drill-row';
      row.dataset.key = card.key;
      row.dataset.status = card.status;
      const main = document.createElement('div');
      main.className = 'drill-main';
      if (card.opening) {
        const title = document.createElement('button');
        title.type = 'button';
        title.className = 'drill-title';
        title.textContent = card.title;
        title.title = `Filter Stats by ${card.opening}`;
        if (opening === card.opening) title.setAttribute('aria-current', 'true');
        title.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === card.opening ? 'all' : card.opening;
          this.render(this.lastView);
        });
        main.appendChild(title);
      } else {
        const title = document.createElement('b');
        title.className = 'drill-title';
        title.textContent = card.title;
        main.appendChild(title);
      }
      const detail = document.createElement('span');
      detail.className = 'drill-detail';
      detail.textContent = card.detail;
      const meta = document.createElement('span');
      meta.className = 'drill-meta';
      meta.textContent = `${card.dueLabel} · box ${card.box}/5`;
      main.append(detail, meta);
      const acts = document.createElement('div');
      acts.className = 'drill-acts';
      const done = document.createElement('button');
      done.type = 'button';
      done.className = 'drill-btn';
      done.textContent = 'done';
      done.title = 'Advance the spaced review: 1, 3, 7, 14 and 30 days.';
      done.setAttribute('aria-label', `Mark ${card.title} done`);
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'drill-btn';
      again.textContent = 'again';
      again.title = 'Reset this drill to due today.';
      again.setAttribute('aria-label', `Reset ${card.title}`);
      const mark = (action) => {
        const acct = account || '';
        const current = readDrillState(acct);
        const done = drillMarkWithLog(current, readDrillLog(acct), card.key, action, Date.now());
        saveDrillState(acct, done.state);
        saveDrillLog(acct, done.log);
        // The next render must rebuild both the rows and the forecast from the
        // saved state: the cached keys otherwise keep the old due dates.
        this.drillKey = '';
        this.forecastKey = '';
        this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
      };
      done.addEventListener('click', () => mark('done'));
      again.addEventListener('click', () => mark('again'));
      acts.append(done, again);
      row.append(main, acts);
      row.setAttribute('aria-label', `${card.title}. ${card.detail}. ${card.dueLabel}.`);
      nodes.push(row);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = d.total ? 'no drills yet' : 'finish a reviewed game to build a drill queue';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', cards.length
      ? `Drill queue: ${cards.map((card) => `${card.title} ${card.dueLabel}`).join(', ')}`
      : 'No drills yet');
  }

  // Retry puzzles from your own flagged moves: the position before the move
  // sits on a small board, the answer stays hidden until you pick a move or
  // press show answer, and the schedule is the drill queue's. The board is
  // rebuilt only when the puzzle, the selected square or the answer changes.
  paintRetry(data, account) {
    const q = data || reportRetryQueue([]);
    const cards = Array.isArray(q.cards) ? q.cards : [];
    const el = this.el;
    if (el.retrySamples) el.retrySamples.textContent = q.total ? q.label : 'your mistakes';
    if (el.retrySummary) {
      const next = cards.find((card) => card.status === 'scheduled');
      el.retrySummary.textContent = q.total
        ? (q.due ? `${q.due} due now` : (next ? `next ${next.dueLabel}` : '–'))
        : '–';
      el.retrySummary.title = q.detail;
    }
    if (!el.retryBoard) return;
    this.retryCards = cards;
    if (!cards.length) {
      this.retryCurrent = null;
      const key = `empty|${account || ''}`;
      if (this.retryKey !== key) {
        this.retryKey = key;
        el.retryBoard.replaceChildren();
        el.retryBoard.hidden = true;
        if (el.retryPrompt) el.retryPrompt.textContent = 'no puzzles yet';
        if (el.retryMsg) {
          el.retryMsg.textContent = 'finish a reviewed game with a flagged move to build retry puzzles';
          el.retryMsg.className = 'retry-msg';
        }
        if (el.retryShow) el.retryShow.disabled = true;
        if (el.retryNext) el.retryNext.disabled = true;
      }
      return;
    }
    let current = cards.find((card) => card.id === this.retryId) || null;
    if (!current) {
      current = cards.find((card) => card.status === 'due') || cards[0];
      this.retryId = current.id;
      this.retryShown = false;
      this.retrySolved = false;
      this.retrySelected = '';
      this.retryMisses = 0;
    }
    this.retryCurrent = current;
    if (el.retryShow) el.retryShow.disabled = this.retryShown;
    if (el.retryNext) el.retryNext.disabled = cards.length < 2 && this.retryShown;
    const flipped = current.side === 'b';
    const selected = this.retrySelected;
    const key = [current.id, current.box, current.due, flipped ? 'b' : 'w', selected, this.retryShown ? 'shown' : 'ask', this.retryMisses].join('|');
    if (this.retryKey !== key) {
      this.retryKey = key;
      const state = typeof Chess !== 'undefined' && Chess.parseFen ? Chess.parseFen(current.fen) : null;
      const legal = state && Chess.generateLegalMoves ? Chess.generateLegalMoves(state) : [];
      const bestFrom = current.bestUci.slice(0, 2);
      const bestTo = current.bestUci.slice(2, 4);
      const playedFrom = current.uci.slice(0, 2);
      const playedTo = current.uci.slice(2, 4);
      const targets = new Set();
      if (selected && state) {
        for (const move of legal) {
          if (Chess.squareName(move.fromFile, move.fromRank) === selected) targets.add(Chess.squareName(move.toFile, move.toRank));
        }
      }
      const good = this.retryShown ? [bestFrom, bestTo] : [];
      const bad = this.retryShown ? [playedFrom, playedTo] : [];
      this.#paintMiniBoard(el.retryBoard, current.fen, flipped, selected, targets, good, bad, `Retry board: ${current.side === 'w' ? 'white' : 'black'} to move, move ${Math.max(1, Math.ceil(current.ply / 2))}`);
      if (el.retryPrompt) {
        const move = moveNumberLabel(current.ply, current.side);
        el.retryPrompt.textContent = this.retryShown
          ? (this.retrySolved
            ? `right! ${current.best || current.bestUci} is the best move · you played ${current.san}`
            : `best ${current.best || current.bestUci} · you played ${current.san}`)
          : `find a better move · ${move} · ${current.label} · -${current.loss} cp${current.status === 'scheduled' ? ` · ${current.dueLabel}` : ''}`;
      }
      if (el.retryMsg) {
        const why = current.why ? ` · ${current.why}` : '';
        if (this.retryShown) {
          el.retryMsg.textContent = `${this.retrySolved ? 'solved' : 'answer shown'}${why}`;
          el.retryMsg.className = `retry-msg ${this.retrySolved ? 'good' : 'bad'}`;
        } else if (this.retryMisses) {
          el.retryMsg.textContent = `not the best · try again (${this.retryMisses} wrong)`;
          el.retryMsg.className = 'retry-msg bad';
        } else {
          el.retryMsg.textContent = 'click a piece, then its target square';
          el.retryMsg.className = 'retry-msg';
        }
      }
    }
  }

  // Blunder check: one move from your reviewed games on the board before it
  // was played, and the question is safe or blunder. The move is marked on the
  // board; the answer stays hidden until a pick or show answer. The schedule
  // is the drill queue's, saved per account.
  paintSafe(data, account) {
    const q = data || reportSafeQueue([]);
    const cards = Array.isArray(q.cards) ? q.cards : [];
    const el = this.el;
    if (el.safeSamples) el.safeSamples.textContent = q.total ? q.label : 'your moves';
    if (el.safeSummary) {
      const next = cards.find((card) => card.status === 'scheduled');
      el.safeSummary.textContent = q.total
        ? (q.due ? `${q.due} due now` : (next ? `next ${next.dueLabel}` : '–'))
        : '–';
      el.safeSummary.title = q.detail;
    }
    if (!el.safeBoard) return;
    this.safeCards = cards;
    if (!cards.length) {
      this.safeCurrent = null;
      const key = `empty|${account || ''}`;
      if (this.safeKey !== key) {
        this.safeKey = key;
        el.safeBoard.replaceChildren();
        el.safeBoard.hidden = true;
        if (el.safePrompt) el.safePrompt.textContent = 'no questions yet';
        if (el.safeMsg) {
          el.safeMsg.textContent = 'finish a reviewed game with a flagged blunder to build safe or blunder checks';
          el.safeMsg.className = 'retry-msg';
        }
        if (el.safeSafe) el.safeSafe.disabled = true;
        if (el.safeBlunder) el.safeBlunder.disabled = true;
        if (el.safeShow) el.safeShow.disabled = true;
        if (el.safeNext) el.safeNext.disabled = true;
      }
      return;
    }
    let current = cards.find((card) => card.id === this.safeId) || null;
    if (!current) {
      current = cards.find((card) => card.status === 'due') || cards[0];
      this.safeId = current.id;
      this.safeShown = false;
      this.safeSolved = false;
      this.safePick = '';
    }
    this.safeCurrent = current;
    if (el.safeSafe) el.safeSafe.disabled = this.safeShown;
    if (el.safeBlunder) el.safeBlunder.disabled = this.safeShown;
    if (el.safeShow) el.safeShow.disabled = this.safeShown;
    if (el.safeNext) el.safeNext.disabled = cards.length < 2 && this.safeShown;
    const flipped = current.side === 'b';
    const key = [current.id, current.box, current.due, flipped ? 'b' : 'w', this.safeShown ? 'shown' : 'ask', this.safeSolved ? 'solved' : 'shown', this.safePick].join('|');
    if (this.safeKey !== key) {
      this.safeKey = key;
      const from = current.moveUci.slice(0, 2);
      const to = current.moveUci.slice(2, 4);
      const good = this.safeShown && current.kind === 'safe' ? [from, to] : [];
      const bad = this.safeShown && current.kind === 'blunder' ? [from, to] : [];
      this.#paintMiniBoard(el.safeBoard, current.fen, flipped, this.safeShown ? '' : from, new Set(this.safeShown ? [] : [to]), good, bad, `Blunder check board: ${current.side === 'w' ? 'white' : 'black'} to move, move ${Math.max(1, Math.ceil(current.ply / 2))}`, false);
      const move = moveNumberLabel(current.ply, current.side);
      const answer = current.kind === 'safe' ? 'it is safe' : 'it is a blunder';
      if (el.safePrompt) {
        el.safePrompt.textContent = this.safeShown
          ? `${this.safeSolved ? 'right! ' : ''}${answer}`
          : `safe or blunder? · ${move} ${current.move}${current.status === 'scheduled' ? ` · ${current.dueLabel}` : ''}`;
      }
      if (el.safeMsg) {
        if (this.safeShown) {
          el.safeMsg.textContent = `${this.safeSolved ? 'solved' : (this.safePick ? 'wrong' : 'answer shown')} · ${current.note}`;
          el.safeMsg.className = `retry-msg ${this.safeSolved ? 'good' : 'bad'}`;
        } else {
          el.safeMsg.textContent = 'pick safe or blunder';
          el.safeMsg.className = 'retry-msg';
        }
      }
    }
  }

  // Book check: the account's own opening moves. The board shows the position
  // before the move and three move buttons hold the answer and two other
  // moves. A wrong pick stays for another try; a right pick or show answer
  // reveals the move and marks the card.
  paintBook(data, account) {
    const q = data || reportBookQueue([]);
    const cards = Array.isArray(q.cards) ? q.cards : [];
    const el = this.el;
    if (el.bookSamples) el.bookSamples.textContent = q.total ? q.label : 'your openings';
    if (el.bookSummary) {
      const next = cards.find((card) => card.status === 'scheduled');
      el.bookSummary.textContent = q.total
        ? (q.due ? `${q.due} due now` : (next ? `next ${next.dueLabel}` : '–'))
        : '–';
      el.bookSummary.title = q.detail;
    }
    if (!el.bookBoard) return;
    this.bookCards = cards;
    if (!cards.length) {
      this.bookCurrent = null;
      this.bookId = '';
      this.bookShown = false;
      this.bookSolved = false;
      this.bookPick = '';
      this.bookMisses = 0;
      const key = `empty|${account || ''}`;
      if (this.bookKey !== key) {
        this.bookKey = key;
        el.bookBoard.replaceChildren();
        el.bookBoard.hidden = true;
        if (el.bookOptions) {
          el.bookOptions.replaceChildren();
          el.bookOptions.hidden = true;
        }
        if (el.bookPrompt) el.bookPrompt.textContent = 'no questions yet';
        if (el.bookMsg) {
          el.bookMsg.textContent = 'finish a game with a stored opening line to build book checks';
          el.bookMsg.className = 'retry-msg';
        }
        if (el.bookShow) el.bookShow.disabled = true;
        if (el.bookNext) el.bookNext.disabled = true;
      }
      return;
    }
    let current = cards.find((card) => card.id === this.bookId) || null;
    if (!current) {
      current = cards.find((card) => card.status === 'due') || cards[0];
      this.bookId = current.id;
      this.bookShown = false;
      this.bookSolved = false;
      this.bookPick = '';
      this.bookMisses = 0;
    }
    this.bookCurrent = current;
    if (el.bookShow) el.bookShow.disabled = this.bookShown;
    if (el.bookNext) el.bookNext.disabled = cards.length < 2 && this.bookShown;
    const flipped = current.side === 'b';
    const key = [current.id, current.box, current.due, flipped ? 'b' : 'w', this.bookShown ? 'shown' : 'ask', this.bookSolved ? 'solved' : 'shown', this.bookPick, this.bookMisses].join('|');
    if (this.bookKey === key) return;
    this.bookKey = key;
    const answerFrom = current.answerUci.slice(0, 2);
    const answerTo = current.answerUci.slice(2, 4);
    const pick = current.options.find((option) => option.san === this.bookPick) || null;
    const good = this.bookShown && (this.bookSolved || !this.bookPick) ? [answerFrom, answerTo] : [];
    const bad = pick && !this.bookSolved ? [pick.uci.slice(0, 2), pick.uci.slice(2, 4)] : [];
    this.#paintMiniBoard(el.bookBoard, current.fen, flipped, '', new Set(), good, bad, `Book check board: ${current.side === 'w' ? 'white' : 'black'} to move, move ${Math.max(1, Math.ceil(current.ply / 2))}`, false);
    const move = moveNumberLabel(current.ply, current.side);
    if (el.bookPrompt) {
      el.bookPrompt.textContent = this.bookShown
        ? `${this.bookSolved ? 'right! ' : 'your move was '}${current.answer}`
        : `your move · ${move}${current.status === 'scheduled' ? ` · ${current.dueLabel}` : ''}`;
    }
    if (el.bookMsg) {
      if (this.bookShown) {
        el.bookMsg.textContent = `${this.bookSolved ? 'solved' : 'answer shown'} · ${current.opening} · ${current.games} game${current.games === 1 ? '' : 's'}`;
        el.bookMsg.className = `retry-msg ${this.bookSolved ? 'good' : 'bad'}`;
      } else if (this.bookPick) {
        el.bookMsg.textContent = `wrong · try again (${this.bookMisses} wrong)`;
        el.bookMsg.className = 'retry-msg bad';
      } else {
        el.bookMsg.textContent = 'pick your move';
        el.bookMsg.className = 'retry-msg';
      }
    }
    if (el.bookOptions) {
      el.bookOptions.hidden = false;
      const nodes = current.options.map((option) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'book-option';
        btn.dataset.san = option.san;
        btn.textContent = option.san;
        btn.title = `Play ${option.san}`;
        if (this.bookShown) {
          btn.disabled = true;
          if (option.san === current.answer) btn.classList.add('good');
        } else if (option.san === this.bookPick) {
          btn.classList.add('bad');
        }
        return btn;
      });
      el.bookOptions.replaceChildren(...nodes);
    }
  }

  // The small 8x8 board shared by the Retry, Threat check and Blunder check
  // cards: 64 cells with the filled piece glyphs, the selected square, the
  // legal targets as dots and the green / red answer squares. Only the Retry
  // and Threat check cards are clickable; the Blunder check board is read only.
  #paintMiniBoard(board, fen, flipped, selected, targets, good, bad, label, interactive = true) {
    const cells = retryBoardCells(fen, flipped);
    const nodes = [];
    for (const cell of cells) {
      const btn = document.createElement(interactive ? 'button' : 'span');
      if (interactive) btn.type = 'button';
      else btn.setAttribute('aria-hidden', 'true');
      btn.className = `retry-cell ${cell.light ? 'light' : 'dark'}`;
      btn.dataset.sq = cell.square;
      if (cell.piece) {
        const glyph = document.createElement('span');
        glyph.className = `retry-piece ${cell.piece === cell.piece.toUpperCase() ? 'w' : 'b'}`;
        glyph.textContent = RETRY_GLYPHS[cell.piece.toUpperCase()] || '';
        btn.appendChild(glyph);
      }
      if (selected === cell.square) btn.classList.add('sel');
      if (targets.has(cell.square)) btn.classList.add('target');
      if (good.includes(cell.square)) btn.classList.add('good');
      else if (bad.includes(cell.square)) btn.classList.add('bad');
      if (interactive) {
        const side = cell.piece ? (cell.piece === cell.piece.toUpperCase() ? 'white ' : 'black ') : '';
        const name = cell.piece ? `${side}${RETRY_NAMES[cell.piece.toUpperCase()] || 'piece'}` : 'empty';
        btn.setAttribute('aria-label', `${cell.square} ${name}`);
      }
      nodes.push(btn);
    }
    board.replaceChildren(...nodes);
    board.hidden = false;
    board.setAttribute('aria-label', label);
  }

  // Threat check: the position before your flagged move, you to move. Find
  // what the opponent threatens (the attacker square and its target) or say
  // nothing is hanging. The schedule is the drill queue's, saved per account.
  paintThreat(data, account) {
    const q = data || reportThreatQueue([]);
    const cards = Array.isArray(q.cards) ? q.cards : [];
    const el = this.el;
    if (el.threatSamples) el.threatSamples.textContent = q.total ? q.label : 'your last look';
    if (el.threatSummary) {
      const next = cards.find((card) => card.status === 'scheduled');
      el.threatSummary.textContent = q.total
        ? (q.due ? `${q.due} due now` : (next ? `next ${next.dueLabel}` : '–'))
        : '–';
      el.threatSummary.title = q.detail;
    }
    if (!el.threatBoard) return;
    this.threatCards = cards;
    if (!cards.length) {
      this.threatCurrent = null;
      const key = `empty|${account || ''}`;
      if (this.threatKey !== key) {
        this.threatKey = key;
        el.threatBoard.replaceChildren();
        el.threatBoard.hidden = true;
        if (el.threatPrompt) el.threatPrompt.textContent = 'no checks yet';
        if (el.threatMsg) {
          el.threatMsg.textContent = 'finish a reviewed game with a flagged move to build threat checks';
          el.threatMsg.className = 'retry-msg';
        }
        if (el.threatNo) el.threatNo.disabled = true;
        if (el.threatShow) el.threatShow.disabled = true;
        if (el.threatNext) el.threatNext.disabled = true;
      }
      return;
    }
    let current = cards.find((card) => card.id === this.threatId) || null;
    if (!current) {
      current = cards.find((card) => card.status === 'due') || cards[0];
      this.threatId = current.id;
      this.threatShown = false;
      this.threatSolved = false;
      this.threatSelected = '';
      this.threatMisses = 0;
      this.threatMissKind = '';
      this.threatHint = '';
    }
    this.threatCurrent = current;
    if (el.threatNo) el.threatNo.disabled = this.threatShown;
    if (el.threatShow) el.threatShow.disabled = this.threatShown;
    if (el.threatNext) el.threatNext.disabled = cards.length < 2 && this.threatShown;
    const threat = current.threat || { kind: 'none' };
    const flipped = current.side === 'b';
    const selected = this.threatSelected;
    const key = [current.id, current.box, current.due, flipped ? 'b' : 'w', selected, this.threatShown ? 'shown' : 'ask', this.threatSolved ? 'solved' : 'shown', this.threatMisses, this.threatMissKind, this.threatHint].join('|');
    if (this.threatKey !== key) {
      this.threatKey = key;
      const state = typeof Chess !== 'undefined' && Chess.parseFen ? Chess.parseFen(current.fen) : null;
      const opp = state ? { ...state, turn: state.turn === 'w' ? 'b' : 'w', ep: '-' } : null;
      const legal = opp && Chess.generateLegalMoves ? Chess.generateLegalMoves(opp) : [];
      const targets = new Set();
      if (selected && state) {
        for (const move of legal) {
          if (Chess.squareName(move.fromFile, move.fromRank) === selected) targets.add(Chess.squareName(move.toFile, move.toRank));
        }
      }
      const good = this.threatShown && threat.kind !== 'none' ? [threat.from, threat.to] : [];
      this.#paintMiniBoard(el.threatBoard, current.fen, flipped, selected, targets, good, [], `Threat board: ${current.side === 'w' ? 'white' : 'black'} to move, move ${Math.max(1, Math.ceil(current.ply / 2))}`);
      const move = moveNumberLabel(current.ply, current.side);
      const piece = threat.piece || 'piece';
      const answer = threat.kind === 'mate'
        ? `the ${piece} on ${threat.from} mates on ${threat.to}`
        : (threat.kind === 'capture' ? `the ${piece} on ${threat.from} threatens the ${threat.target} on ${threat.to}` : 'nothing is hanging');
      const why = threat.kind === 'mate'
        ? 'mate in 1'
        : (threat.kind === 'capture' ? `the ${threat.target} on ${threat.to} is hanging` : 'nothing is hanging');
      if (el.threatPrompt) {
        el.threatPrompt.textContent = this.threatShown
          ? `${this.threatSolved ? 'right! ' : ''}${answer}`
          : `what does the opponent threaten? · ${move}${current.status === 'scheduled' ? ` · ${current.dueLabel}` : ''}`;
      }
      if (el.threatMsg) {
        if (this.threatShown) {
          el.threatMsg.textContent = `${this.threatSolved ? 'solved' : 'answer shown'} · ${why}`;
          el.threatMsg.className = `retry-msg ${this.threatSolved ? 'good' : 'bad'}`;
        } else if (this.threatHint) {
          el.threatMsg.textContent = this.threatHint;
          el.threatMsg.className = 'retry-msg';
        } else if (this.threatMisses) {
          el.threatMsg.textContent = this.threatMissKind === 'no'
            ? `there is a threat · try again (${this.threatMisses} wrong)`
            : `not the threat · try again (${this.threatMisses} wrong)`;
          el.threatMsg.className = 'retry-msg bad';
        } else {
          el.threatMsg.textContent = 'click the attacker, then its target · or no threat';
          el.threatMsg.className = 'retry-msg';
        }
      }
    }
  }

  #threatMark(id, action) {
    const acct = this.lastView && this.lastView.account ? this.lastView.account : '';
    const next = drillMark(readThreatState(acct), id, action, Date.now());
    saveThreatState(acct, next);
    this.threatKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #threatRepaint() {
    this.threatKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #threatShowAnswer() {
    const p = this.threatCurrent;
    if (!p || this.threatShown) return;
    this.threatShown = true;
    this.threatSolved = false;
    this.threatSelected = '';
    this.threatMissKind = '';
    this.threatHint = '';
    this.threatKey = '';
    this.#threatMark(p.id, 'again');
  }

  #threatNextPuzzle() {
    const cards = this.threatCards || [];
    if (!cards.length) return;
    const idx = cards.findIndex((card) => card.id === this.threatId);
    const next = cards[(idx + 1) % cards.length];
    this.threatId = next.id;
    this.threatShown = false;
    this.threatSolved = false;
    this.threatSelected = '';
    this.threatMisses = 0;
    this.threatMissKind = '';
    this.threatHint = '';
    this.threatKey = '';
    this.#threatRepaint();
  }

  #threatNoThreat() {
    const p = this.threatCurrent;
    if (!p || this.threatShown) return;
    const threat = p.threat || { kind: 'none' };
    this.threatSelected = '';
    this.threatHint = '';
    this.threatKey = '';
    if (threat.kind === 'none') {
      this.threatShown = true;
      this.threatSolved = true;
      this.threatMisses = 0;
      this.threatMissKind = '';
      this.#threatMark(p.id, 'done');
      return;
    }
    this.threatMisses += 1;
    this.threatMissKind = 'no';
    this.#threatRepaint();
  }

  #threatClick(sq) {
    const p = this.threatCurrent;
    if (!p || this.threatShown) return;
    if (typeof Chess === 'undefined' || !Chess.parseFen) return;
    const state = Chess.parseFen(p.fen);
    if (!state) return;
    const opp = { ...state, turn: state.turn === 'w' ? 'b' : 'w', ep: '-' };
    const legal = Chess.generateLegalMoves(opp);
    const theirs = (square) => {
      const file = 'abcdefgh'.indexOf(square[0]);
      const rank = Number(square[1]) - 1;
      const piece = state.grid[rank] ? state.grid[rank][file] : '';
      return Boolean(piece) && (state.turn === 'w' ? piece === piece.toLowerCase() : piece === piece.toUpperCase());
    };
    const repaint = () => {
      this.threatKey = '';
      this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
    };
    const from = this.threatSelected;
    if (!from) {
      if (theirs(sq)) {
        this.threatSelected = sq;
        this.threatHint = '';
        repaint();
      } else {
        this.threatHint = 'click the opponent\'s piece that attacks';
        repaint();
      }
      return;
    }
    if (sq === from) {
      this.threatSelected = '';
      this.threatHint = '';
      repaint();
      return;
    }
    if (theirs(sq)) {
      this.threatSelected = sq;
      this.threatHint = '';
      repaint();
      return;
    }
    const moves = legal.filter((move) => Chess.squareName(move.fromFile, move.fromRank) === from && Chess.squareName(move.toFile, move.toRank) === sq);
    this.threatSelected = '';
    this.threatHint = '';
    this.threatKey = '';
    if (!moves.length) {
      repaint();
      return;
    }
    const threat = p.threat || { kind: 'none' };
    if ((threat.kind === 'capture' || threat.kind === 'mate') && threat.from === from && threat.to === sq) {
      this.threatShown = true;
      this.threatSolved = true;
      this.threatMisses = 0;
      this.threatMissKind = '';
      this.#threatMark(p.id, 'done');
      return;
    }
    this.threatMisses += 1;
    this.threatMissKind = 'click';
    repaint();
  }

  #safeMark(id, action) {
    const acct = this.lastView && this.lastView.account ? this.lastView.account : '';
    const next = drillMark(readSafeState(acct), id, action, Date.now());
    saveSafeState(acct, next);
    this.safeKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #safeRepaint() {
    this.safeKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #safeAnswer(pick) {
    const p = this.safeCurrent;
    if (!p || this.safeShown) return;
    this.safePick = pick === 'blunder' ? 'blunder' : 'safe';
    this.safeShown = true;
    this.safeSolved = this.safePick === p.kind;
    this.safeKey = '';
    this.#safeMark(p.id, this.safeSolved ? 'done' : 'again');
  }

  #safeShowAnswer() {
    const p = this.safeCurrent;
    if (!p || this.safeShown) return;
    this.safeShown = true;
    this.safeSolved = false;
    this.safePick = '';
    this.safeKey = '';
    this.#safeMark(p.id, 'again');
  }

  #safeNextQuestion() {
    const cards = this.safeCards || [];
    if (!cards.length) return;
    const idx = cards.findIndex((card) => card.id === this.safeId);
    const next = cards[(idx + 1) % cards.length];
    this.safeId = next.id;
    this.safeShown = false;
    this.safeSolved = false;
    this.safePick = '';
    this.safeKey = '';
    this.#safeRepaint();
  }

  #bookMark(id, action) {
    const acct = this.lastView && this.lastView.account ? this.lastView.account : '';
    const next = drillMark(readBookState(acct), id, action, Date.now());
    saveBookState(acct, next);
    this.bookKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #bookRepaint() {
    this.bookKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #bookPick(san) {
    const p = this.bookCurrent;
    if (!p || this.bookShown) return;
    const option = p.options.find((row) => row.san === san);
    if (!option) return;
    this.bookPick = san;
    if (san === p.answer) {
      this.bookShown = true;
      this.bookSolved = true;
      this.bookMisses = 0;
      this.bookKey = '';
      this.#bookMark(p.id, 'done');
      if (this.el.bookNext && !this.el.bookNext.disabled) this.el.bookNext.focus();
      return;
    }
    this.bookMisses += 1;
    this.bookKey = '';
    this.#bookMark(p.id, 'again');
    const next = this.el.bookOptions ? this.el.bookOptions.querySelector('.book-option:not([disabled]):not(.bad)') : null;
    if (next) next.focus();
  }

  #bookShowAnswer() {
    const p = this.bookCurrent;
    if (!p || this.bookShown) return;
    this.bookShown = true;
    this.bookSolved = false;
    this.bookPick = '';
    this.bookKey = '';
    this.#bookMark(p.id, 'again');
    if (this.el.bookNext && !this.el.bookNext.disabled) this.el.bookNext.focus();
  }

  #bookNextQuestion() {
    const cards = this.bookCards || [];
    if (!cards.length) return;
    const idx = cards.findIndex((card) => card.id === this.bookId);
    const next = cards[(idx + 1) % cards.length];
    this.bookId = next.id;
    this.bookShown = false;
    this.bookSolved = false;
    this.bookPick = '';
    this.bookMisses = 0;
    this.bookKey = '';
    this.#bookRepaint();
  }

  #retryMark(id, action) {
    const acct = this.lastView && this.lastView.account ? this.lastView.account : '';
    const next = drillMark(readRetryState(acct), id, action, Date.now());
    saveRetryState(acct, next);
    this.retryKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #retryShowAnswer() {
    const p = this.retryCurrent;
    if (!p || this.retryShown) return;
    this.retryShown = true;
    this.retrySolved = false;
    this.retrySelected = '';
    this.retryKey = '';
    this.#retryMark(p.id, 'again');
  }

  #retryNextPuzzle() {
    const cards = this.retryCards || [];
    if (!cards.length) return;
    const idx = cards.findIndex((card) => card.id === this.retryId);
    const next = cards[(idx + 1) % cards.length];
    this.retryId = next.id;
    this.retryShown = false;
    this.retrySolved = false;
    this.retrySelected = '';
    this.retryMisses = 0;
    this.retryKey = '';
    this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
  }

  #retryClick(sq) {
    const p = this.retryCurrent;
    if (!p || this.retryShown) return;
    if (typeof Chess === 'undefined' || !Chess.parseFen) return;
    const state = Chess.parseFen(p.fen);
    if (!state) return;
    const legal = Chess.generateLegalMoves(state);
    const own = (square) => {
      const file = 'abcdefgh'.indexOf(square[0]);
      const rank = Number(square[1]) - 1;
      const piece = state.grid[rank] ? state.grid[rank][file] : '';
      return Boolean(piece) && (state.turn === 'w' ? piece === piece.toUpperCase() : piece === piece.toLowerCase());
    };
    const repaint = () => {
      this.retryKey = '';
      this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
    };
    const from = this.retrySelected;
    if (!from) {
      if (own(sq)) {
        this.retrySelected = sq;
        repaint();
      }
      return;
    }
    if (sq === from) {
      this.retrySelected = '';
      repaint();
      return;
    }
    if (own(sq)) {
      this.retrySelected = sq;
      repaint();
      return;
    }
    const moves = legal.filter((move) => Chess.squareName(move.fromFile, move.fromRank) === from && Chess.squareName(move.toFile, move.toRank) === sq);
    if (!moves.length) {
      this.retrySelected = '';
      repaint();
      return;
    }
    const pick = moves.find((move) => Chess.moveToUci(move) === p.bestUci) || moves.find((move) => move.promotion === 'q') || moves[0];
    const uci = Chess.moveToUci(pick);
    this.retrySelected = '';
    this.retryKey = '';
    if (uci === p.bestUci) {
      this.retryShown = true;
      this.retrySolved = true;
      this.retryMisses = 0;
      this.#retryMark(p.id, 'done');
      return;
    }
    this.retryMisses += 1;
    repaint();
  }

  // Blunder-free streak and best reviewed games in the filter. A best row with
  // a known opening is a filter button, matching the worst games above.
  paintBestGames(data, opening) {
    const d = data || reportBestGames(null);
    if (this.el.cleanSamples) this.el.cleanSamples.textContent = d.games ? `${d.games} reviewed` : 'reviewed games';
    if (this.el.cleanSummary) {
      this.el.cleanSummary.textContent = d.games ? d.label : '–';
      this.el.cleanSummary.title = 'Reviewed games with zero blunders in a row, current and best.';
    }
    if (this.el.cleanCurrent) this.el.cleanCurrent.textContent = d.games ? String(d.current) : '–';
    if (this.el.cleanBest) this.el.cleanBest.textContent = d.games ? String(d.best) : '–';
    if (this.el.cleanLast) {
      this.el.cleanLast.textContent = d.lastClean
        ? `${d.lastClean.opening} · ${d.lastClean.result}${d.lastClean.accuracy === null ? '' : ` · ${d.lastClean.accuracy}%`}`
        : (d.games ? 'none yet' : '–');
      this.el.cleanLast.title = d.lastClean
        ? 'Newest reviewed game with zero blunders.'
        : 'No reviewed game with zero blunders yet.';
    }
    const box = this.el.bestGames;
    if (!box) return;
    const rows = Array.isArray(d.rows) ? d.rows : [];
    const key = `${opening || 'all'}|${JSON.stringify(rows)}`;
    if (this.bestKey === key) return;
    this.bestKey = key;
    const nodes = [];
    for (const row of rows) {
      const line = document.createElement('button');
      line.type = 'button';
      line.className = 'worst-row best-row';
      line.dataset.opening = row.opening;
      const known = row.opening && row.opening !== 'unknown';
      if (!known) line.dataset.unknown = 'true';
      if (known && opening === row.opening) line.setAttribute('aria-current', 'true');
      line.title = known ? `Filter Stats by ${row.opening}` : 'No opening label stored for this game';
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const name = document.createElement('b');
      name.textContent = row.opening;
      const detail = document.createElement('span');
      detail.textContent = `${row.result} · ${row.accuracy === null ? '–' : `${row.accuracy}%`} · ${row.blunders} blunder${row.blunders === 1 ? '' : 's'}`;
      head.append(name, detail);
      main.appendChild(head);
      if (known) {
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
          this.render(this.lastView);
        });
      }
      const meta = document.createElement('span');
      meta.className = 'wr-meta';
      meta.textContent = `${row.errors} err`;
      line.append(main, meta);
      line.setAttribute('aria-label', `${row.opening}, ${row.result}, ${row.accuracy === null ? 'no accuracy' : `${row.accuracy}% accuracy`}, ${row.blunders} blunders, ${row.errors} errors${known ? ', click to filter' : ''}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no reviewed games yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', rows.length
      ? `Best reviewed games: ${rows.slice(0, 3).map((row) => `${row.opening} ${row.accuracy === null ? 'no accuracy' : `${row.accuracy}%`}`).join(', ')}`
      : 'No reviewed games yet');
  }

  // Time class rows from the stored field only. A class with no games stays a
  // dash; the best class is named by score, then by sample size.
  paintTimeControls(data) {
    const d = data || reportTimeControls([]);
    if (this.el.tcSamples) {
      this.el.tcSamples.textContent = d.games ? `${d.games} game${d.games === 1 ? '' : 's'}` : 'saved clock class';
    }
    if (this.el.tcSummary) {
      this.el.tcSummary.textContent = d.games ? d.label : '–';
      this.el.tcSummary.title = d.detail;
    }
    const refs = { bullet: 'tcBullet', blitz: 'tcBlitz', rapid: 'tcRapid', daily: 'tcDaily' };
    for (const row of d.rows) {
      const node = this.el[refs[row.key]];
      if (!node) continue;
      node.textContent = row.games ? `${row.score}% · ${row.games}g` : '–';
      node.className = row.games ? (d.best && d.best.key === row.key ? 'good' : '') : '';
      node.title = row.games
        ? `${row.wins}W ${row.draws}D ${row.losses}L · score ${row.score}%${row.accuracy === null ? '' : ` · ${row.accuracy}% accuracy`}${row.acpl === null ? '' : ` · ${row.acpl} cp`} across ${row.games} game${row.games === 1 ? '' : 's'}.`
        : 'No saved game with this time class yet.';
    }
  }

  // Personal records from the saved games: streaks, cleanest ACPL game, best
  // accuracy and the day with most wins. Empty states stay dashes.
  paintRecords(data) {
    const d = data || reportRecords([]);
    if (this.el.recSummary) {
      this.el.recSummary.textContent = d.games ? d.label : '–';
      this.el.recSummary.title = d.detail;
    }
    if (this.el.recStreak) this.el.recStreak.textContent = d.games ? String(d.winStreak) : '–';
    if (this.el.recUnbeaten) this.el.recUnbeaten.textContent = d.games ? String(d.unbeatenStreak) : '–';
    if (this.el.recBestAcpl) {
      this.el.recBestAcpl.textContent = d.bestAcpl ? `${d.bestAcpl.acpl} cp · ${d.bestAcpl.opening}` : '–';
      this.el.recBestAcpl.title = d.bestAcpl
        ? `Lowest mean centipawn loss in this filter: ${d.bestAcpl.acpl} cp, ${d.bestAcpl.result} as ${d.bestAcpl.opening}.`
        : 'No game with graded moves yet.';
    }
    if (this.el.recBestAcc) {
      this.el.recBestAcc.textContent = d.bestAccuracy ? `${d.bestAccuracy.accuracy}% · ${d.bestAccuracy.opening}` : '–';
      this.el.recBestAcc.title = d.bestAccuracy
        ? `Highest reviewed accuracy in this filter: ${d.bestAccuracy.accuracy}%, ${d.bestAccuracy.result} as ${d.bestAccuracy.opening}.`
        : 'No reviewed game yet.';
    }
    if (this.el.recBestDay) {
      this.el.recBestDay.textContent = d.bestDay ? `${d.bestDay.wins}W · ${d.bestDay.date.slice(5)}` : '–';
      this.el.recBestDay.title = d.bestDay
        ? `Most wins in one local day: ${d.bestDay.wins} in ${d.bestDay.games} game${d.bestDay.games === 1 ? '' : 's'} on ${d.bestDay.date}.`
        : 'No win saved yet.';
    }
    if (this.el.recUpset) {
      const u = d.upset;
      if (u) {
        const sign = u.diff > 0 ? '+' : '';
        this.el.recUpset.textContent = `${sign}${u.diff} · ${u.opp} vs ${u.mine}`;
        this.el.recUpset.title = `Biggest upset in this filter: beat ${u.opp} as ${u.opening} while rated ${u.mine} (${sign}${u.diff} rating).`;
      } else {
        this.el.recUpset.textContent = '–';
        this.el.recUpset.title = 'No rated win with both ratings saved yet.';
      }
    }
    if (this.el.recColor) {
      const c = d.byColor || {};
      const side = (s) => (s && s.games ? `${s.percent}%` : '–');
      const w = c.white || { games: 0, wins: 0, percent: null };
      const b = c.black || { games: 0, wins: 0, percent: null };
      this.el.recColor.textContent = d.games ? `W ${side(w)} · B ${side(b)}` : '–';
      this.el.recColor.title = d.games
        ? `Win rate by side in this filter. White ${w.wins}/${w.games} games, black ${b.wins}/${b.games} games.`
        : 'No game saved yet.';
    }
    if (this.el.recSide) {
      const s = d.bySide || {};
      const hi = s.stronger || { games: 0 };
      const lo = s.weaker || { games: 0 };
      const pct = (bucket) => (bucket.games ? `${bucket.score}%` : '–');
      this.el.recSide.textContent = hi.games || lo.games ? `vs hi ${pct(hi)} · lo ${pct(lo)}` : '–';
      this.el.recSide.title = hi.games || lo.games
        ? `Score by opponent rating in this filter. Higher-rated: ${hi.wins}W ${hi.draws}D ${hi.losses}L in ${hi.games} games; lower-rated: ${lo.wins}W ${lo.draws}D ${lo.losses}L in ${lo.games} games.`
        : 'No rated game with both ratings saved yet.';
    }
  }

  paintDoctor() {
    const box = this.el.doctorRows;
    if (!box) return;
    if (this.el.doctorBtn) this.el.doctorBtn.setAttribute('aria-expanded', 'true');
    const view = this.lastView || {};
    const archive = Array.isArray(view.reportHistory) ? view.reportHistory : null;
    const rows = doctorRows(Object.assign({}, view, {
      sessions: archive ? reportSessions(archive) : null,
      level: archive ? reportLevel(archive) : null,
      rivals: archive ? reportRivals(archive) : null,
      conversion: archive ? reportConversion(archive) : null
    }));
    const counts = doctorSummary(rows);
    if (this.el.doctorLine) {
      this.el.doctorLine.hidden = false;
      this.el.doctorLine.dataset.state = counts.state;
    }
    if (this.el.doctorSummary) this.el.doctorSummary.textContent = counts.text;
    box.textContent = '';
    for (const row of rows) {
      const line = document.createElement('div');
      line.className = 'row';
      const label = document.createElement('span');
      label.textContent = row.label;
      const value = document.createElement('b');
      value.className = row.state;
      value.textContent = row.value;
      line.append(label, value);
      box.appendChild(line);
    }
    box.hidden = false;
  }

  // Presets: the buttons come from PRESETS in 10-config.js, so the UI can only
  // offer real presets. The active one is read from cfg.preset; editing any
  // setting a preset covers turns the label to custom.
  #buildPresets() {
    const box = this.el.presets;
    if (!box || presetProblems().length) return;
    box.textContent = '';
    for (const preset of PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset';
      btn.dataset.presetBtn = preset.id;
      btn.setAttribute('aria-pressed', 'false');
      const engine = PRESET_FEATURES.filter((feature) => feature.group === 'engine')
        .map((feature) => `${feature.label} ${presetValueText(feature, preset.settings[feature.key])}`).join(', ');
      btn.title = `${preset.blurb}. Sets the engine, pacing, board and session controls. Engine: ${engine}.`;
      const name = document.createElement('b');
      name.textContent = preset.name;
      const blurb = document.createElement('span');
      blurb.textContent = preset.blurb;
      btn.append(name, blurb);
      box.appendChild(btn);
    }
    this.#paintPresets();
  }

  #paintPresets() {
    const state = this.cfg && typeof this.cfg.preset === 'string' ? this.cfg.preset : 'custom';
    const active = presetById(state);
    if (this.el.presetState) {
      this.el.presetState.textContent = active ? active.name : 'custom';
      this.el.presetState.dataset.state = active ? 'ok' : 'custom';
      this.el.presetState.title = active
        ? `Active preset: ${active.name} — ${active.blurb}`
        : 'Custom settings: no preset matches the current values';
    }
    if (!this.el.presets) return;
    for (const btn of this.el.presets.querySelectorAll('[data-preset-btn]')) {
      btn.setAttribute('aria-pressed', String(Boolean(active && btn.dataset.presetBtn === active.id)));
    }
  }

  #markCustom(key) {
    const covered = PRESET_FEATURES.some((feature) => presetFeatureSetting(feature) === key);
    if (!covered || !this.cfg) return;
    if (this.cfg.preset !== 'custom') {
      this.cfg.preset = 'custom';
      this.#paintPresets();
    }
  }

  #syncControls() {
    const set = (el, value) => { if (el) el.value = String(value); };
    set(this.el.elo, this.cfg.targetElo);
    set(this.el.depthInput, this.cfg.maxDepth);
    set(this.el.movetime, this.cfg.moveTimeMs);
    set(this.el.slack, this.cfg.humanSlackCp);
    set(this.el.mint, this.cfg.minThinkMs);
    set(this.el.maxt, this.cfg.maxThinkMs);
    set(this.el.showLines, this.cfg.showLines);
    set(this.el.stopLosses, this.cfg.stopAfterLosses);
    set(this.el.sessionGames, this.cfg.sessionMaxGames);
    for (const sw of this.panel.querySelectorAll('[data-toggle]')) {
      const key = sw.dataset.toggle;
      const on = key === 'playHidden' ? !this.cfg.pauseWhenHidden : Boolean(this.cfg[key]);
      sw.setAttribute('aria-checked', String(on));
    }
    this.setTheme(this.cfg.theme || 'carbon');
    this.setRgbSpeed(this.cfg.rgbSpeed);
    this.#paintPresets();
  }

  applyPreset(id) {
    if (!applyPreset(this.cfg, id)) return false;
    this.#syncControls();
    if (this.handlers.settingsChanged) this.handlers.settingsChanged(this.cfg);
    else if (this.handlers.settingsApplied) this.handlers.settingsApplied(this.cfg);
    return true;
  }

  #wire() {
    const on = (el, type, fn) => el && el.addEventListener(type, fn);
    on(this.el.presets, 'click', (event) => {
      const btn = event.target && event.target.closest ? event.target.closest('[data-preset-btn]') : null;
      if (btn) this.applyPreset(btn.dataset.presetBtn);
    });
    on(this.el.egMoments, 'click', (event) => {
      const btn = event.target && event.target.closest ? event.target.closest('[data-moment-ply]') : null;
      if (btn) this.pickGraphPly(btn.dataset.momentPly);
    });
    on(this.el.egSvg, 'click', (event) => {
      const n = Array.isArray(this.evalPlies) ? this.evalPlies.length : 0;
      if (!n) return;
      const rect = this.el.egSvg.getBoundingClientRect();
      if (!rect || !rect.width) return;
      const ratio = Math.max(0, Math.min(1, (Number(event.clientX) - rect.left) / rect.width));
      this.pickGraphPly(this.evalPlies[Math.round(ratio * (n - 1))]);
    });
    on(this.el.moveLog, 'click', (event) => {
      const row = event.target && event.target.closest ? event.target.closest('.mlrow') : null;
      if (row) this.pickGraphPly(row.dataset.ply);
    });
    on(this.el.moveLog, 'keydown', (event) => {
      const row = event.target && event.target.closest ? event.target.closest('.mlrow') : null;
      if (!row) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      this.pickGraphPly(row.dataset.ply);
    });
    on(this.el.evalGraph, 'keydown', (event) => {
      const plies = Array.isArray(this.evalPlies) ? this.evalPlies : [];
      if (!plies.length) return;
      const key = event.key;
      if (key === 'Escape') {
        if (this.pickedPly !== null && this.pickedPly !== undefined) {
          event.preventDefault();
          this.#clearGraphPick();
        }
        return;
      }
      const lower = key.length === 1 ? key.toLowerCase() : key;
      const momentKey = lower === 'n' || ((lower === 'ArrowRight' || lower === 'ArrowLeft') && event.shiftKey);
      if (momentKey) {
        const moments = this.#keyMomentPlies();
        if (!moments.length) return;
        event.preventDefault();
        const current = this.pickedPly === null || this.pickedPly === undefined ? null : Number(this.pickedPly);
        const forward = lower === 'n' ? !event.shiftKey : lower === 'ArrowRight';
        let next;
        if (forward) next = moments.find((ply) => current === null || ply > current);
        else {
          for (let i = moments.length - 1; i >= 0; i -= 1) {
            if (current === null || moments[i] < current) { next = moments[i]; break; }
          }
        }
        if (next === undefined) next = forward ? moments[0] : moments[moments.length - 1];
        this.pickGraphPly(next);
        return;
      }
      const nextKey = lower === 'ArrowRight' || lower === 'j';
      const prevKey = lower === 'ArrowLeft' || lower === 'k';
      if (!nextKey && !prevKey && key !== 'Home' && key !== 'End') return;
      event.preventDefault();
      const at = this.pickedPly === null || this.pickedPly === undefined ? -1 : plies.indexOf(Number(this.pickedPly));
      let next;
      if (key === 'Home') next = 0;
      else if (key === 'End') next = plies.length - 1;
      else if (prevKey) next = at < 0 ? plies.length - 1 : Math.max(0, at - 1);
      else next = at < 0 ? 0 : Math.min(plies.length - 1, at + 1);
      this.pickGraphPly(plies[next]);
    });
    on(this.el.clockPreset, 'click', () => {
      const id = this.el.clockPreset.dataset.preset;
      if (id) this.applyPreset(id);
    });
    on(this.el.doctorBtn, 'click', () => this.paintDoctor());
    on(this.el.nextBtn, 'click', () => {
      const next = this.lastNext;
      if (!next || !this.el.statsOpening) return;
      this.el.statsOpening.value = next.opening;
      this.render(this.lastView);
      this.el.statsOpening.focus();
    });
    on(this.el.filterClear, 'click', () => {
      if (!this.el.statsOpening) return;
      this.el.statsOpening.value = 'all';
      this.render(this.lastView);
      this.el.statsOpening.focus();
    });
    on(this.el.mode, 'click', () => this.setMode(this.cfg.panelMode === 'advanced' ? 'simple' : 'advanced'));
    on(this.el.statsNav, 'click', (event) => {
      const btn = event.target && event.target.closest ? event.target.closest('[data-jump]') : null;
      if (btn) this.jumpStats(btn.dataset.jump);
    });
    on(this.el.auto, 'click', () => this.handlers.resumeAuto());
    on(this.el.stop, 'click', () => this.handlers.stop());
    on(this.el.afk, 'click', () => this.handlers.toggleAfk());
    on(this.el.hide, 'click', () => this.handlers.hide());
    on(this.el.min, 'click', () => this.toggleCollapsed());
    on(this.el.checkNow, 'click', () => {
      if (this.handlers.checkUpdate) this.handlers.checkUpdate();
    });

    on(this.el.update, 'click', () => {
      if (this.handlers.openUpdate) this.handlers.openUpdate();
    });
    on(this.el.copyReport, 'click', () => {
      if (this.handlers.copyReport) this.handlers.copyReport();
    });
    on(this.el.copyDay, 'click', () => {
      if (this.handlers.copyDay) this.handlers.copyDay();
    });
    on(this.el.copyBackup, 'click', () => {
      if (this.handlers.copyBackup) this.handlers.copyBackup();
    });
    on(this.el.restoreBackup, 'click', () => {
      if (this.handlers.restoreBackup) this.handlers.restoreBackup();
    });
    on(this.el.copyStats, 'click', () => {
      if (this.handlers.copyStats) this.handlers.copyStats();
    });
    on(this.el.copyDrills, 'click', () => {
      if (this.handlers.copyDrills) this.handlers.copyDrills();
    });
    on(this.el.retryShow, 'click', () => this.#retryShowAnswer());
    on(this.el.retryNext, 'click', () => this.#retryNextPuzzle());
    on(this.el.retryBoard, 'click', (event) => {
      const cell = event.target && event.target.closest ? event.target.closest('.retry-cell') : null;
      if (cell && cell.dataset.sq) this.#retryClick(cell.dataset.sq);
    });
    on(this.el.threatNo, 'click', () => this.#threatNoThreat());
    on(this.el.threatShow, 'click', () => this.#threatShowAnswer());
    on(this.el.threatNext, 'click', () => this.#threatNextPuzzle());
    on(this.el.threatBoard, 'click', (event) => {
      const cell = event.target && event.target.closest ? event.target.closest('.retry-cell') : null;
      if (cell && cell.dataset.sq) this.#threatClick(cell.dataset.sq);
    });
    on(this.el.safeSafe, 'click', () => this.#safeAnswer('safe'));
    on(this.el.safeBlunder, 'click', () => this.#safeAnswer('blunder'));
    on(this.el.safeShow, 'click', () => this.#safeShowAnswer());
    on(this.el.safeNext, 'click', () => this.#safeNextQuestion());
    on(this.el.bookShow, 'click', () => this.#bookShowAnswer());
    on(this.el.bookNext, 'click', () => this.#bookNextQuestion());
    on(this.el.bookOptions, 'click', (event) => {
      const btn = event.target && event.target.closest ? event.target.closest('.book-option') : null;
      if (btn && btn.dataset.san) this.#bookPick(btn.dataset.san);
    });
    on(this.el.copyReviews, 'click', () => {
      if (this.handlers.copyReviews) this.handlers.copyReviews();
    });
    on(this.el.copyStatsJson, 'click', () => {
      if (this.handlers.copyStatsJson) this.handlers.copyStatsJson();
    });
    const refilter = () => this.render(this.lastView);
    on(this.el.statsColor, 'change', refilter);
    on(this.el.statsOpening, 'change', refilter);
    on(this.el.openingSort, 'click', () => {
      const score = this.el.openingSort.dataset.mode !== 'score';
      this.el.openingSort.dataset.mode = score ? 'score' : 'leaks';
      this.el.openingSort.setAttribute('aria-pressed', String(score));
      this.el.openingSort.textContent = score ? 'by leaks' : 'by score';
      this.render(this.lastView);
    });
    on(this.el.treeBack, 'click', () => {
      this.treePath = Array.isArray(this.treePath) ? this.treePath.slice(0, -1) : [];
      this.render(this.lastView);
    });
    on(this.el.treeStart, 'click', () => {
      this.treePath = [];
      this.render(this.lastView);
    });
    on(this.el.copyFen, 'click', () => {
      if (this.handlers.copyFen) this.handlers.copyFen();
    });
    on(this.el.copyPgn, 'click', () => {
      if (this.handlers.copyPgn) this.handlers.copyPgn();
    });
    on(this.el.copyAnnotated, 'click', () => {
      if (this.handlers.copyAnnotated) this.handlers.copyAnnotated();
    });
    on(this.el.exportPgn, 'click', () => {
      if (this.handlers.exportPgn) this.handlers.exportPgn();
    });
    on(this.el.copyArchive, 'click', () => {
      if (this.handlers.copyArchive) this.handlers.copyArchive();
    });
    on(this.el.head, 'dblclick', () => this.toggleCollapsed());

    this.#wireTabs();

    for (const btn of this.panel.querySelectorAll('[data-theme-btn]')) {
      on(btn, 'click', () => {
        this.cfg.theme = btn.dataset.themeBtn;
        this.setTheme(this.cfg.theme);
        this.handlers.settingsApplied(this.cfg);
      });
    }

    // One clear control next to the swatch rail: the rail picks an accent, this
    // button picks light or dark. Its label names the theme it switches to.
    on(this.el.themeToggle, 'click', () => {
      this.cfg.theme = this.cfg.theme === 'paper' ? 'carbon' : 'paper';
      this.setTheme(this.cfg.theme);
      this.handlers.settingsApplied(this.cfg);
    });

    // RGB cycle speed: normal (6 s) -> fast (3 s) -> slow (12 s). It only
    // changes how fast the RGB skin turns its hue; fixed themes do not move.
    on(this.el.rgbSpeed, 'click', () => {
      this.cfg.rgbSpeed = rgbSpeedNext(this.cfg.rgbSpeed);
      this.setRgbSpeed(this.cfg.rgbSpeed);
      this.handlers.settingsApplied(this.cfg);
    });

    for (const sw of this.panel.querySelectorAll('[data-toggle]')) {
      on(sw, 'click', () => {
        const key = sw.dataset.toggle;
        if (key === 'playHidden') {
          this.cfg.pauseWhenHidden = !this.cfg.pauseWhenHidden;
          sw.setAttribute('aria-checked', String(!this.cfg.pauseWhenHidden));
          this.#markCustom('pauseWhenHidden');
        } else {
          this.cfg[key] = !this.cfg[key];
          sw.setAttribute('aria-checked', String(Boolean(this.cfg[key])));
          this.#markCustom(key);
        }
        this.handlers.settingsApplied(this.cfg);
        if (key === 'afkKeepAlive') this.handlers.toggleAfk(this.cfg);
      });
    }

    const bindNumber = (el, key, affectsSearch) => {
      if (!el) return;
      el.value = String(this.cfg[key]);
      on(el, 'change', () => {
        this.cfg[key] = clampInt(el.value, Number(el.min), Number(el.max), this.cfg[key]);
        el.value = String(this.cfg[key]);
        // The two delay bounds are one range: moving one past the other must
        // move the other too, or the saved pair is invalid until the reload.
        if (this.cfg.maxThinkMs < this.cfg.minThinkMs) {
          if (key === 'minThinkMs') {
            this.cfg.maxThinkMs = this.cfg.minThinkMs;
            if (this.el.maxt) this.el.maxt.value = String(this.cfg.maxThinkMs);
          } else if (key === 'maxThinkMs') {
            this.cfg.minThinkMs = this.cfg.maxThinkMs;
            if (this.el.mint) this.el.mint.value = String(this.cfg.minThinkMs);
          }
        }
        this.#markCustom(key);
        if (affectsSearch) this.handlers.settingsChanged(this.cfg);
        else this.handlers.settingsApplied(this.cfg);
      });
    };
    // Only the four knobs that change the search restart it; the rest are
    // display or pacing and must not throw away the running analysis.
    for (const key of ['targetElo', 'maxDepth', 'moveTimeMs']) {
      bindNumber(this.el[{ targetElo: 'elo', maxDepth: 'depthInput', moveTimeMs: 'movetime' }[key]], key, true);
    }
    for (const [el, key] of [[this.el.mint, 'minThinkMs'], [this.el.maxt, 'maxThinkMs'], [this.el.slack, 'humanSlackCp'], [this.el.showLines, 'showLines'], [this.el.stopLosses, 'stopAfterLosses'], [this.el.sessionGames, 'sessionMaxGames']]) {
      bindNumber(el, key, false);
    }

    this.#drag();
    this.#resize();
  }

  #positionLimits() {
    // offsetWidth is 0 before layout; the CSS width is the honest fallback.
    const width = this.panel.offsetWidth || 360;
    return {
      maxLeft: Math.max(8, window.innerWidth - width - 8),
      maxTop: Math.max(8, window.innerHeight - 44),
    };
  }

  #placePanel(left, top, remember = true) {
    const { maxLeft, maxTop } = this.#positionLimits();
    const x = clamp(Math.round(left), 8, maxLeft);
    const y = clamp(Math.round(top), 8, maxTop);
    this.panel.style.right = 'auto';
    this.panel.style.left = `${x}px`;
    this.panel.style.top = `${y}px`;
    if (remember) {
      this.cfg.panelX = x;
      this.cfg.panelY = y;
    }
    return { left: x, top: y };
  }

  #savePosition() {
    this.handlers.settingsApplied(this.cfg);
  }

  #restorePosition() {
    if (!Number.isFinite(this.cfg.panelX) || !Number.isFinite(this.cfg.panelY)) return;
    this.#placePanel(this.cfg.panelX, this.cfg.panelY);
  }

  #resetPosition() {
    this.panel.style.left = '';
    this.panel.style.top = '';
    this.panel.style.right = '';
    this.cfg.panelX = null;
    this.cfg.panelY = null;
    this.#savePosition();
  }

  // The size shows while the corner is stretched and disappears on release:
  // it is a hint, not a permanent value that covers a card.
  #showSize(width, height, ms) {
    const hint = this.el.sizeHint;
    if (!hint) return;
    const label = panelSizeLabel(width, height);
    if (!label) return;
    hint.textContent = label;
    hint.hidden = false;
    hint.setAttribute('data-open', 'true');
    // The handle is already a separator; announcing the current size stops the
    // screen reader from saying only "Resize the panel" while dragging.
    const handle = this.el.resize;
    if (handle) {
      handle.setAttribute('aria-valuenow', String(Math.round(width)));
      handle.setAttribute('aria-valuetext', `${Math.round(width)} by ${Math.round(height)} pixels`);
    }
    if (this.sizeHintTimer) clearTimeout(this.sizeHintTimer);
    this.sizeHintTimer = ms ? setTimeout(() => this.#hideSize(), ms) : null;
  }

  #hideSize() {
    if (this.sizeHintTimer) clearTimeout(this.sizeHintTimer);
    this.sizeHintTimer = null;
    // The handle is cleared before the hint is read: if the hint were missing,
    // the old announced size would stay on the separator.
    const handle = this.el.resize;
    if (handle) {
      handle.removeAttribute('aria-valuenow');
      handle.removeAttribute('aria-valuetext');
    }
    const hint = this.el.sizeHint;
    if (!hint) return;
    hint.hidden = true;
    hint.setAttribute('data-open', 'false');
  }

  #applySize(width, height) {
    const size = panelSizeFor(width, height, window.innerWidth, window.innerHeight);
    if (size.width === null || size.height === null) return null;
    this.panel.style.width = `${size.width}px`;
    this.panel.style.height = `${size.height}px`;
    this.cfg.panelW = size.width;
    this.cfg.panelH = size.height;
    return size;
  }

  // The screen rules the paint but does not erase the chosen size: when the
  // window shrinks the panel fits, and when it grows back the saved size returns.
  #previewSize(width, height) {
    const size = panelSizeFor(width, height, window.innerWidth, window.innerHeight);
    if (size.width === null || size.height === null) return null;
    this.panel.style.width = `${size.width}px`;
    this.panel.style.height = `${size.height}px`;
    return size;
  }

  #restoreSize() {
    if (!Number.isFinite(this.cfg.panelW) || !Number.isFinite(this.cfg.panelH)) return;
    this.#previewSize(this.cfg.panelW, this.cfg.panelH);
  }

  #clearSize() {
    this.panel.style.width = '';
    this.panel.style.height = '';
    this.cfg.panelW = null;
    this.cfg.panelH = null;
  }

  // The corner drags with the pointer and double-click returns to the
  // automatic size. The size is saved with the rest of the settings, and the
  // screen edge rules: it is never larger than the window.
  #resize() {
    const handle = this.el.resize;
    if (!handle) return;
    let resizing = false;
    let moved = false;
    let sx = 0;
    let sy = 0;
    let ow = 0;
    let oh = 0;
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = this.panel.getBoundingClientRect();
      resizing = true;
      moved = false;
      sx = e.clientX;
      sy = e.clientY;
      ow = rect.width;
      oh = rect.height;
      handle.setPointerCapture?.(e.pointerId);
      this.#showSize(rect.width, rect.height);
    });
    window.addEventListener('pointermove', (e) => {
      if (!resizing) return;
      const size = panelSizeFor(ow + e.clientX - sx, oh + e.clientY - sy,
        window.innerWidth, window.innerHeight);
      this.panel.style.width = `${size.width}px`;
      this.panel.style.height = `${size.height}px`;
      this.#showSize(size.width, size.height);
      if (Math.abs(size.width - ow) > 1 || Math.abs(size.height - oh) > 1) moved = true;
    });
    window.addEventListener('pointercancel', () => {
      if (!resizing) return;
      resizing = false;
      this.#hideSize();
    });
    window.addEventListener('pointerup', () => {
      if (!resizing) return;
      resizing = false;
      this.#hideSize();
      if (!moved) return;
      const rect = this.panel.getBoundingClientRect();
      this.#applySize(rect.width, rect.height);
      if (Number.isFinite(this.cfg.panelX)) this.#placePanel(this.cfg.panelX, this.cfg.panelY);
      this.#savePosition();
    });
    handle.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.#clearSize();
      this.#hideSize();
      if (Number.isFinite(this.cfg.panelX)) this.#placePanel(this.cfg.panelX, this.cfg.panelY);
      this.#savePosition();
    });
    // The same corner from the keyboard: arrows 8 px, Shift 24, and Home to
    // the automatic size. Without focus on the handle the panel only resizes
    // with the pointer.
    handle.addEventListener('keydown', (e) => {
      const arrow = /^Arrow(Left|Right|Up|Down)$/.test(e.key);
      if (!arrow && e.key !== 'Home') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Home') {
        this.#clearSize();
        this.#hideSize();
        if (Number.isFinite(this.cfg.panelX)) this.#placePanel(this.cfg.panelX, this.cfg.panelY);
        this.#savePosition();
        return;
      }
      const rect = this.panel.getBoundingClientRect();
      const next = panelSizeKey(rect.width, rect.height, e.key, e.shiftKey,
        window.innerWidth, window.innerHeight);
      if (!next) return;
      this.#applySize(next.width, next.height);
      this.#showSize(next.width, next.height, 900);
      this.#savePosition();
    });
  }

  #drag() {
    let dragging = false;
    let moved = false;
    let sx = 0;
    let sy = 0;
    let ox = 0;
    let oy = 0;
    this.el.head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a')) return;
      dragging = true;
      moved = false;
      const r = this.panel.getBoundingClientRect();
      sx = e.clientX;
      sy = e.clientY;
      ox = r.left;
      oy = r.top;
      this.panel.style.right = 'auto';
      this.panel.style.left = `${ox}px`;
      this.panel.style.top = `${oy}px`;
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const maxLeft = Math.max(8, window.innerWidth - this.panel.offsetWidth - 8);
      const maxTop = Math.max(8, window.innerHeight - 40);
      const left = clamp(ox + e.clientX - sx, 8, maxLeft);
      const top = clamp(oy + e.clientY - sy, 8, maxTop);
      this.panel.style.left = `${left}px`;
      this.panel.style.top = `${top}px`;
      if (Math.abs(left - ox) > 1 || Math.abs(top - oy) > 1) moved = true;
    });
    window.addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false;
      if (!moved) return;
      const left = parseFloat(this.panel.style.left);
      const top = parseFloat(this.panel.style.top);
      if (!Number.isFinite(left) || !Number.isFinite(top)) return;
      this.#placePanel(left, top);
      this.#savePosition();
    });

    // The header is a keyboard control too: arrows move 8 px, Shift 24 and
    // Home returns the panel to its corner. The pointer and the keyboard share
    // placePanel/savePosition, so they cannot drift into two positions.
    const head = this.el.head;
    if (!head) return;
    head.tabIndex = 0;
    head.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight ArrowUp ArrowDown Home');
    head.setAttribute('aria-label', 'Panel header. Arrow keys move the panel, Shift moves 24 pixels, Home resets it.');
    head.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return;
      if (e.target !== head && e.target.closest && e.target.closest('button, a, input, select, textarea')) return;
      e.preventDefault();
      if (e.key === 'Home') {
        this.#resetPosition();
        return;
      }
      const step = e.shiftKey ? 24 : 8;
      const rect = this.panel.getBoundingClientRect();
      // Step from where the panel is visible, not from a stored corner the
      // current window may have clamped: a key must always move the panel.
      const baseLeft = rect.width > 0
        ? rect.left
        : (Number.isFinite(this.cfg.panelX) ? this.cfg.panelX : rect.left);
      const baseTop = rect.height > 0
        ? rect.top
        : (Number.isFinite(this.cfg.panelY) ? this.cfg.panelY : rect.top);
      let left = baseLeft;
      let top = baseTop;
      if (e.key === 'ArrowLeft') left -= step;
      else if (e.key === 'ArrowRight') left += step;
      else if (e.key === 'ArrowUp') top -= step;
      else top += step;
      this.#placePanel(left, top);
      this.#savePosition();
    });
  }

  // The rail is a real tablist, the same contract Nitro uses: one tab in the
  // tab order, arrows/Home/End move both the view and the focus, and the
  // active view is stored with the rest of the settings.
  #wireTabs() {
    const rail = this.el.rail;
    if (!rail) return;
    rail.setAttribute('role', 'tablist');
    rail.setAttribute('aria-label', 'Panel views');
    const tabs = [...rail.querySelectorAll('[data-tab-btn]')];
    for (const btn of tabs) {
      const name = btn.dataset.tabBtn;
      const view = this.panel.querySelector(`.v-${name}`);
      if (view) {
        view.id = `cw-view-${name}`;
        view.setAttribute('role', 'tabpanel');
        view.setAttribute('aria-label', name.charAt(0).toUpperCase() + name.slice(1));
      }
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-controls', `cw-view-${name}`);
      btn.setAttribute('aria-selected', 'false');
      btn.tabIndex = -1;
      btn.addEventListener('click', () => this.setTab(name));
    }
    rail.addEventListener('keydown', (event) => {
      const btn = event.target && event.target.closest ? event.target.closest('[data-tab-btn]') : null;
      if (!btn) return;
      const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      const buttons = [...rail.querySelectorAll('[data-tab-btn]')];
      const current = buttons.indexOf(btn);
      if (current < 0) return;
      let next = current;
      if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = buttons.length - 1;
      else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (current + 1) % buttons.length;
      else next = (current - 1 + buttons.length) % buttons.length;
      event.preventDefault();
      event.stopPropagation();
      this.setTab(buttons[next].dataset.tabBtn);
      buttons[next].focus();
    });
  }

  setTheme(theme) {
    const name = THEME_NAMES[theme] ? theme : 'carbon';
    this.panel.dataset.theme = name;
    if (this.el.themeName) this.el.themeName.textContent = THEME_NAMES[name];
    for (const btn of this.panel.querySelectorAll('[data-theme-btn]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.themeBtn === name));
    }
    this.#paintThemeToggle();
  }

  setRgbSpeed(value) {
    const name = RGB_SPEEDS.includes(value) ? value : 'normal';
    this.panel.dataset.rgbSpeed = name;
    this.panel.style.setProperty('--nt-hue-period', rgbPeriod(name));
    const button = this.el.rgbSpeed;
    if (!button) return;
    button.textContent = `rgb: ${name}`;
    button.setAttribute('aria-pressed', String(name !== 'normal'));
    button.title = `RGB skin cycle speed: ${name} (${rgbPeriod(name)} per turn). Click for the next speed.`;
  }

  #paintThemeToggle() {
    const button = this.el.themeToggle;
    if (!button) return;
    const light = this.panel.dataset.theme === 'paper';
    button.textContent = light ? 'dark theme' : 'light theme';
    button.setAttribute('aria-pressed', String(light));
    button.title = light ? 'Switch to the dark theme' : 'Switch to the light theme';
  }

  #paintVerdict(top, offline, view) {
    const raw = top && top.evalText ? String(top.evalText) : '';
    const read = evalRead(raw);
    let state = read.state;
    let side = read.side;
    let phrase = read.phrase;
    let score = read.score || '–';
    if (!raw) {
      score = '–';
      if (offline) {
        state = 'error';
        side = 'Offline';
        phrase = 'the engine is not ready';
      } else if (Number(view.ply) > 0) {
        state = 'loading';
        side = 'Reading';
        phrase = 'waiting for the engine score';
      } else {
        state = 'idle';
        side = 'Waiting';
        phrase = 'open a game to read the position';
      }
    }
    // A ready verdict reads as one plain sentence: "White is clearly better",
    // "Black is winning", "White mates in 3" or "Level position". The side
    // word stays in the header, so the sentence never needs a second look.
    let sentence = phrase;
    if (read.state === 'ready') {
      if (side === 'Level') sentence = 'Level position';
      else if (side === 'White' || side === 'Black') {
        sentence = phrase.startsWith('mates in') ? `${side} ${phrase}` : `${side} is ${phrase}`;
      }
    }
    this.el.verdict.dataset.state = state;
    this.el.verdictSide.textContent = side;
    this.el.verdictText.textContent = sentence;
    this.el.verdictCp.textContent = score;
    this.el.verdictFill.style.width = `${read.state === 'ready' ? read.share : 50}%`;
    const material = typeof materialBalance === 'function'
      ? materialBalance(view && view.fen)
      : { side: '', text: 'no board' };
    const materialText = material && material.text && material.text !== 'no board' ? material.text : '–';
    if (this.el.verdictMaterial) {
      this.el.verdictMaterial.textContent = `material · ${materialText}`;
      this.el.verdictMaterial.dataset.side = material && material.side ? material.side : '';
    }
    const materialNote = materialText === '–' ? '' : ` Material ${materialText}.`;
    this.el.verdict.setAttribute('aria-label',
      `Position verdict: ${side}${phrase ? `, ${phrase}` : ''}${score !== '–' ? `, ${score}` : ''}.${materialNote}`);
    this.#paintEvalGraph(read, view);
  }

  // The graph keeps one point per scored position, oldest first, and the last
  // point is the live score. A new game (ply 0) starts a new line. Clicking
  // the graph or a key-moment chip picks that scored position and marks its
  // move row, the same "click the graph to go to that move" read as a review.
  #paintEvalGraph(read, view) {
    const box = this.el.evalGraph;
    if (!box) return;
    const ready = read.state === 'ready';
    if (!ready) {
      box.dataset.state = 'idle';
      box.dataset.marks = '0';
      if (this.el.egMarks) this.el.egMarks.textContent = '';
      if (this.el.egMoments) {
        this.el.egMoments.textContent = '';
        this.el.egMoments.hidden = true;
      }
      this.pickedPly = null;
      this.#clearGraphPick();
      this.el.egNow.textContent = '–';
      box.setAttribute('aria-label', 'Winning chances over the game: waiting for a board');
      return;
    }
    if (Number(view && view.ply) === 0) {
      this.evalHistory = [];
      this.evalPlies = [];
      this.pickedPly = null;
    }
    if (!Array.isArray(this.evalHistory)) this.evalHistory = [];
    if (!Array.isArray(this.evalPlies)) this.evalPlies = [];
    const share = Math.max(0, Math.min(100, Number(read.share) || 50));
    const last = this.evalHistory[this.evalHistory.length - 1];
    if (last === undefined || Math.abs(last - share) > 0.4) {
      this.evalHistory.push(share);
      this.evalPlies.push(Number(view && view.ply) || 0);
    }
    if (this.evalHistory.length > 80) {
      this.evalHistory.shift();
      this.evalPlies.shift();
    }
    const hist = this.evalHistory;
    const n = hist.length;
    const x = (i) => (n === 1 ? 200 : (i / (n - 1)) * 200);
    const y = (v) => 44 - (v / 100) * 44;
    const points = hist.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    this.el.egLine.setAttribute('points', points);
    this.el.egArea.setAttribute('d', `M0,44 L${points.split(' ').join(' L')} L200,44 Z`);
    this.el.egDot.style.transform = `translate(${x(n - 1).toFixed(1)}px, ${y(hist[n - 1]).toFixed(1)}px)`;
    this.el.egNow.textContent = `${Math.round(share)}%`;
    box.dataset.state = 'ready';
    const log = Array.isArray(view && view.moveLog) ? view.moveLog : [];
    this.lastGraphLog = log;
    // Key moments: a tick under the curve marks each graded mistake or
    // blunder (50 cp or more) at the scored position where it happened, the
    // same "click the steepest drops" read as a chess review graph.
    let marks = 0;
    if (this.el.egMarks) {
      this.el.egMarks.textContent = '';
      for (const move of log) {
        const loss = Number(move && move.loss);
        if (!Number.isFinite(loss) || loss < 50) continue;
        const at = this.evalPlies.indexOf(Number(move.ply));
        if (at < 0) continue;
        const tick = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        tick.setAttribute('class', `eg-mark ${loss >= 100 ? 'bad' : 'warn'}`);
        tick.setAttribute('x1', x(at).toFixed(1));
        tick.setAttribute('x2', x(at).toFixed(1));
        tick.setAttribute('y1', '40');
        tick.setAttribute('y2', '46');
        this.el.egMarks.appendChild(tick);
        marks += 1;
      }
    }
    box.dataset.marks = String(marks);
    box.setAttribute('aria-label',
      `Winning chances over the game: ${Math.round(share)}% for the better side, ${n} scored position${n === 1 ? '' : 's'}${marks ? `, ${marks} key moment${marks === 1 ? '' : 's'}` : ''}.`);
    this.#paintGraphMoments(log);
    if (this.pickedPly !== null && this.pickedPly !== undefined && this.evalPlies.includes(Number(this.pickedPly))) {
      this.pickGraphPly(this.pickedPly);
    } else {
      this.#clearGraphPick();
    }
  }

  #clearGraphPick() {
    this.pickedPly = null;
    const box = this.el.evalGraph;
    if (box) {
      delete box.dataset.pick;
      const base = (box.getAttribute('aria-label') || '').replace(/ Selected .*$/, '');
      box.setAttribute('aria-label', base);
    }
    if (this.el.egCursor) this.el.egCursor.classList.remove('on');
    if (this.el.egPick) {
      this.el.egPick.textContent = '';
      this.el.egPick.hidden = true;
      delete this.el.egPick.dataset.tone;
    }
    if (this.el.egMoments) {
      for (const btn of this.el.egMoments.querySelectorAll('.eg-moment')) btn.setAttribute('aria-pressed', 'false');
    }
    this.#applyMomentFocus();
  }

  #applyMomentFocus() {
    const box = this.el.moveLog;
    if (!box) return;
    for (const row of box.querySelectorAll('.mlrow')) {
      const on = this.pickedPly !== null && this.pickedPly !== undefined && Number(row.dataset.ply) === Number(this.pickedPly);
      row.classList.toggle('moment-focus', on);
      row.setAttribute('aria-current', on ? 'true' : 'false');
    }
  }

  #keyMomentPlies() {
    const log = Array.isArray(this.lastGraphLog) ? this.lastGraphLog : [];
    const plies = new Set();
    for (const move of log) {
      const loss = Number(move && move.loss);
      if (!Number.isFinite(loss) || loss < 50) continue;
      const ply = Number(move && move.ply);
      if (this.evalPlies.includes(ply)) plies.add(ply);
    }
    return [...plies].sort((a, b) => a - b);
  }

  #paintGraphMoments(log) {
    const box = this.el.egMoments;
    if (!box) return;
    box.textContent = '';
    const moments = (Array.isArray(log) ? log : [])
      .filter((move) => move && Number.isFinite(Number(move.loss)) && Number(move.loss) >= 50
        && this.evalPlies.includes(Number(move.ply)))
      .sort((a, b) => Number(b.loss) - Number(a.loss) || Number(a.ply) - Number(b.ply));
    const shown = moments.slice(0, 3);
    for (const move of shown) {
      const loss = Math.round(Number(move.loss));
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `eg-moment ${loss >= 100 ? 'bad' : 'warn'}`;
      btn.dataset.momentPly = String(move.ply);
      btn.setAttribute('aria-pressed', String(this.pickedPly !== null && Number(this.pickedPly) === Number(move.ply)));
      btn.textContent = `${moveNumberLabel(move.ply, move.side)} ${move.san || '–'} · -${loss} cp`;
      btn.title = `Show this key moment: ${moveNumberLabel(move.ply, move.side)} ${move.san || ''} lost ${loss} cp`;
      box.appendChild(btn);
    }
    if (moments.length > shown.length) {
      const more = document.createElement('span');
      more.className = 'eg-more';
      more.textContent = `+${moments.length - shown.length} more`;
      box.appendChild(more);
    }
    box.hidden = shown.length === 0;
  }

  pickGraphPly(ply) {
    const wanted = Number(ply);
    const at = Array.isArray(this.evalPlies) ? this.evalPlies.indexOf(wanted) : -1;
    if (at < 0 || !Array.isArray(this.evalHistory) || !this.evalHistory.length) return false;
    this.pickedPly = wanted;
    const n = this.evalHistory.length;
    const x = (n === 1 ? 200 : (at / (n - 1)) * 200).toFixed(1);
    const box = this.el.evalGraph;
    if (box) box.dataset.pick = String(wanted);
    if (this.el.egCursor) {
      this.el.egCursor.setAttribute('x1', x);
      this.el.egCursor.setAttribute('x2', x);
      this.el.egCursor.classList.add('on');
    }
    const log = Array.isArray(this.lastGraphLog) ? this.lastGraphLog : [];
    const move = log.find((entry) => entry && Number(entry.ply) === wanted);
    let text = `ply ${wanted} · ${Math.round(this.evalHistory[at])}%`;
    let tone = 'point';
    if (move && move.loss !== null && move.loss !== undefined && move.loss !== '' && Number.isFinite(Number(move.loss))) {
      const loss = Math.round(Number(move.loss));
      const quality = moveQuality(loss);
      text = `${moveNumberLabel(move.ply, move.side)} ${move.san || '–'} · ${quality ? quality.label : 'unrated'} · ${loss ? `-${loss}` : '0'} cp`;
      tone = quality ? quality.tone : 'point';
    }
    if (this.el.egPick) {
      this.el.egPick.textContent = text;
      this.el.egPick.dataset.tone = tone;
      this.el.egPick.hidden = false;
    }
    if (box) {
      const base = (box.getAttribute('aria-label') || '').replace(/ Selected .*$/, '').replace(/\.$/, '');
      box.setAttribute('aria-label', `${base}. Selected ${text}.`);
    }
    for (const btn of this.el.egMoments ? this.el.egMoments.querySelectorAll('.eg-moment') : []) {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.momentPly) === wanted));
    }
    this.#applyMomentFocus();
    if (this.el.moveLog) {
      const row = [...this.el.moveLog.querySelectorAll('.mlrow')].find((item) => Number(item.dataset.ply) === wanted);
      if (row && typeof row.scrollIntoView === 'function') {
        try { row.scrollIntoView({ block: 'nearest' }); } catch (error) { /* jsdom has no layout */ }
      }
    }
    return true;
  }

  // One plain line under the verdict: what the best arrow does, in words.
  // Empty analysis falls back to the same idle copy the verdict uses.
  #paintExplain(v, top, offline) {
    const box = this.el.explain;
    if (!box) return;
    let text = top && typeof v.explain === 'string' ? v.explain : '';
    if (!text) {
      if (offline) text = 'the engine is not ready';
      else if (top) text = 'waiting for a move in words';
      else if (Number(v.ply) > 0) text = 'waiting for the engine score';
      else text = 'open a game to read the move';
    }
    if (box.textContent !== text) box.textContent = text;
    const dup = Boolean(this.el.verdictText && this.el.verdictText.textContent === text);
    if (box.dataset.dup !== String(dup)) box.dataset.dup = String(dup);
  }

  // One line above the move list: how many moves fell in each quality band and
  // which single move cost the most. A move with no price is not a clean move,
  // so it stays out of every band; an all-clean game still names its worst.
  #paintMoveSummary(entries) {
    const box = this.el.moveLogSummary;
    if (!box) return;
    const summary = moveLogSummary(entries);
    if (!summary.scored) {
      box.textContent = 'no graded move yet';
      box.dataset.state = 'empty';
      box.setAttribute('aria-label', 'Game quality: no graded move yet');
      return;
    }
    const bands = ['clean', 'good', 'inaccuracy', 'mistake', 'blunder']
      .filter((key) => summary[key] > 0)
      .map((key) => `${summary[key]} ${key}`);
    const tricky = summary.tricky ? `${summary.tricky} tricky` : '';
    const worst = summary.worst
      ? `worst ${moveNumberLabel(summary.worst.ply, summary.worst.side)} ${summary.worst.san || '–'} · ${summary.worst.loss} cp`
      : '';
    box.textContent = [...bands, tricky, worst].filter(Boolean).join(' · ');
    box.dataset.state = 'rated';
    const spoken = [...bands, tricky].filter(Boolean).join(', ');
    box.setAttribute('aria-label', summary.worst
      ? `Game quality: ${spoken}. Worst move ${moveNumberLabel(summary.worst.ply, summary.worst.side)} ${summary.worst.san || 'unrated'} lost ${summary.worst.loss} centipawns.`
      : `Game quality: ${spoken}.`);
  }

  // How much better the best move is than the second line, under the lines it
  // compares. A missing second line is a waiting line, not a guess.
  #paintConfidence(conf) {
    const box = this.el.confidence;
    if (!box) return;
    const text = conf && typeof conf.text === 'string' ? conf.text : '';
    if (!text) {
      box.textContent = 'confidence · waiting for a second line';
      box.dataset.state = 'empty';
      box.removeAttribute('title');
      box.setAttribute('aria-label', 'Move confidence: waiting for a second line');
      return;
    }
    box.textContent = text;
    box.dataset.state = conf.label === 'clear' || conf.label === 'forced mate' ? 'clear' : 'ready';
    box.title = 'How much better the best move is than the second line. Clear from 1.0, small edge from 0.4, close call below 0.4.';
    box.setAttribute('aria-label', `Move confidence: ${text}`);
  }

  // Win, draw and loss chances for the best line, from the engine WDL table.
  // The engine only sends it when it supports UCI_ShowWDL; a missing table is
  // said out loud instead of being drawn as 33/33/33.
  #paintWdl(wdl, top) {
    const box = this.el.wdl;
    if (!box) return;
    const ok = wdl && Number.isFinite(wdl.white) && Number.isFinite(wdl.draw) && Number.isFinite(wdl.black);
    if (!ok) {
      box.textContent = top ? 'chances · no wdl from this engine' : 'chances · waiting for the engine';
      box.dataset.state = 'empty';
      box.removeAttribute('title');
      box.setAttribute('aria-label', 'Win, draw and loss chances: waiting for the engine');
      return;
    }
    const white = Math.round(wdl.white);
    const draw = Math.round(wdl.draw);
    const black = Math.round(wdl.black);
    box.textContent = `chances · white ${white}% · draw ${draw}% · black ${black}%`;
    box.dataset.state = 'ready';
    box.title = 'Win, draw and loss chances for the best line, from the engine WDL table.';
    box.setAttribute('aria-label', `Win, draw and loss chances: white ${white} percent, draw ${draw} percent, black ${black} percent`);
  }

  // Accuracy for both sides from the lichess win% curve. Null is a missing
  // sample, not zero: a game with no measured pair shows a dash.
  #paintAccuracy(acc) {
    const a = acc && typeof acc === 'object' ? acc : {};
    const fmt = (value) => (typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)}%` : '–');
    if (this.el.accYou) this.el.accYou.textContent = fmt(a.you);
    if (this.el.accOpp) this.el.accOpp.textContent = fmt(a.opp);
    if (this.el.moveAcc) {
      const label = typeof a.you === 'number' || typeof a.opp === 'number'
        ? `Accuracy this game. You ${fmt(a.you)}. Rival ${fmt(a.opp)}.`
        : 'Accuracy this game: waiting for measured moves';
      this.el.moveAcc.setAttribute('aria-label', label);
    }
  }

  // The Moves card keeps every move of this game that landed: newest first,
  // its SAN and the quality the centipawns earned. A decided position is never
  // priced, so those rows say "unrated" instead of a clean they did not earn.
  #paintMoveLog(log) {
    const box = this.el.moveLog;
    if (!box) return;
    const entries = Array.isArray(log) ? log : [];
    const key = entries.map((e) => `${e.ply}|${e.side}|${e.san}|${e.loss}|${e.opening || ''}`).join(';');
    if (this.moveLogKey === key) return;
    this.moveLogKey = key;
    const count = this.el.moveLogCount;
    if (count) count.textContent = entries.length ? `${entries.length} this game` : 'graded live';
    this.#paintMoveSummary(entries);
    box.textContent = '';
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no move played yet';
      box.appendChild(empty);
      box.setAttribute('aria-label', 'Your graded moves in this game: none yet');
      return;
    }
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const e = entries[i] || {};
      const row = document.createElement('div');
      row.className = 'mlrow';
      row.dataset.ply = String(e.ply ?? '');
      row.dataset.side = String(e.side || '');
      row.tabIndex = 0;
      row.setAttribute('role', 'listitem');
      row.setAttribute('aria-current', 'false');
      const num = document.createElement('b');
      num.textContent = moveNumberLabel(e.ply, e.side);
      const san = document.createElement('span');
      san.className = 'msan';
      san.textContent = String(e.san || '–');
      // Opening name after this move, while the game is still in the book.
      const op = document.createElement('span');
      op.className = 'mop';
      op.textContent = typeof e.opening === 'string' ? e.opening : '';
      const q = moveQuality(e.loss);
      const chip = document.createElement('span');
      chip.className = `mq${q ? ` ${q.tone}` : ''}`;
      chip.textContent = q ? q.label : 'unrated';
      row.dataset.tone = q ? q.tone : '';
      const cp = document.createElement('span');
      cp.className = 'mcp';
      const scored = e.loss !== null && e.loss !== undefined && Number.isFinite(Number(e.loss));
      cp.textContent = scored ? `${Math.round(Number(e.loss))} cp` : '–';
      row.append(num, san, op, chip, cp);
      if (op.textContent) row.title = `${moveNumberLabel(e.ply, e.side)} ${e.san || ''} · ${op.textContent}`;
      box.appendChild(row);
    }
    box.setAttribute('aria-label', `Your graded moves in this game, newest first: ${entries.length}`);
  }

  // The post-game review card: the last finished game at a glance and a flat
  // error strip over the last reviewed games. All text is lowercase labels and
  // mono numbers, like the rest of the panel; no gradients and no animation.
  // Who is winning, move by move: an SVG area chart in White's centipawns.
  // During a game it draws the live graded log (plus the engine read of the
  // position on the board); after the game it draws the curve stored with the
  // review, so it survives a reload. Errors are dotted and the tip is marked.
  #paintEvalChart(rep) {
    const box = this.el.evalChart;
    if (!box) return;
    const NS = 'http://www.w3.org/2000/svg';
    const view = this.lastView || {};
    const liveLog = Array.isArray(view.moveLog)
      ? view.moveLog.filter((e) => e && Number.isFinite(e.beforeCp) && Number.isFinite(e.afterCp))
      : [];
    const stored = rep && rep.review && Array.isArray(rep.review.curve) ? rep.review.curve : [];
    const live = liveLog.length > 0;
    const curve = live ? evalCurvePoints(liveLog, { liveCp: view.liveEval }) : evalCurvePoints(stored);
    const points = curve.points;
    if (points.length < 2) {
      if (this.evalKey !== 'empty') {
        this.evalKey = 'empty';
        const empty = document.createElement('div');
        empty.className = 'review-empty';
        empty.textContent = 'eval graph: no graded moves yet';
        box.replaceChildren(empty);
      }
      box.setAttribute('aria-label', 'Evaluation graph: no graded moves yet');
      return;
    }
    const key = (live ? 'L' : 'S') + points.map((p) => `${p.ply}:${p.cp}${p.live ? '!' : ''}`).join('|')
      + '#' + curve.marks.map((m) => `${m.ply}:${m.label}`).join(',');
    if (this.evalKey === key) return;
    this.evalKey = key;
    const maxPly = Math.max(1, points[points.length - 1].ply);
    const X = (ply) => (Math.max(0, ply) / maxPly) * 100;
    const Y = (cp) => 22 - (cp / 1000) * 19;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 44');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const add = (name, attrs) => {
      const node = document.createElementNS(NS, name);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      svg.appendChild(node);
      return node;
    };
    const whitePts = points.map((p) => `${X(p.ply).toFixed(2)},${Y(Math.max(0, p.cp)).toFixed(2)}`).join(' ');
    const blackPts = points.map((p) => `${X(p.ply).toFixed(2)},${Y(Math.min(0, p.cp)).toFixed(2)}`).join(' ');
    add('polygon', { class: 'ec-white', points: `0,22 ${whitePts} 100,22` });
    add('polygon', { class: 'ec-black', points: `0,22 ${blackPts} 100,22` });
    add('line', { class: 'ec-mid', x1: 0, x2: 100, y1: 22, y2: 22 });
    add('polyline', { class: 'ec-line', points: points.map((p) => `${X(p.ply).toFixed(2)},${Y(p.cp).toFixed(2)}`).join(' ') });
    for (const m of curve.marks) {
      const dot = add('circle', {
        class: m.label === 'inaccuracy' ? 'ec-mark warn' : 'ec-mark',
        cx: X(m.ply).toFixed(2),
        cy: Y(m.cp).toFixed(2),
        r: 1.5
      });
      const title = document.createElementNS(NS, 'title');
      title.textContent = `ply ${m.ply}${m.san ? ` ${m.san}` : ''} · ${m.label}`;
      dot.appendChild(title);
    }
    const tip = points[points.length - 1];
    add('circle', { class: 'ec-live', cx: X(tip.ply).toFixed(2), cy: Y(tip.cp).toFixed(2), r: 1.9 });
    box.replaceChildren(svg);
    const lead = Math.abs(tip.cp) / 100;
    const side = tip.cp >= 0 ? 'white' : 'black';
    box.setAttribute('aria-label', `Evaluation graph: ${side} ahead by ${lead.toFixed(1)} after ${tip.ply} ${tip.ply === 1 ? 'ply' : 'plies'}${live ? ', live' : ''}`);
    box.title = `${live ? 'Live evaluation' : 'Evaluation'} from White's side: ${tip.cp >= 0 ? '+' : '-'}${lead.toFixed(1)} after ${tip.ply} ${tip.ply === 1 ? 'ply' : 'plies'}. Above the line White is winning, below it Black. Dots mark your inaccuracies, mistakes and blunders.`;
  }

  #paintReview(rep, history) {
    const review = rep && rep.review && typeof rep.review === 'object' ? rep.review : null;
    this.#paintEvalChart(rep);
    const rows = Array.isArray(history) ? history : [];
    this.el.reviewGame.textContent = rep && rep.result
      ? `${rep.result}${rep.at ? ` · ${eventLabel(rep.at, Date.now())}` : ''}`
      : 'none yet';
    // Peak lead is a report field, not a review field: it is shown with or
    // without a graded move list, because the engine read the position either way.
    const peak = rep && Number.isFinite(rep.peakCp) ? rep.peakCp : null;
    this.el.reviewPeak.textContent = peak === null ? '–' : leadText(peak);
    this.el.reviewPeak.title = peak === null
      ? 'No engine read on your turns in the last finished game.'
      : `Best position in the last finished game from your side: ${leadText(peak)}. A lead of +3.0 or more counts as a winning lead in Stats.`;
    const tip = rep && rep.result ? reportOpeningSuggestion(rep, rows) : null;
    if (tip) {
      this.el.reviewTip.textContent = tip.advice;
      this.el.reviewTip.title = `Opening pattern from your saved games (${tip.opening}).`;
      this.el.reviewTip.hidden = false;
    } else {
      this.el.reviewTip.textContent = '';
      this.el.reviewTip.title = '';
      this.el.reviewTip.hidden = true;
    }
    if (!review) {
      this.el.reviewErrors.textContent = '–';
      this.el.reviewErrors.className = '';
      this.el.reviewErrors.title = 'No graded moves in the last finished game.';
      this.el.reviewAccuracy.textContent = '–';
      this.el.reviewAccuracy.title = 'No measured move in the last finished game.';
      this.el.reviewAccuracyOpp.textContent = '–';
      this.el.reviewAccuracyOpp.title = 'No measured rival move in the last finished game.';
      this.el.reviewOpening.textContent = '–';
      this.el.reviewOpening.title = 'No opening line stored for the last finished game.';
      this.el.reviewPattern.textContent = '–';
      this.el.reviewPattern.className = '';
      this.el.reviewPattern.title = 'Finish a game with graded moves to see its costliest pattern.';
      this.el.reviewWorst.textContent = '–';
      this.el.reviewWorst.title = '';
      this.el.reviewTimeTrouble.textContent = '–';
      this.el.reviewTimeTrouble.className = '';
      this.el.reviewTimeTrouble.title = 'Finish a game with graded moves to see time trouble.';
    } else {
      const inaccuracy = Number.isFinite(review.inaccuracy) ? review.inaccuracy : 0;
      const mistake = Number.isFinite(review.mistake) ? review.mistake : 0;
      const blunder = Number.isFinite(review.blunder) ? review.blunder : 0;
      const errors = Number.isFinite(review.errors) ? review.errors : inaccuracy + mistake + blunder;
      this.el.reviewErrors.textContent = `${errors} · ${inaccuracy}/${mistake}/${blunder}`;
      this.el.reviewErrors.className = errors ? (blunder ? 'bad' : 'warn') : 'good';
      this.el.reviewErrors.title = `${inaccuracy} inaccurac${inaccuracy === 1 ? 'y' : 'ies'}, ${mistake} mistake${mistake === 1 ? '' : 's'}, ${blunder} blunder${blunder === 1 ? '' : 's'}`;
      this.el.reviewAccuracy.textContent = Number.isFinite(review.accuracy) ? `${review.accuracy}%` : '–';
      this.el.reviewAccuracy.title = 'Mean per-move accuracy over the graded moves of the last finished game.';
      this.el.reviewAccuracyOpp.textContent = Number.isFinite(review.accuracyOpp) ? `${review.accuracyOpp}%` : '–';
      this.el.reviewAccuracyOpp.title = 'Mean per-move accuracy of the rival in the last finished game, from the same win-percent curve.';
      const openingLine = typeof review.opening === 'string' ? review.opening : '';
      this.el.reviewOpening.textContent = openingLine || '–';
      this.el.reviewOpening.title = openingLine && openingLine !== '–' && openingLine !== 'unknown'
        ? `Opening line of the last finished game: ${openingLine}${/ · book$/.test(openingLine) ? ' (still inside the bundled book)' : ''}.`
        : 'No opening line stored for the last finished game.';
      const pat = review.pattern;
      this.el.reviewPattern.textContent = pat && pat.label ? `${pat.label} · ${pat.lost} cp` : 'no costly pattern';
      this.el.reviewPattern.className = pat ? 'warn' : 'good';
      this.el.reviewPattern.title = pat
        ? `${pat.label}: ${pat.errors} error${pat.errors === 1 ? '' : 's'} over ${pat.moves} graded move${pat.moves === 1 ? '' : 's'}, ${pat.lost} centipawns lost.`
        : 'No inaccuracy, mistake or blunder was graded in the last game.';
      const w = review.worst;
      if (w && w.label) {
        this.el.reviewWorst.textContent = `${moveNumberLabel(w.ply, w.side)} ${w.san || '–'} · ${w.loss} cp`;
        this.el.reviewWorst.title = `Worst move: ${w.label}, ${w.loss} centipawns lost.`;
      } else {
        this.el.reviewWorst.textContent = '–';
        this.el.reviewWorst.title = '';
      }
      const tp = review.timePressure && typeof review.timePressure === 'object' ? review.timePressure : null;
      const low = tp && tp.under30 && typeof tp.under30 === 'object' ? tp.under30 : null;
      if (!tp || !low || !Number.isFinite(tp.timed) || tp.timed === 0) {
        this.el.reviewTimeTrouble.textContent = tp ? 'no timed moves' : 'no clock';
        this.el.reviewTimeTrouble.className = '';
        this.el.reviewTimeTrouble.title = tp
          ? 'The last game had graded moves but no clock samples.'
          : 'No clock samples were stored with the last game.';
      } else if (!low.moves) {
        this.el.reviewTimeTrouble.textContent = 'none under 30 s';
        this.el.reviewTimeTrouble.className = 'good';
        this.el.reviewTimeTrouble.title = `No graded move under 30 seconds (${tp.timed} timed move${tp.timed === 1 ? '' : 's'}).`;
      } else {
        const lowAcc = Number.isFinite(low.accuracy) ? `${low.accuracy}%` : '–';
        this.el.reviewTimeTrouble.textContent = `${lowAcc} under 30 s · ${low.errors} err`;
        this.el.reviewTimeTrouble.className = low.errors ? (low.blunders ? 'bad' : 'warn') : 'good';
        this.el.reviewTimeTrouble.title = `${low.moves} graded move${low.moves === 1 ? '' : 's'} under 30 seconds in the last game, ${low.errors} error${low.errors === 1 ? '' : 's'}, ${low.blunders} blunder${low.blunders === 1 ? '' : 's'} (${low.lost} centipawns lost).`;
      }
    }
    // Marked errors of the last reviewed game: move number, played move, what
    // it lost and the better move the chooser knew. Rows come from the stored
    // review, so they survive a reload; an older review without the list says
    // so instead of claiming a clean game.
    const flagsBox = this.el.reviewFlags;
    if (flagsBox) {
      const flags = review && Array.isArray(review.flagged) ? review.flagged : [];
      const flagKey = `${reportPositive(rep && rep.at, 0)}|` + (flags.map((f) => `${f.ply}:${f.loss}:${f.san}:${f.best}:${f.why || ''}:${f.bestUci || ''}`).join('|') || (review ? 'none' : 'noreview'));
      if (this.reviewFlagsKey !== flagKey) {
        this.reviewFlagsKey = flagKey;
        if (!review) {
          flagsBox.replaceChildren();
          flagsBox.setAttribute('aria-label', 'No reviewed game yet');
        } else if (!flags.length) {
          const empty = document.createElement('div');
          empty.className = 'review-empty';
          empty.textContent = review.flagged === null || review.flagged === undefined
            ? 'no marked errors stored for this game'
            : 'no marked errors in this game';
          flagsBox.replaceChildren(empty);
          flagsBox.setAttribute('aria-label', 'No marked errors');
        } else {
          const list = [];
          for (const f of flags.slice(0, 8)) {
            const row = document.createElement('div');
            row.className = 'rfrow';
            row.setAttribute('role', 'listitem');
            row.dataset.label = String(f.label || '');
            const num = document.createElement('span');
            num.className = 'rfn';
            num.textContent = moveNumberLabel(f.ply, f.side);
            const san = document.createElement('b');
            san.className = 'rfs';
            san.textContent = String(f.san || '–');
            const tag = document.createElement('span');
            tag.className = `mq ${f.label === 'inaccuracy' ? 'warn' : 'bad'}`;
            tag.textContent = String(f.label || 'error');
            const cp = document.createElement('span');
            cp.className = 'rfc';
            cp.textContent = `-${Math.round(Number(f.loss) || 0)} cp`;
            const best = document.createElement('span');
            best.className = 'rfb';
            best.textContent = f.best ? `best ${f.best}` : '';
            row.title = `${moveNumberLabel(f.ply, f.side)} ${f.san || ''} ${f.label}, ${f.loss} centipawns lost${f.best ? `; best move ${f.best}` : ''}${f.why ? `; ${f.why}` : ''}.`;
            row.append(num, san, tag, cp, best);
            if (f.fen && f.uci && f.bestUci && f.bestUci !== f.uci) {
              const retry = document.createElement('button');
              retry.type = 'button';
              retry.className = 'rfretry';
              retry.textContent = 'retry';
              retry.title = 'Try this position again in Stats → Retry';
              retry.setAttribute('aria-label', `Retry ${moveNumberLabel(f.ply, f.side)} ${f.san || ''}`);
              retry.addEventListener('click', () => {
                this.retryId = `${reportPositive(rep && rep.at, 0)}:${reportPositive(f.ply, 0)}:${reportLabel(f.san, '', 12)}:${reportCount(f.loss) ?? 0}`;
                this.retryShown = false;
                this.retrySolved = false;
                this.retrySelected = '';
                this.retryMisses = 0;
                this.retryKey = '';
                if (this.el.statsColor) this.el.statsColor.value = 'all';
                if (this.el.statsOpening) this.el.statsOpening.value = 'all';
                this.setTab('stats');
                this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
              });
              row.append(retry);
            }
            if (f.why) {
              const why = document.createElement('span');
              why.className = 'rfw';
              why.textContent = String(f.why);
              row.append(why);
            }
            list.push(row);
          }
          flagsBox.replaceChildren(...list);
          flagsBox.setAttribute('aria-label', `Marked errors in the last reviewed game: ${flags.length}`);
        }
      }
    }
    const recent = reportRecentReviews(rows, 8);
    const key = recent.map((item) => `${item.at || 0}:${item.errors}`).join('|');
    if (this.reviewKey === key) return;
    this.reviewKey = key;
    const box = this.el.reviewHistory;
    if (!recent.length) {
      const empty = document.createElement('div');
      empty.className = 'review-empty';
      empty.textContent = 'no reviewed games yet';
      box.replaceChildren(empty);
      box.setAttribute('aria-label', 'No reviewed games yet');
      return;
    }
    const max = Math.max(...recent.map((item) => Math.max(1, item.errors)), 1);
    const bars = [];
    for (const item of recent) {
      const bar = document.createElement('i');
      bar.className = `review-bar${item.errors >= 3 ? ' bad' : item.errors === 0 ? ' clean' : ''}`;
      bar.style.height = `${item.errors > 0 ? Math.max(4, Math.round((item.errors / max) * 22)) : 2}px`;
      bar.title = `${item.result} · ${item.errors} error${item.errors === 1 ? '' : 's'}${item.at ? ` · ${eventLabel(item.at, Date.now())}` : ''}`;
      bars.push(bar);
    }
    box.replaceChildren(...bars);
    box.setAttribute('aria-label', `Errors in the last ${recent.length} reviewed game${recent.length === 1 ? '' : 's'}, oldest to newest: ${recent.map((item) => item.errors).join(', ')}`);
  }

  setTab(tab, persist = true) {
    const name = ['live', 'tune', 'info', 'stats'].includes(tab) ? tab : 'live';
    const index = { live: 0, tune: 1, info: 2, stats: 3 }[name];
    this.panel.dataset.tab = name;
    this.el.rail.dataset.index = String(index);
    this.cfg.panelTab = name;
    for (const btn of this.panel.querySelectorAll('[data-tab-btn]')) {
      const selected = btn.dataset.tabBtn === name;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
    }
    if (persist) this.handlers.settingsApplied(this.cfg);
  }

  // The Stats view is long, so the jump row scrolls one card to the top of the
  // view. It returns the card so a test can name the target without layout.
  jumpStats(name) {
    const anchors = {
      form: this.el.chart,
      openings: this.el.statsOpenings,
      mistakes: this.el.mistakeFeed,
      drills: this.el.drillList,
      records: this.el.recSummary
    };
    const anchor = Object.prototype.hasOwnProperty.call(anchors, name) ? anchors[name] : null;
    const card = anchor && anchor.closest ? anchor.closest('.card') : null;
    const views = this.el.chart && this.el.chart.closest ? this.el.chart.closest('.views') : null;
    if (!card || !views) return null;
    const top = card.getBoundingClientRect().top - views.getBoundingClientRect().top + views.scrollTop;
    views.scrollTop = Math.max(0, top - 6);
    return card;
  }

  // Simple is the default: the eval, the best move, the lines and the on/off
  // chips. Advanced opens the other tabs and every card. The choice is saved
  // with the rest of the settings, and a simple view never sits on a hidden tab.
  setMode(mode, persist = true) {
    const name = mode === 'advanced' ? 'advanced' : 'simple';
    this.cfg.panelMode = name;
    this.panel.dataset.mode = name;
    if (this.el.mode) {
      this.el.mode.setAttribute('aria-pressed', String(name === 'advanced'));
      this.el.mode.title = name === 'advanced'
        ? 'Advanced shows every control and stat. Click for the simple view.'
        : 'Simple shows the eval, best move, lines and on/off. Click for every control and stat.';
    }
    if (this.el.modeTxt) this.el.modeTxt.textContent = name === 'advanced' ? 'ADVANCED' : 'SIMPLE';
    if (name === 'simple' && this.panel.dataset.tab && this.panel.dataset.tab !== 'live') {
      this.setTab('live', false);
    }
    if (persist) {
      this.panel.classList.remove('mode-swap');
      void this.panel.offsetWidth;
      this.panel.classList.add('mode-swap');
      this.handlers.settingsApplied(this.cfg);
    }
  }

  toggleCollapsed() {
    const next = this.panel.dataset.collapsed !== 'true';
    this.panel.dataset.collapsed = String(next);
    this.cfg.panelCollapsed = next;
    this.handlers.settingsApplied(this.cfg);
  }

  toggleHidden() {
    this.hidden = !this.hidden;
    this.panel.style.display = this.hidden ? 'none' : '';
    return this.hidden;
  }

  render(view = {}) {
    const v = view;
    const warn = String(v.warn || '');
    const engineOffline = /^engine offline/i.test(warn);
    const retry = /retrying in (\d+)s/i.exec(warn);
    const top = v.analysis && v.analysis.lines && v.analysis.lines[0];
    const state = v.warn ? 'warn' : v.status === 'thinking' ? 'paused' : v.autoPlay ? 'running' : 'paused';
    this.panel.dataset.state = state;
    if (this.el.statePill) {
      const pill = engineOffline ? 'warn' : state;
      const label = engineOffline ? 'offline' : v.status === 'thinking' ? 'thinking' : v.autoPlay ? 'playing' : 'paused';
      this.el.statePill.dataset.state = pill;
      this.el.stateText.textContent = label;
      this.el.statePill.title = `Panel state: ${label}`;
    }

    if (v.engine) {
      this.el.engine.textContent = v.engine;
      if (this.el.engineInfo) this.el.engineInfo.textContent = v.engine;
    }
    this.el.engineTag.textContent = engineOffline ? 'offline' : v.status === 'thinking' ? 'thinking' : (v.engine || 'ready');

    if (top) {
      const cp = typeof top.whiteCp === 'number' ? top.whiteCp : 0;
      this.el.eval.textContent = top.evalText || '–';
      this.el.eval.className = cp > 20 ? 'good' : cp < -20 ? 'bad' : '';
      this.el.best.textContent = v.analysis.bestSan || top.bestSan || '–';
      this.el.depth.textContent = `d${top.depth}`;
      const box = this.el.lines;
      box.textContent = '';
      const take = Math.min(this.cfg.showLines, v.analysis.lines.length);
      for (let i = 0; i < take; i++) {
        const line = v.analysis.lines[i];
        const row = document.createElement('div');
        row.className = 'line';
        const b = document.createElement('b');
        b.textContent = line.evalText;
        const s = document.createElement('span');
        s.textContent = line.sanLine || (line.pv || []).join(' ');
        row.append(b, s);
        box.appendChild(row);
      }
    } else {
      this.el.eval.textContent = '–';
      this.el.eval.className = '';
      this.el.best.textContent = '–';
      this.el.depth.textContent = '–';
      this.el.lines.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = engineOffline
        ? `waiting for the engine${retry ? ` · retry ${retry[1]}s` : ''}`
        : v.status === 'thinking' ? 'thinking…' : 'Open a game to see the best moves.';
      this.el.lines.appendChild(empty);
    }
    const evalNow = this.el.eval.textContent;
    if (this.lastEvalShown !== undefined && this.lastEvalShown !== evalNow && evalNow !== '–') {
      this.el.eval.classList.remove('bump');
      void this.el.eval.offsetWidth;
      this.el.eval.classList.add('bump');
    }
    this.lastEvalShown = evalNow;

    this.#paintVerdict(top, engineOffline, v);
    this.#paintExplain(v, top, engineOffline);
    this.#paintConfidence(v.confidence);
    this.#paintWdl(v.wdl, top);
    this.#paintAccuracy(v.accuracy);
    if (this.el.openingBook) this.el.openingBook.textContent = v.openingBook || '–';
    if (this.el.bookMoves) this.el.bookMoves.textContent = v.bookMoves || '–';
    this.#paintMoveLog(v.moveLog);
    this.#applyMomentFocus();
    if (this.el.pgnAuto) {
      const auto = String(v.pgnAuto || '');
      this.el.pgnAuto.textContent = auto || 'PGN auto-save on · saved in browser';
      this.el.pgnAuto.dataset.state = /^auto-saved /.test(auto) ? 'saved' : 'idle';
      this.el.pgnAuto.title = auto;
    }
    if (this.el.fullAuto) {
      const full = v.fullAuto && typeof v.fullAuto === 'object' ? v.fullAuto : {};
      this.el.fullAuto.textContent = String(full.text || 'full auto · waiting for a board');
      this.el.fullAuto.dataset.state = String(full.state || 'paused');
      this.el.fullAuto.title = String(full.text || '');
    }

    this.el.turn.textContent = v.turn ? (v.turn === 'w' ? 'White to move' : 'Black to move') : '–';
    // One line for the question a player asks between moves: whose move is
    // it, and how far into the game. Passive tabs and an unreadable turn are
    // named instead of showing a move that is not there.
    const ply = Math.max(0, Number(v.ply) || 0);
    let moveState = 'no board';
    let moveTone = 'idle';
    if (v.passiveTab) {
      moveState = 'passive tab';
      moveTone = 'warn';
    } else if (v.turn) {
      if (v.turnCertain === false) {
        moveState = 'turn unreadable';
        moveTone = 'warn';
      } else if (v.myTurn) {
        moveState = 'your move';
        moveTone = 'you';
      } else {
        moveState = 'their move';
      }
    }
    this.el.moveState.textContent = moveState;
    this.el.moveStatus.dataset.tone = moveTone;
    const clockLeft = Number.isFinite(v.clock) ? `${Math.round(v.clock)}s left` : '';
    this.el.moveDetail.textContent = v.turn
      ? `move ${Math.floor(ply / 2) + 1}${clockLeft ? ` · ${clockLeft}` : ''}`
      : 'open a game';
    const band = Number(v.band) || 0;
    // `v.acpl > 0` hid a measured zero: a game whose moves all matched the
    // engine is 0 cp/move, not a missing sample. The count tells them apart.
    const measuredAcpl = Number.isFinite(v.acpl)
      && ((Number(v.acplSamples) || 0) > 0 || v.acpl > 0);
    const acpl = measuredAcpl ? Math.round(v.acpl) : null;
    const boost = Number(v.slackBoost) || 0;
    this.el.acpl2.textContent = acpl === null ? '–' : `${acpl} cp`;
    this.el.bandCap.textContent = band ? `${band} cp` : '–';
    this.el.bandFill.style.setProperty('--band', String(band && acpl !== null ? clamp(acpl / band, 0, 1) : 0));
    this.el.account.textContent = v.account || 'anonymous';
    this.el.pace.textContent = v.pace ? `${Math.round(v.pace / 1000)}s · ${v.paceSource}` : '–';
    this.el.pace.title = v.paceAge ? `pace read ${v.paceAge}` : '';
    this.el.tempoRow.textContent = v.tempo ? `${Math.round(v.tempo / 1000)}s` : '–';
    // The board exposes its move list as UCI, so the panel can name the
    // move that produced the position without guessing from the FEN.
    const lastMove = typeof v.lastMove === 'string' ? v.lastMove : '';
    this.el.lastMove.textContent = lastMove.length >= 4
      ? `${lastMove.slice(0, 2)}-${lastMove.slice(2, 4)}${lastMove[4] ? `=${lastMove[4].toUpperCase()}` : ''}`
      : '–';
    // What AUTO is about to play, and how long until it plays. The arrow shows
    // the engine's best move; the chooser can pick another move inside the
    // human band, so this row is the one place that names the real move.
    if (this.el.plan) {
      const plan = v.plan && typeof v.plan.san === 'string' && v.plan.san ? v.plan : null;
      if (plan) {
        const secs = Math.max(0, Math.ceil((Number(plan.inMs) || 0) / 1000));
        this.el.plan.textContent = secs > 0 ? `${plan.san} · in ${secs}s` : `${plan.san} · now`;
        this.el.plan.title = `AUTO will play ${plan.san}${secs > 0 ? ` in about ${secs} second${secs === 1 ? '' : 's'}` : ' now'}.`;
      } else {
        this.el.plan.textContent = '–';
        this.el.plan.title = 'The move AUTO will play and how long until it plays.';
      }
    }
    const last = v.lastLoss;
    const quality = moveQuality(last);
    if (quality) {
      const cp = Math.round(Number(last));
      this.el.lastQuality.textContent = `${quality.label} · ${cp} cp`;
      this.el.lastQuality.className = quality.tone;
      this.el.lastQuality.setAttribute('aria-label',
        `Your last move: ${quality.label}, ${cp} centipawns lost`);
    } else {
      this.el.lastQuality.textContent = '–';
      this.el.lastQuality.className = '';
      this.el.lastQuality.removeAttribute('aria-label');
    }
    // Session state is one-based (the current game), while this row counts
    // games already played. The first game must read zero, not one.
    this.el.games.textContent = String(Math.max(0, (Number(v.games) || 0) - 1));
    this.el.rest.textContent = Number(v.sessionMaxMs) > 0
      ? (Number(v.restMs) > 0 ? clockText(v.restMs) : 'limit reached')
      : 'no limit';
    this.el.sessionLen.textContent = clockText(v.sessionMs);
    const tally = v.results || {};
    const played = (tally.win || 0) + (tally.loss || 0) + (tally.draw || 0);
    // Only after a game has ended: "0-0-0" next to the clock is noise. The
    // win share is the one number a night's score is really asking for.
    const winPct = played > 0 ? Math.round(((tally.win || 0) * 100) / played) : 0;
    const avg = played > 0 ? avgGameText(v.sessionMs, played) : '';
    this.el.sessionScore.textContent = played > 0
      ? `${tally.win || 0}-${tally.loss || 0}-${tally.draw || 0} · ${winPct}%${avg ? ` · ${avg}` : ''}`
      : '';
    this.el.sessionScore.title = played > 0
      ? `Session: ${tally.win || 0}W ${tally.loss || 0}L ${tally.draw || 0}D (${winPct}% won)${avg ? `, ${avg} per finished game` : ''}`
      : '';
    if (this.el.sessionToday) {
      const today = String(v.today || 'today · no finished games yet');
      this.el.sessionToday.textContent = today;
      this.el.sessionToday.dataset.state = /no finished games/.test(today) ? 'idle' : 'played';
      this.el.sessionToday.title = 'Finished games today on this account; the session counter starts again on each run';
    }
    this.el.guard.textContent = boost > 0 ? `+${boost} cp` : 'off';
    this.el.rating.textContent = v.accountRating
      ? `${v.accountRating} ${v.ratingClass || ''}`.trim()
      : v.boardRating
        ? `${v.boardRating} · page`
        : v.ratingError
          ? 'offline'
          : 'anonymous';
    this.el.rating.title = v.accountRating
      ? v.ratingAt
        ? `measured from the public profile · checked ${formatAge(Date.now() - v.ratingAt)}`
        : 'the public rating of the signed-in account'
      : v.boardRating
        ? 'read from your player row on this page; the public profile has no rating for this time class yet'
        : 'the public rating of the signed-in account';
    // The real rating wins. The estimate is a fallback derived from the
    // opponent's moves, and showing it in place of a known 113 was the bug.
    this.el.opp.textContent = v.opponent ? String(v.opponent) : v.estimate ? `~${v.estimate}` : '–';
    this.el.opp.title = v.opponent
      ? 'read from the opponent row on this page'
      : v.estimate
        ? 'not published: estimated from the opponent\'s average centipawn loss'
        : 'no opponent rating on this page';
    const level = v.levelTarget > 0;
    const source = level
      ? ' · your level'
      : v.eloSource === 'account' || v.eloSource === 'board'
        ? `${v.provisional ? ' · prov' : v.eloGap ? ' · floor' : v.eloSource === 'board' ? ' · page' : ' · acct'}`
        : v.eloSource === 'target' ? ' · set' : ' · default';
    this.el.target.textContent = level
      ? `${v.accountRating || v.boardRating}${source}`
      : v.elo ? `${v.elo}${source}` : 'full';
    this.el.target.title = level
      ? `under Stockfish's 1320 floor: the engine searches at the floor and the chooser aims at the ~${v.levelTarget} cp/move an account rated ${v.accountRating || v.boardRating} gives away. Turn Level play off in Tune to play at the floor.`
      : v.eloGap
      ? `your ${v.accountRating || v.boardRating} is under Stockfish's 1320 floor: the engine plays at the floor and the move window widens by ${v.eloGap} points worth of slack`
      : v.eloSource === 'account'
        ? v.provisional
          ? `anchored to your published ${v.accountRating} with few games behind it, shrunk towards the prior`
          : 'anchored to your own published rating'
        : v.eloSource === 'board'
          ? `anchored to the ${v.boardRating} in your player row on this page`
          : v.eloSource === 'target'
            ? 'anchored to the manual Target Elo'
            : 'no rating known: anchored to the 1500 default';
    this.el.target2.textContent = v.elo ? String(v.elo) : '–';

    const autoOn = Boolean(v.autoPlay);
    this.el.auto.classList.toggle('on', autoOn);
    this.el.auto.setAttribute('aria-pressed', String(autoOn));
    this.el.autoTxt.textContent = autoOn ? 'ON' : 'PAUSED';
    this.el.auto.title = autoOn
      ? 'AUTO is always on. The square Stop button pauses this tab; this chip resumes it.'
      : 'AUTO is paused. Press this chip or Alt+Shift+A to resume.';
    this.el.auto.setAttribute('aria-label', autoOn ? 'AUTO always on' : 'AUTO paused; resume');

    const afkOn = Boolean(!this.cfg.pauseWhenHidden || this.cfg.afkKeepAlive);
    this.el.afk.classList.toggle('on', afkOn);
    this.el.afk.setAttribute('aria-pressed', String(afkOn));
    this.el.afkTxt.textContent = afkOn ? 'ON' : 'OFF';

    this.el.styleChip.textContent = v.styleLabel || LEGIT.label;
    this.el.clock.textContent = Number.isFinite(v.clock) ? `${Math.round(v.clock)}s` : '—';
    const plan = v.clockPlan || { active: false, state: 'none' };
    this.el.clockCard.dataset.state = plan.state || 'none';
    this.el.clockState.textContent = plan.active ? plan.state : 'no clock';
    this.el.clockLeftCard.textContent = plan.active ? `${Math.round(plan.clock)}s` : '–';
    this.el.clockBudget.textContent = plan.active ? `${plan.moveMs} ms` : '–';
    this.el.clockReserve.textContent = plan.active ? `${plan.reserve.toFixed(1)}s kept` : '–';
    const clockClass = typeof fideTimeClass === 'function'
      ? fideTimeClass(Number(v.clockPeak) || Number(v.clock))
      : '';
    if (this.el.clockClass) this.el.clockClass.textContent = clockClass || '–';
    if (this.el.clockPreset) {
      const usePreset = clockClass && this.cfg.preset !== clockClass ? clockClass : '';
      this.el.clockPreset.hidden = !usePreset;
      this.el.clockPreset.disabled = !usePreset;
      this.el.clockPreset.dataset.preset = usePreset;
      this.el.clockPreset.textContent = usePreset ? `use ${usePreset} preset` : '';
      this.el.clockPreset.title = usePreset ? `Apply the ${usePreset} preset for this clock` : '';
    }
    this.paintThreats(v.threats);
    this.paintScout(v.scout);
    this.el.fill.style.setProperty('--fill', String(clamp((v.ply || 0) / 80, 0, 1)));
    this.el.warn.textContent = engineOffline ? (retry ? `retry ${retry[1]}s` : 'retrying') : warn;
    this.el.warn.title = warn;
    const events = Array.isArray(v.events) ? v.events.slice(-2) : [];
    this.el.history.hidden = events.length === 0;
    this.el.history.title = events.map((item) => `${eventLabel(item.at, Date.now())} ${item.text}`).join('\n');
    this.el.history.textContent = '';
    for (const item of events) {
      const line = document.createElement('span');
      const when = document.createElement('b');
      when.textContent = eventLabel(item.at, Date.now());
      line.appendChild(when);
      line.appendChild(document.createTextNode(item.text));
      this.el.history.appendChild(line);
    }
    this.el.foot.textContent = v.passiveTab
      ? 'second tab · passive'
      : v.throttled
        ? 'tab hidden · timers batched'
        : v.status === 'thinking'
          ? 'thinking'
          : autoOn
            ? (v.ply ? 'AUTO · playing' : 'AUTO · waiting')
            : 'AUTO paused · press AUTO';
    this.el.build.textContent = v.version || VERSION;
    this.el.installed.textContent = v.version || VERSION;
    const agentView = v.agent && typeof v.agent === 'object'
      ? v.agent
      : (typeof agentPanelView === 'function' ? agentPanelView() : null);
    if (this.el.agentLine && agentView) {
      const agentText = String(agentView.line || '');
      if (this.el.agentLine.textContent !== agentText) this.el.agentLine.textContent = agentText;
      this.el.agentLine.dataset.state = String(agentView.state || 'idle');
      this.el.agentLine.title = String(agentView.title || agentText);
      if (this.el.agentMeta) {
        this.el.agentMeta.textContent = String(agentView.meta || 'no runs yet');
        this.el.agentMeta.dataset.state = String(agentView.state || 'idle');
      }
    }
    const latest = String(v.updateLatest || '');
    const installed = String(v.version || VERSION);
    const newer = versionNewer(latest, installed);
    const verifyError = String(v.updateVerifyError || '');
    const ready = newer && Boolean(v.updateVerified);
    const tag = newer ? latest : installed;
    const releaseBase = `https://github.com/${UPDATE_REPO}/releases`;
    // The pill and the install link only show when a newer release exists and
    // its bytes were verified (size, SHA-256, GitHub digest and @version). A
    // failed check or a failed verification leaves both hidden; the Info card
    // keeps the state line and the manual check.
    this.el.update.hidden = !ready;
    this.el.update.querySelector('span').textContent = ready ? latest : 'updates';
    this.el.update.title = ready
      ? `Download v${latest} (SHA-256 verified)`
      : 'check for updates';
    this.el.update.setAttribute('aria-label', ready ? `Update available: v${latest}` : 'check for updates');
    this.el.update.dataset.newer = ready ? 'true' : 'false';
    this.el.updateInstall.hidden = !ready;
    this.el.updateInstall.textContent = `install v${latest}`;
    // The release API names the asset it published; when the API was rate
    // limited, the raw tag copy that was verified is the install link.
    this.el.updateInstall.href = String(v.updateUrl || '') || `${releaseBase}/download/v${latest}/chess-wraith.user.js`;
    this.el.updateNotes.href = `${releaseBase}/tag/v${tag}`;
    // The short changelog stays under the rows: one line, no modal.
    const notes = String(v.updateNotes || '');
    this.el.updateNote.hidden = !(newer && notes);
    this.el.updateNote.textContent = notes;
    this.el.latest.textContent = latest ? latest : '–';
    const manifest = v.updateManifest;
    this.el.updateVerified.textContent = v.updateVerified && manifest ? 'verified' : 'unverified';
    this.el.updateVerified.title = v.updateVerified && manifest
      ? `${manifest.file} · ${manifest.size} bytes · sha256 ${manifest.sha256.slice(0, 16)}…`
      : 'No valid update.json for this release';
    this.el.checked.textContent = v.updateAt ? formatAge(Date.now() - v.updateAt) : 'never';
    this.el.updateState.textContent = v.updateChecking
      ? 'checking…'
      : v.updateError
        ? `failed · ${v.updateError}`
        : verifyError
          ? `verify failed · ${verifyError}`
          : newer
            ? (v.updateVerified ? 'newer · verified' : 'newer · unverified')
            : latest
              ? (v.updateVerified ? 'up to date · verified' : 'up to date · unverified')
              : 'not checked';
    this.el.updateState.dataset.state = v.updateChecking
      ? 'checking'
      : v.updateError || verifyError
        ? 'bad'
        : newer
          ? 'warn'
          : latest
            ? 'ok'
            : 'idle';
    this.el.kaInfo.textContent = v.keepAlive || 'off';
    const backup = v.backup || { keys: 0, text: 'no saved data yet' };
    this.el.backupState.textContent = backup.text;
    this.el.backupState.dataset.state = backup.keys > 0 ? 'ok' : 'idle';
    const archive = v.pgnArchive && typeof v.pgnArchive === 'object' ? v.pgnArchive : { count: 0, text: 'no games saved yet' };
    if (this.el.pgnArchiveState) {
      this.el.pgnArchiveState.textContent = String(archive.text || 'no games saved yet');
      this.el.pgnArchiveState.dataset.state = archive.count > 0 ? 'ok' : 'idle';
      this.el.pgnArchiveState.title = String(archive.text || '');
    }
    if (this.el.openingInfo) this.el.openingInfo.textContent = v.opening || 'none yet';
    if (this.el.fairPlayInfo) this.el.fairPlayInfo.textContent = v.fairPlay || 'none yet';
    // The card after the last game. `lastReport` is null until one finished,
    // and a game with too few assessed moves shows the result but no average.
    const rep = v.report;
    const cp = (acpl) => (Number.isFinite(acpl) ? `${acpl} cp/move` : '–');
    const like = (perf) => (Number.isFinite(perf) ? ` · like ${perf}` : '');
    this.el.reportAt.textContent = rep && rep.at ? eventLabel(rep.at, Date.now()) : 'none yet';
    this.el.reportResult.textContent = rep && rep.result
      ? `${rep.result}${rep.moves ? ` · ${rep.moves} moves` : ''}`
      : '–';
    this.el.reportYou.textContent = rep && Number.isFinite(rep.myAcpl) ? cp(rep.myAcpl) + like(rep.myPerf) : 'not enough moves';
    this.el.reportRival.textContent = rep && Number.isFinite(rep.oppAcpl) ? cp(rep.oppAcpl) + like(rep.oppPerf) : '–';
    this.el.reportAccount.textContent = rep && rep.rating
      ? `${rep.rating}${Number.isFinite(rep.delta) ? ` · ${rep.delta >= 0 ? '+' : ''}${rep.delta}` : ''}`
      : '–';
    // Stats: the last twenty games, drawn from the same entries the card uses.
    // The two selects filter that archive; an empty result says so instead of
    // looking like an account that has never played.
    this.lastView = v;
    const history = Array.isArray(v.reportHistory) ? v.reportHistory : null;
    this.#paintReview(rep, history);
    const openings = history ? reportOpenings(history) : [];
    const openingKey = openings.join('\u0000');
    if (this.el.statsOpening && this.openingKey !== openingKey) {
      this.openingKey = openingKey;
      const keep = this.el.statsOpening.value;
      this.el.statsOpening.textContent = '';
      for (const value of ['all', ...openings]) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value;
        this.el.statsOpening.appendChild(option);
      }
      this.el.statsOpening.value = openings.includes(keep) ? keep : 'all';
    }
    const color = this.el.statsColor ? this.el.statsColor.value : 'all';
    const opening = this.el.statsOpening ? this.el.statsOpening.value : 'all';
    this.filter = { color, opening };
    // One study target from the whole archive, not from the current filter: a
    // filter must not hide the leak that needs the next session. The archive
    // changes by append, so the grouping is reused on a two-second paint.
    const nextKey = history
      ? history.map((item) => `${item.at}|${item.result}|${item.myAcpl}|${item.opening}`).join('\u0000')
      : 'none';
    if (this.nextKey !== nextKey) {
      this.nextKey = nextKey;
      this.nextStudy = history ? reportNextStudy(history) : null;
    }
    const next = this.nextStudy || null;
    this.lastNext = next;
    const nextActive = Boolean(next && opening === next.opening);
    this.el.nextName.textContent = next
      ? next.opening
      : history === null ? 'Reading saved games' : 'No study target yet';
    this.el.nextMeta.textContent = next
      ? `${next.acpl} cp/move · ${next.games} game${next.games === 1 ? '' : 's'} · ${next.score}%`
      : history === null
        ? 'The saved games load with the panel.'
        : history.length ? 'Play 2 games on one opening.' : 'No saved games yet.';
    this.el.nextMeta.title = next
      ? `${next.acpl} centipawns per move, ${next.games} games, ${next.score}% score`
      : '';
    this.el.nextBtn.disabled = !next || nextActive;
    this.el.nextBtn.textContent = nextActive ? 'Filtered' : 'Study this';
    this.el.nextBtn.setAttribute('aria-label', next
      ? nextActive ? `${next.opening} is already filtered` : `Filter stats to ${next.opening}`
      : 'No study target yet');
    this.el.nextBand.dataset.state = next ? 'ready' : history === null ? 'loading' : 'empty';
    this.el.filterLine.hidden = opening === 'all';
    this.el.filterName.textContent = opening;
    // One filter pass for the whole view. It used to run again for the streak,
    // the weekday, the hour, the day strip, the after-loss row, the rating
    // path and the pace: seven copies of the same walk over the archive.
    const filtered = history ? filterReports(history, color, opening) : [];
    // The report reads walk the archive and some call the rules engine (the
    // threat read, the best-move words of the blunder check). A repaint on the
    // same archive and filter (engine progress repaints every 150 ms) asks the
    // same questions, so the answers are kept by the archive array, the filter
    // and the archive size; a new game or a filter change starts a new pass.
    const archiveKey = history
      ? `${history.length}|${history[0] ? history[0].at : ''}|${history[history.length - 1] ? history[history.length - 1].at : ''}`
      : 'none';
    let stats = this.statsMemo;
    if (!stats || stats.history !== history || stats.color !== color || stats.opening !== opening || stats.key !== archiveKey) {
      stats = { history, color, opening, key: archiveKey, values: new Map() };
      this.statsMemo = stats;
    }
    const read = (name, compute) => {
      if (stats.values.has(name)) return stats.values.get(name);
      const value = compute();
      stats.values.set(name, value);
      return value;
    };
    const sum = history ? read('summary', () => reportSummary(filtered)) : v.reportSummary;
    const has = Boolean(sum && sum.games);
    const noMatch = Boolean(history && history.length && !has);
    this.el.statsScore.textContent = has && Number.isFinite(sum.score) ? `${sum.score}%` : '–';
    this.el.statsGames.textContent = has ? String(sum.games) : '–';
    this.el.statsRecord.textContent = has
      ? `${sum.wins}W · ${sum.losses}L · ${sum.draws}D · ${sum.winRate}%`
      : noMatch ? 'no games match' : 'no games yet · play one game';
    this.el.statsAcpl.textContent = has && Number.isFinite(sum.acpl) ? `${sum.acpl} cp` : '–';
    this.el.statsOpp.textContent = has && Number.isFinite(sum.oppAcpl) ? `${sum.oppAcpl} cp` : '–';
    this.el.statsPerf.textContent = has && Number.isFinite(sum.perf) ? String(sum.perf) : '–';
    this.el.statsBest.textContent = has && Number.isFinite(sum.best) ? `${sum.best} cp` : '–';
    this.el.statsBlunders.textContent = has && Number.isFinite(sum.blunders)
      ? `${sum.blunders} · ${Number(sum.blundersPerGame).toFixed(1)}/game`
      : '–';
    this.el.statsBlunders.title = 'Moves that lost more than 100 centipawns, and the average per game over the games that recorded a count. A game with no assessed move has no count.';
    const costly = has && history ? read('costly', () => reportCostlyPattern(filtered)) : null;
    this.el.statsPattern.textContent = costly
      ? `${costly.label} · ${costly.games} game${costly.games === 1 ? '' : 's'} · ${costly.lost} cp`
      : '–';
    this.el.statsPattern.title = costly
      ? `Costliest pattern across reviewed games in this filter: ${costly.label}, ${costly.errors} error${costly.errors === 1 ? '' : 's'} and ${costly.lost} centipawns over ${costly.games} reviewed game${costly.games === 1 ? '' : 's'}. Each game counts its top pattern only.`
      : 'No reviewed games in this filter yet.';
    this.el.statsLength.textContent = has && Number.isFinite(sum.avgMoves) ? `${sum.avgMoves} moves` : '–';
    this.el.statsLength.title = 'Average moves per game in this filter. A game with no move count is not a zero.';
    this.el.statsMove.textContent = Number.isFinite(v.avgMoveMs) ? `${(v.avgMoveMs / 1000).toFixed(1)}s` : '–';
    this.el.statsMove.title = 'Average wait between turns over the last 40 moves.';
    this.el.statsClock.textContent = Number.isFinite(v.clock) ? clockText(v.clock * 1000) : '–';
    this.el.statsClock.title = 'Clock left on the board for your side.';
    this.el.statsTrend.textContent = has && Number.isFinite(sum.trend)
      ? (sum.trend > 0 ? `${sum.trend} cp better` : sum.trend < 0 ? `${-sum.trend} cp worse` : 'level')
      : '–';
    const streak = read('streak', () => reportStreak(filtered));
    this.el.statsStreak.textContent = has ? String(streak.current) : '–';
    this.el.statsStreak.title = 'Wins in a row at the newest end of this filter.';
    this.el.statsBestStreak.textContent = has ? String(streak.best) : '–';
    this.el.statsBestStreak.title = 'Longest run of wins in this filter.';
    const weekday = history ? read('weekday', () => reportBestWeekday(filtered)) : null;
    this.el.statsWeekday.textContent = weekday ? `${weekday.label} ${weekday.score}% · ${weekday.games} game${weekday.games === 1 ? '' : 's'}` : '–';
    this.el.statsWeekday.title = 'Local weekday with the best score in this filter. A draw is half a point.';
    const worstWeekday = history ? read('worstWeekday', () => reportWorstWeekday(filtered)) : null;
    this.el.statsWorstWeekday.textContent = worstWeekday ? `${worstWeekday.label} ${worstWeekday.score}% · ${worstWeekday.games} game${worstWeekday.games === 1 ? '' : 's'}` : '–';
    this.el.statsWorstWeekday.title = 'Local weekday with the lowest score in this filter. A draw is half a point. A day with one game is a small sample.';
    const hour = history ? read('hour', () => reportBestHour(filtered)) : null;
    this.el.statsHour.textContent = hour
      ? `${String(hour.hour).padStart(2, '0')}:00 · ${hour.score}% · ${hour.games} game${hour.games === 1 ? '' : 's'}`
      : '–';
    this.el.statsHour.title = 'Local hour with the best score in this filter, from hours with at least two games. A draw is half a point.';
    const worstHour = history ? read('worstHour', () => reportWorstHour(filtered)) : null;
    this.el.statsWorstHour.textContent = worstHour
      ? `${String(worstHour.hour).padStart(2, '0')}:00 · ${worstHour.score}% · ${worstHour.games} game${worstHour.games === 1 ? '' : 's'}`
      : '–';
    this.el.statsWorstHour.title = 'Local hour with the lowest score in this filter, from hours with at least two games. A draw is half a point.';
    this.el.statsHour.title = 'Local hour with the best score in this filter. A draw is half a point.';
    // The day chart uses the same filtered history as the ACPL chart. Empty
    // windows keep their slot, so the shape of the day stays readable.
    const hourBox = this.el.hourStrip;
    if (hourBox) {
      const rows = history ? read('hourWindows', () => reportHourWindows(filtered)) : [];
      const played = rows.filter((row) => row.games > 0);
      const best = played.slice().sort((a, b) => b.score - a.score || b.games - a.games)[0] || null;
      hourBox.setAttribute('aria-label', best
        ? `Score by four-hour window. Best ${best.label}: ${best.score}% in ${best.games} game${best.games === 1 ? '' : 's'}.`
        : 'No games yet');
      const hourKey = JSON.stringify(rows);
      if (this.hourKey !== hourKey) {
        this.hourKey = hourKey;
        const nodes = rows.map((row) => {
          const cell = document.createElement('div');
          cell.className = `hour-cell${row.games ? '' : ' empty'}`;
          cell.title = `${row.label} · ${row.games ? `${row.score}% · ${row.games} game${row.games === 1 ? '' : 's'}` : 'no games'}`;
          const bar = document.createElement('i');
          bar.style.height = `${row.games ? Math.max(3, Math.round(row.score * 0.28)) : 1}px`;
          const label = document.createElement('span');
          label.textContent = row.label;
          cell.append(bar, label);
          cell.setAttribute('aria-hidden', 'true');
          return cell;
        });
        hourBox.replaceChildren(...nodes);
      }
    }
    const afterLoss = history ? read('afterLoss', () => reportAfterLoss(filtered)) : null;
    this.el.statsAfterLoss.textContent = afterLoss && afterLoss.games
      ? `${afterLoss.score}% · ${afterLoss.games} game${afterLoss.games === 1 ? '' : 's'}` : '–';
    this.el.statsAfterLoss.title = 'Score in the next game after a loss. A draw is half a point.';
    const behind = has && history ? read('behind', () => reportWhenBehind(filtered)) : null;
    this.el.statsBehind.textContent = behind && behind.behind.games
      ? `${behind.behind.score}% · ${behind.behind.games} game${behind.behind.games === 1 ? '' : 's'}`
      : '–';
    this.el.statsBehind.title = behind && behind.ahead.games
      ? `Score in games the engine never had level (best score ${REPORT_BEHIND_CP} cp or lower). A draw is half a save. From winning (${REPORT_AHEAD_CP} cp or higher): ${behind.ahead.hold}% held in ${behind.ahead.games} game${behind.ahead.games === 1 ? '' : 's'}.`
      : `Score in games the engine never had level (best score ${REPORT_BEHIND_CP} cp or lower). A draw is half a save.`;
    const stronger = has && history ? read('stronger', () => reportVsStronger(filtered)) : null;
    this.el.statsStronger.textContent = stronger && stronger.stronger.games
      ? `${stronger.stronger.score}% · ${stronger.stronger.games} game${stronger.stronger.games === 1 ? '' : 's'}`
      : '–';
    this.el.statsStronger.title = stronger && stronger.stronger.games
      ? `Score against opponents rated above the account on the page: ${stronger.stronger.wins}W ${stronger.stronger.draws}D ${stronger.stronger.losses}L. A draw is half a point. Against lower-rated opponents: ${stronger.weaker.score}% in ${stronger.weaker.games} game${stronger.weaker.games === 1 ? '' : 's'}.`
      : 'Score against opponents rated above the account. Games without both ratings stay out.';
    const gap = has && history ? read('gap', () => reportOppGap(filtered)) : null;
    this.el.statsGap.textContent = gap && gap.games ? gap.label : '–';
    this.el.statsGap.title = gap && gap.games
      ? `Average opponent rating minus the account rating over rated games: ${gap.detail} A positive gap means a stronger field on average.`
      : 'Average opponent rating minus the account rating. Games without both ratings stay out.';
    this.el.statsForm.textContent = has
      ? `${sum.games} game${sum.games === 1 ? '' : 's'} · ${sum.winRate}% won`
      : noMatch ? 'no games match' : 'no games yet';
    const recent = has && history ? filtered : [];
    const form = read('form', () => reportFormScore(recent));
    this.el.statsFormLine.textContent = has && history
      ? [read('formLine', () => reportFormLine(recent)), form ? `${form.points}/${form.games}` : ''].filter(Boolean).join(' · ') || '–'
      : '–';
    this.el.statsFormLine.title = 'Oldest to newest, the last ten games in this filter. W won, L lost, D draw. The second number is points out of games; a draw is half.';
    this.paintPeriod(history ? read('period', () => reportPeriod(filtered)) : null);

    // Rating path: the value after each game in the same filter as the chart.
    // It answers whether the night is climbing, flat or sliding; the peak dot
    // shows the best point even when the last game is lower.
    const ratingPath = history ? read('ratingPath', () => reportRatingPath(filtered)) : null;
    this.paintRatingPath(ratingPath);
    this.paintRatingPace(history ? read('ratingPace', () => reportRatingPace(filtered, 5, ratingPath)) : null);
    this.paintSpread(history ? read('spread', () => reportAcplSpread(filtered)) : null);
    this.paintLength(history ? read('length', () => reportLengthBuckets(filtered)) : null);
    this.paintBlocks(history ? read('blocks', () => reportBlocks(filtered)) : null);
    this.paintSessions(history ? read('sessions', () => reportSessions(filtered)) : null);
    this.paintLevel(history ? read('level', () => reportLevel(filtered)) : null);
    this.paintRivals(history ? read('rivals', () => reportRivals(filtered)) : null);
    this.paintConversion(history ? read('conversion', () => reportConversion(filtered)) : null);
    this.paintPunish(history ? read('punish', () => reportPunish(filtered)) : null);
    this.paintPhases(history ? read('phases', () => reportPhases(filtered)) : null);
    this.paintCastling(history ? read('castling', () => reportCastling(filtered)) : null);
    this.paintEndgames(history ? read('endgames', () => reportEndgames(filtered)) : null);
    this.paintPieces(history ? read('pieces', () => reportPieces(filtered)) : null);
    this.paintAccuracyCard(history ? read('accuracy', () => reportAccuracy(filtered)) : null);
    this.paintAccuracyEdge(history ? read('accuracyEdge', () => reportAccuracyEdge(filtered)) : null);
    this.paintAccuracyByResult(history ? read('accuracyByResult', () => reportAccuracyByResult(filtered)) : null);
    this.paintComposure(history ? read('composure', () => reportComposure(filtered)) : null);
    this.paintMoveQuality(history ? read('moveQuality', () => reportMoveQuality(filtered)) : null);
    this.paintWorstMoves(history ? read('worstMoves', () => reportWorstMoves(filtered)) : null, opening);
    this.paintSwings(history ? read('swings', () => reportSwings(filtered)) : null);
    this.paintStamina(history ? read('stamina', () => reportStamina(filtered)) : null);
    this.paintTimePressure(history ? read('timePressure', () => reportTimePressure(filtered)) : null);
    this.paintWorstGames(history ? read('worstGames', () => reportWorstGames(filtered)) : [], opening);
    this.paintMistakeFeed(history ? reportMistakeFeed(filtered) : [], opening);
    this.paintThemes(history ? read('themes', () => reportMistakeThemes(filtered)) : null);
    this.paintMates(history ? read('mates', () => reportMates(filtered)) : null);
    this.paintMistakeSquares(history ? read('mistakeSquares', () => reportMistakeSquares(filtered)) : null);
    this.paintMoveBands(history ? read('moveBands', () => reportMoveBands(filtered)) : null);
    this.paintFirstMistake(history ? read('firstMistake', () => reportFirstMistake(filtered)) : null);
    this.paintTricky(history ? read('tricky', () => reportTricky(filtered)) : null);
    this.paintStudyPlan(history ? read('studyPlan', () => reportStudyPlan(filtered)) : null, opening);
    const drillNow = Date.now();
    const drillPlan = history ? read('drillPlan', () => reportStudyPlan(filtered, 10)) : null;
    this.paintDrills(history ? reportDrillQueue(filtered, readDrillState(v.account), drillNow, drillPlan) : null, opening, v.account, drillNow);
    this.paintRetry(history ? reportRetryQueue(read('retryPuzzles', () => reportRetryPuzzles(filtered)), readRetryState(v.account), drillNow) : null, v.account);
    this.paintThreat(history ? reportThreatQueue(read('threatPuzzles', () => reportThreatPuzzles(filtered)), readThreatState(v.account), drillNow) : null, v.account);
    this.paintSafe(history ? reportSafeQueue(read('safePuzzles', () => reportSafePuzzles(filtered)), readSafeState(v.account), drillNow) : null, v.account);
    this.paintBook(history ? reportBookQueue(read('bookPuzzles', () => reportBookPuzzles(filtered)), readBookState(v.account), drillNow) : null, v.account);
    this.paintBestGames(history ? read('bestGames', () => reportBestGames(filtered)) : null, opening);
    this.paintTimeControls(history ? read('timeControls', () => reportTimeControls(filtered)) : null);
    this.paintRecords(history ? read('records', () => reportRecords(filtered)) : null);

    // Two compact cards, one per side. They keep the side filter honest: the
    // chart shows the filtered games, while this row says how the archive
    // splits before the filter.
    const sideBox = this.el.statsSides;
    const sideRows = history ? read('sideRows', () => reportSideRows(history)) : [];
    const sideKey = JSON.stringify(sideRows);
    if (this.sideKey !== sideKey) {
      this.sideKey = sideKey;
      const sideNodes = [];
      for (const row of sideRows) {
        const line = document.createElement('div');
        line.className = `side-row ${row.color}`;
        const name = document.createElement('span');
        name.textContent = row.color;
        const record = document.createElement('b');
        record.textContent = `${row.wins}W ${row.draws}D ${row.losses}L`;
        const score = document.createElement('i');
        score.textContent = `${row.score}% score · ${row.games} game${row.games === 1 ? '' : 's'}` + (row.acpl != null ? ` · ${row.acpl} ACPL` : '') + (row.accuracy != null ? ` · ${row.accuracy}% acc` : '');
        line.append(name, record, score);
        sideNodes.push(line);
      }
      if (!sideNodes.length) {
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = 'no side data';
        sideNodes.push(empty);
      }
      sideBox.replaceChildren(...sideNodes);
    }
    // Best opening for each side: a white idea and a black idea can differ, and
    // the record beside them says how much evidence supports each line.
    const colorBox = this.el.statsOpeningColors;
    if (colorBox) {
      const bestBySide = history
        ? read('bestBySide', () => reportBestOpeningBySide(history))
        : { white: null, black: null };
      const colorKey = JSON.stringify(bestBySide);
      if (this.openingColorKey !== colorKey) {
        this.openingColorKey = colorKey;
        const colorNodes = [];
        for (const color of ['white', 'black']) {
          const row = bestBySide[color];
          const line = document.createElement('div');
          line.className = 'opening-row';
          const name = document.createElement('span');
          name.textContent = `${color} opening`;
          const score = document.createElement('b');
          score.textContent = row ? `${row.opening} ${row.score}% score` : 'none yet';
          const sample = document.createElement('i');
          sample.textContent = row
            ? `${row.wins}W ${row.draws}D ${row.losses}L · ${row.games} game${row.games === 1 ? '' : 's'}`
            : 'no opening data';
          line.append(name, score, sample);
          colorNodes.push(line);
        }
        colorBox.replaceChildren(...colorNodes);
      }
    }
    // Opening table: record, score and loss per move. The button switches
    // between the two questions: which opening leaks most, and which one
    // scores best. A row is also a filter: a click sets the Opening select,
    // so the chart, the rating line and the record answer for that opening.
    const openingBox = this.el.statsOpenings;
    if (openingBox) {
      const byScore = Boolean(this.el.openingSort && this.el.openingSort.dataset.mode === 'score');
      if (this.el.openingCap) {
        this.el.openingCap.textContent = byScore ? 'Opening score · best first' : 'Biggest leaks · loss per move';
      }
      openingBox.setAttribute('aria-label', byScore
        ? 'Openings by score, best first. A draw is half a point. Each row is a filter button.'
        : 'Openings by loss per move, worst first. Each row is a filter button.');
      const rows = history ? read(`openingRows:${byScore ? 'score' : 'leaks'}`, () => reportOpeningRows(history, byScore ? 'score' : 'leaks')) : [];
      const openingKey = `${byScore}|${opening}|${JSON.stringify(rows.slice(0, 4))}`;
      if (this.openingRowsKey !== openingKey) {
        this.openingRowsKey = openingKey;
        const nodes = [];
        for (const row of rows.slice(0, 4)) {
        const line = document.createElement('button');
        line.type = 'button';
        line.className = 'opening-row';
        line.dataset.opening = row.opening;
        line.setAttribute('aria-label', `Filter Stats by ${row.opening}`);
        line.title = `Show only ${row.opening} in the chart and rating line`;
        if (opening === row.opening) line.setAttribute('aria-current', 'true');
        const name = document.createElement('span');
        name.textContent = row.opening;
        const rate = document.createElement('b');
        rate.textContent = byScore ? `${row.score}% score` : `${row.winRate}% won`;
        const sample = document.createElement('i');
        // An old leak and a current one are different problems: the row dates
        // its last game when the archive has a readable timestamp.
        const lastSeen = row.lastAt > 0 && row.lastAt <= Date.now()
          ? ` · last ${formatAge(Date.now() - row.lastAt)}` : '';
        const accText = Number.isFinite(row.accuracy) ? ` · ${row.accuracy}% acc` : '';
        sample.textContent = byScore
          ? `${row.wins}W ${row.draws}D ${row.losses}L${accText}`
          : `${row.games} game${row.games === 1 ? '' : 's'}${Number.isFinite(row.acpl) ? ` · ${row.acpl} cp` : ''}${accText}${lastSeen}`;
        line.append(name, rate, sample);
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = row.opening;
          this.render(this.lastView);
          const next = [...this.el.statsOpenings.querySelectorAll('.opening-row')]
            .find((node) => node.dataset.opening === row.opening);
          if (next) next.focus();
        });
          nodes.push(line);
        }
        if (!nodes.length) {
          const empty = document.createElement('div');
          empty.className = 'empty';
          empty.textContent = 'no opening data';
          nodes.push(empty);
        }
        openingBox.replaceChildren(...nodes);
      }
    }
    // Opening leaks: the lines where the archive loses most, each with one
    // short action. A row also filters Stats, like the opening table above.
    const leakBox = this.el.openingLeaks;
    if (leakBox) {
      const leaks = history ? read('openingLeaks', () => reportOpeningLeaks(history)) : [];
      const leakKey = `${opening}|${leaks.slice(0, 3).map((row) => `${row.opening}:${row.games}:${row.losses}:${row.acpl}`).join(';')}`;
      if (this.openingLeaksKey !== leakKey) {
        this.openingLeaksKey = leakKey;
        const nodes = [];
        for (const row of leaks.slice(0, 3)) {
          const line = document.createElement('button');
          line.type = 'button';
          line.className = 'opening-leak';
          line.dataset.opening = row.opening;
          line.setAttribute('aria-label', `Filter Stats by ${row.opening}. ${row.advice}`);
          line.title = row.advice;
          if (opening === row.opening) line.setAttribute('aria-current', 'true');
          const top = document.createElement('span');
          top.className = 'ol-top';
          const name = document.createElement('span');
          name.textContent = row.opening;
          const rate = document.createElement('b');
          rate.textContent = `${row.losses}L / ${row.games} · ${row.lossRate}% lost`;
          top.append(name, rate);
          const advice = document.createElement('i');
          advice.textContent = row.advice;
          line.append(top, advice);
          line.addEventListener('click', () => {
            if (!this.el.statsOpening) return;
            this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
            this.render(this.lastView);
          });
          nodes.push(line);
        }
        if (!nodes.length) {
          const empty = document.createElement('div');
          empty.className = 'empty';
          empty.textContent = 'play two games in one opening to see leaks';
          nodes.push(empty);
        }
        leakBox.replaceChildren(...nodes);
        leakBox.setAttribute('aria-label', leaks.length
          ? `Opening leaks by losses: ${leaks.slice(0, 3).map((row) => `${row.opening} ${row.losses}L of ${row.games}`).join(', ')}`
          : 'No opening pattern with two games yet');
      }
    }
    // Opening tree: walk the stored opening lines from the start, one move at
    // a time. The path lives on the panel, so a repaint keeps the branch.
    const treePath = Array.isArray(this.treePath) ? this.treePath : [];
    this.paintOpeningTree(history ? read(`openingTree:${treePath.join(' ')}`, () => reportOpeningTree(filtered, treePath)) : null);
    this.paintBookExit(history ? read('bookExit', () => reportBookExit(filtered)) : null);
    // Rebuild the bars only when the sequence changed: this renders every 2 s.
    const formKey = JSON.stringify(has ? sum.form : []);
    if (this.chartKey !== formKey) {
      this.chartKey = formKey;
      const chart = this.el.chart;
      chart.textContent = '';
      this.el.chart.setAttribute('aria-label', has
        ? `Loss per move for ${sum.games} games, oldest to newest. Lower is better.`
        : 'No games yet.');
      for (const game of (has ? sum.form : [])) {
        const bar = document.createElement('i');
        const shape = ['win', 'loss', 'draw'].includes(game.result) ? game.result : 'empty';
        bar.className = `bar ${shape}`;
        // The scale is fixed at 0-100 centipawns: a taller bar is a worse game,
        // and the axis in the panel says so. Missing samples stay short.
        bar.style.height = Number.isFinite(game.acpl)
          ? `${Math.max(3, Math.min(100, game.acpl))}%`
          : '3%';
        const parts = [game.result];
        if (game.moves) parts.push(`${game.moves} moves`);
        if (Number.isFinite(game.acpl)) parts.push(`${game.acpl} cp/move`);
        bar.title = parts.join(' · ');
        chart.appendChild(bar);
      }
    }


    for (const sw of this.panel.querySelectorAll('[data-toggle]')) {
      const key = sw.dataset.toggle;
      const on = key === 'playHidden' ? !this.cfg.pauseWhenHidden : Boolean(this.cfg[key]);
      sw.setAttribute('aria-checked', String(on));
    }
    if (this.el.elo && document.activeElement !== this.el.elo) this.el.elo.value = String(this.cfg.targetElo);
    if (this.el.slack && document.activeElement !== this.el.slack) this.el.slack.value = String(this.cfg.humanSlackCp);
    if (this.el.stopLosses && document.activeElement !== this.el.stopLosses) this.el.stopLosses.value = String(this.cfg.stopAfterLosses);
    if (this.el.sessionGames && document.activeElement !== this.el.sessionGames) this.el.sessionGames.value = String(this.cfg.sessionMaxGames);
    this.setTheme(this.cfg.theme || 'carbon');
    this.#paintPresets();
  }
}
