// The panel can say 'Nf3', but a player reads an arrow faster than a SAN line.
// This paints the engine's choice on the board itself: one SVG, no innerHTML,
// no pointer events, and the same eight-by-eight grid the reader already uses.
const OVERLAY_ATTR = 'data-cw-overlay';
const OVERLAY_OURS = '#5cf2a0';
const OVERLAY_THREAT = '#ff6f6f';
// The second and third engine lines: blue and gold, thinner than the best
// arrow and each with its score in a small pill.
const OVERLAY_CANDIDATE = ['#63c8ff', '#ffd166'];
// Ring colours for the threat marks: red is your loose piece, gold is theirs,
// blue dashed is your pinned piece. They match the panel's bad, warn and info
// colours, so the board and the Threats card say the same thing.
const OVERLAY_MARK_YOU = '#ff6f6f';
const OVERLAY_MARK_THEM = '#ffd166';
const OVERLAY_MARK_PIN = '#63c8ff';
const OVERLAY_NS = 'http://www.w3.org/2000/svg';

function overlayCell(square, flipped) {
  const parsed = Chess.parseSquare(square);
  if (!parsed) return null;
  return {
    x: flipped ? 7 - parsed.file : parsed.file,
    y: flipped ? parsed.rank : 7 - parsed.rank
  };
}

// Cell centres, shortened at both ends: an arrow that starts under the piece
// and ends under the target hides the two squares the user wants to see.
function overlayArrow(uci, flipped) {
  if (typeof uci !== 'string' || uci.length < 4) return null;
  const from = overlayCell(uci.slice(0, 2), flipped);
  const to = overlayCell(uci.slice(2, 4), flipped);
  if (!from || !to) return null;
  const ax = from.x + 0.5;
  const ay = from.y + 0.5;
  const bx = to.x + 0.5;
  const by = to.y + 0.5;
  const dx = bx - ax;
  const dy = by - ay;
  const length = Math.hypot(dx, dy);
  if (!length) return null;
  const ux = dx / length;
  const uy = dy / length;
  return {
    x1: ax + ux * 0.20,
    y1: ay + uy * 0.20,
    x2: bx - ux * 0.42,
    y2: by - uy * 0.42,
    ux,
    uy,
    length
  };
}

function overlaySvg(boardEl) {
  if (!boardEl || typeof boardEl.querySelector !== 'function') return null;
  let svg = boardEl.querySelector(`svg[${OVERLAY_ATTR}]`);
  if (svg) return svg;
  svg = document.createElementNS(OVERLAY_NS, 'svg');
  svg.setAttribute(OVERLAY_ATTR, '1');
  svg.setAttribute('viewBox', '0 0 8 8');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.style.left = '0';
  svg.style.top = '0';
  svg.style.width = '100%';
  svg.style.height = '100%';
  svg.style.pointerEvents = 'none';
  svg.style.zIndex = '6';
  svg.style.overflow = 'visible';
  boardEl.appendChild(svg);
  return svg;
}

function drawOverlayArrow(svg, arrow, color, width, opacity, dash = '') {
  if (!svg || !arrow || arrow.length < 0.25) return;
  const line = document.createElementNS(OVERLAY_NS, 'line');
  line.setAttribute('x1', String(arrow.x1));
  line.setAttribute('y1', String(arrow.y1));
  line.setAttribute('x2', String(arrow.x2));
  line.setAttribute('y2', String(arrow.y2));
  line.setAttribute('stroke', color);
  line.setAttribute('stroke-width', String(width));
  line.setAttribute('stroke-linecap', 'round');
  line.setAttribute('opacity', String(opacity));
  if (dash) line.setAttribute('stroke-dasharray', dash);
  line.setAttribute('data-cw-arrow', 'shaft');
  const head = 0.26;
  const half = 0.15;
  const tipX = arrow.x2 + arrow.ux * head;
  const tipY = arrow.y2 + arrow.uy * head;
  const poly = document.createElementNS(OVERLAY_NS, 'polygon');
  poly.setAttribute('points', [
    `${tipX},${tipY}`,
    `${arrow.x2 - arrow.uy * half},${arrow.y2 + arrow.ux * half}`,
    `${arrow.x2 + arrow.uy * half},${arrow.y2 - arrow.ux * half}`
  ].join(' '));
  poly.setAttribute('fill', color);
  poly.setAttribute('opacity', String(opacity));
  poly.setAttribute('data-cw-arrow', 'head');
  svg.appendChild(line);
  svg.appendChild(poly);
}

// A short score for the pill on the board: one decimal in pawns, or the mate
// count. The panel keeps two decimals; the board needs a quick read.
function overlayScoreText(line) {
  if (!line || typeof line !== 'object') return '';
  const mate = line.whiteMate !== null && line.whiteMate !== undefined ? Number(line.whiteMate) : null;
  if (mate !== null && Number.isFinite(mate)) return mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`;
  const cp = line.whiteCp !== null && line.whiteCp !== undefined ? Number(line.whiteCp) : null;
  if (cp !== null && Number.isFinite(cp)) {
    const pawns = Math.sign(cp) * Math.round(Math.abs(cp) / 10) / 10;
    return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
  }
  return typeof line.evalText === 'string' ? line.evalText : '';
}

// A pill near the arrow, on the side of the shaft. Two labels that would sit
// on top of each other try the other side and then a wider offset, so the
// second and third scores stay readable when the moves are close together.
const OVERLAY_LABEL_H = 0.36;
function overlayLabelBox(arrow, text, index = 0, placed = []) {
  if (!arrow || !text) return null;
  const w = 0.155 * String(text).length + 0.24;
  const h = OVERLAY_LABEL_H;
  const mx = (arrow.x1 + arrow.x2) / 2;
  const my = (arrow.y1 + arrow.y2) / 2;
  const px = -arrow.uy;
  const py = arrow.ux;
  const side = index === 1 ? -1 : 1;
  const offsets = [0.42 * side, -0.42 * side, 0.86 * side, -0.86 * side];
  let cx = mx;
  let cy = my;
  for (const off of offsets) {
    const tx = clamp(mx + px * off, w / 2 + 0.06, 8 - w / 2 - 0.06);
    const ty = clamp(my + py * off, h / 2 + 0.06, 8 - h / 2 - 0.06);
    const hit = placed.some((box) => Math.abs(box.cx - tx) < (box.w + w) / 2 + 0.04
      && Math.abs(box.cy - ty) < (box.h + h) / 2 + 0.04);
    cx = tx;
    cy = ty;
    if (!hit) break;
  }
  return { x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, text: String(text) };
}

function drawOverlayLabel(svg, box, color, kind) {
  if (!svg || !box) return;
  const group = document.createElementNS(OVERLAY_NS, 'g');
  group.setAttribute('data-cw-label', kind);
  group.setAttribute('data-score', box.text);
  const rect = document.createElementNS(OVERLAY_NS, 'rect');
  rect.setAttribute('x', String(box.x));
  rect.setAttribute('y', String(box.y));
  rect.setAttribute('width', String(box.w));
  rect.setAttribute('height', String(box.h));
  rect.setAttribute('rx', '0.09');
  rect.setAttribute('fill', '#0b110e');
  rect.setAttribute('fill-opacity', '0.86');
  rect.setAttribute('stroke', color);
  rect.setAttribute('stroke-width', '0.025');
  const text = document.createElementNS(OVERLAY_NS, 'text');
  text.setAttribute('x', String(box.cx));
  text.setAttribute('y', String(box.cy));
  text.setAttribute('text-anchor', 'middle');
  text.setAttribute('dominant-baseline', 'central');
  text.setAttribute('font-size', '0.24');
  text.setAttribute('font-weight', '700');
  text.setAttribute('font-family', 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace');
  text.setAttribute('fill', '#ffffff');
  text.textContent = box.text;
  group.appendChild(rect);
  group.appendChild(text);
  svg.appendChild(group);
}

// The badge on the square of the last move: ?! for an inaccuracy, ? for a
// mistake and ?? for a blunder. A clean or good move gets no badge.
const OVERLAY_BADGE = {
  inaccuracy: { text: '?!', color: '#ffd166' },
  mistake: { text: '?', color: '#ff9a5c' },
  blunder: { text: '??', color: '#ff6f6f' }
};

function overlayBadgeBox(badge, flipped) {
  if (!badge || typeof badge !== 'object') return null;
  const spec = OVERLAY_BADGE[badge.label];
  if (!spec) return null;
  const cell = overlayCell(badge.square, flipped);
  if (!cell) return null;
  const w = 0.155 * spec.text.length + 0.24;
  const h = 0.36;
  const x = clamp(cell.x + 0.06, 0.04, 8 - w - 0.04);
  const y = clamp(cell.y + 0.06, 0.04, 8 - h - 0.04);
  return {
    x,
    y,
    w,
    h,
    cx: x + w / 2,
    cy: y + h / 2,
    text: spec.text,
    color: spec.color,
    label: badge.label,
    square: String(badge.square)
  };
}

function drawOverlayBadge(svg, box) {
  if (!svg || !box) return;
  const group = document.createElementNS(OVERLAY_NS, 'g');
  group.setAttribute('data-cw-badge', box.label);
  group.setAttribute('data-square', box.square);
  const rect = document.createElementNS(OVERLAY_NS, 'rect');
  rect.setAttribute('x', String(box.x));
  rect.setAttribute('y', String(box.y));
  rect.setAttribute('width', String(box.w));
  rect.setAttribute('height', String(box.h));
  rect.setAttribute('rx', '0.09');
  rect.setAttribute('fill', '#0b110e');
  rect.setAttribute('fill-opacity', '0.9');
  rect.setAttribute('stroke', box.color);
  rect.setAttribute('stroke-width', '0.03');
  const text = document.createElementNS(OVERLAY_NS, 'text');
  text.setAttribute('x', String(box.cx));
  text.setAttribute('y', String(box.cy));
  text.setAttribute('text-anchor', 'middle');
  text.setAttribute('dominant-baseline', 'central');
  text.setAttribute('font-size', '0.24');
  text.setAttribute('font-weight', '800');
  text.setAttribute('font-family', 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace');
  text.setAttribute('fill', '#ffffff');
  text.textContent = box.text;
  group.appendChild(rect);
  group.appendChild(text);
  svg.appendChild(group);
}

// The centre of a square in the overlay grid, for a ring around the piece.
function overlayRing(square, flipped) {
  const cell = overlayCell(square, flipped);
  if (!cell) return null;
  return { cx: cell.x + 0.5, cy: cell.y + 0.5 };
}

// The rings for the Threats card, in the same order the card lists them: your
// loose pieces first, then theirs, then your pinned pieces. A square that is
// already red does not get a second ring: the loose piece is the one to look
// at first. Junk rows are skipped, never drawn as a guess.
function overlayMarks(threats, flipped, enabled = true) {
  if (!enabled || !threats || typeof threats !== 'object') return [];
  const rows = [];
  const seen = new Set();
  const add = (list, kind, color, dashed) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const square = item && typeof item.square === 'string' ? item.square : '';
      if (!square || seen.has(square)) continue;
      const ring = overlayRing(square, flipped);
      if (!ring) continue;
      seen.add(square);
      rows.push({ square, kind, color, dashed, cx: ring.cx, cy: ring.cy });
    }
  };
  add(threats.you, 'you', OVERLAY_MARK_YOU, false);
  add(threats.them, 'them', OVERLAY_MARK_THEM, false);
  add(threats.pins, 'pin', OVERLAY_MARK_PIN, true);
  return rows;
}

// The opponent's best capture on your most valuable loose piece: a dashed red
// arrow from the attacker to the piece, so the board shows what they threaten.
function overlayThreatArrow(threats, flipped, enabled = true) {
  if (!enabled || !threats || typeof threats !== 'object') return null;
  const capture = threats.capture;
  if (!capture || typeof capture !== 'object') return null;
  const from = typeof capture.from === 'string' ? capture.from : '';
  const square = typeof capture.square === 'string' ? capture.square : '';
  if (from.length !== 2 || square.length !== 2 || from === square) return null;
  const arrow = overlayArrow(from + square, flipped);
  if (!arrow) return null;
  return { from, square, arrow };
}

// A dark halo under the colour keeps the ring readable on a light board and on
// a dark one, the same way the arrows carry their own colour.
function drawOverlayRing(svg, ring) {
  if (!svg || !ring) return;
  const halo = document.createElementNS(OVERLAY_NS, 'circle');
  halo.setAttribute('cx', String(ring.cx));
  halo.setAttribute('cy', String(ring.cy));
  halo.setAttribute('r', '0.34');
  halo.setAttribute('fill', 'none');
  halo.setAttribute('stroke', '#000000');
  halo.setAttribute('stroke-width', '0.115');
  halo.setAttribute('opacity', '0.35');
  halo.setAttribute('data-cw-mark', `${ring.kind}-halo`);
  const circle = document.createElementNS(OVERLAY_NS, 'circle');
  circle.setAttribute('cx', String(ring.cx));
  circle.setAttribute('cy', String(ring.cy));
  circle.setAttribute('r', '0.34');
  circle.setAttribute('fill', 'none');
  circle.setAttribute('stroke', ring.color);
  circle.setAttribute('stroke-width', '0.07');
  circle.setAttribute('opacity', '0.92');
  if (ring.dashed) circle.setAttribute('stroke-dasharray', '0.16 0.1');
  circle.setAttribute('data-cw-mark', ring.kind);
  svg.appendChild(halo);
  svg.appendChild(circle);
}

// lines is the engine's formatted MultiPV list. The top line is our move; its
// second ply is the opponent's best answer, drawn thinner and red so the two
// cannot be confused when they cross. candidatesEnabled adds the second and
// third lines in blue and gold, and scoresEnabled puts each score in a small
// pill near its arrow. threats adds the rings from the Threats card and the
// dashed threat arrow from the attacker to your loose piece; they stay on the
// board when the arrows are switched off. badge marks the square of the last
// move when it was an inaccuracy, mistake or blunder.
function paintBoardOverlay(boardEl, lines, flipped, enabled, replyEnabled = true, threats = null, marksEnabled = true, candidatesEnabled = false, scoresEnabled = false, badge = null) {
  if (!boardEl || typeof boardEl.querySelector !== 'function') return;
  const svg = boardEl.querySelector(`svg[${OVERLAY_ATTR}]`);
  const list = Array.isArray(lines) ? lines : [];
  const first = enabled ? list[0] : null;
  const best = first && typeof first.bestUci === 'string' ? first.bestUci : '';
  // The reply arrow has its own switch: some players want only their move.
  const reply = replyEnabled !== false && best && Array.isArray(first.pv) && typeof first.pv[1] === 'string' ? first.pv[1] : '';
  const candidates = [];
  if (enabled && candidatesEnabled && best) {
    const seen = new Set([best]);
    for (let i = 1; i < list.length && candidates.length < 2; i += 1) {
      const line = list[i];
      const uci = line && typeof line.bestUci === 'string' ? line.bestUci : '';
      if (!uci || seen.has(uci)) continue;
      seen.add(uci);
      candidates.push({ line, uci });
    }
  }
  const marks = overlayMarks(threats, flipped, marksEnabled);
  const threatArrow = overlayThreatArrow(threats, flipped, marksEnabled);
  const badgeBox = overlayBadgeBox(badge, flipped);
  if (!best && marks.length === 0 && !badgeBox && !threatArrow) {
    if (svg) {
      svg.textContent = '';
      svg.removeAttribute('data-sig');
    }
    return;
  }
  const target = overlaySvg(boardEl);
  const marksSig = marks.map((mark) => `${mark.kind}:${mark.square}`).join(',');
  const extra = (candidatesEnabled || scoresEnabled)
    ? `|c${candidatesEnabled ? 1 : 0}:${candidates.map((c) => `${c.uci}:${overlayScoreText(c.line)}`).join(',')}|s${scoresEnabled ? 1 : 0}`
    : '';
  const badgeSig = badgeBox ? `|b:${badgeBox.square}:${badgeBox.label}` : '';
  const threatSig = threatArrow ? `|t:${threatArrow.from}>${threatArrow.square}` : '';
  const sig = `${flipped ? 'b' : 'w'}|${best}|${reply}|${replyEnabled === false ? 'r0' : 'r1'}${extra}${marksSig ? `|${marksSig}` : ''}${badgeSig}${threatSig}`;
  if (target.getAttribute('data-sig') === sig) return;
  target.setAttribute('data-sig', sig);
  target.textContent = '';
  const theirs = reply ? overlayArrow(reply, flipped) : null;
  const ours = overlayArrow(best, flipped);
  if (theirs) drawOverlayArrow(target, theirs, OVERLAY_THREAT, 0.07, 0.55);
  const candArrows = candidates
    .map((c) => ({ ...c, arrow: overlayArrow(c.uci, flipped) }))
    .filter((c) => c.arrow);
  for (let i = candArrows.length - 1; i >= 0; i -= 1) {
    const color = OVERLAY_CANDIDATE[i % OVERLAY_CANDIDATE.length];
    drawOverlayArrow(target, candArrows[i].arrow, color, i === 0 ? 0.065 : 0.055, i === 0 ? 0.6 : 0.5);
  }
  if (ours) drawOverlayArrow(target, ours, OVERLAY_OURS, 0.095, 0.9);
  if (threatArrow) drawOverlayArrow(target, threatArrow.arrow, OVERLAY_THREAT, 0.055, 0.7, '0.14 0.1');
  for (const ring of marks) drawOverlayRing(target, ring);
  if (scoresEnabled) {
    const placed = [];
    const addLabel = (arrow, line, kind, color, index) => {
      const text = overlayScoreText(line);
      if (!arrow || !text) return;
      const box = overlayLabelBox(arrow, text, index, placed);
      if (!box) return;
      placed.push(box);
      drawOverlayLabel(target, box, color, kind);
    };
    if (ours) addLabel(ours, first, 'best', OVERLAY_OURS, 0);
    candArrows.forEach((c, i) => addLabel(
      c.arrow,
      c.line,
      i === 0 ? 'second' : 'third',
      OVERLAY_CANDIDATE[i % OVERLAY_CANDIDATE.length],
      i + 1
    ));
  }
  if (badgeBox) drawOverlayBadge(target, badgeBox);
}
