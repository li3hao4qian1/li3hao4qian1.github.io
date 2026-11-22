/* ==========================================================================
   Chaturaji（四王棋）规则引擎 · Chess.com 无骰版本
   8×8 棋盘，四色各占一边（与 Chess.com 变体起始局面一致）：
     红 r（下）：a1 船、b1 马、c1 象、d1 王；兵 a2–d2，向北
     蓝 b（左）：a8 船、a7 马、a6 象、a5 王；兵 b8–b5，向东
     黄 y（上）：h8 船、g8 马、f8 象、e8 王；兵 e7–h7，向南
     绿 g（右）：h1 船、h2 马、h3 象、h4 王；兵 g1–g4，向西
   顺序：红 → 蓝 → 黄 → 绿（顺时针）
   棋子：王 K（一步）；船 R（走直线，同车）；象 B（斜线，同现代象）；
         马 N（走日）；兵 P（只走一步、斜吃、无首步双步）
   - 无将军限制、无将死：王可被吃，也可以主动走入被攻击格
   - 王被吃后该方出局，余子留在棋盘上成为“死子”：不能动，可被吃但不得分
   - 计分：吃活子 兵1 / 马3 / 王3 / 象5 / 船5；一着同时将两个王 +1、三个王 +5
   - 兵到对方底线自动升为船
   - 只剩一方有王时对局结束，分数最高者获胜（同分并列）
   ========================================================================== */
(function (global) {
  'use strict';

  var FILES = 'abcdefgh';
  var COLORS = ['r', 'b', 'y', 'g'];
  var START_FEN =
    'bRbP2yKyByNyR/bNbP2yPyPyPyP/bBbP6/bKbP6/6gPgK/6gPgB/rPrPrPrP2gPgN/rRrNrBrK2gPgR r - - 0 1';

  var VALUE = { p: 1, n: 3, k: 3, b: 5, r: 5 };
  var PROMO_TYPES = ['r'];

  var ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  var KNIGHT_DIRS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  var KING_DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

  function idx(file, rank) { return rank * 8 + file; }
  function fileOf(i) { return i % 8; }
  function rankOf(i) { return Math.floor(i / 8); }
  function squareOf(i) { return FILES.charAt(fileOf(i)) + (rankOf(i) + 1); }
  function inside(f, r) { return f >= 0 && f < 8 && r >= 0 && r < 8; }
  function isColor(c) { return COLORS.indexOf(c) !== -1; }
  function nextColor(c) { return COLORS[(COLORS.indexOf(c) + 1) % COLORS.length]; }
  // 每方的“前”方向：红向北、蓝向东、黄向南、绿向西
  var FORWARD = { r: [0, 1], b: [1, 0], y: [0, -1], g: [-1, 0] };
  function forwardOf(color) { return FORWARD[color] || FORWARD.r; }
  function promoAt(color, f, r) {
    var d = forwardOf(color);
    return !inside(f + d[0], r + d[1]);
  }

  function parseSquare(sq) {
    if (!sq || typeof sq !== 'string' || sq.length !== 2) return null;
    var f = FILES.indexOf(sq.charAt(0));
    var r = parseInt(sq.charAt(1), 10) - 1;
    if (f < 0 || r < 0 || r >= 8) return null;
    return { file: f, rank: r, index: idx(f, r) };
  }

  function looksLikeFen(fen) {
    var parts = String(fen || '').trim().split(/\s+/);
    var rows = (parts[0] || '').split('/');
    if (rows.length !== 8) return false;
    var turn = parts[1] || '';
    if (turn === 'r' || turn === 'y' || turn === 'g') {
      return /^[rygb1-8]/.test(rows[0]);
    }
    if (turn === 'b') return /^[rygb][KQRBNP]/.test(rows[0]);
    return false;
  }

  function Chaturaji(fen) {
    if (!(this instanceof Chaturaji)) return new Chaturaji(fen);
    this.load(fen || START_FEN);
  }

  Chaturaji.START_FEN = START_FEN;
  Chaturaji.COLORS = COLORS;
  Chaturaji.FILES = FILES;
  Chaturaji.VALUE = VALUE;
  Chaturaji.looksLikeFen = looksLikeFen;
  Chaturaji.colorName = function (c) {
    return { r: '红方', b: '蓝方', y: '黄方', g: '绿方' }[c] || c;
  };

  Chaturaji.prototype.load = function (fen) {
    if (typeof fen !== 'string') throw new Error('FEN 必须是字符串');
    var parts = fen.replace(/\s+/g, ' ').trim().split(' ');
    if (parts.length < 4) throw new Error('FEN 段数不足');
    var rows = parts[0].split('/');
    if (rows.length !== 8) throw new Error('Chaturaji FEN 必须是 8 行');

    var board = new Array(64);
    for (var r = 0; r < 8; r++) {
      var row = rows[7 - r];
      var file = 0;
      for (var i = 0; i < row.length;) {
        var ch = row.charAt(i);
        if (/[1-8]/.test(ch)) {
          file += parseInt(ch, 10);
          i += 1;
          continue;
        }
        var color = row.charAt(i);
        var type = row.charAt(i + 1);
        if (!isColor(color)) throw new Error('未知棋子颜色「' + color + '」');
        if (!/^[KQRBNPkqrbnp]$/i.test(type)) throw new Error('未知棋子类型「' + type + '」');
        type = type.toLowerCase();
        if (type === 'q') throw new Error('Chaturaji 没有后');
        if (file >= 8) throw new Error('FEN 第 ' + (r + 1) + ' 行超出 8 列');
        board[idx(file, r)] = { type: type, color: color };
        file += 1;
        i += 2;
      }
      if (file !== 8) throw new Error('FEN 第 ' + (r + 1) + ' 行宽度应为 8');
    }

    var hasKing = false;
    for (var k = 0; k < board.length; k++) {
      if (board[k] && board[k].type === 'k') hasKing = true;
    }
    if (!hasKing) throw new Error('FEN 至少需要保留一个王');

    this.board = board;
    this.turnColor = isColor(parts[1]) ? parts[1] : 'r';
    this.scores = { r: 0, b: 0, y: 0, g: 0 };
    this.halfmove = parseInt(parts[4], 10) || 0;
    this.fullmove = parseInt(parts[5], 10) || 1;
    this.history = [];
  };

  Chaturaji.prototype.turn = function () { return this.turnColor; };

  Chaturaji.prototype.get = function (square) {
    var pos = parseSquare(square);
    if (!pos) return null;
    var p = this.board[pos.index];
    return p ? { type: p.type, color: p.color } : null;
  };

  Chaturaji.prototype.fen = function () {
    var rows = [];
    for (var r = 7; r >= 0; r--) {
      var line = '';
      var empty = 0;
      for (var f = 0; f < 8; f++) {
        var p = this.board[idx(f, r)];
        if (!p) { empty++; continue; }
        if (empty) { line += empty; empty = 0; }
        line += p.color + p.type.toUpperCase();
      }
      if (empty) line += empty;
      rows.push(line);
    }
    return rows.join('/') + ' ' + this.turnColor + ' - - ' + this.halfmove + ' ' + this.fullmove;
  };

  Chaturaji.prototype.hasKing = function (color) {
    for (var i = 0; i < 64; i++) {
      var p = this.board[i];
      if (p && p.color === color && p.type === 'k') return true;
    }
    return false;
  };

  Chaturaji.prototype.alive = function () {
    var out = [];
    for (var i = 0; i < COLORS.length; i++) {
      if (this.hasKing(COLORS[i])) out.push(COLORS[i]);
    }
    return out;
  };

  Chaturaji.prototype.availablePromotions = function () {
    return PROMO_TYPES.slice();
  };

  /* ------------------------------------------------------------------------
     攻击判定（用于双将 / 三将计分，不做将军限制）
     ------------------------------------------------------------------------ */
  function pathClear(board, from, to, df, dr) {
    var f = fileOf(from) + df;
    var r = rankOf(from) + dr;
    while (f !== fileOf(to) || r !== rankOf(to)) {
      if (board[idx(f, r)]) return false;
      f += df;
      r += dr;
    }
    return true;
  }

  Chaturaji.prototype.attacks = function (fromIdx, toIdx) {
    var board = this.board;
    var p = board[fromIdx];
    if (!p) return false;
    var ff = fileOf(fromIdx);
    var fr = rankOf(fromIdx);
    var tf = fileOf(toIdx);
    var tr = rankOf(toIdx);
    var df = tf - ff;
    var dr = tr - fr;

    if (p.type === 'r') {
      if (df !== 0 && dr !== 0) return false;
      var stepF = df === 0 ? 0 : (df > 0 ? 1 : -1);
      var stepR = dr === 0 ? 0 : (dr > 0 ? 1 : -1);
      return pathClear(board, fromIdx, toIdx, stepF, stepR);
    }
    if (p.type === 'b') {
      if (Math.abs(df) !== Math.abs(dr) || df === 0) return false;
      return pathClear(board, fromIdx, toIdx, df > 0 ? 1 : -1, dr > 0 ? 1 : -1);
    }
    if (p.type === 'n') {
      return (Math.abs(df) === 1 && Math.abs(dr) === 2) || (Math.abs(df) === 2 && Math.abs(dr) === 1);
    }
    if (p.type === 'k') {
      return Math.abs(df) <= 1 && Math.abs(dr) <= 1 && (df !== 0 || dr !== 0);
    }
    if (p.type === 'p') {
      var fd = forwardOf(p.color);
      var perp = [fd[1], -fd[0]];
      return (df === fd[0] + perp[0] && dr === fd[1] + perp[1]) ||
             (df === fd[0] - perp[0] && dr === fd[1] - perp[1]);
    }
    return false;
  };

  // 走子后该方同时攻击到的、仍存活的敌方王数量
  Chaturaji.prototype.checkCount = function (color) {
    var count = 0;
    for (var i = 0; i < 64; i++) {
      var target = this.board[i];
      if (!target || target.type !== 'k' || target.color === color) continue;
      for (var j = 0; j < 64; j++) {
        var attacker = this.board[j];
        if (!attacker || attacker.color !== color) continue;
        if (this.attacks(j, i)) {
          count++;
          break;
        }
      }
    }
    return count;
  };

  /* ------------------------------------------------------------------------
     走法生成
     ------------------------------------------------------------------------ */
  function makeMove(chess, piece, from, to, opts) {
    opts = opts || {};
    var target = chess.board[to];
    return {
      color: piece.color,
      piece: piece.type,
      fromIdx: from,
      toIdx: to,
      from: squareOf(from),
      to: squareOf(to),
      captured: target ? { type: target.type, color: target.color } : null,
      promotion: opts.promotion || null,
      flags: (target ? 'c' : '') + (opts.promotion ? 'p' : '') || 'n'
    };
  }

  Chaturaji.prototype.generatePseudo = function (color) {
    var list = [];
    var board = this.board;
    if (!this.hasKing(color)) return list;

    for (var i = 0; i < 64; i++) {
      var p = board[i];
      if (!p || p.color !== color) continue;
      var f = fileOf(i);
      var r = rankOf(i);

      if (p.type === 'p') {
        var fwd = forwardOf(color);
        var f1 = f + fwd[0];
        var r1 = r + fwd[1];
        if (!inside(f1, r1)) continue;
        var promo = promoAt(color, f1, r1) ? 'r' : null;

        if (!board[idx(f1, r1)]) {
          list.push(makeMove(this, p, i, idx(f1, r1), { promotion: promo }));
        }

        var perp = [fwd[1], -fwd[0]];
        var diag = [
          [f1 + perp[0], r1 + perp[1]],
          [f1 - perp[0], r1 - perp[1]]
        ];
        for (var di = 0; di < diag.length; di++) {
          if (!inside(diag[di][0], diag[di][1])) continue;
          var t = board[idx(diag[di][0], diag[di][1])];
          if (!t || t.color === color) continue;
          list.push(makeMove(this, p, i, idx(diag[di][0], diag[di][1]), { promotion: promo }));
        }
        continue;
      }

      if (p.type === 'n') {
        for (var ni = 0; ni < KNIGHT_DIRS.length; ni++) {
          var nf = f + KNIGHT_DIRS[ni][0];
          var nr = r + KNIGHT_DIRS[ni][1];
          if (!inside(nf, nr)) continue;
          var np = board[idx(nf, nr)];
          if (!np || np.color !== color) list.push(makeMove(this, p, i, idx(nf, nr), {}));
        }
        continue;
      }

      if (p.type === 'k') {
        for (var ki = 0; ki < KING_DIRS.length; ki++) {
          var kf = f + KING_DIRS[ki][0];
          var kr = r + KING_DIRS[ki][1];
          if (!inside(kf, kr)) continue;
          var kp = board[idx(kf, kr)];
          if (!kp || kp.color !== color) list.push(makeMove(this, p, i, idx(kf, kr), {}));
        }
        continue;
      }

      var dirs = p.type === 'r' ? ORTHO : p.type === 'b' ? DIAG : null;
      if (!dirs) continue;
      for (var di2 = 0; di2 < dirs.length; di2++) {
        var sf = f + dirs[di2][0];
        var sr = r + dirs[di2][1];
        while (inside(sf, sr)) {
          var sp = board[idx(sf, sr)];
          if (!sp) {
            list.push(makeMove(this, p, i, idx(sf, sr), {}));
          } else {
            if (sp.color !== color) list.push(makeMove(this, p, i, idx(sf, sr), {}));
            break;
          }
          sf += dirs[di2][0];
          sr += dirs[di2][1];
        }
      }
    }
    return list;
  };

  Chaturaji.prototype.snapshot = function () {
    return {
      board: this.board.slice(),
      turn: this.turnColor,
      scores: { r: this.scores.r, b: this.scores.b, y: this.scores.y, g: this.scores.g },
      halfmove: this.halfmove,
      fullmove: this.fullmove
    };
  };

  Chaturaji.prototype.restore = function (snap) {
    this.board = snap.board;
    this.turnColor = snap.turn;
    this.scores = snap.scores;
    this.halfmove = snap.halfmove;
    this.fullmove = snap.fullmove;
  };

  Chaturaji.prototype.applyRaw = function (m) {
    var board = this.board;
    var piece = board[m.fromIdx];
    var captured = board[m.toIdx];
    var capturedActive = !!captured && this.hasKing(captured.color);

    board[m.fromIdx] = null;
    board[m.toIdx] = m.promotion ? { type: m.promotion, color: m.color } : piece;

    if (captured) {
      // 只有活子计分；出局方留在盘上的死子被吃不加分
      if (capturedActive) this.scores[m.color] += VALUE[captured.type] || 0;
      if (captured.type === 'k') {
        // 王被吃即出局，余子保留在棋盘上成为不可移动的死子
        this.lastEliminated = captured.color;
      }
    }

    // 双将 / 三将奖励：同时攻击两个活王 +1，三个 +5
    var checks = this.checkCount(m.color);
    if (checks >= 3) this.scores[m.color] += 5;
    else if (checks === 2) this.scores[m.color] += 1;

    if (m.piece === 'p' || captured) this.halfmove = 0;
    else this.halfmove++;

    this.advanceTurn(m.color);
  };

  Chaturaji.prototype.advanceTurn = function (fromColor) {
    var next = nextColor(fromColor);
    for (var guard = 0; guard < 4; guard++) {
      if (this.hasKing(next) && this.generatePseudo(next).length) {
        if (COLORS.indexOf(next) <= COLORS.indexOf(fromColor)) this.fullmove++;
        this.turnColor = next;
        return;
      }
      next = nextColor(next);
    }
    this.turnColor = next;
    if (this.alive().length <= 1) this.fullmove++;
  };

  Chaturaji.prototype.applyMove = function (m) {
    this.history.push(this.snapshot());
    this.applyRaw(m);
  };

  /* ------------------------------------------------------------------------
     SAN
     ------------------------------------------------------------------------ */
  function stripSan(text) {
    return String(text || '')
      .replace(/[+#?!]+$/g, '')
      .replace(/=/g, '')
      .trim();
  }

  Chaturaji.prototype.sanOf = function (m, legal) {
    if (!legal) legal = this.generatePseudo(m.color);
    var base;
    if (m.piece === 'p') {
      base = (m.captured ? FILES.charAt(fileOf(m.fromIdx)) + 'x' : '') + squareOf(m.toIdx);
      if (m.promotion) base += '=' + m.promotion.toUpperCase();
    } else {
      base = m.piece.toUpperCase();
      var rivals = legal.filter(function (x) {
        return x !== m && x.piece === m.piece && x.color === m.color && x.toIdx === m.toIdx;
      });
      if (rivals.length) {
        var sameFile = rivals.some(function (x) { return fileOf(x.fromIdx) === fileOf(m.fromIdx); });
        var sameRank = rivals.some(function (x) { return rankOf(x.fromIdx) === rankOf(m.fromIdx); });
        if (!sameFile) base += FILES.charAt(fileOf(m.fromIdx));
        else if (!sameRank) base += rankOf(m.fromIdx) + 1;
        else base += squareOf(m.fromIdx);
      }
      base += (m.captured ? 'x' : '') + squareOf(m.toIdx);
    }
    return base;
  };

  Chaturaji.prototype.matchSan = function (text, legal) {
    var clean = stripSan(text);
    if (!clean) return null;

    var promo = null;
    var mPromo = clean.match(/=([RNB])$/);
    if (mPromo) {
      promo = mPromo[1].toLowerCase();
      clean = clean.slice(0, -2);
    } else {
      var mBare = clean.match(/([a-h][1-8])([RNB])$/);
      if (mBare) {
        promo = mBare[2].toLowerCase();
        clean = clean.slice(0, -1);
      }
    }

    var toMatch = clean.match(/([a-h][1-8])$/);
    if (!toMatch) return null;
    var to = toMatch[1];
    var rest = clean.slice(0, -2);

    var capture = false;
    if (rest.charAt(rest.length - 1) === 'x') {
      capture = true;
      rest = rest.slice(0, -1);
    }

    var piece = 'p';
    if (/^[KRNB]/.test(rest)) {
      piece = rest.charAt(0).toLowerCase();
      rest = rest.slice(1);
    }

    var fromFile = null;
    var fromRank = null;
    for (var i = 0; i < rest.length; i++) {
      var ch = rest.charAt(i);
      if (/[a-h]/.test(ch)) fromFile = ch;
      else if (/[1-8]/.test(ch)) fromRank = ch;
      else return null;
    }

    var candidates = legal.filter(function (m) {
      if (m.piece !== piece) return false;
      if (m.to !== to) return false;
      if (capture && !m.captured) return false;
      if (fromFile && m.from.charAt(0) !== fromFile) return false;
      if (fromRank && m.from.charAt(1) !== fromRank) return false;
      if (promo && m.promotion !== promo) return false;
      return true;
    });

    if (candidates.length === 1) return candidates[0];
    for (var j = 0; j < candidates.length; j++) {
      if (stripSan(this.sanOf(candidates[j], legal)) === clean) return candidates[j];
    }
    return null;
  };

  /* ------------------------------------------------------------------------
     公共接口
     ------------------------------------------------------------------------ */
  Chaturaji.prototype.generateLegal = function () {
    return this.generatePseudo(this.turnColor);
  };

  Chaturaji.prototype.moves = function (opts) {
    opts = opts || {};
    var all = this.generateLegal();
    var filtered = all;
    if (opts.square) {
      var pos = parseSquare(opts.square);
      if (!pos) return [];
      filtered = all.filter(function (m) { return m.fromIdx === pos.index; });
    }
    if (opts.verbose) {
      return filtered.map(function (m) {
        return {
          san: this.sanOf(m, all),
          from: m.from,
          to: m.to,
          flags: m.flags,
          piece: m.piece,
          color: m.color,
          promotion: m.promotion || undefined,
          captured: m.captured ? m.captured.type : undefined
        };
      }, this);
    }
    return filtered.map(function (m) { return this.sanOf(m, all); }, this);
  };

  Chaturaji.prototype.move = function (spec) {
    var legal = this.generateLegal();
    var found = null;

    if (typeof spec === 'string') {
      found = this.matchSan(spec, legal);
    } else if (spec && typeof spec === 'object') {
      var from = parseSquare(spec.from);
      var to = parseSquare(spec.to);
      if (!from || !to) return null;
      var promo = spec.promotion ? String(spec.promotion).toLowerCase() : null;
      var candidates = legal.filter(function (m) {
        if (m.fromIdx !== from.index || m.toIdx !== to.index) return false;
        if (promo) return m.promotion === promo;
        return true;
      });
      if (candidates.length) found = candidates[0];
    }

    if (!found) return null;

    var san = this.sanOf(found, legal);
    this.applyMove(found);
    return {
      san: san,
      from: found.from,
      to: found.to,
      flags: found.flags,
      promotion: found.promotion || undefined,
      piece: found.piece,
      color: found.color
    };
  };

  Chaturaji.prototype.undo = function () {
    if (!this.history.length) return null;
    this.restore(this.history.pop());
    return null;
  };

  Chaturaji.prototype.in_check = function () { return false; };
  Chaturaji.prototype.in_checkmate = function () { return false; };
  Chaturaji.prototype.in_stalemate = function () { return false; };
  Chaturaji.prototype.insufficient_material = function () { return false; };
  Chaturaji.prototype.in_threefold_repetition = function () { return false; };
  Chaturaji.prototype.in_draw = function () { return false; };
  Chaturaji.prototype.game_over = function () { return this.alive().length <= 1; };
  Chaturaji.prototype.winner = function () {
    if (!this.game_over()) return null;
    var best = -1;
    var winners = [];
    for (var i = 0; i < COLORS.length; i++) {
      var c = COLORS[i];
      var s = this.scores[c] || 0;
      if (s > best) { best = s; winners = [c]; }
      else if (s === best) winners.push(c);
    }
    return winners.length === 1 ? winners[0] : null;
  };

  global.Chaturaji = Chaturaji;
})(window);
