'use strict';

// The selector layer is the one part unit tests could not touch: it needs a DOM.
// jsdom is enough for it, and a broken selector is the failure that actually
// costs a session, so this file builds chess.com's markup by hand and reads it
// back the way the script does.

const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');

const { loadFragments } = require('./helpers');

function mount(html) {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`, { url: 'https://www.chess.com/play/online' });
  const { window } = dom;
  // jsdom has no layout: the board reports its own box so the readers that fall
  // back to geometry can still be exercised.
  window.Element.prototype.getBoundingClientRect = function () {
    if (this.matches && this.matches('wc-chess-board, chess-board, .board')) {
      return { left: 0, top: 0, width: 800, height: 800, right: 800, bottom: 800, x: 0, y: 0 };
    }
    return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 };
  };
  const api = loadFragments(
    ['10-config.js', '20-utils.js', '30-chess.js', '35-chess-glue.js', '40-board.js'],
    '{ readGridFromBoard, readSanMoveList, readMoveNodes, scanBoard, readOpponentRating, readMyRating, parseClockTextSeconds, readClockSeconds, Chess }',
    {
      window,
      document: window.document,
      navigator: window.navigator,
      localStorage: window.localStorage,
      location: window.location,
      Element: window.Element,
      Node: window.Node,
      MutationObserver: window.MutationObserver,
      AbortSignal,
      getComputedStyle: window.getComputedStyle.bind(window)
    }
  );
  return { window, api, dom };
}

// chess.com writes a piece as `piece wp square-52`: the class names the square,
// file first (1 = a) and rank second, so square-52 is e2.
const START = [
  ['br', '18'], ['bn', '28'], ['bb', '38'], ['bq', '48'], ['bk', '58'], ['bb', '68'], ['bn', '78'], ['br', '88'],
  ['bp', '17'], ['bp', '27'], ['bp', '37'], ['bp', '47'], ['bp', '57'], ['bp', '67'], ['bp', '77'], ['bp', '87'],
  ['wp', '12'], ['wp', '22'], ['wp', '32'], ['wp', '42'], ['wp', '52'], ['wp', '62'], ['wp', '72'], ['wp', '82'],
  ['wr', '11'], ['wn', '21'], ['wb', '31'], ['wq', '41'], ['wk', '51'], ['wb', '61'], ['wn', '71'], ['wr', '81']
];

function boardHtml(pieces = START) {
  const cells = pieces.map(([code, square]) => `<div class="piece ${code} square-${square}"></div>`).join('');
  return `<wc-chess-board class="board">${cells}</wc-chess-board>`;
}

test('the board reader turns chess.com markup back into the start position', () => {
  const { api, dom } = mount(boardHtml());
  const boardEl = dom.window.document.querySelector('wc-chess-board');
  const read0 = api.readGridFromBoard(boardEl, false);
  assert.equal(read0.valid, true);
  assert.equal(api.Chess.gridToPlacement(read0.grid), 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
});

test('a piece being dragged invalidates the snapshot instead of guessing', () => {
  const html = boardHtml().replace('square-22', 'square-22 dragging');
  const { api, dom } = mount(html);
  const boardEl = dom.window.document.querySelector('wc-chess-board');
  const read0 = api.readGridFromBoard(boardEl, false);
  assert.equal(read0.isDragging, true);
  assert.equal(read0.valid, false);
});

test('a flag fall is detected from the modal, not from a board that never moved', () => {
  // The pieces do not move when the clock runs out. If the game-over signal were
  // read only on a position change, a session would sit on that board all night.
  const finished = mount(boardHtml() + '<div class="game-over-modal" style="position:fixed"><div class="game-over-modal-content">White won on time</div></div>');
  const scan = finished.api.scanBoard('w');
  assert.equal(scan.valid, true);
  assert.equal(scan.gameOver, true, 'the modal is the signal');
  const playing = mount(boardHtml() + '<div class="game-over-modal" style="display:none">hidden</div>');
  assert.equal(playing.api.scanBoard('w').gameOver, false, 'a hidden modal is not a finished game');
});

test('promotion and spare-piece pieces are not part of the board', () => {
  const html = boardHtml([['wk', '11'], ['bk', '88'], ['wp', '54']])
    .replace('<wc-chess-board', '<div class="spare-pieces"><div class="piece wq square-88"></div></div><wc-chess-board');
  const { api, dom } = mount(html);
  const boardEl = dom.window.document.querySelector('wc-chess-board');
  const read0 = api.readGridFromBoard(boardEl, false);
  assert.equal(read0.valid, true);
  assert.equal(api.Chess.gridToPlacement(read0.grid), '7k/8/8/8/4P3/8/8/K7');
});

test('the move list is read from .node rows, figurines included', () => {
  const html = `<wc-simple-move-list>
    <div class="node" data-ply="1"><span class="node-san">e4</span></div>
    <div class="node" data-ply="2"><span class="node-san">e5</span></div>
    <div class="node" data-ply="3"><span class="node-san"><span data-figurine="N">N</span>f3</span></div>
  </wc-simple-move-list>`;
  const { api } = mount(html);
  const entries = api.readMoveNodes();
  assert.equal(entries.length, 3);
  // The values come from another realm: compare the JSON, not the prototypes.
  assert.equal(JSON.stringify(api.readSanMoveList(entries)), JSON.stringify(['e4', 'e5', 'Nf3']));
});
test('a single rating with no row class is not guessed as the opponent', () => {
  // `top` is set for a single node so the board geometry can use it. When the
  // class and the layout both say nothing, returning that node put the only
  // rating in the rival row and anchored the engine to it.
  const { api } = mount('<div class="player-component"><span class="user-tagline-rating">(133)</span></div>');
  assert.equal(api.readOpponentRating('w', false), null);
  assert.equal(api.readMyRating('w', false), null);
});

// A mid-game board plus its move list is the shape the scan loop actually sees;
// the tracker, the list parser and the grid reader have to agree on it.
test('a mid-game scan reports ply, SAN history and whose clock runs', () => {
  const html = [
    '<wc-chess-board class="board">',
    '  <div class="piece bk square-58"></div><div class="piece bq square-48"></div>',
    '  <div class="piece br square-88"></div><div class="piece bp square-57"></div>',
    '  <div class="piece bp square-47"></div><div class="piece bp square-37"></div>',
    '  <div class="piece bp square-27"></div><div class="piece bp square-17"></div>',
    '  <div class="piece wp square-54"></div><div class="piece wp square-44"></div>',
    '  <div class="piece wp square-34"></div><div class="piece wp square-24"></div>',
    '  <div class="piece wp square-12"></div>',
    '  <div class="piece wk square-51"></div><div class="piece wr square-11"></div>',
    '  <div class="piece wr square-81"></div><div class="piece wb square-31"></div>',
    '  <div class="piece wn square-71"></div>',
    '  <div class="piece bn square-78"></div><div class="piece bb square-38"></div>',
    '  <div class="piece wn square-28"></div><div class="piece wr square-18"></div>',
    '</wc-chess-board>',
    '<wc-simple-move-list>',
    '  <div class="node" data-ply="1"><span class="node-san">e4</span></div>',
    '  <div class="node" data-ply="2"><span class="node-san">e5</span></div>',
    '</wc-simple-move-list>',
    '<div class="board-layout-bottom"><div class="clock-component clock-player-turn">0:09</div></div>'
  ].join('');
  const { api } = mount(html);
  const scan = api.scanBoard('w');
  assert.equal(scan.valid, true);
  assert.equal(scan.flipped, false);
  assert.equal(scan.plyCount, 2);
  assert.equal(JSON.stringify(scan.sanMoves), JSON.stringify(['e4', 'e5']));
  assert.equal(scan.activeClockTurn, 'w');
  assert.equal(scan.clockSeconds, 9);
});

test('a board marked flipped is read from the other side', () => {
  const { api, dom } = mount(boardHtml().replace('<wc-chess-board class="board">', '<wc-chess-board class="board flipped">'));
  const boardEl = dom.window.document.querySelector('wc-chess-board');
  const read0 = api.readGridFromBoard(boardEl, true);
  assert.equal(read0.valid, true);
  assert.equal(api.Chess.gridToPlacement(read0.grid), 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
});
test('the opponent rating is found under the names the live layout uses', () => {
  // Measured on /play/computer: player rows carry the rating in a
  // [data-user-block-part=rating] node, not in user-tagline-rating.
  const html = boardHtml() +
    '<div class="board-layout-top"><div class="player-row-top"><div class="player-row-component">' +
    '<div class="cc-user-block-component"><div class="cc-user-rating-white" data-user-block-part="rating">(1234)</div>' +
    '</div></div></div></div>' +
    '<div class="board-layout-bottom"><div class="player-row-bottom"><div class="player-row-component">' +
    '<div class="cc-user-block-component"><div class="cc-user-rating-white" data-user-block-part="rating">(1500)</div>' +
    '</div></div></div></div>';
  const { api } = mount(html);
  assert.equal(api.readOpponentRating('w', false), 1234, 'playing White, the opponent is on top');
  assert.equal(api.readOpponentRating('b', false), 1500, 'playing Black, the opponent is at the bottom');
  // The pool starts around 100: a 300 club player and a 113 beginner are valid.
  const low = mount(boardHtml() + '<div class="board-layout-top"><div class="player-row-top"><div class="cc-user-rating-white" data-user-block-part="rating">(300)</div></div></div>');
  assert.equal(low.api.readOpponentRating('w', false), 300);
  const beginner = mount(boardHtml() + '<div class="player-component player-top"><span class="user-tagline-rating">(113)</span></div>' + '<div class="player-component player-bottom"><span class="user-tagline-rating">(133)</span></div>');
  assert.equal(beginner.api.readOpponentRating('w', false), 113, 'a 113 beginner is a rating');
});

test('ratings are read from the player components the live game paints', () => {
  // Measured shape: no board-layout-* wrapper, the row class is on the player
  // component and the number lives in user-tagline-rating. This is the page
  // where the panel used to say "anonymous" and fall back to the ACPL estimate.
  const html = boardHtml() +
    '<div class="player-component player-top"><div class="user-tagline-component">' +
    '<span class="user-tagline-rating">(113)</span></div></div>' +
    '<div class="player-component player-bottom"><div class="user-tagline-component">' +
    '<span class="user-tagline-rating">(133)</span></div></div>';
  const { api } = mount(html);
  assert.equal(api.readOpponentRating('w', false), 113);
  assert.equal(api.readMyRating('w', false), 133);
  assert.equal(api.readOpponentRating('b', false), 133);
});

test('a paragraph that merely contains a number is not a rating', () => {
  const html = boardHtml() +
    '<div class="player-component player-top"><span class="user-tagline-rating">2086 games</span></div>' +
    '<div class="player-component player-bottom"><span class="user-tagline-rating">(133)</span></div>';
  const { api } = mount(html);
  assert.equal(api.readOpponentRating('w', false), null, 'a game count is not a rating');
});

test('an unrelated data-ply outside the move list does not erase the history', () => {
  const html = [
    '<wc-simple-move-list>',
    '  <div class="node" data-ply="1"><span class="node-san">e4</span></div>',
    '  <div class="node" data-ply="2"><span class="node-san">e5</span></div>',
    '</wc-simple-move-list>',
    '<div class="review-step" data-ply="9">Review step 9</div>'
  ].join('');
  const { api } = mount(html);
  assert.equal(JSON.stringify(api.readSanMoveList()), JSON.stringify(['e4', 'e5']));
});

test('a page that hides the ratings reports unknown instead of a guess', () => {
  const html = boardHtml() +
    '<div class="board-layout-top"><div class="player-top"><div class="clock-component clock-top"><div class="clock-time-monospace">6:51</div></div></div></div>' +
    '<div class="board-layout-bottom"><div class="player-bottom"></div></div>';
  const { api } = mount(html);
  assert.equal(api.readOpponentRating('w', false), null, 'the clock is not a rating');
  assert.equal(api.readOpponentRating('b', false), null);
});


test('a clock field with 60 or more seconds is not a time', () => {
  const { api } = mount('');
  assert.equal(api.parseClockTextSeconds('12:75'), null);
  assert.equal(api.parseClockTextSeconds('0:60'), null);
  assert.equal(api.parseClockTextSeconds('1:60:00'), null);
  assert.equal(api.parseClockTextSeconds('1:73:00'), null);
  assert.equal(api.parseClockTextSeconds('12:59.9'), 779.9);
  assert.equal(api.parseClockTextSeconds('1:02:03'), 3723);
});

test('the active clock is ours only when the turn is ours', () => {
  const opponentTurn = '<div class="board-layout-top"><div class="clock-component clock-player-turn">6:51</div></div>';
  const { api } = mount(opponentTurn);
  assert.equal(api.readClockSeconds('w', false), null,
    'the opponent clock is not our clock');
  assert.equal(api.readClockSeconds('b', false), 411,
    'it is our clock on our turn');
  const both = '<div class="board-layout-top"><div class="clock-component clock-player-turn">6:51</div></div>' +
    '<div class="board-layout-bottom"><div class="clock-component">0:09</div></div>';
  const mounted = mount(both);
  assert.equal(mounted.api.readClockSeconds('w', false), 9,
    'our own row is read even when the opponent is to move');
});


test('a clock field with a sign or a fractional minute is not a time', () => {
  const { api } = mount('');
  assert.equal(api.parseClockTextSeconds('-1'), null);
  assert.equal(api.parseClockTextSeconds('1.5:30'), null);
  assert.equal(api.parseClockTextSeconds('0:5x'), null);
  assert.equal(api.parseClockTextSeconds('0:05.5'), 5.5);
});
