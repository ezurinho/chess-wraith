// A bug report that fits in a chat: what version, what engine, what the board
// said, what the account anchored it to, and which settings were live. The
// panel's own text is not selectable, so a button beats asking people to retype.
function reportText() {
  const snap = state.snapshot;
  const cls = state.ratingClass;
  const ratings = state.accountRatings;
  const rating = ratings && cls && ratings[cls] ? `${ratings[cls]} ${cls}` : 'no account rating';
  // The anchor chain, not just its result: a report that says "effective 1374"
  // cannot be checked without knowing what it was anchored to.
  const rival = state.oppEloEstimate
    ? `~${state.oppEloEstimate}`
    : state.opponentRating
      ? String(state.opponentRating)
      : 'unknown';
  const form = state.formOffset > 0 ? `+${state.formOffset}` : String(state.formOffset || 0);
  const pace = paceProfileFor(state.paceProfile,
    timeClassFromSeconds(state.clockPeak || state.clockSeconds));
  const opening = openingFor();
  const lines = [
    `chess-wraith ${VERSION}`,
    `engine ${engine.ready ? 'ready' : 'not ready'} · ${engine.mode}`,
    snap
      ? `board ply ${plyOf(snap)} · ${snap.turn === 'w' ? 'white' : 'black'} to move${snap.turnCertain === false ? ' (guess)' : ''}`
      : 'board not readable',
    `rating ${rating} · rival ${rival} · form ${form} · effective ${state.effectiveElo || 'full'} (${state.eloSource})${strengthFloor(accountRatingNow() || 0).gap ? ` · ${strengthFloor(accountRatingNow() || 0).gap} under the engine floor` : ''}`,
    state.events.length
      ? `history ${state.events.map((item) => `${eventLabel(item.at, Date.now())} ${item.text}`).join(' | ')}`
      : 'history empty',
    `clock ${Number.isFinite(state.clockSeconds) ? Math.round(state.clockSeconds) + 's' : 'none'} · last delay ${Math.round(state.lastDelayMs || 0)}ms · search ${Math.round(state.lastSearchMs || 0)}ms · search budget ${searchBudgetMs({ moveTimeMs: cfg.moveTimeMs, clockSeconds: state.clockSeconds, clockFloorSeconds: cfg.clockFloorSeconds })}ms`,
    `pace ${paceBaseline() ? Math.round(paceBaseline() / 1000) + 's · ' + (pace && pace.medianMs ? 'acct' : 'learned') : 'default'}${pace && pace.session && pace.session.peakHour != null ? ` · usual hour ${pace.session.peakHour}` : ''}${pace && pace.at ? ` · read ${paceAgeText(pace.at, Date.now())}` : ''}${state.paceError ? ' · ' + state.paceError : ''}`,
    opening
      ? `repertoire w ${openingTop(opening.white)} · b vs ${openingByFirstTop(opening)} (${opening.games} ${opening.games === 1 ? 'game' : 'games'})${state.probes ? ` · probe ${state.probes}` : ''}`
      : '',
    state.opponentName
      ? `scout ${state.opponentName}: ${state.scout && state.scout.rival === state.opponentName ? scoutText(state.scout) : state.scoutError ? 'error ' + state.scoutError : 'pending'}`
      : '',
    `settings depth ${cfg.maxDepth}${depthForAccount(cfg.maxDepth, state.effectiveElo) > cfg.maxDepth ? `->${depthForAccount(cfg.maxDepth, state.effectiveElo)}` : ''} · ${cfg.moveTimeMs} ms · slack ${cfg.humanSlackCp}${state.slackBoost ? `+${state.slackBoost}` : ''} cp · auto ${state.autoPlay ? 'on' : 'paused'} · afk ${cfg.afkKeepAlive || !cfg.pauseWhenHidden ? 'on' : 'off'} · theme ${cfg.theme}`,
    state.lastReport
      ? `last game ${state.lastReport.result || '?'}${state.lastReport.moves ? ' · ' + state.lastReport.moves + (state.lastReport.moves === 1 ? ' move' : ' moves') : ''} · you ${state.lastReport.myAcpl ?? '–'} cp/move${state.lastReport.myPerf ? ' (like ' + state.lastReport.myPerf + ')' : ''} · rival ${state.lastReport.oppAcpl ?? '–'}${state.lastReport.oppPerf ? ' (like ' + state.lastReport.oppPerf + ')' : ''} · account ${state.lastReport.rating ?? '–'}${Number.isFinite(state.lastReport.delta) ? ' (' + (state.lastReport.delta >= 0 ? '+' : '') + state.lastReport.delta + ')' : ''}${Number.isFinite(state.lastReport.peakCp) ? ' · peak ' + leadText(state.lastReport.peakCp) : ''}`
      : '',
    state.lastReport && state.lastReport.review
      ? `review: ${state.lastReport.review.errors} error${state.lastReport.review.errors === 1 ? '' : 's'} (${state.lastReport.review.inaccuracy} inacc · ${state.lastReport.review.mistake} mistake · ${state.lastReport.review.blunder} blunder)${Number.isFinite(state.lastReport.review.accuracy) ? ` · accuracy ${state.lastReport.review.accuracy}%` : ''}${state.lastReport.review.pattern ? ` · costliest ${state.lastReport.review.pattern.label} (${state.lastReport.review.pattern.lost} cp)` : ''}${state.lastReport.review.worst ? ` · worst ${moveNumberLabel(state.lastReport.review.worst.ply, state.lastReport.review.worst.side)} ${state.lastReport.review.worst.san} ${state.lastReport.review.worst.loss} cp` : ''}`
      : '',
    state.throttled ? 'tab hidden: timers batched' : '',
    state.warn ? `warn ${state.warn}` : ''
  ];
  return lines.filter(Boolean).join('\n');
}

async function copyText(text, label) {
  let copied = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    /* the page can deny it; the textarea is the fallback */
  }
  if (!copied) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.cssText = 'position:fixed;top:-200px;left:0;opacity:0';
    document.body.appendChild(area);
    area.select();
    try {
      copied = Boolean(document.execCommand && document.execCommand('copy'));
    } catch {
      copied = false;
    }
    area.remove();
  }
  // No console: the artifact is checked for console calls. A prompt prefilled
  // with the text is the only fallback every browser still selects for you.
  if (!copied && typeof prompt === 'function') prompt(label, text);
  return copied;
}

// One owner for the three copy buttons: copy, say what happened, repaint. They
// differ only in the text, the clipboard label, the success message and (for
// stats/FEN) what to say when there is nothing to copy.
async function copyConfirmed(text, options = {}) {
  const { label, done, empty } = options;
  if (empty && !text) {
    state.warn = empty;
    refreshPanel();
    return;
  }
  const copied = await copyText(text, label);
  state.warn = copied ? done : 'copy blocked; select the box and copy';
  state.copyNotice = state.warn;
  state.copyNoticeUntil = Date.now() + 4000;
  refreshPanel();
}

async function copyReport() {
  await copyConfirmed(reportText(), { label: 'chess-wraith report', done: 'report copied' });
}

// Today's finished games on this account as one line: plain text so it can go
// into a chat or a note. Nothing to copy says so instead of copying an empty
// string.
async function copyDay() {
  const text = dayCopyText(state.today);
  await copyConfirmed(text, {
    label: 'chess-wraith day',
    done: 'day copied',
    empty: 'no finished games today to copy',
  });
}

// The Info card reads its line from storage on every paint; blocked storage
// reads as empty instead of throwing inside the paint.
function backupNow() {
  try {
    return backupOverview(localStorage);
  } catch {
    return { keys: 0, bytes: 0, text: 'no saved data yet' };
  }
}

// Every saved key as one JSON object on the clipboard. Restore takes a backup
// back from the clipboard (a prompt when the page denies the read), writes its
// keys and never deletes what is already stored.
async function copyBackup() {
  let payload = null;
  try {
    payload = backupPayload(localStorage, Date.now(), currentAccount());
  } catch {
    payload = null;
  }
  const text = payload ? backupText(payload) : '';
  const count = payload ? Object.keys(payload.keys).length : 0;
  await copyConfirmed(text, {
    label: 'chess-wraith backup',
    done: `backup copied (${count} key${count === 1 ? '' : 's'})`,
    empty: 'no saved data to copy yet',
  });
}

function backupNotice(text) {
  state.warn = text;
  state.copyNotice = text;
  state.copyNoticeUntil = Date.now() + 4000;
  refreshPanel();
}

async function readBackupClipboard() {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      const text = await navigator.clipboard.readText();
      if (typeof text === 'string' && text.trim()) return text;
    }
  } catch {
    /* permission denied falls through to the prompt */
  }
  if (typeof prompt === 'function') {
    const pasted = prompt('Paste the chess-wraith backup JSON', '');
    return pasted == null ? '' : String(pasted);
  }
  return '';
}

async function restoreBackup() {
  const text = await readBackupClipboard();
  if (!text) {
    backupNotice('clipboard is empty or blocked');
    return;
  }
  let result = null;
  try {
    result = applyBackup(localStorage, text);
  } catch {
    result = null;
  }
  if (!result || !result.ok) {
    backupNotice(`restore failed: ${(result && result.error) || 'storage blocked'}`);
    return;
  }
  backupNotice(`restored ${result.restored} key${result.restored === 1 ? '' : 's'}; reload the page to apply`);
}

async function copyStats() {
  const list = Array.isArray(state.reportHistory) ? state.reportHistory : [];
  const count = `${list.length} ${list.length === 1 ? 'game' : 'games'}`;
  // An empty history is not an empty CSV: reportCsv always writes its header, and
  // that must not be copied just because there are no rows.
  const csv = list.length ? reportCsv(list) : '';
  await copyConfirmed(csv, {
    label: 'chess-wraith stats',
    done: `stats copied (${count})`,
    empty: 'no games to copy yet',
  });
}

// The drill queue as a plain-text checklist: the same filtered queue the Stats
// card paints, due first, one line per drill.
async function copyDrills() {
  const list = Array.isArray(state.reportHistory) ? state.reportHistory : [];
  const filter = panel && panel.filter ? panel.filter : { color: 'all', opening: 'all' };
  const filtered = filterReports(list, filter.color, filter.opening);
  const queue = list.length ? reportDrillQueue(filtered, readDrillState(currentAccount()), Date.now()) : null;
  const text = queue ? drillQueueText(queue) : '';
  if (!text) {
    state.warn = 'no drills to copy yet';
    refreshPanel();
    return;
  }
  const count = queue.cards.length;
  await copyConfirmed(text, {
    label: 'chess-wraith drill plan',
    done: `drill plan copied (${count} drill${count === 1 ? '' : 's'})`,
    empty: 'no drills to copy yet',
  });
}

// The reviewed games only, as CSV. Building the export from the same helper the
// unit tests cover keeps the clipboard text and the archive copy identical.
async function copyReviews() {
  const list = Array.isArray(state.reportHistory) ? state.reportHistory : [];
  const reviewed = list.filter((item) => item && item.review);
  if (!reviewed.length) {
    state.warn = 'no reviewed games to copy yet';
    refreshPanel();
    return;
  }
  const csv = reviewCsv(reviewed);
  await copyConfirmed(csv, {
    label: 'chess-wraith reviews',
    done: `review csv copied (${reviewed.length})`,
    empty: 'no reviewed games to copy yet',
  });
}

// The Stats view for the current filter as one JSON document: the same summary,
// cards and study plan the panel paints, never a second calculation.
async function copyStatsJson() {
  const list = Array.isArray(state.reportHistory) ? state.reportHistory : [];
  if (!list.length) {
    state.warn = 'no games to copy yet';
    refreshPanel();
    return;
  }
  const filter = panel && panel.filter ? panel.filter : { color: 'all', opening: 'all' };
  const filtered = filterReports(list, filter.color, filter.opening);
  if (!filtered.length) {
    state.warn = 'no games match this filter';
    refreshPanel();
    return;
  }
  const json = statsJson(filtered, filter);
  await copyConfirmed(json, {
    label: 'chess-wraith stats json',
    done: `stats json copied (${filtered.length})`,
    empty: 'no games match this filter',
  });
}

// The position is what another engine or a Lichess analysis board needs: the
// panel reads it off the board, so the FEN it shows is the FEN it copies.
async function copyFen() {
  // The panel already says the turn is a guess; the clipboard must not disagree.
  const assumed = state.snapshot && state.snapshot.turnCertain === false;
  await copyConfirmed((state.snapshot && state.snapshot.fen) || '', {
    label: 'chess-wraith FEN',
    done: assumed ? 'FEN copied (turn assumed)' : 'FEN copied',
    empty: 'no position to copy yet',
  });
}

// The moves, not the position: a PGN replays the game in another engine or a
// review board. A board read from the middle has no move list, so the copy says
// so instead of exporting a fragment that starts as if it were the game.
// Annotated adds the graded move log as PGN comments and marks, and the game
// accuracy tag when the finished game was measured.
function pgnClipboardText(annotated) {
  const snap = state.snapshot;
  const mine = snap ? mySide(snap.flipped) : 'w';
  const user = currentAccount() === 'anonymous' ? '' : currentAccount();
  const color = mine === 'b' ? 'black' : 'white';
  const moves = snap && Array.isArray(snap.uciMoves) ? snap.uciMoves.length : 0;
  const result = pgnResultFor(state.lastReport, {
    gameOver: state.gameOverSeen, moves, color, now: Date.now()
  });
  // A known result also proves the stored card belongs to this game, so its
  // end time and rating travel with it; a live game keeps today's copy time.
  const known = result !== '*' && state.lastReport ? state.lastReport : null;
  const elo = known && Number.isFinite(known.rating) ? known.rating : null;
  const rival = known && Number.isFinite(known.oppRating) ? known.oppRating : null;
  const accuracy = annotated && known && known.review && Number.isFinite(known.review.accuracy)
    ? known.review.accuracy : null;
  return pgnFromUci(snap && snap.uciMoves, {
    white: mine === 'w' ? user : '',
    black: mine === 'b' ? user : '',
    at: known && known.at ? known.at : Date.now(),
    result,
    whiteElo: mine === 'w' ? elo : rival,
    blackElo: mine === 'b' ? elo : rival,
    marks: annotated ? state.moveLog : null,
    accuracy
  });
}

async function copyPgn() {
  const text = pgnClipboardText(false);
  await copyConfirmed(text, {
    label: 'chess-wraith PGN',
    done: 'PGN copied',
    empty: 'no move list to copy yet',
  });
}

async function copyAnnotatedPgn() {
  const text = pgnClipboardText(true);
  await copyConfirmed(text, {
    label: 'chess-wraith annotated PGN',
    done: 'annotated PGN copied',
    empty: 'no move list to copy yet',
  });
}

// Export the current or finished game as a .pgn file. The browser download
// folder is never used: the script asks once for a PGN folder (pick
// %LOCALAPPDATA%\chess-wraith\pgn), remembers the handle in IndexedDB and
// writes every later PGN straight there. When no folder picker is available or
// the picker is declined, the PGN goes to the clipboard and to local storage,
// never to Downloads.
const PGN_DIR_KEY = 'pgnDir';
const PGN_LAST_KEY = 'chess-wraith-pgn-last';
function pgnFileName(stamp) { return `chess-wraith-${VERSION}-${stamp}.pgn`; }
function pgnStoredDir(db) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction('handles').objectStore('handles').get(PGN_DIR_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch (error) { resolve(null); }
  });
}
function pgnDirLoad() {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open('chess-wraith-fs', 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('handles')) req.result.createObjectStore('handles'); };
      req.onsuccess = () => resolve(pgnStoredDir(req.result));
      req.onerror = () => resolve(null);
    } catch (error) { resolve(null); }
  });
}
function pgnDirSave(handle) {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open('chess-wraith-fs', 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('handles')) req.result.createObjectStore('handles'); };
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction('handles', 'readwrite');
          tx.objectStore('handles').put(handle, PGN_DIR_KEY);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (error) { resolve(false); }
      };
      req.onerror = () => resolve(false);
    } catch (error) { resolve(false); }
  });
}
async function pgnDirHandle() {
  let handle = await pgnDirLoad();
  if (handle) {
    try { if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') return handle; } catch (error) { /* stale handle */ }
  }
  if (typeof window.showDirectoryPicker !== 'function') return null;
  handle = await window.showDirectoryPicker({ id: 'chess-wraith-pgn', mode: 'readwrite', startIn: 'documents' });
  await pgnDirSave(handle);
  return handle;
}
async function exportPgn() {
  const text = pgnClipboardText(true);
  if (!text) {
    state.warn = 'no move list to export yet';
    refreshPanel();
    return;
  }
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const name = pgnFileName(stamp);
  try {
    const dir = await pgnDirHandle();
    if (dir) {
      const file = await dir.getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(text);
      await writable.close();
      state.warn = 'PGN saved to your chess-wraith PGN folder';
      refreshPanel();
      return;
    }
  } catch (error) { /* picker declined or no permission: clipboard path below */ }
  try { localStorage.setItem(PGN_LAST_KEY, JSON.stringify({ name, at: Date.now(), text })); } catch (error) { /* private mode */ }
  await copyConfirmed(text, {
    label: 'chess-wraith annotated PGN',
    done: 'PGN copied · pick a PGN folder to save files',
    empty: 'no move list to copy yet',
  });
}

// Full auto PGN: every finished game goes into the browser archive keyed by
// account, with no click, no picker and no permission prompt. When a PGN folder
// was already granted with export PGN the same text is also written there; with
// no folder the archive alone is a complete save, never a silent skip.
function readPgnArchive() {
  try {
    return parsePgnArchive(localStorage.getItem(pgnArchiveKey(currentAccount())));
  } catch (error) {
    return [];
  }
}
function writePgnArchive(entries) {
  try {
    localStorage.setItem(pgnArchiveKey(currentAccount()), JSON.stringify(capPgnArchive(entries)));
    return true;
  } catch (error) {
    return false;
  }
}
// The Info card reads the archive on every paint, and the archive can hold
// 600,000 characters. Keep the summary by the raw text it came from, so a
// repaint with no new game does not parse the whole archive again.
let pgnArchiveCache = { raw: null, summary: null };
function pgnArchiveNow() {
  let raw = null;
  try {
    raw = localStorage.getItem(pgnArchiveKey(currentAccount()));
  } catch (error) {
    raw = null;
  }
  if (pgnArchiveCache.raw === raw && pgnArchiveCache.summary) return pgnArchiveCache.summary;
  const summary = pgnArchiveSummary(parsePgnArchive(raw));
  pgnArchiveCache = { raw, summary };
  return summary;
}
async function copyArchive() {
  const entries = readPgnArchive();
  const count = entries.length;
  await copyConfirmed(pgnArchiveText(entries), {
    label: 'chess-wraith PGN archive',
    done: `archive copied (${count} game${count === 1 ? '' : 's'})`,
    empty: 'no archived games yet',
  });
}
async function pgnStoredHandle() {
  const handle = await pgnDirLoad();
  if (!handle) return null;
  try {
    if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') return handle;
  } catch (error) { /* stale handle */ }
  return null;
}
function pgnAutoStatus(last) {
  if (last && last.name) return `auto-saved ${last.name}`;
  return 'PGN auto-save on · saved in browser';
}
async function autoSavePgn() {
  if (cfg.autoSavePgn === false) return false;
  const text = pgnClipboardText(true);
  if (!text) return false;
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const entries = readPgnArchive();
  // A repeated save of the same game text keeps the name it already has, so
  // the archive never renames a game the folder already received.
  const known = entries.find((old) => old.text === text);
  const name = known ? known.name : uniquePgnName(pgnFileName(stamp), entries);
  const at = Date.now();
  const archived = writePgnArchive(addPgnArchive(entries, {
    name,
    at,
    result: (state.lastReport && state.lastReport.result) || '',
    text
  }));
  let savedFile = false;
  try {
    const dir = await pgnStoredHandle();
    if (dir) {
      const file = await dir.getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(text);
      await writable.close();
      savedFile = true;
    }
  } catch (error) { /* folder is optional; the archive already holds the game */ }
  if (!archived && !savedFile) return false;
  state.pgnAuto = { name, at, archived, savedFile };
  noteEvent(`pgn: ${savedFile ? 'auto-saved' : 'archived'} ${name}`);
  return true;
}
