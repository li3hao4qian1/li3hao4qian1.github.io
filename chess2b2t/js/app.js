/* ==========================================================================
   Chess2B2T · 应用逻辑
   ========================================================================== */
(function () {
  'use strict';

  var ChessCtor = window.Chess;
  var HalfCtor = window.HalfChess;
  var ChatCtor = window.Chaturaji;
  var ThreeCtor = window.ThreePlayer;
  var TttCtor = window.TicTacToe;
  var P = window.ChessPGN;

  if (!ChessCtor || !HalfCtor || !ChatCtor || !ThreeCtor || !TttCtor || !P) {
    document.body.innerHTML = '<p style="padding:40px;font:14px system-ui">棋规引擎加载失败，请确认 vendor/chess.js、js/halfchess.js、js/chaturaji.js、js/threeplayer.js 与 js/tictactoe.js 存在。</p>';
    return;
  }

  var START_FEN = P.START_FEN;
  var HALF_FEN = P.HALF_START_FEN;
  var CHJ_FEN = P.CHATURAJI_START_FEN;
  var THREE_FEN = P.THREE_START_FEN;
  var FILES8 = 'abcdefgh';
  var FILES4 = 'abcd';
  var FILES12 = 'abcdefghijkl';
  var PROMO_TYPES = [
    { type: 'q', name: '后' },
    { type: 'r', name: '车' },
    { type: 'b', name: '象' },
    { type: 'n', name: '马' }
  ];

  var SAMPLE_PGN = [
    '[Event "Opera Game"]',
    '[Site "Paris FRA"]',
    '[Date "1858.??.??"]',
    '[Round "-"]',
    '[White "Paul Morphy"]',
    '[Black "Duke Karl / Count Isouard"]',
    '[Result "1-0"]',
    '',
    '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7',
    '8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7',
    '14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0'
  ].join('\n');

  var TTT_SAMPLE = '5246713X';

  var RESULT_OPTIONS_CHESS = [
    ['*', '未结束 *'],
    ['1-0', '白胜 1-0'],
    ['0-1', '黑胜 0-1'],
    ['1/2-1/2', '和棋 ½-½']
  ];
  var RESULT_OPTIONS_TTT = [
    ['*', '未结束 *'],
    ['X', 'X 胜 X'],
    ['O', 'O 胜 O'],
    ['=', '和棋 =']
  ];

  var $ = function (id) { return document.getElementById(id); };

  var el = {};
  var cache = { cursor: -1, chess: null };
  var drag = null;
  var toastTimer = null;
  var animateNext = false;
  var lastCursorRendered = -1;

  var S = {
    headers: emptyHeaders(),
    plies: [],
    cursor: 0,
    startFen: START_FEN,
    variant: 'standard',
    halfLayout: 'RBKN',
    pendingLayout: 'RBKN',
    rotation: 0,
    selected: null,
    targets: [],
    promo: null,
    autoTimer: null,
    resultAuto: false,
    fileNameDirty: false
  };

  /* ------------------------------------------------------------------------
     初始化
     ------------------------------------------------------------------------ */
  function init() {
    cacheDom();
    bindBoard();
    bindControls();
    bindPanels();
    bindKeyboard();
    bindFileDrop();

    var savedTheme = safeGet('c2b2t-theme');
    setTheme(savedTheme === 'light' ? 'light' : 'dark');

    renderLayouts();
    applyVariantChrome();

    var fromLink = readHashGame();
    if (fromLink) {
      runImport(fromLink, { silent: true });
    } else {
      runImport(SAMPLE_PGN, { silent: true });
    }
    if (!S.plies.length) {
      newGame();
    }
  }

  function cacheDom() {
    el.board = $('board');
    el.rankLabels = $('rankLabels');
    el.fileLabels = $('fileLabels');
    el.promo = $('promo');
    el.promoOptions = $('promoOptions');
    el.status = $('status');
    el.statusMain = $('statusMain');
    el.statusSub = $('statusSub');
    el.seatTop = $('seatTop');
    el.seatBottom = $('seatBottom');
    el.nameTop = $('nameTop');
    el.nameBottom = $('nameBottom');
    el.subTop = $('subTop');
    el.subBottom = $('subBottom');
    el.dotTop = $('dotTop');
    el.dotBottom = $('dotBottom');
    el.movesList = $('movesList');
    el.moveCount = $('moveCount');
    el.moveComment = $('moveComment');
    el.fWhite = $('fWhite');
    el.fBlack = $('fBlack');
    el.fEvent = $('fEvent');
    el.fDate = $('fDate');
    el.fResult = $('fResult');
    el.fFileName = $('fFileName');
    el.pgnOut = $('pgnOut');
    el.fenOut = $('fenOut');
    el.fenIn = $('fenIn');
    el.fenDetail = $('fenDetail');
    el.fenFeedback = $('fenFeedback');
    el.importArea = $('importArea');
    el.importFeedback = $('importFeedback');
    el.gameList = $('gameList');
    el.dropzone = $('dropzone');
    el.fileInput = $('fileInput');
    el.dragVeil = $('dragVeil');
    el.toast = $('toast');
    el.speed = $('speed');
    el.btnPlay = $('btnPlay');
    el.page = document.querySelector('.page');
    el.boardCol = $('boardCol');
    el.engineBadge = $('engineBadge');
    el.modeTag = $('modeTag');
    el.modeTagMoves = $('modeTagMoves');
    el.variantSwitch = $('variantSwitch');
    el.layoutList = $('layoutList');
    el.btnLoadSample = $('btnLoadSample');
    el.btnLoadStartPos = $('btnLoadStartPos');
    el.btnRotate = $('btnRotate');
    el.chSeats = $('chSeats');
    el.blockLayouts = $('blockLayouts');
    el.rulesHalf = $('rulesHalf');
    el.rulesChaturaji = $('rulesChaturaji');
    el.rulesThree = $('rulesThree');
    el.rulesTtt = $('rulesTtt');
    el.exportHint = $('exportHint');
    el.importPlaceholderDefault = el.importArea ? el.importArea.placeholder : '';
    el.exportHintDefault = el.exportHint ? el.exportHint.innerHTML.trim() : '';
  }

  function emptyHeaders() {
    return {
      Event: '',
      Site: '',
      Date: stampToday(),
      Round: '-',
      White: '',
      Black: '',
      Result: '*'
    };
  }

  /* ------------------------------------------------------------------------
     变种与局面访问
     ------------------------------------------------------------------------ */
  function isChaturajiFen(fen) { return ChatCtor.looksLikeFen(fen); }
  function isThreeFen(fen) { return ThreeCtor.looksLikeFen(fen); }

  function variantOfFen(fen) {
    if (isThreeFen(fen)) return 'three';
    if (isChaturajiFen(fen)) return 'chaturaji';
    return isHalfFen(fen) ? 'half' : 'standard';
  }

  function fenWidth(fen) {
    if (isChaturajiFen(fen) || isThreeFen(fen)) return 8;
    var first = String(fen || '').trim().split(/\s+/)[0].split('/')[0] || '';
    var width = 0;
    for (var i = 0; i < first.length; i++) {
      var ch = first.charAt(i);
      width += /[1-8]/.test(ch) ? parseInt(ch, 10) : 1;
    }
    return width;
  }

  function isHalfFen(fen) {
    if (isThreeFen(fen) || isChaturajiFen(fen)) return false;
    return fenWidth(fen) === 4;
  }

  function makeEngine(fen) {
    // 井字棋没有 FEN：viewer() 以空串调用；PGN 解析传入真实 FEN 时仍走棋类引擎
    if (S.variant === 'ttt' && !fen) return new TttCtor();
    if (isThreeFen(fen)) return new ThreeCtor(fen);
    if (isChaturajiFen(fen)) return new ChatCtor(fen);
    return isHalfFen(fen) ? new HalfCtor(fen) : new ChessCtor(fen);
  }

  function files() {
    if (S.variant === 'three') return FILES12;
    return S.variant === 'half' ? FILES4 : FILES8;
  }

  function rows() {
    return S.variant === 'three' ? 12 : 8;
  }

  function variantColors() {
    if (S.variant === 'three') return ThreeCtor.COLORS.slice();
    if (S.variant === 'chaturaji') return ChatCtor.COLORS.slice();
    return [];
  }

  function pieceSrc(piece) {
    if (!piece) return '';
    if (S.variant === 'chaturaji') return 'img/4' + piece.color + piece.type + '.png';
    if (S.variant === 'three') return 'img/3' + piece.color + piece.type + '.png';
    return 'img/' + piece.color + piece.type + '.png';
  }

  function colorName(color) {
    if (color === 'w') return '白方';
    if (S.variant === 'three') return ThreeCtor.colorName(color);
    if (color === 'b' && S.variant !== 'chaturaji') return '黑方';
    return ChatCtor.colorName(color);
  }

  function viewer() {
    if (cache.cursor === S.cursor && cache.chess) return cache.chess;
    var chess = makeEngine(S.startFen);
    for (var i = 0; i < S.cursor; i++) {
      if (!chess.move(S.plies[i].san)) break;
    }
    cache.cursor = S.cursor;
    cache.chess = chess;
    return chess;
  }

  function invalidate() {
    cache.cursor = -1;
    cache.chess = null;
  }

  function promotionOptions(chess, from, to) {
    var moves;
    try { moves = chess.moves({ square: from, verbose: true }); } catch (e) { return []; }
    var seen = {};
    var out = [];
    moves.forEach(function (m) {
      if (m.to !== to || !m.promotion || seen[m.promotion]) return;
      seen[m.promotion] = true;
      out.push(m.promotion);
    });
    return out;
  }

  function targetList(chess, square) {
    var moves;
    try { moves = chess.moves({ square: square, verbose: true }); } catch (e) { return []; }
    var seen = {};
    var out = [];
    moves.forEach(function (m) {
      if (seen[m.to]) return;
      seen[m.to] = true;
      out.push({
        square: m.to,
        capture: m.flags.indexOf('c') !== -1 || m.flags.indexOf('e') !== -1
      });
    });
    return out;
  }

  function findKing(chess, color) {
    var cols = files().length;
    var maxRank = rows();
    for (var f = 0; f < cols; f++) {
      for (var r = 0; r < maxRank; r++) {
        var sq = files()[f] + (r + 1);
        var p = chess.get(sq);
        if (p && p.type === 'k' && p.color === color) return sq;
      }
    }
    return null;
  }

  /* ------------------------------------------------------------------------
     渲染
     ------------------------------------------------------------------------ */
  function render() {
    var chess = viewer();
    renderBoard(chess);
    renderSeats(chess);
    renderStatus(chess);
    renderMoves();
    renderHeaders();
    if (S.variant !== 'ttt') renderFen(chess);
    renderPgn();
    renderNav();
    animateNext = false;
    lastCursorRendered = S.cursor;
  }

  function boardView() {
    var cols = files();
    var n = cols.length;
    var m = rows();
    var rot = ((S.rotation % 360) + 360) % 360;
    var squares = [];
    var left = [];
    var bottom = [];
    var viewCols = n;
    var viewRows = m;
    var rankList = [];
    for (var i = 0; i < m; i++) rankList.push(String(i + 1));

    if (rot === 90 || rot === 270) {
      viewCols = m;
      viewRows = n;
      for (var y = 0; y < viewRows; y++) {          // y 走文件
        for (var x = 0; x < viewCols; x++) {        // x 走 Rank
          var f90 = rot === 90 ? y : n - 1 - y;
          var r90 = rot === 90 ? x : m - 1 - x;
          squares.push(cols.charAt(f90) + (r90 + 1));
        }
      }
      left = cols.split('');
      if (rot === 270) left.reverse();
      bottom = rot === 90 ? rankList.slice() : rankList.slice().reverse();
    } else {
      for (var y2 = 0; y2 < viewRows; y2++) {
        for (var x2 = 0; x2 < viewCols; x2++) {
          var f = rot === 0 ? x2 : n - 1 - x2;
          var r = rot === 0 ? m - 1 - y2 : y2;
          squares.push(cols.charAt(f) + (r + 1));
        }
      }
      left = rot === 0 ? rankList.slice().reverse() : rankList.slice();
      bottom = rot === 0 ? cols.split('') : cols.split('').reverse();
    }

    return { cols: viewCols, rows: viewRows, squares: squares, left: left, bottom: bottom };
  }

  function renderBoard(chess) {
    el.board.classList.toggle('is-three', S.variant === 'three');
    el.board.classList.toggle('is-ttt', S.variant === 'ttt');
    if (S.variant === 'three') { renderThreeBoard(chess); return; }
    if (S.variant === 'ttt') { renderTttBoard(chess); return; }
    var turn = chess.turn();
    var cols = files();
    var inCheck = chess.in_check && chess.in_check();
    var kingSq = inCheck ? findKing(chess, turn) : null;
    var last = S.cursor > 0 ? S.plies[S.cursor - 1] : null;
    var targets = {};
    if (S.selected) {
      S.targets.forEach(function (t) { targets[t.square] = t; });
    }

    var view = boardView();
    var aliveColors = (S.variant === 'chaturaji' && chess.alive) ? chess.alive() : null;
    el.board.style.gridTemplateColumns = 'repeat(' + view.cols + ', 1fr)';
    el.board.style.gridTemplateRows = 'repeat(' + view.rows + ', 1fr)';
    el.board.style.aspectRatio = view.cols + ' / ' + view.rows;

    var html = '';

    for (var i = 0; i < view.squares.length; i++) {
      var sq = view.squares[i];
      var file = cols.indexOf(sq.charAt(0));
      var rank = parseInt(sq.charAt(1), 10) - 1;
      var dark = (file + rank) % 2 === 0;
      if (S.variant === 'three' && ThreeCtor && typeof ThreeCtor.isDark === 'function') {
        dark = ThreeCtor.isDark(sq);
      }
      var piece = chess.get(sq);
      var cls = ['sq', dark ? 'dark' : 'light'];
      var inner = '';

      if (S.variant === 'three') {
        var region = ThreeCtor.regionOf(sq);
        cls.push('arm-' + (region || 'hub'));
      }

      if (piece && piece.color === turn) cls.push('own');
      if (targets[sq]) {
        cls.push('target', 'can-move');
        inner += targets[sq].capture ? '<span class="ring"></span>' : '<span class="dot"></span>';
      }
      if (S.selected === sq) cls.push('sel');
      if (last && (last.from === sq || last.to === sq)) cls.push('last');
      if (kingSq === sq) cls.push('check');
      if (aliveColors && piece && aliveColors.indexOf(piece.color) === -1) cls.push('dead');
      if (animateNext && last && last.to === sq) cls.push('enter');

      if (kingSq === sq) inner += '<span class="check-glow"></span>';
      if (piece) {
        inner += '<img class="piece" src="' + pieceSrc(piece) + '" alt="" draggable="false">';
      }

      html += '<div class="' + cls.join(' ') + '" data-sq="' + sq + '">' + inner + '</div>';
    }
    el.board.innerHTML = html;

    el.fileLabels.innerHTML = view.bottom.map(function (f) { return '<span>' + f + '</span>'; }).join('');
    el.rankLabels.innerHTML = view.left.map(function (r) { return '<span>' + r + '</span>'; }).join('');
  }

  /* ------------------------------------------------------------------------
     井字棋：3×3 棋盘（格号 1..9，X = 3bp.png，O = 3rp.png）
     ------------------------------------------------------------------------ */
  function renderTttBoard(chess) {
    var cells = chess.cells();
    var last = S.cursor > 0 ? S.plies[S.cursor - 1] : null;
    var winLine = chess.winLine();

    el.board.style.gridTemplateColumns = 'repeat(3, 1fr)';
    el.board.style.gridTemplateRows = 'repeat(3, 1fr)';
    el.board.style.aspectRatio = '1 / 1';

    var html = '';
    for (var i = 0; i < 9; i++) {
      var n = i + 1;
      var v = cells[i];
      var cls = ['sq', 'ttt-sq'];
      if (v) cls.push('has');
      if (last && last.to === String(n)) cls.push('last');
      if (winLine && winLine.indexOf(n) !== -1) cls.push('win');
      if (animateNext && last && last.to === String(n)) cls.push('enter');

      var inner = '<span class="ttt-num">' + n + '</span>';
      if (v) {
        inner += '<img class="piece" src="img/3' + (v === 'x' ? 'b' : 'r') + 'p.png" alt="' +
          v.toUpperCase() + '" draggable="false">';
      }
      html += '<div class="' + cls.join(' ') + '" data-sq="' + n + '">' + inner + '</div>';
    }
    el.board.innerHTML = html;
    el.fileLabels.innerHTML = '';
    el.rankLabels.innerHTML = '';
  }

  /* ------------------------------------------------------------------------
     三人棋：SVG 棋盘（三臂风车 + 120° 扇形连廊）
     ------------------------------------------------------------------------ */
  var threeGeo = null;
  function threeView() {
    if (!threeGeo) {
      var g = ThreeCtor.geometry;
      var pad = 0.9;
      var w = g.w + pad * 2, h = g.h + pad * 2;
      threeGeo = {
        minX: g.minX - pad, minY: g.minY - pad, w: w, h: h,
        vb: (g.minX - pad) + ' ' + (g.minY - pad) + ' ' + w + ' ' + h,
        ratio: w / h,
        pad: pad
      };
    }
    return threeGeo;
  }

  function polyPoints(poly) {
    var out = [];
    for (var i = 0; i < poly.length; i++) {
      out.push(poly[i][0].toFixed(3) + ',' + poly[i][1].toFixed(3));
    }
    return out.join(' ');
  }

  function renderThreeLabels() {
    var out = [];
    ThreeCtor.COLORS.forEach(function (color) {
      var cells = [];
      ThreeCtor.CELLS.forEach(function (c) { if (c.kind === 'camp' && c.color === color) cells.push(c); });
      if (!cells.length) return;
      var cx = 0, cy = 0;
      cells.forEach(function (c) { cx += c.cx; cy += c.cy; });
      cx /= cells.length; cy /= cells.length;
      var deg = -120 * cells[0].k;

      function place(mx, my, text) {
        var dx = mx - cx, dy = my - cy;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        var px = mx + (dx / len) * 0.52;
        var py = my + (dy / len) * 0.52;
        out.push('<text class="coord" x="' + px.toFixed(3) + '" y="' + py.toFixed(3) +
          '" transform="rotate(' + deg + ' ' + px.toFixed(3) + ' ' + py.toFixed(3) + ')">' + text + '</text>');
      }

      cells.forEach(function (c) {
        if (c.r === 0) {
          place((c.poly[0][0] + c.poly[1][0]) / 2, (c.poly[0][1] + c.poly[1][1]) / 2, 'abcdefgh'.charAt(c.f));
        }
        if (c.f === 0) {
          place((c.poly[0][0] + c.poly[3][0]) / 2, (c.poly[0][1] + c.poly[3][1]) / 2, String(c.r + 1));
        }
      });
    });
    return out.join('');
  }

  function renderThreeBoard(chess) {
    var turn = chess.turn();
    var inCheck = !!(chess.in_check && chess.in_check());
    var kingSq = null;
    if (inCheck) {
      var ki = chess.kingSquare(turn);
      if (ki >= 0) kingSq = ThreeCtor.CELLS[ki].id;
    }
    var last = S.cursor > 0 ? S.plies[S.cursor - 1] : null;
    var targets = {};
    if (S.selected) {
      S.targets.forEach(function (t) { targets[t.square] = t; });
    }
    var alive = chess.alive ? chess.alive() : ThreeCtor.COLORS;
    var view = threeView();
    var cells = ThreeCtor.CELLS;
    var html = [];

    html.push('<svg class="three-board" viewBox="' + view.vb +
      '" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">');

    for (var i = 0; i < cells.length; i++) {
      var cell = cells[i];
      var piece = chess.get(cell.id);
      var pts = polyPoints(cell.poly);
      var cls = ['sq', cell.dark ? 'dark' : 'light'];
      if (cell.kind === 'band') cls.push('link');
      if (piece && piece.color === turn) cls.push('own');
      if (targets[cell.id]) {
        cls.push('target');
        if (targets[cell.id].capture) cls.push('capture');
      }
      if (S.selected === cell.id) cls.push('sel');
      if (last && (last.from === cell.id || last.to === cell.id)) cls.push('last');
      if (kingSq === cell.id) cls.push('check');
      if (piece && alive.indexOf(piece.color) === -1) cls.push('dead');

      var inner = '<title>' + cell.id + '</title><polygon class="cell" points="' + pts + '"/>';
      if (cell.kind === 'camp') inner += '<polygon class="tint t-' + cell.color + '" points="' + pts + '"/>';

      // 连廊格是梯形 / 扇形，宽高不一致：按格子的最小边缩放着子与靶点，避免溢出到邻格
      var bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      for (var pi = 0; pi < cell.poly.length; pi++) {
        var px = cell.poly[pi][0], py = cell.poly[pi][1];
        if (px < bx0) bx0 = px;
        if (px > bx1) bx1 = px;
        if (py < by0) by0 = py;
        if (py > by1) by1 = py;
      }
      var minDim = Math.min(bx1 - bx0, by1 - by0) || 1;

      if (targets[cell.id]) {
        var cx = cell.cx.toFixed(3), cy = cell.cy.toFixed(3);
        if (targets[cell.id].capture) {
          inner += '<circle class="ring" cx="' + cx + '" cy="' + cy + '" r="' +
            Math.min(0.46, minDim * 0.5).toFixed(3) + '"/>';
        } else {
          inner += '<circle class="dot" cx="' + cx + '" cy="' + cy + '" r="' +
            Math.min(0.145, minDim * 0.17).toFixed(3) + '"/>';
        }
      }
      if (piece) {
        var ps = Math.min(0.86, minDim * 0.94);
        inner += '<image class="pc" x="' + (cell.cx - ps / 2).toFixed(3) +
          '" y="' + (cell.cy - ps / 2).toFixed(3) + '" width="' + ps.toFixed(3) + '" height="' + ps.toFixed(3) +
          '" href="' + pieceSrc(piece) + '" preserveAspectRatio="xMidYMid meet"/>';
      }
      html.push('<g class="' + cls.join(' ') + '" data-sq="' + cell.id + '">' + inner + '</g>');
    }

    html.push(renderThreeLabels());
    html.push('</svg>');

    el.board.innerHTML = html.join('');
    el.board.style.gridTemplateColumns = '';
    el.board.style.gridTemplateRows = '';
    el.board.style.aspectRatio = String(view.ratio);
    // 三人棋盘本身 120° 三向对称，视角旋转按 120° 取整即可严丝合缝
    var deg = (Math.round((S.rotation || 0) / 120) * 120) % 360;
    var svgNode = el.board.querySelector('svg');
    if (svgNode) {
      svgNode.style.transformOrigin = '50% 50%';
      svgNode.style.transform = deg ? 'rotate(' + deg + 'deg)' : '';
    }
    el.fileLabels.innerHTML = '';
    el.rankLabels.innerHTML = '';
  }

  function renderSeats(chess) {
    if (S.variant === 'ttt') {
      if (el.chSeats) el.chSeats.hidden = true;
      el.seatTop.hidden = false;
      el.seatBottom.hidden = false;
      el.nameTop.textContent = S.headers.Black || 'O 方';
      el.nameBottom.textContent = S.headers.White || 'X 方';
      el.seatTop.classList.remove('is-white');
      el.seatBottom.classList.add('is-white');
      el.subTop.textContent = S.headers.Black ? 'O 方 · 后手' : '后手';
      el.subBottom.textContent = S.headers.White ? 'X 方 · 先手' : '先手';
      var tttTurn = chess.turn();
      el.dotTop.classList.toggle('is-active', tttTurn === 'o');
      el.dotBottom.classList.toggle('is-active', tttTurn === 'x');
      return;
    }

    var multi = S.variant === 'chaturaji' || S.variant === 'three';
    if (el.chSeats) el.chSeats.hidden = !multi;
    el.seatTop.hidden = multi;
    el.seatBottom.hidden = multi;

    if (multi) {
      renderChSeats(chess);
      return;
    }

    var flipped = S.rotation === 180;
    var topColor = flipped ? 'w' : 'b';
    var bottomColor = flipped ? 'b' : 'w';
    var white = S.headers.White || '白方';
    var black = S.headers.Black || '黑方';

    el.nameTop.textContent = topColor === 'w' ? white : black;
    el.nameBottom.textContent = bottomColor === 'w' ? white : black;
    el.seatTop.classList.toggle('is-white', topColor === 'w');
    el.seatBottom.classList.toggle('is-white', bottomColor === 'w');

    var topElo = topColor === 'w' ? S.headers.WhiteElo : S.headers.BlackElo;
    var bottomElo = bottomColor === 'w' ? S.headers.WhiteElo : S.headers.BlackElo;
    var topName = topColor === 'w' ? S.headers.White : S.headers.Black;
    var bottomName = bottomColor === 'w' ? S.headers.White : S.headers.Black;
    el.subTop.textContent = seatSub(topColor, !!topName, topElo);
    el.subBottom.textContent = seatSub(bottomColor, !!bottomName, bottomElo);

    var turn = chess.turn();
    el.dotTop.classList.toggle('is-active', turn === topColor);
    el.dotBottom.classList.toggle('is-active', turn === bottomColor);
  }

  function renderChSeats(chess) {
    var colors = variantColors();
    var turn = chess.turn();
    var alive = chess.alive ? chess.alive() : colors;
    var scores = chess.scores || null;
    if (el.chSeats) el.chSeats.classList.toggle('is-three', colors.length === 3);
    var html = colors.map(function (color) {
      var out = alive.indexOf(color) === -1;
      var active = color === turn && !out;
      var meta = out ? '出局' : (scores ? (scores[color] || 0) + ' 分' : '行棋中');
      return '<div class="ch-chip' + (active ? ' is-active' : '') + (out ? ' is-out' : '') +
        '" data-color="' + color + '">' +
        '<span class="ch-dot ch-' + color + '"></span>' +
        '<span class="ch-name">' + colorName(color) + '</span>' +
        '<span class="ch-score">' + meta + '</span>' +
        '</div>';
    }).join('');
    el.chSeats.innerHTML = html;
  }

  function seatSub(color, hasName, elo) {
    var parts = [];
    if (hasName) parts.push(color === 'w' ? '白方' : '黑方');
    if (elo) parts.push('Elo ' + elo);
    return parts.join(' · ');
  }

  function renderStatus(chess) {
    var main = '';
    var sub = '';
    var over = false;

    if (S.variant === 'ttt') {
      if (chess.game_over()) {
        main = chess.winner() ? chess.winner() + ' 获胜' : '和棋';
        sub = '井字棋 · 共 ' + S.plies.length + ' 手 · 结果 ' + (S.headers.Result || '*');
        over = true;
      } else {
        main = '轮到 ' + chess.turn().toUpperCase();
        sub = '井字棋 · 第 ' + (S.cursor + 1) + ' 手';
      }
      if (S.cursor < S.plies.length) {
        sub = '回放 第 ' + S.cursor + ' / ' + S.plies.length + ' 手 · ' + sub;
      }
      el.statusMain.textContent = main;
      el.statusSub.textContent = sub;
      el.status.classList.toggle('is-over', over);
      return;
    }

    if (S.variant === 'three') {
      var alive3 = chess.alive ? chess.alive() : [];
      if (chess.game_over && chess.game_over()) {
        var w3 = chess.winner ? chess.winner() : null;
        main = w3 ? colorName(w3) + '获胜' : '对局结束';
        sub = '3 Player Chess · 共 ' + S.plies.length + ' 着';
        over = true;
      } else {
        main = '轮到' + colorName(chess.turn()) +
          ((chess.in_check && chess.in_check()) ? ' · 被将军' : '');
        var p3 = chess.fen().split(' ');
        sub = '3 Player Chess · 第 ' + p3[5] + ' 回合 · 半回合 ' + p3[4];
      }
      var outs = ThreeCtor.COLORS.filter(function (c) { return alive3.indexOf(c) === -1; });
      if (outs.length) {
        sub = sub + ' · ' + outs.map(function (c) { return ThreeCtor.colorName(c) + '出局'; }).join('、');
      }
      if (S.cursor < S.plies.length) {
        sub = '回放 第 ' + S.cursor + ' / ' + S.plies.length + ' 着 · ' + sub;
      }
      el.statusMain.textContent = main;
      el.statusSub.textContent = sub;
      el.status.classList.toggle('is-over', over);
      return;
    }

    if (S.variant === 'chaturaji') {
      if (chess.game_over && chess.game_over()) {
        var winner = chess.winner ? chess.winner() : null;
        main = winner ? colorName(winner) + '以最高分获胜' : '对局结束 · 同分并列';
        sub = 'Chaturaji · 四色 · 三王被吃';
        over = true;
      } else {
        main = '轮到' + colorName(chess.turn());
        var chParts = chess.fen().split(' ');
        sub = 'Chaturaji · 第 ' + chParts[5] + ' 回合';
      }
      if (S.cursor < S.plies.length) {
        sub = '回放 第 ' + S.cursor + ' / ' + S.plies.length + ' 着 · ' + sub;
      }
      el.statusMain.textContent = main;
      el.statusSub.textContent = sub;
      el.status.classList.toggle('is-over', over);
      return;
    }

    var turn = chess.turn() === 'w' ? '白方' : '黑方';

    if (chess.in_checkmate()) {
      var loser = chess.turn() === 'w' ? '白方' : '黑方';
      var winner = chess.turn() === 'w' ? '黑方' : '白方';
      main = loser + '被将死，' + winner + '获胜';
      sub = '结果 ' + (S.headers.Result || '*');
      over = true;
    } else if (chess.in_stalemate && chess.in_stalemate()) {
      main = '逼和，和棋';
      sub = '结果 ½-½';
      over = true;
    } else if (chess.insufficient_material && chess.insufficient_material()) {
      main = '子力不足，和棋';
      sub = '结果 ½-½';
      over = true;
    } else if (chess.in_threefold_repetition && chess.in_threefold_repetition()) {
      main = '三次重复局面，和棋';
      sub = '结果 ½-½';
      over = true;
    } else if (chess.in_draw && chess.in_draw()) {
      main = '和棋';
      sub = '50 步规则或重复局面';
      over = true;
    } else {
      main = '轮到' + turn + (chess.in_check() ? ' · 将军' : '');
      var fenParts = chess.fen().split(' ');
      sub = (S.variant === 'half' ? 'Half Chess · ' : '') +
        '第 ' + fenParts[5] + ' 回合 · 半回合计数 ' + fenParts[4];
    }

    if (S.cursor < S.plies.length) {
      sub = '回放 第 ' + S.cursor + ' / ' + S.plies.length + ' 着 · ' + sub;
    }

    el.statusMain.textContent = main;
    el.statusSub.textContent = sub;
    el.status.classList.toggle('is-over', over);
  }

  function renderMoves() {
    var count = S.plies.length;
    var unit = S.variant === 'ttt' ? ' 手' : ' 着';
    el.moveCount.textContent = count ? count + unit : '0' + unit;
    el.movesList.classList.toggle('is-four', S.variant === 'chaturaji');
    el.movesList.classList.toggle('is-three', S.variant === 'three');

    if (!count) {
      el.movesList.innerHTML = '<p class="empty">' + (S.variant === 'ttt'
        ? '点击棋盘落子，或从「导入」粘贴记法（如 5246713X）。'
        : '棋盘上走子，或从「导入」粘贴 PGN。') + '</p>';
      el.moveComment.hidden = true;
      return;
    }

    if (S.variant === 'ttt') {
      renderTttMoves();
      return;
    }

    if (S.variant === 'chaturaji' || S.variant === 'three') {
      renderChMoves();
      return;
    }

    var entries = [];
    var chess = makeEngine(S.startFen);
    for (var i = 0; i < count; i++) {
      var isWhite = chess.turn() === 'w';
      var no = parseInt(chess.fen().split(' ')[5], 10) || 1;
      entries.push({ ply: i, isWhite: isWhite, no: no });
      if (!chess.move(S.plies[i].san)) break;
    }

    var rows = [];
    var row = null;
    entries.forEach(function (en) {
      if (!row || (en.isWhite && (row.white || row.no !== en.no))) {
        row = { no: en.no, white: null, black: null };
        rows.push(row);
      }
      if (en.isWhite) row.white = en; else row.black = en;
    });

    var html = '';
    rows.forEach(function (r) {
      html += '<div class="move-row"><span class="num">' + r.no + '.</span>';
      html += cell(r.white);
      html += cell(r.black);
      html += '</div>';
    });
    el.movesList.innerHTML = html;

    var current = el.movesList.querySelector('.mv.is-current');
    if (current && S.cursor !== lastCursorRendered) {
      scrollMovesTo(current);
    }

    var comment = S.cursor > 0 ? S.plies[S.cursor - 1].comment : '';
    el.moveComment.textContent = comment;
    el.moveComment.hidden = !comment;

    function cell(en) {
      if (!en) return '<span class="mv is-blank"></span>';
      var cls = 'mv' + (en.ply === S.cursor - 1 ? ' is-current' : '');
      return '<button type="button" class="' + cls + '" data-ply="' + en.ply + '">' + escapeHtml(S.plies[en.ply].san) + '</button>';
    }
  }

  function renderChMoves() {
    var colors = variantColors();
    var entries = [];
    var chess = makeEngine(S.startFen);

    for (var i = 0; i < S.plies.length; i++) {
      // 用“实际走子的一方 + 当时的回合数”定位行列；
      // 某一方出局后不会再按顺序补齐空列，因此不会错位
      var color = chess.turn();
      var parts = chess.fen().split(' ');
      var no = parseInt(parts[5], 10) || 1;
      entries.push({ ply: i, color: color, no: no });
      if (!chess.move(S.plies[i].san)) break;
    }

    var rows = [];
    entries.forEach(function (en) {
      var lastRow = rows[rows.length - 1];
      if (!lastRow || lastRow.no !== en.no) {
        lastRow = { no: en.no, cells: [] };
        for (var c = 0; c < colors.length; c++) lastRow.cells.push(null);
        rows.push(lastRow);
      }
      var slot = colors.indexOf(en.color);
      if (slot < 0) slot = 0;
      lastRow.cells[slot] = en;
    });

    var html = '';
    rows.forEach(function (r) {
      html += '<div class="move-row ' + (colors.length === 4 ? 'four' : 'three') + '">' +
        '<span class="num">' + r.no + '.</span>';
      for (var c = 0; c < colors.length; c++) html += cellCh(r.cells[c]);
      html += '</div>';
    });
    el.movesList.innerHTML = html;

    var current = el.movesList.querySelector('.mv.is-current');
    if (current && S.cursor !== lastCursorRendered) scrollMovesTo(current);

    var comment = S.cursor > 0 ? S.plies[S.cursor - 1].comment : '';
    el.moveComment.textContent = comment;
    el.moveComment.hidden = !comment;

    function cellCh(en) {
      if (!en) return '<span class="mv is-blank"></span>';
      var cls = 'mv' + (en.ply === S.cursor - 1 ? ' is-current' : '');
      return '<button type="button" class="' + cls + ' ch-' + en.color + '" data-ply="' + en.ply + '">' +
        escapeHtml(S.plies[en.ply].san) + '</button>';
    }
  }

  function renderTttMoves() {
    var html = '';
    for (var i = 0; i < S.plies.length; i += 2) {
      html += '<div class="move-row"><span class="num">' + (i / 2 + 1) + '.</span>' +
        tttCell(i) + tttCell(i + 1) + '</div>';
    }
    el.movesList.innerHTML = html;

    var current = el.movesList.querySelector('.mv.is-current');
    if (current && S.cursor !== lastCursorRendered) scrollMovesTo(current);

    el.moveComment.textContent = '记法：' + TttCtor.stringify(S.plies, S.headers.Result);
    el.moveComment.hidden = false;

    function tttCell(idx) {
      if (idx >= S.plies.length) return '<span class="mv is-blank"></span>';
      var cls = 'mv' + (idx === S.cursor - 1 ? ' is-current' : '');
      return '<button type="button" class="' + cls + '" data-ply="' + idx + '">' +
        escapeHtml(S.plies[idx].san) + '</button>';
    }
  }

  function scrollMovesTo(node) {
    var box = el.movesList;
    var nb = node.getBoundingClientRect();
    var bb = box.getBoundingClientRect();
    if (nb.top < bb.top) {
      box.scrollTop += nb.top - bb.top - 4;
    } else if (nb.bottom > bb.bottom) {
      box.scrollTop += nb.bottom - bb.bottom + 4;
    }
  }

  function renderHeaders() {
    setValue(el.fWhite, S.headers.White || '');
    setValue(el.fBlack, S.headers.Black || '');
    setValue(el.fEvent, S.headers.Event || '');
    setValue(el.fDate, S.headers.Date || '');
    el.fResult.value = S.headers.Result || '*';

    if (!S.fileNameDirty) {
      setValue(el.fFileName, defaultFileName());
    }
  }

  function setValue(input, value) {
    if (document.activeElement === input) return;
    if (input.value !== value) input.value = value;
  }

  function renderFen(chess) {
    var fen = chess.fen();
    el.fenOut.value = fen;
    var parts = fen.split(' ');
    var three = S.variant === 'three';
    var turnText = three ? colorName(parts[1]) : (parts[1] === 'w' ? '白方' : '黑方');
    el.fenDetail.innerHTML = [
      item('轮到', turnText),
      item('易位权', three ? threeCastleText(parts[2]) : castleText(parts[2])),
      item('吃过路兵', parts[3] === '-' ? '无' : parts[3]),
      item('半回合计数', parts[4]),
      item('回合数', parts[5])
    ].join('');
  }

  function threeCastleText(code) {
    if (!code || code === '-') return '无';
    var bits = code.split(',').map(function (token) {
      var color = token.charAt(0);
      var flags = token.slice(1);
      var sides = [];
      if (flags.indexOf('K') !== -1) sides.push('短');
      if (flags.indexOf('Q') !== -1) sides.push('长');
      return sides.length ? colorName(color) + sides.join('/') : '';
    }).filter(function (x) { return !!x; });
    return bits.length ? bits.join('、') : '无';
  }

  function item(label, value) {
    return '<dt>' + label + '</dt><dd>' + escapeHtml(value) + '</dd>';
  }

  function castleText(code) {
    if (!code || code === '-') return '无';
    var bits = [];
    if (code.indexOf('K') !== -1) bits.push('白方短');
    if (code.indexOf('Q') !== -1) bits.push('白方长');
    if (code.indexOf('k') !== -1) bits.push('黑方短');
    if (code.indexOf('q') !== -1) bits.push('黑方长');
    return bits.length ? bits.join('、') : '无';
  }

  function currentPgn() {
    if (S.variant === 'ttt') return TttCtor.stringify(S.plies, S.headers.Result);
    var headers = Object.assign({}, S.headers);
    if (S.variant === 'half') headers.Variant = 'Half Chess';
    else if (S.variant === 'chaturaji') headers.Variant = 'Chaturaji';
    else if (S.variant === 'three') headers.Variant = '3 Player Chess';
    else delete headers.Variant;
    return P.build(headers, S.plies, S.startFen);
  }

  function renderPgn() {
    var pgn = currentPgn();
    if (el.pgnOut.value !== pgn) {
      var top = el.pgnOut.scrollTop;
      el.pgnOut.value = pgn;
      el.pgnOut.scrollTop = top;
    }
  }

  function renderNav() {
    var playing = !!S.autoTimer;
    el.btnPlay.classList.toggle('is-playing', playing);
    el.btnPlay.innerHTML = playing
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5.5v13M15 5.5v13" class="fill"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true" class="ico-play"><path d="M8 5.5 18.5 12 8 18.5z" class="fill"/></svg>';
    el.btnPlay.setAttribute('aria-label', playing ? '暂停' : '自动播放');
  }

  /* ------------------------------------------------------------------------
     走子
     ------------------------------------------------------------------------ */
  function attemptMove(from, to) {
    var chess = viewer();
    var piece = chess.get(from);
    if (!piece) return false;

    var legal = false;
    for (var i = 0; i < S.targets.length; i++) {
      if (S.targets[i].square === to) { legal = true; break; }
    }
    if (!legal) {
      S.targets = targetList(chess, from);
      legal = S.targets.some(function (t) { return t.square === to; });
      if (!legal) return false;
    }

    var promos = promotionOptions(chess, from, to);
    if (promos.length === 1) {
      doMove(from, to, promos[0]);
      return true;
    }
    if (promos.length) {
      openPromo(from, to, piece.color, promos);
      return true;
    }
    doMove(from, to);
    return true;
  }

  function doMove(from, to, promotion) {
    var chess = viewer();
    if (S.variant === 'chaturaji' && chess.game_over && chess.game_over()) {
      toast('对局已结束');
      return;
    }
    var spec = { from: from, to: to };
    if (promotion) spec.promotion = promotion;
    var beforeScore = S.variant === 'chaturaji' && chess.scores ? chess.scores[chess.turn()] : null;
    var noBefore = parseInt(chess.fen().split(' ')[5], 10) || 1;

    var move = null;
    try { move = chess.move(spec); } catch (e) { move = null; }
    if (!move) { toast('该走法不合法'); render(); return; }

    var branched = S.cursor < S.plies.length;
    S.plies = S.plies.slice(0, S.cursor);
    S.plies.push({
      san: move.san,
      from: move.from,
      to: move.to,
      flags: move.flags,
      promotion: move.promotion || null,
      color: move.color || null,
      no: noBefore,
      comment: ''
    });
    S.cursor = S.plies.length;
    S.selected = null;
    S.targets = [];
    S.promo = null;
    el.promo.hidden = true;
    invalidate();

    var auto = P.detectResult(chess);
    if (auto !== '*') {
      S.headers.Result = auto;
      S.resultAuto = true;
    } else if (S.resultAuto) {
      S.headers.Result = '*';
      S.resultAuto = false;
    }

    animateNext = true;
    render();

    if (beforeScore !== null && chess.scores) {
      var gained = chess.scores[move.color] - beforeScore;
      if (gained > 0) toast((move.color ? ChatCtor.colorName(move.color) : '') + ' 得分 +' + gained);
    }
    if (S.variant === 'three' && chess.lastEliminated) {
      var out3 = chess.lastEliminated;
      toast(ThreeCtor.colorName(out3.color) +
        (out3.reason === 'checkmate' ? '被将死，出局（棋子移出棋盘）' : '无子可动，出局'));
    }
    if (branched) toast('已从第 ' + S.cursor + ' 着另起分支');
  }

  /* 井字棋落子：点击空格即落，X / O 交替 */
  function tttPlace(sq) {
    var chess = viewer();
    if (chess.game_over()) { toast('对局已结束'); return; }
    if (chess.cells()[parseInt(sq, 10) - 1]) { toast('该格已有棋子'); return; }

    var branched = S.cursor < S.plies.length;
    S.plies = S.plies.slice(0, S.cursor);
    var color = chess.turn();
    var move = chess.move(sq);
    if (!move) { toast('该落子不合法'); render(); return; }

    S.plies.push({
      san: move.san,
      from: null,
      to: move.to,
      flags: 'n',
      promotion: null,
      color: color,
      no: Math.floor(S.plies.length / 2) + 1,
      comment: ''
    });
    S.cursor = S.plies.length;
    S.selected = null;
    S.targets = [];
    invalidate();

    if (chess.game_over()) {
      S.headers.Result = chess.winner() || '=';
      S.resultAuto = true;
    } else if (S.resultAuto) {
      S.headers.Result = '*';
      S.resultAuto = false;
    }

    stopPlay();
    animateNext = true;
    render();

    if (chess.game_over()) toast(chess.winner() ? chess.winner() + ' 获胜' : '和棋');
    if (branched) toast('已从第 ' + S.cursor + ' 手另起分支');
  }

  function openPromo(from, to, color, types) {
    S.promo = { from: from, to: to };
    var allowed = types && types.length ? types : ['q', 'r', 'b', 'n'];
    var options = PROMO_TYPES.filter(function (p) { return allowed.indexOf(p.type) !== -1; });
    if (!options.length) {
      options = allowed.map(function (t) { return { type: t, name: t.toUpperCase() }; });
    }
    el.promoOptions.innerHTML = options.map(function (p) {
      return '<button type="button" data-promo="' + p.type + '">' +
        '<img src="' + pieceSrc({ color: color, type: p.type }) + '" alt="' + p.name + '">' +
        '<small>' + p.name + '</small></button>';
    }).join('');
    el.promo.hidden = false;
  }

  function closePromo() {
    S.promo = null;
    el.promo.hidden = true;
  }

  /* ------------------------------------------------------------------------
     导航
     ------------------------------------------------------------------------ */
  function goTo(index) {
    var max = S.plies.length;
    index = Math.max(0, Math.min(max, index));
    if (index === S.cursor) return;
    S.cursor = index;
    S.selected = null;
    S.targets = [];
    closePromo();
    invalidate();
    animateNext = true;
    render();
  }

  function togglePlay() {
    if (S.autoTimer) {
      stopPlay();
      return;
    }
    if (!S.plies.length) return;
    if (S.cursor >= S.plies.length) {
      S.cursor = 0;
      invalidate();
      render();
    }
    var delay = parseInt(el.speed.value, 10) || 1200;
    S.autoTimer = setInterval(function () {
      if (S.cursor >= S.plies.length) { stopPlay(); return; }
      goTo(S.cursor + 1);
      if (S.cursor >= S.plies.length) stopPlay();
    }, delay);
    renderNav();
  }

  function stopPlay() {
    if (S.autoTimer) {
      clearInterval(S.autoTimer);
      S.autoTimer = null;
    }
    renderNav();
  }

  /* ------------------------------------------------------------------------
     导入 / 导出
     ------------------------------------------------------------------------ */
  function runImport(text, opts) {
    opts = opts || {};

    // 井字棋记法（如 5246713X）优先识别，自动切换到井字棋模式
    var ttt = TttCtor.parse(text);
    if (ttt) {
      if (ttt.error) {
        if (!opts.silent) feedback(ttt.error, false);
        return false;
      }
      applyTttGame(ttt, opts);
      return true;
    }

    var res = P.parse(text, makeEngine);

    if (res.fen) {
      if (!opts.silent) {
        loadFenPosition(res.fen, { notify: true });
        switchTab('fen');
      } else {
        loadFenPosition(res.fen, { notify: false });
      }
      return true;
    }

    if (!res.games.length) {
      if (!opts.silent) feedback(res.error ? res.error.message : '未找到对局内容', false);
      return false;
    }

    var games = res.games;
    var multi = games.length > 1 && !opts.silent;
    if (multi) {
      renderGameList(games);
      feedback('检测到 ' + games.length + ' 局棋谱，点击下方条目切换', true);
    }

    applyGame(games[0], multi ? { silent: true } : opts);

    if (!opts.silent && games.length === 1) switchTab('moves');
    return true;
  }

  function applyGame(game, opts) {
    opts = opts || {};
    S.headers = Object.assign({}, game.headers);
    S.startFen = game.startFen;
    S.variant = variantOfFen(game.startFen);
    if (S.variant === 'half') {
      if (!S.headers.Variant) S.headers.Variant = 'Half Chess';
      var layout = layoutFromFen(game.startFen);
      if (layout) {
        S.halfLayout = layout;
        S.pendingLayout = layout;
      } else {
        S.pendingLayout = null;
      }
    } else if (S.variant === 'chaturaji') {
      S.headers.Variant = 'Chaturaji';
    } else if (S.variant === 'three') {
      S.headers.Variant = '3 Player Chess';
    }
    S.plies = game.plies.slice();
    S.cursor = S.plies.length;
    S.selected = null;
    S.targets = [];
    S.resultAuto = false;
    S.fileNameDirty = false;
    closePromo();
    invalidate();
    animateNext = true;
    applyVariantChrome();
    render();

    if (game.error) {
      feedback('已载入前 ' + S.plies.length + ' 着；' + game.error.message, false);
    } else if (!opts.silent) {
      if (game.warnings.length) {
        feedback('导入完成，' + game.warnings.join('；'), true);
      } else {
        feedback('导入完成：' + (S.headers.White || '白方') + ' 对 ' + (S.headers.Black || '黑方') + '，共 ' + S.plies.length + ' 着', true);
      }
    }
  }

  function applyTttGame(parsed, opts) {
    opts = opts || {};
    S.variant = 'ttt';
    S.startFen = '';
    S.headers = emptyHeaders();
    S.headers.Event = '井字棋对局';
    S.headers.Result = parsed.result || '*';
    S.plies = parsed.moves.map(function (m, i) {
      return {
        san: m.san,
        from: null,
        to: m.to,
        flags: 'n',
        promotion: null,
        color: m.color,
        no: Math.floor(i / 2) + 1,
        comment: ''
      };
    });
    S.cursor = S.plies.length;
    S.selected = null;
    S.targets = [];
    S.resultAuto = !!parsed.result;
    S.fileNameDirty = false;
    closePromo();
    invalidate();
    animateNext = true;
    applyVariantChrome();
    render();

    if (!opts.silent) {
      feedback('导入完成：井字棋 ' + S.plies.length + ' 手' +
        (parsed.result ? '，结果 ' + parsed.result : ''), true);
      switchTab('moves');
    }
  }

  function renderGameList(games) {
    el.gameList.hidden = false;
    var html = '<div class="label">本文件中的对局</div>';
    games.forEach(function (g, i) {
      var white = g.headers.White || '?';
      var black = g.headers.Black || '?';
      var result = g.result || '*';
      html += '<button type="button" class="game-item" data-game="' + i + '">' +
        '<span>' + (i + 1) + '. ' + escapeHtml(white) + ' – ' + escapeHtml(black) + '</span>' +
        '<span>' + escapeHtml(result) + ' · ' + g.plies.length + ' 着</span></button>';
    });
    el.gameList.innerHTML = html;
    el.gameList._games = games;
  }

  function loadFenPosition(fen, opts) {
    opts = opts || {};
    fen = fen.trim().replace(/\s+/g, ' ');
    var probe;
    try {
      probe = makeEngine(fen);
    } catch (e) {
      var msg = 'FEN 无法载入：' + fen;
      if (opts.notify) feedback(msg, false);
      else toast(msg);
      return false;
    }
    // 三人棋：局面若轮到的一方已被将死/逼和，直接结算出局（棋子移出棋盘）
    var settled = null;
    if (probe && probe.variant === 'three' && probe.settlePosition) {
      probe.settlePosition();
      if (probe.lastEliminated) {
        settled = probe.lastEliminated;
        fen = probe.fen().replace(/\s+/g, ' ').trim();
      }
    }
    S.startFen = fen;
    S.variant = variantOfFen(fen);
    S.plies = [];
    S.cursor = 0;
    S.headers = emptyHeaders();
    S.headers.Event = '局面分析';
    S.headers.Site = '';
    if (S.variant === 'three' && settled) {
      toast(ThreeCtor.colorName(settled.color) +
        (settled.reason === 'checkmate' ? '被将死，出局' : '无子可动，出局'));
    }
    if (S.variant === 'half') {
      S.headers.Variant = 'Half Chess';
      var layout = layoutFromFen(fen);
      if (layout) {
        S.halfLayout = layout;
        S.pendingLayout = layout;
      } else {
        S.pendingLayout = null;
      }
    } else if (S.variant === 'chaturaji') {
      S.headers.Variant = 'Chaturaji';
    } else if (S.variant === 'three') {
      S.headers.Variant = '3 Player Chess';
    }
    S.resultAuto = false;
    S.selected = null;
    S.targets = [];
    S.fileNameDirty = false;
    closePromo();
    invalidate();
    applyVariantChrome();
    render();
    if (opts.notify) toast('已载入 FEN 局面');
    return true;
  }

  function newGame() {
    if (S.plies.length && !window.confirm('当前棋谱将被清空，继续吗？')) return;
    startFresh(S.variant);
    toast(S.variant === 'half' ? '已开始 Half Chess 新对局' :
      S.variant === 'chaturaji' ? '已开始 Chaturaji 新对局' :
      S.variant === 'three' ? '已开始 3 Player Chess 新对局' :
      S.variant === 'ttt' ? '已开始井字棋新对局' : '已开始新对局');
  }

  function startFresh(variant) {
    stopPlay();
    S.variant = variant === 'half' ? 'half' :
      variant === 'chaturaji' ? 'chaturaji' :
      variant === 'three' ? 'three' :
      variant === 'ttt' ? 'ttt' : 'standard';
    S.startFen = S.variant === 'half' ? HalfCtor.fenForLayout(S.halfLayout) :
      S.variant === 'chaturaji' ? CHJ_FEN :
      S.variant === 'three' ? THREE_FEN :
      S.variant === 'ttt' ? '' : START_FEN;
    S.plies = [];
    S.cursor = 0;
    S.headers = emptyHeaders();
    if (S.variant === 'half') {
      S.headers.Event = 'Half Chess 对局';
      S.headers.Variant = 'Half Chess';
    } else if (S.variant === 'chaturaji') {
      S.headers.Event = 'Chaturaji 对局';
      S.headers.Variant = 'Chaturaji';
    } else if (S.variant === 'three') {
      S.headers.Event = '3 Player Chess 对局';
      S.headers.Variant = '3 Player Chess';
    } else if (S.variant === 'ttt') {
      S.headers.Event = '井字棋对局';
    }
    S.resultAuto = false;
    S.selected = null;
    S.targets = [];
    S.fileNameDirty = false;
    closePromo();
    invalidate();
    applyVariantChrome();
    render();
    switchTab('moves');
  }

  function switchVariant(variant) {
    if (variant !== 'standard' && variant !== 'half' &&
      variant !== 'chaturaji' && variant !== 'three' && variant !== 'ttt') return;
    if (variant === S.variant) {
      applyVariantChrome();
      return;
    }
    if (S.plies.length && !window.confirm('切换模式会开始新对局，当前棋谱将被清空。继续吗？')) {
      applyVariantChrome();
      return;
    }
    if (variant === 'half' && S.pendingLayout) S.halfLayout = S.pendingLayout;
    startFresh(variant);
    toast(variant === 'half' ? '已切换到 Half Chess（4×8）' :
      variant === 'chaturaji' ? '已切换到 Chaturaji（四色）' :
      variant === 'three' ? '已切换到 3 Player Chess（三人 · 三臂 144 格）' :
      variant === 'ttt' ? '已切换到井字棋（3×3）' : '已切换到标准国际象棋（8×8）');
  }

  function startFromLayout(code) {
    code = String(code || '').toUpperCase();
    try {
      HalfCtor.fenForLayout(code);
    } catch (e) {
      toast(e.message);
      return;
    }
    if (S.plies.length && !window.confirm('将按所选初始局面开始新对局，当前棋谱会清空。继续吗？')) return;
    S.halfLayout = code;
    S.pendingLayout = code;
    startFresh('half');
    toast('已用 ' + code + ' 底线开始 Half Chess 对局');
  }

  function layoutFromFen(fen) {
    if (!isHalfFen(fen)) return null;
    var rows = String(fen).trim().split(/\s+/)[0].split('/');
    if (rows.length !== 8) return null;
    var line = rows[7];
    var out = '';
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (/[RBKN]/.test(ch)) out += ch;
      else if (/[1-8]/.test(ch)) out += new Array(parseInt(ch, 10) + 1).join(' ');
      else return null;
    }
    if (!/^[RBKN]{4}$/.test(out)) return null;
    if (out.charAt(1) !== 'K' && out.charAt(2) !== 'K') return null;
    return out;
  }

  var LAYOUT_CACHE = null;

  function allLayouts() {
    if (LAYOUT_CACHE) return LAYOUT_CACHE;
    var perms = [
      ['R', 'B', 'N'], ['R', 'N', 'B'], ['B', 'R', 'N'],
      ['B', 'N', 'R'], ['N', 'R', 'B'], ['N', 'B', 'R']
    ];
    var list = [];
    [2, 1].forEach(function (kingFile) {
      var slots = [0, 1, 2, 3].filter(function (i) { return i !== kingFile; });
      perms.forEach(function (perm) {
        var arr = ['', '', '', ''];
        arr[kingFile] = 'K';
        slots.forEach(function (slot, i) { arr[slot] = perm[i]; });
        list.push(arr.join(''));
      });
    });
    list = list.filter(function (c) { return c !== 'RBKN'; });
    list.unshift('RBKN');
    LAYOUT_CACHE = list;
    return list;
  }

  function renderLayouts() {
    if (!el.layoutList) return;
    var list = allLayouts();
    el.layoutList.innerHTML = list.map(function (code) {
      var active = code === S.pendingLayout;
      var icons = code.split('').map(function (ch) {
        return '<img src="img/w' + ch.toLowerCase() + '.png" alt="" draggable="false">';
      }).join('');
      return '<button type="button" class="layout-card' + (active ? ' is-active' : '') +
        '" data-layout="' + code + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<span class="layout-mini">' + icons + '</span>' +
        '<span class="layout-code">' + code + '</span></button>';
    }).join('');
  }

  function applyVariantChrome() {
    var half = S.variant === 'half';
    var chj = S.variant === 'chaturaji';
    var three = S.variant === 'three';
    var ttt = S.variant === 'ttt';
    if (el.page) {
      el.page.classList.toggle('is-half', half);
      el.page.classList.toggle('is-chaturaji', chj);
      el.page.classList.toggle('is-three', three);
      el.page.classList.toggle('is-ttt', ttt);
    }
    if (el.boardCol) el.boardCol.dataset.variant = S.variant;
    if (el.engineBadge) {
      el.engineBadge.textContent = chj ? '离线 · 四色' : three ? '离线 · 三人' :
        half ? '离线 · 4×8' : ttt ? '离线 · 井字棋' : '离线 · 8×8';
    }
    if (el.modeTag) el.modeTag.textContent = chj ? 'Chaturaji' : three ? '3 Player' :
      half ? 'Half · 4×8' : ttt ? '井字棋 · 3×3' : '8×8';
    if (el.modeTagMoves) el.modeTagMoves.textContent = chj ? '四色' : three ? '三人' :
      half ? '4×8' : ttt ? '井字棋' : '8×8';
    if (el.variantSwitch) {
      el.variantSwitch.querySelectorAll('[data-variant]').forEach(function (btn) {
        var active = btn.dataset.variant === S.variant;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    if (el.fenIn) {
      el.fenIn.placeholder = chj ? CHJ_FEN : three ? THREE_FEN : half ? HALF_FEN : START_FEN;
    }
    if (el.btnLoadStartPos) {
      el.btnLoadStartPos.textContent = chj ? 'Chaturaji 开局' : three ? '三人棋开局' :
        half ? 'Half 起始局面' : '标准开局';
    }
    if (el.btnLoadSample) {
      el.btnLoadSample.textContent = chj ? '按 Chaturaji 开局' : three ? '按三人棋开局' :
        half ? '按当前布局开局' : '载入示例';
    }
    if (el.blockLayouts) el.blockLayouts.hidden = !half;
    if (el.rulesHalf) el.rulesHalf.hidden = !half;
    if (el.rulesChaturaji) el.rulesChaturaji.hidden = !chj;
    if (el.rulesThree) el.rulesThree.hidden = !three;
    if (el.rulesTtt) el.rulesTtt.hidden = !ttt;

    // 井字棋没有 FEN / 旋转 / 翻转：隐藏棋类专属控件
    var fenTab = document.querySelector('.tab[data-tab="fen"]');
    if (fenTab) {
      fenTab.hidden = ttt;
      if (ttt && fenTab.classList.contains('is-active')) switchTab('moves');
    }
    if (el.btnRotate) el.btnRotate.hidden = ttt;
    var btnFlip = $('btnFlip');
    if (btnFlip) btnFlip.hidden = ttt;
    var btnCopyFenShort = $('btnCopyFenShort');
    if (btnCopyFenShort) btnCopyFenShort.hidden = ttt;

    // 结果下拉与玩家标签按模式切换
    if (el.fResult) {
      var opts = ttt ? RESULT_OPTIONS_TTT : RESULT_OPTIONS_CHESS;
      var want = opts.map(function (o) { return o[0]; }).join('|');
      if (el.fResult.dataset.opts !== want) {
        el.fResult.innerHTML = opts.map(function (o) {
          return '<option value="' + o[0] + '">' + o[1] + '</option>';
        }).join('');
        el.fResult.dataset.opts = want;
      }
    }
    if (el.fWhite && el.fWhite.previousElementSibling) {
      el.fWhite.previousElementSibling.textContent = ttt ? 'X 方' : '白方';
      el.fWhite.placeholder = ttt ? 'X' : 'White';
    }
    if (el.fBlack && el.fBlack.previousElementSibling) {
      el.fBlack.previousElementSibling.textContent = ttt ? 'O 方' : '黑方';
      el.fBlack.placeholder = ttt ? 'O' : 'Black';
    }
    if (el.importArea) {
      el.importArea.placeholder = ttt
        ? '在此粘贴井字棋记法，例如：\n\n5246713X\n\n格号 1–9 依次记录落子（X 先 O 后），结尾 X / O / = 表示结果。也支持 PGN / FEN。'
        : el.importPlaceholderDefault;
    }
    if (el.exportHint) {
      el.exportHint.innerHTML = ttt
        ? '导出为井字棋记法：格号 1–9 依次记录落子（X 先 O 后），结尾 <code>X</code> / <code>O</code> / <code>=</code> 表示结果，如 <code>5246713X</code>。'
        : el.exportHintDefault;
    }
    renderLayouts();
  }

  function feedback(message, ok) {
    el.importFeedback.hidden = false;
    el.importFeedback.textContent = message;
    el.importFeedback.classList.toggle('is-ok', !!ok);
  }

  function defaultFileName() {
    var ttt = S.variant === 'ttt';
    var white = (S.headers.White || (ttt ? 'X' : 'white')).replace(/\s+/g, '_');
    var black = (S.headers.Black || (ttt ? 'O' : 'black')).replace(/\s+/g, '_');
    var date = (S.headers.Date || '').replace(/\?/g, '').replace(/\./g, '-').replace(/-+$/, '');
    var name = white + '_vs_' + black + (date ? '_' + date : '');
    return safeFileName(name) + '.pgn';
  }

  function safeFileName(name) {
    return String(name).replace(/[\\/:*?"<>|\n\r]/g, '_').slice(0, 120);
  }

  function downloadPgn() {
    var pgn = currentPgn();
    var name = safeFileName(el.fFileName.value || defaultFileName());
    if (!/\.pgn$/i.test(name)) name += '.pgn';
    var blob = new Blob([pgn], {
      type: S.variant === 'ttt' ? 'text/plain;charset=utf-8' : 'application/x-chess-pgn;charset=utf-8'
    });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('已下载 ' + name);
  }

  /* ------------------------------------------------------------------------
     分享链接
     ------------------------------------------------------------------------ */
  function b64encode(text) {
    var bytes = new TextEncoder().encode(text);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function b64decode(text) {
    var clean = text.replace(/-/g, '+').replace(/_/g, '/');
    while (clean.length % 4) clean += '=';
    var bin = atob(clean);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function shareLink() {
    var pgn = currentPgn();
    var encoded = b64encode(pgn);
    var url = location.href.split('#')[0] + '#pgn=' + encoded;
    copyText(url, url.length > 4000 ? '链接较长，已复制（部分聊天工具可能截断）' : '分享链接已复制');
  }

  function readHashGame() {
    var hash = location.hash.replace(/^#/, '');
    if (!hash) return null;
    var params = new URLSearchParams(hash);
    var raw = params.get('pgn');
    if (!raw) return null;
    try {
      var text = b64decode(raw);
      history.replaceState(null, '', location.pathname + location.search);
      return text;
    } catch (e) {
      return null;
    }
  }

  /* ------------------------------------------------------------------------
     事件绑定
     ------------------------------------------------------------------------ */
  function bindBoard() {
    el.board.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      if (S.promo) return;
      if ((S.variant === 'chaturaji' || S.variant === 'three') &&
          viewer().game_over && viewer().game_over()) {
        toast('对局已结束');
        return;
      }

      var sqEl = e.target.closest ? e.target.closest('.sq') : null;
      if (!sqEl) return;
      // 棋盘上的指针操作全部接管，避免手机端点击/拖动后触发页面滚动或聚焦跳动
      e.preventDefault();
      var sq = sqEl.dataset.sq;

      if (S.variant === 'ttt') { tttPlace(sq); return; }

      var chess = viewer();
      var piece = chess.get(sq);

      // 先处理“已选中棋子的合法落点”：出局方留在盘上的死子仍可被吃（0 分）
      if (S.selected && S.selected !== sq && S.targets.some(function (t) { return t.square === sq; })) {
        attemptMove(S.selected, sq);
        return;
      }

      if (S.variant === 'chaturaji' && piece && chess.alive &&
          chess.alive().indexOf(piece.color) === -1) {
        toast(ChatCtor.colorName(piece.color) + '已出局，棋子已失去行动力');
        return;
      }

      if (!piece || piece.color !== chess.turn()) {
        if (S.selected) {
          S.selected = null;
          S.targets = [];
          render();
        }
        return;
      }

      S.selected = sq;
      S.targets = targetList(chess, sq);
      renderBoard(chess);
      stopPlay();

      drag = {
        from: sq,
        started: false,
        x: e.clientX,
        y: e.clientY,
        pointerId: e.pointerId,
        el: sqEl,
        ghost: null,
        size: cellSize()
      };
      try { el.board.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });

    el.board.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      var dy = e.clientY - drag.y;
      if (!drag.started) {
        if (Math.sqrt(dx * dx + dy * dy) < 6) return;
        drag.started = true;
        var piece = viewer().get(drag.from);
        if (!piece) return;
        var ghost = document.createElement('img');
        ghost.src = pieceSrc(piece);
        ghost.className = 'drag-ghost';
        ghost.style.width = drag.size + 'px';
        ghost.style.height = drag.size + 'px';
        document.body.appendChild(ghost);
        drag.ghost = ghost;
        var holder = el.board.querySelector('.sq[data-sq="' + drag.from + '"]');
        if (holder) holder.classList.add('dragging');
      }
      if (drag.ghost) {
        drag.ghost.style.left = e.clientX + 'px';
        drag.ghost.style.top = e.clientY + 'px';
      }
    });

    function finishDrag(e) {
      if (!drag) return;
      var d = drag;
      drag = null;
      try { el.board.releasePointerCapture(d.pointerId); } catch (err) { /* ignore */ }

      if (d.ghost) d.ghost.remove();
      var chess = viewer();

      if (!d.started) return;

      var target = squareFromPoint(e.clientX, e.clientY);
      if (target && target !== d.from) {
        S.targets = targetList(chess, d.from);
        var moved = attemptMove(d.from, target);
        if (!moved) {
          S.selected = null;
          S.targets = [];
          render();
        }
      } else {
        S.selected = null;
        S.targets = [];
        render();
      }
    }

    el.board.addEventListener('pointerup', finishDrag);
    el.board.addEventListener('pointercancel', function (e) {
      if (!drag) return;
      var d = drag;
      drag = null;
      if (d.ghost) d.ghost.remove();
      try { el.board.releasePointerCapture(d.pointerId); } catch (err) { /* ignore */ }
      S.selected = null;
      S.targets = [];
      render();
    });

    el.board.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    el.promoOptions.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-promo]');
      if (!btn || !S.promo) return;
      var from = S.promo.from;
      var to = S.promo.to;
      closePromo();
      doMove(from, to, btn.dataset.promo);
    });
    $('promoCancel').addEventListener('click', function () {
      closePromo();
      S.selected = null;
      S.targets = [];
      render();
    });
  }

  function cellSize() {
    if (S.variant === 'three') {
      var rect3 = el.board.getBoundingClientRect();
      var v3 = threeView();
      var unit = Math.min(rect3.width / v3.w, rect3.height / v3.h);
      return unit * 0.86;
    }
    var rect = el.board.getBoundingClientRect();
    var view = boardView();
    return Math.min(rect.width / view.cols, rect.height / view.rows);
  }

  function squareFromPoint(x, y) {
    if (S.variant === 'three') {
      var hit = document.elementFromPoint(x, y);
      var node = hit && hit.closest ? hit.closest('.sq') : null;
      return node ? node.getAttribute('data-sq') : null;
    }
    var rect = el.board.getBoundingClientRect();
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
    var view = boardView();
    var col = Math.floor((x - rect.left) / (rect.width / view.cols));
    var row = Math.floor((y - rect.top) / (rect.height / view.rows));
    col = Math.max(0, Math.min(view.cols - 1, col));
    row = Math.max(0, Math.min(view.rows - 1, row));
    return view.squares[row * view.cols + col];
  }

  function bindControls() {
    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var nav = btn.dataset.nav;
        if (nav === 'first') goTo(0);
        else if (nav === 'prev') goTo(S.cursor - 1);
        else if (nav === 'next') goTo(S.cursor + 1);
        else if (nav === 'last') goTo(S.plies.length);
        else if (nav === 'play') togglePlay();
      });
    });

    $('btnFlip').addEventListener('click', function () {
      S.rotation = (S.rotation + 180) % 360;
      render();
    });

    if (el.btnRotate) {
      el.btnRotate.addEventListener('click', function () {
        S.rotation = (S.rotation + (S.variant === 'three' ? 120 : 90)) % 360;
        render();
      });
    }

    el.speed.addEventListener('change', function () {
      if (S.autoTimer) {
        stopPlay();
        togglePlay();
      }
    });

    $('btnTheme').addEventListener('click', function () {
      setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
    });

    $('btnJumpImport').addEventListener('click', function () {
      switchTab('import');
      el.importArea.focus();
    });

    $('btnResetGame').addEventListener('click', newGame);

    el.movesList.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-ply]');
      if (!btn) return;
      stopPlay();
      goTo(parseInt(btn.dataset.ply, 10) + 1);
    });

    $('btnLoadSample').addEventListener('click', function () {
      if (S.variant === 'half') {
        startFromLayout(S.pendingLayout || S.halfLayout);
        return;
      }
      if (S.variant === 'chaturaji') {
        startFresh('chaturaji');
        toast('已按 Chaturaji 初始局面开局');
        return;
      }
      if (S.variant === 'three') {
        startFresh('three');
        toast('已按三人棋初始局面开局');
        return;
      }
      if (S.variant === 'ttt') {
        el.importArea.value = TTT_SAMPLE;
        runImport(TTT_SAMPLE, {});
        return;
      }
      el.importArea.value = SAMPLE_PGN;
      runImport(SAMPLE_PGN, {});
    });

    $('btnDoImport').addEventListener('click', function () {
      var text = el.importArea.value.trim();
      if (!text) {
        feedback('请先粘贴 PGN 或 FEN', false);
        return;
      }
      runImport(text, {});
    });

    $('btnClearImport').addEventListener('click', function () {
      el.importArea.value = '';
      el.importFeedback.hidden = true;
      el.gameList.hidden = true;
      el.importArea.focus();
    });

    $('btnChooseFile').addEventListener('click', function () { el.fileInput.click(); });
    el.dropzone.addEventListener('click', function (e) {
      if (e.target === el.dropzone) el.fileInput.click();
    });
    el.fileInput.addEventListener('change', function () {
      readFiles(el.fileInput.files);
      el.fileInput.value = '';
    });

    $('btnCopyPgn').addEventListener('click', function () { copyText(currentPgn(), 'PGN 已复制'); });
    $('btnDownloadPgn').addEventListener('click', downloadPgn);
    $('btnCopyFen').addEventListener('click', function () { copyText(viewer().fen(), 'FEN 已复制'); });
    $('btnCopyFenShort').addEventListener('click', function () { copyText(viewer().fen(), 'FEN 已复制'); });
    $('btnCopyStartFen').addEventListener('click', function () { copyText(S.startFen, '起始局面 FEN 已复制'); });
    $('btnShare').addEventListener('click', shareLink);

    $('btnLoadFen').addEventListener('click', function () {
      var fen = el.fenIn.value.trim();
      if (!fen) { feedbackOn(el.fenFeedback, '请输入 FEN', false); return; }
      if (loadFenPosition(fen, { notify: false })) {
        feedbackOn(el.fenFeedback, '已载入，可在棋盘上继续走子', true);
      } else {
        feedbackOn(el.fenFeedback, 'FEN 无效，请检查格式（6 段，空格分隔）', false);
      }
    });

    $('btnLoadStartPos').addEventListener('click', function () {
      if (S.variant === 'half') {
        var fen = HalfCtor.fenForLayout(S.halfLayout);
        loadFenPosition(fen, { notify: false });
        feedbackOn(el.fenFeedback, '已设为 Half Chess 起始局面', true);
      } else if (S.variant === 'chaturaji') {
        loadFenPosition(CHJ_FEN, { notify: false });
        feedbackOn(el.fenFeedback, '已设为 Chaturaji 初始局面', true);
      } else if (S.variant === 'three') {
        loadFenPosition(THREE_FEN, { notify: false });
        feedbackOn(el.fenFeedback, '已设为三人棋初始局面', true);
      } else {
        loadFenPosition(START_FEN, { notify: false });
        feedbackOn(el.fenFeedback, '已设为标准开局', true);
      }
    });
  }

  function feedbackOn(node, message, ok) {
    node.hidden = false;
    node.textContent = message;
    node.classList.toggle('is-ok', !!ok);
  }

  function bindPanels() {
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () { switchTab(tab.dataset.tab); });
    });

    el.variantSwitch.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-variant]');
      if (!btn) return;
      switchVariant(btn.dataset.variant);
    });

    el.layoutList.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-layout]');
      if (!btn) return;
      S.pendingLayout = btn.dataset.layout;
      renderLayouts();
    });

    $('btnApplyLayout').addEventListener('click', function () {
      startFromLayout(S.pendingLayout || S.halfLayout);
    });

    $('btnRandomLayout').addEventListener('click', function () {
      var list = allLayouts();
      var pick = list[Math.floor(Math.random() * list.length)];
      if (list.length > 1 && pick === S.pendingLayout) {
        pick = list[(list.indexOf(pick) + 1) % list.length];
      }
      S.pendingLayout = pick;
      renderLayouts();
      toast('已随机选择 ' + pick + ' 底线');
    });

    var headerFields = { fWhite: 'White', fBlack: 'Black', fEvent: 'Event', fDate: 'Date' };
    Object.keys(headerFields).forEach(function (id) {
      var input = $(id);
      var key = headerFields[id];
      input.addEventListener('input', function () {
        S.headers[key] = input.value.trim();
        renderSeats(viewer());
        renderPgn();
        if (!S.fileNameDirty) el.fFileName.value = defaultFileName();
      });
    });

    el.fResult.addEventListener('change', function () {
      S.headers.Result = el.fResult.value;
      S.resultAuto = false;
      renderPgn();
    });

    el.fFileName.addEventListener('input', function () { S.fileNameDirty = true; });

    el.gameList.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-game]');
      if (!btn) return;
      var games = el.gameList._games || [];
      var game = games[parseInt(btn.dataset.game, 10)];
      if (!game) return;
      applyGame(game, {});
      switchTab('moves');
    });

    el.fenIn.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        $('btnLoadFen').click();
      }
    });
  }

  function switchTab(name) {
    document.querySelectorAll('.tab').forEach(function (t) {
      t.classList.toggle('is-active', t.dataset.tab === name);
    });
    document.querySelectorAll('.tab-panel').forEach(function (p) {
      p.classList.toggle('is-active', p.dataset.panel === name);
    });
    if (name === 'import') el.importArea.focus({ preventScroll: true });
  }

  function bindKeyboard() {
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.key === 'ArrowLeft') { e.preventDefault(); stopPlay(); goTo(S.cursor - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stopPlay(); goTo(S.cursor + 1); }
      else if (e.key === 'Home') { e.preventDefault(); stopPlay(); goTo(0); }
      else if (e.key === 'End') { e.preventDefault(); stopPlay(); goTo(S.plies.length); }
      else if (e.key === ' ') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'Escape') {
        if (S.promo) { closePromo(); render(); }
        else if (S.selected) { S.selected = null; S.targets = []; render(); }
      } else if (e.key === 'f' || e.key === 'F') {
        if (S.variant !== 'ttt') {
          S.rotation = (S.rotation + 180) % 360;
          render();
        }
      }
    });
  }

  function bindFileDrop() {
    var over = 0;

    window.addEventListener('dragover', function (e) {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      el.dragVeil.hidden = false;
    });

    window.addEventListener('dragleave', function (e) {
      if (e.relatedTarget) return;
      el.dragVeil.hidden = true;
    });

    window.addEventListener('drop', function (e) {
      if (!e.dataTransfer || !e.dataTransfer.files.length) return;
      e.preventDefault();
      el.dragVeil.hidden = true;
      readFiles(e.dataTransfer.files);
    });

    el.dropzone.addEventListener('dragover', function (e) {
      e.preventDefault();
      el.dropzone.classList.add('is-over');
    });
    el.dropzone.addEventListener('dragleave', function () {
      el.dropzone.classList.remove('is-over');
    });
    el.dropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      el.dropzone.classList.remove('is-over');
      if (e.dataTransfer.files.length) readFiles(e.dataTransfer.files);
    });
  }

  function readFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []).filter(function (f) { return f; });
    if (!files.length) return;

    var texts = [];
    var pending = files.length;

    files.forEach(function (file, index) {
      if (file.size > 8 * 1024 * 1024) {
        texts[index] = '';
        pending--;
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        texts[index] = String(reader.result || '');
        pending--;
        if (pending === 0) finish();
      };
      reader.onerror = function () {
        texts[index] = '';
        pending--;
        if (pending === 0) finish();
      };
      reader.readAsText(file, 'utf-8');
    });

    function finish() {
      var text = texts.filter(Boolean).join('\n\n').trim();
      if (!text) {
        feedback('文件为空或读取失败', false);
        switchTab('import');
        return;
      }
      el.importArea.value = text;
      switchTab('import');
      runImport(text, {});
    }
  }

  /* ------------------------------------------------------------------------
     工具函数
     ------------------------------------------------------------------------ */
  function copyText(text, okMessage) {
    var fallback = function () {
      var area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try { document.execCommand('copy'); toast(okMessage); } catch (e) { toast('复制失败，请手动选择文本'); }
      document.body.removeChild(area);
    };

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { toast(okMessage); }, fallback);
    } else {
      fallback();
    }
  }

  function toast(message) {
    el.toast.hidden = false;
    el.toast.textContent = message;
    el.toast.style.animation = 'none';
    void el.toast.offsetWidth;
    el.toast.style.animation = '';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.hidden = true; }, 1800);
  }

  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    safeSet('c2b2t-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f3f1ec' : '#0e1014');
  }

  function stampToday() {
    var d = new Date();
    var m = ('0' + (d.getMonth() + 1)).slice(-2);
    var day = ('0' + d.getDate()).slice(-2);
    return d.getFullYear() + '.' + m + '.' + day;
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function safeGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function safeSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
