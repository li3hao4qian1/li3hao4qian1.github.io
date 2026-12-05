/* ==========================================================================
   ThreePlayer（三人国际象棋）规则引擎 —— 三臂风车 / 120° 弯曲扇形棋盘
   --------------------------------------------------------------------------
   棋盘几何（对照造型图）：
     · 三方各有一块 4 行 × 8 列的矩形阵地，三块阵地绕公共中心 O 相隔 120° 摆开，
       形成三叶风车；蓝方在下（不旋转），红方 +120°，绿方 −120°。
     · 两两阵地之间是一条 4 段 × 4 列的连廊，用双线性插值把「甲方的 4 格前缘」
       和「乙方的 4 格前缘」连成 16 个扇形格，因此在接缝处呈 120° 弯折。
     · 合计 3×32 + 3×16 = 144 格。

   走子模型 —— 局部坐标补丁（patch）：
     · 每一格可以属于「阵地补丁」（8 列 × 4 行的本方视角 file/rank），
       也可以属于「带状补丁」（12 行 × 4 列的 t/s）。
     · 带状补丁 t = 0..3 是甲方 rank 0..3，t = 4..7 是连廊 4 层，
       t = 8..11 是乙方 rank 3..0；s = 0..3 是这 4 列。
       于是「4×4 敌方半区 + 4×4 连廊 + 4×4 己方半区」正好是一条 12×4 的带，
       带内棋子按国际象棋原规则直行/斜行走子。
     · 一枚棋子的合法走法 = 在任意一个包含它的补丁内、按该补丁的方格规则可达。
       同一目标格被两条补丁同时命中时去重。

   行棋顺序：蓝 → 红 → 绿，循环。王车易位、兵首步两格、吃过路兵、底线升变
   均与标准国际象棋一致；无合法着法（将死或逼和）即整方出局，棋子移出棋盘；
   只剩一方时对局结束。
   ========================================================================== */
(function (global) {
  'use strict';

  var COLORS = ['b', 'r', 'g'];
  var NAMES = { b: '蓝方', r: '红方', g: '绿方' };
  var FILES8 = 'abcdefgh';
  var BAND_FILES = 'abcdefghijklmnop';
  var KOF = { b: 0, r: 1, g: 2 };
  var PROMO_TYPES = ['q', 'r', 'b', 'n'];

  var ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  var KNIGHT_OFF = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  var KING_OFF = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

  function isColor(c) { return COLORS.indexOf(c) !== -1; }
  function nextColor(c) { return COLORS[(COLORS.indexOf(c) + 1) % COLORS.length]; }

  /* ======================================================================
     1. 几何：生成 144 个格子
     ====================================================================== */
  var DIST = 5;              // 阵地前沿到旋转中心 O 的距离参数（单位 = 一格边长）
  var CX = 4;                // O = (4, 4 + DIST)，蓝方阵地上沿中点正上方
  var CY = 4 + DIST;
  var COS = [1, Math.cos(2 * Math.PI / 3), Math.cos(4 * Math.PI / 3)];
  var SIN = [0, Math.sin(2 * Math.PI / 3), Math.sin(4 * Math.PI / 3)];

  // 把蓝方局部坐标 (x, y) 绕 O 转 120°*k，再整体沿 y 轴镜像
  // （SVG 的 y 轴向下，镜像后蓝方落在屏幕下方、红绿分居右上/左上，与造型图一致）
  function rot(x, y, k) {
    if (!k) return [x, -y];
    var dx = x - CX, dy = y - CY;
    return [CX + dx * COS[k] - dy * SIN[k], -(CY + dx * SIN[k] + dy * COS[k])];
  }

  var CELLS = [];            // 全部 144 格
  var BY_ID = {};            // id -> cell
  var CAMP_GRID = {};        // CAMP_GRID[color][rank][file] = idx
  var BAND_GRID = [];        // BAND_GRID[band][t][s] = idx

  function pad2(v) { return v < 0 ? '-' + Math.abs(v).toFixed(0) : v.toFixed(0); }

  function addCell(rec) {
    rec.idx = CELLS.length;
    var xs = 0, ys = 0;
    for (var i = 0; i < rec.poly.length; i++) { xs += rec.poly[i][0]; ys += rec.poly[i][1]; }
    rec.cx = xs / rec.poly.length;
    rec.cy = ys / rec.poly.length;
    CELLS.push(rec);
    BY_ID[rec.id] = rec;
    return rec.idx;
  }

  (function buildCells() {
    // 三方阵地
    COLORS.forEach(function (color) {
      var k = KOF[color];
      CAMP_GRID[color] = [];
      for (var r = 0; r < 4; r++) {
        var row = [];
        for (var f = 0; f < 8; f++) {
          var poly = [rot(f, r, k), rot(f + 1, r, k), rot(f + 1, r + 1, k), rot(f, r + 1, k)];
          var idx = addCell({
            id: color + FILES8.charAt(f) + (r + 1),
            kind: 'camp', color: color, k: k, f: f, r: r,
            poly: poly, dark: (f + r) % 2 === 0,
            campIn: { color: color, f: f, r: r }, bandIn: null
          });
          row.push(idx);
        }
        CAMP_GRID[color].push(row);
      }
    });

    // 三条连廊：band m 连接 COLORS[m]（甲方）与 COLORS[(m+1)%3]（乙方）
    for (var m = 0; m < 3; m++) {
      var kA = m, kB = (m + 1) % 3;
      var A0 = rot(4, 4, kA), A4 = rot(8, 4, kA);
      var B0 = rot(4, 4, kB), B4 = rot(0, 4, kB);
      var ux = A4[0] - A0[0], uy = A4[1] - A0[1];
      var vx = B0[0] - A0[0], vy = B0[1] - A0[1];
      var wx = B4[0] - A4[0] - vx, wy = B4[1] - A4[1] - vy;
      // P(u,v) = A0 + u*(A4-A0) + v*(B0-A0) + u*v*(B4-A4-B0+A0)
      function P(u, v) {
        return [A0[0] + u * ux + v * vx + u * v * wx,
                A0[1] + u * uy + v * vy + u * v * wy];
      }
      BAND_GRID[m] = [];
      for (var t0 = 0; t0 < 12; t0++) BAND_GRID[m].push([-1, -1, -1, -1]);
      // 带的两端：甲方 rank 0..3（t=0..3）与乙方 rank 3..0（t=8..11）
      for (var s0 = 0; s0 < 4; s0++) {
        for (var tA = 0; tA < 4; tA++) BAND_GRID[m][tA][s0] = CAMP_GRID[COLORS[kA]][tA][4 + s0];
        for (var tB = 8; tB < 12; tB++) BAND_GRID[m][tB][s0] = CAMP_GRID[COLORS[kB]][11 - tB][3 - s0];
      }
      for (var j = 0; j < 4; j++) {
        for (var i = 0; i < 4; i++) {
          var poly2 = [P(i / 4, j / 4), P((i + 1) / 4, j / 4),
                       P((i + 1) / 4, (j + 1) / 4), P(i / 4, (j + 1) / 4)];
          var t2 = 4 + j, s2 = i;
          var idx2 = addCell({
            id: 'n' + (m + 1) + BAND_FILES.charAt(j * 4 + i),
            kind: 'band', band: m, t: t2, s: s2,
            poly: poly2, dark: (t2 + s2) % 2 === 0,
            campIn: null, bandIn: { m: m, t: t2, s: s2 }
          });
          BAND_GRID[m][t2][s2] = idx2;
        }
      }
    }

    // 阵地格在带状补丁里的坐标：作为甲方 s = f-4, t = r；作为乙方 s = 3-f, t = 11-r
    COLORS.forEach(function (color) {
      var k = KOF[color];
      var asA = k;                       // 该方是 band k 的甲方
      var asB = (k + 2) % 3;             // 该方是 band k+2 的乙方
      for (var r = 0; r < 4; r++) {
        for (var f = 0; f < 8; f++) {
          var cell = CELLS[CAMP_GRID[color][r][f]];
          if (f >= 4) cell.bandIn = { m: asA, t: r, s: f - 4 };
          else cell.bandIn = { m: asB, t: 11 - r, s: 3 - f };
        }
      }
    });

    // 补丁描述：一个格子可能同时属于「阵地补丁」和「带状补丁」
    CELLS.forEach(function (cell) {
      var ps = [];
      if (cell.kind === 'camp') ps.push({ type: 'camp', color: cell.color, x: cell.f, y: cell.r });
      ps.push({ type: 'band', m: cell.bandIn.m, x: cell.bandIn.t, y: cell.bandIn.s });
      cell.patches = ps;
    });
  })();

  var NC = CELLS.length;   // 144

  function atCamp(color, f, r) {
    if (f < 0 || f > 7 || r < 0 || r > 3) return -1;
    return CAMP_GRID[color][r][f];
  }
  function atBand(m, t, s) {
    if (t < 0 || t > 11 || s < 0 || s > 3) return -1;
    var v = BAND_GRID[m][t][s];
    return v === undefined ? -1 : v;
  }
  function atPatch(patch, x, y) {
    return patch.type === 'camp' ? atCamp(patch.color, x, y) : atBand(patch.m, x, y);
  }
  // 目标格在给定补丁中的坐标
  function coordsIn(patch, cell) {
    if (patch.type === 'camp') {
      var ci = cell.campIn;
      if (!ci || ci.color !== patch.color) return null;
      return [ci.f, ci.r];
    }
    var bi = cell.bandIn;
    if (!bi || bi.m !== patch.m) return null;
    return [bi.t, bi.s];
  }

  /* ======================================================================
     2. 格子 id 解析 / 序列化辅助
     ====================================================================== */
  var CAMP_RE = /^([brg])([a-h])([1-4])$/;
  var BAND_RE = /^n([1-3])([a-p])$/;

  function parseSquare(sq) {
    if (!sq || typeof sq !== 'string') return null;
    var cell = BY_ID[sq];
    return cell ? cell : null;
  }
  function squareOf(i) { return (i >= 0 && i < NC) ? CELLS[i].id : '-'; }

  // 阵地方向：pawns 的前进向量（在补丁坐标里）
  function forwardOf(patch, color) {
    if (patch.type === 'camp') return [0, 1];
    return patch.m === KOF[color] ? [1, 0] : [-1, 0];
  }

  /* ======================================================================
     3. 开局局面 / FEN
     ====================================================================== */
  var BACK_RANK = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];

  var START_FEN = (function () {
    var groups = [];
    COLORS.forEach(function (color) {
      var s = '';
      BACK_RANK.forEach(function (t) { s += color + t.toUpperCase(); });
      for (var i = 0; i < 8; i++) s += color + 'P';
      s += '16';
      groups.push(s);
    });
    groups.push('16', '16', '16');
    return groups.join('/') + ' b bKQ,rKQ,gKQ - 0 1';
  })();

  function looksLikeFen(fen) {
    var parts = String(fen || '').trim().split(/\s+/);
    if (parts.length < 4) return false;
    var rows = (parts[0] || '').split('/');
    if (rows.length !== 6) return false;
    if (!isColor(parts[1] || '')) return false;
    // 只做形状判断：6 段 + 合法回合色 + 只含棋子/数字字符，具体格数交给 load() 校验
    for (var i = 0; i < rows.length; i++) {
      if (!/^[brgKQRBNP0-9]*$/.test(rows[i])) return false;
    }
    return true;
  }

  /* ======================================================================
     4. 引擎
     ====================================================================== */
  function ThreePlayer(fen) {
    if (!(this instanceof ThreePlayer)) return new ThreePlayer(fen);
    this.load(fen || START_FEN);
  }

  ThreePlayer.START_FEN = START_FEN;
  ThreePlayer.COLORS = COLORS;
  ThreePlayer.FILES = FILES8;
  ThreePlayer.CELLS = CELLS;
  ThreePlayer.SIZE = NC;
  ThreePlayer.DIST = DIST;
  ThreePlayer.looksLikeFen = looksLikeFen;
  ThreePlayer.colorName = function (c) { return NAMES[c] || c; };

  ThreePlayer.cellOf = function (sq) { return BY_ID[sq] || null; };
  ThreePlayer.regionOf = function (sq) {
    var c = BY_ID[sq];
    if (!c) return null;
    return c.kind === 'camp' ? c.color : 'hub';
  };
  ThreePlayer.prototype.regionOf = function (sq) { return ThreePlayer.regionOf(sq); };

  // 深浅格：阵地内按本方视角的 file/rank 奇偶，保证每方右下角为浅色格；连廊按 t+s 交替
  ThreePlayer.isDark = function (sq) {
    var c = BY_ID[sq];
    return c ? !!c.dark : false;
  };

  // 棋盘外框（给 SVG 用）
  ThreePlayer.geometry = (function () {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    CELLS.forEach(function (c) {
      c.poly.forEach(function (p) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
      });
    });
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY, w: maxX - minX, h: maxY - minY };
  })();

  /* ----------------------------------------------------------------------
     载入 / 序列化
     ---------------------------------------------------------------------- */
  ThreePlayer.prototype.load = function (fen) {
    if (typeof fen !== 'string') throw new Error('FEN 必须是字符串');
    var parts = fen.replace(/\s+/g, ' ').trim().split(' ');
    if (parts.length < 4) throw new Error('FEN 段数不足');
    var rows = parts[0].split('/');
    if (rows.length !== 6) throw new Error('三人棋 FEN 必须是 6 段（蓝/红/绿阵地 + 三条连廊）');

    var board = new Array(NC);
    var self = this;

    function parseGroup(text, ids) {
      var at = 0;
      for (var i = 0; i < text.length;) {
        var ch = text.charAt(i);
        if (/[0-9]/.test(ch)) {
          var digits = '';
          while (i < text.length && /[0-9]/.test(text.charAt(i))) { digits += text.charAt(i); i++; }
          var n = parseInt(digits, 10);
          // 手写 FEN 常把连续的空行写成一串 8（如 888 表示三行空），
          // 此时整段会溢出，退化为逐位相加：8+8+8 = 24 格
          if (digits.length > 1 && at + n > ids.length) {
            var sum = 0;
            for (var d = 0; d < digits.length; d++) sum += digits.charCodeAt(d) - 48;
            n = sum;
          }
          at += n;
          continue;
        }
        var color = ch, type = text.charAt(i + 1);
        if (!isColor(color)) throw new Error('未知棋子颜色「' + color + '」');
        if (!/^[KQRBNP]$/.test(type)) throw new Error('未知棋子类型「' + type + '」');
        if (at >= ids.length) throw new Error('FEN 分组格数超出');
        board[ids[at]] = { type: type.toLowerCase(), color: color };
        at += 1;
        i += 2;
      }
      if (at !== ids.length) throw new Error('FEN 分组格数应为 ' + ids.length + '，当前 ' + at);
    }

    var groups = [];
    COLORS.forEach(function (color) {
      var ids = [];
      for (var r = 0; r < 4; r++) for (var f = 0; f < 8; f++) ids.push(CAMP_GRID[color][r][f]);
      groups.push({ text: rows[groups.length], ids: ids });
    });
    for (var m = 0; m < 3; m++) {
      var ids2 = [];
      for (var t = 4; t < 8; t++) for (var s = 0; s < 4; s++) ids2.push(BAND_GRID[m][t][s]);
      groups.push({ text: rows[groups.length], ids: ids2 });
    }
    groups.forEach(function (g) { parseGroup(g.text, g.ids); });

    this.board = board;
    this.turnColor = isColor(parts[1]) ? parts[1] : 'b';
    this.variant = 'three';
    this.castling = { b: { k: false, q: false }, r: { k: false, q: false }, g: { k: false, q: false } };
    var rights = parts[2] && parts[2] !== '-' ? parts[2].split(',') : [];
    rights.forEach(function (token) {
      var c = token.charAt(0);
      if (!isColor(c)) return;
      var rest = token.slice(1).toUpperCase();
      if (rest.indexOf('K') !== -1) this.castling[c].k = true;
      if (rest.indexOf('Q') !== -1) this.castling[c].q = true;
    }, this);
    var epCell = parts[3] && parts[3] !== '-' ? parseSquare(parts[3]) : null;
    this.ep = epCell ? epCell.idx : -1;
    this.halfmove = parseInt(parts[4], 10) || 0;
    this.fullmove = parseInt(parts[5], 10) || 1;
    this.history = [];
    this.lastEliminated = null;
    return this;
  };

  // 载入局面后结算：轮到的一方若已被将死/逼和，直接判其出局并跳到下一位
  ThreePlayer.prototype.settlePosition = function () {
    for (var guard = 0; guard < 4; guard++) {
      var t = this.turnColor;
      if (this.hasKing(t) && this.generateLegal(t).length) return;
      if (this.hasKing(t)) this.eliminate(t, this.inCheck(t) ? 'checkmate' : 'stalemate');
      this.advanceTurn(t);
    }
  };

  function encodeGroup(ids) {
    var line = '', empty = 0;
    for (var i = 0; i < ids.length; i++) {
      var p = this.board[ids[i]];
      if (!p) { empty++; continue; }
      if (empty) { line += empty; empty = 0; }
      line += p.color + p.type.toUpperCase();
    }
    if (empty) line += empty;
    return line;
  }

  ThreePlayer.prototype.fen = function () {
    var rows = [];
    COLORS.forEach(function (color) {
      var ids = [];
      for (var r = 0; r < 4; r++) for (var f = 0; f < 8; f++) ids.push(CAMP_GRID[color][r][f]);
      rows.push(encodeGroup.call(this, ids));
    }, this);
    for (var m = 0; m < 3; m++) {
      var ids2 = [];
      for (var t = 4; t < 8; t++) for (var s = 0; s < 4; s++) ids2.push(BAND_GRID[m][t][s]);
      rows.push(encodeGroup.call(this, ids2));
    }
    var rights = [];
    COLORS.forEach(function (c) {
      var flags = '';
      if (this.castling[c].k) flags += 'K';
      if (this.castling[c].q) flags += 'Q';
      if (flags) rights.push(c + flags);
    }, this);
    var castleText = rights.length ? rights.join(',') : '-';
    var epText = this.ep >= 0 ? squareOf(this.ep) : '-';
    return rows.join('/') + ' ' + this.turnColor + ' ' + castleText + ' ' + epText +
      ' ' + this.halfmove + ' ' + this.fullmove;
  };

  ThreePlayer.prototype.turn = function () { return this.turnColor; };
  ThreePlayer.prototype.allSquares = function () {
    return CELLS.map(function (c) { return c.id; });
  };

  ThreePlayer.prototype.get = function (square) {
    var cell = BY_ID[square];
    if (!cell) return null;
    var p = this.board[cell.idx];
    return p ? { type: p.type, color: p.color } : null;
  };

  ThreePlayer.prototype.hasKing = function (color) {
    for (var i = 0; i < NC; i++) {
      var p = this.board[i];
      if (p && p.color === color && p.type === 'k') return true;
    }
    return false;
  };

  ThreePlayer.prototype.kingSquare = function (color) {
    for (var i = 0; i < NC; i++) {
      var p = this.board[i];
      if (p && p.color === color && p.type === 'k') return i;
    }
    return -1;
  };

  ThreePlayer.prototype.alive = function () {
    var out = [];
    COLORS.forEach(function (c) { if (this.hasKing(c)) out.push(c); }, this);
    return out;
  };

  ThreePlayer.prototype.availablePromotions = function () { return PROMO_TYPES.slice(); };

  /* ----------------------------------------------------------------------
     攻击判定
     ---------------------------------------------------------------------- */
  function pathClear(board, patch, x0, y0, dx, dy, steps) {
    for (var i = 1; i < steps; i++) {
      var sq = atPatch(patch, x0 + dx * i, y0 + dy * i);
      if (sq < 0 || board[sq]) return false;
    }
    return true;
  }

  // 某枚棋子（piece）在补丁 patch 内、从 (x0,y0) 是否攻击到 (x1,y1)
  function attacksIn(board, piece, patch, x0, y0, x1, y1) {
    var dx = x1 - x0, dy = y1 - y0;
    if (!dx && !dy) return false;
    var ax = Math.abs(dx), ay = Math.abs(dy);

    if (piece.type === 'n') {
      return (ax === 1 && ay === 2) || (ax === 2 && ay === 1);
    }
    if (piece.type === 'k') {
      return ax <= 1 && ay <= 1;
    }
    if (piece.type === 'p') {
      var fwd = forwardOf(patch, piece.color);
      var perp = [fwd[1], -fwd[0]];
      return (dx === fwd[0] + perp[0] && dy === fwd[1] + perp[1]) ||
             (dx === fwd[0] - perp[0] && dy === fwd[1] - perp[1]);
    }
    var straight = dx === 0 || dy === 0;
    var diagonal = ax === ay;
    if (piece.type === 'r' && !straight) return false;
    if (piece.type === 'b' && !diagonal) return false;
    if (piece.type === 'q' && !straight && !diagonal) return false;
    var steps = Math.max(ax, ay);
    return pathClear(board, patch, x0, y0, dx > 0 ? 1 : (dx < 0 ? -1 : 0),
      dy > 0 ? 1 : (dy < 0 ? -1 : 0), steps);
  }

  ThreePlayer.prototype.attacks = function (fromIdx, toIdx) {
    if (fromIdx === toIdx) return false;
    var p = this.board[fromIdx];
    if (!p) return false;
    var target = CELLS[toIdx];
    var from = CELLS[fromIdx];
    var patches = from.patches;
    for (var i = 0; i < patches.length; i++) {
      var xy = coordsIn(patches[i], target);
      if (!xy) continue;
      if (attacksIn(this.board, p, patches[i], patches[i].x, patches[i].y, xy[0], xy[1])) return true;
    }
    return false;
  };

  // 目标格是否被 color 以外的任何一方攻击
  ThreePlayer.prototype.attacked = function (targetIdx, color) {
    for (var i = 0; i < NC; i++) {
      var p = this.board[i];
      if (!p || p.color === color) continue;
      if (this.attacks(i, targetIdx)) return true;
    }
    return false;
  };

  ThreePlayer.prototype.inCheck = function (color) {
    var k = this.kingSquare(color);
    if (k < 0) return false;
    return this.attacked(k, color);
  };
  ThreePlayer.prototype.in_check = function () { return this.inCheck(this.turnColor); };

  /* ----------------------------------------------------------------------
     走法生成
     ---------------------------------------------------------------------- */
  function mkMove(color, piece, from, to, extra) {
    extra = extra || {};
    var flags = (extra.captured ? 'c' : '') + (extra.promotion ? 'p' : '') +
      (extra.epFrom !== undefined && extra.epFrom >= 0 ? 'e' : '');
    return {
      color: color,
      piece: piece.type,
      fromIdx: from,
      toIdx: to,
      from: squareOf(from),
      to: squareOf(to),
      captured: extra.captured || null,
      promotion: extra.promotion || null,
      epFrom: extra.epFrom === undefined ? -1 : extra.epFrom,
      castle: extra.castle || '',
      rookFrom: extra.rookFrom === undefined ? -1 : extra.rookFrom,
      rookTo: extra.rookTo === undefined ? -1 : extra.rookTo,
      flags: flags || 'n'
    };
  }

  // 该格是否为某方兵的前沿升变格（对方阵地 rank 0）
  function promoRank(cell, color) {
    return cell.kind === 'camp' && cell.color !== color && cell.r === 0;
  }

  ThreePlayer.prototype.generatePseudo = function (color) {
    var list = [];
    var board = this.board;
    if (!this.hasKing(color)) return list;
    var seen = {};
    var self = this;

    function push(m) {
      var key = m.fromIdx + '>' + m.toIdx + (m.promotion || '') + (m.castle || '');
      if (seen[key]) return;
      seen[key] = 1;
      list.push(m);
    }

    for (var i = 0; i < NC; i++) {
      var p = board[i];
      if (!p || p.color !== color) continue;
      var cell = CELLS[i];

      for (var pi = 0; pi < cell.patches.length; pi++) {
        var patch = cell.patches[pi];
        var x0 = patch.x, y0 = patch.y;

        if (p.type === 'p') {
          var fwd = forwardOf(patch, color);
          var perp = [fwd[1], -fwd[0]];
          var f1x = x0 + fwd[0], f1y = y0 + fwd[1];
          var one = atPatch(patch, f1x, f1y);
          if (one >= 0 && !board[one]) {
            var promo1 = promoRank(CELLS[one], color);
            if (promo1) {
              PROMO_TYPES.forEach(function (t) { push(mkMove(color, p, i, one, { promotion: t })); });
            } else {
              push(mkMove(color, p, i, one, {}));
              // 首步两格：只在本方阵地 rank 1 出发
              if (cell.kind === 'camp' && cell.color === color && cell.r === 1) {
                var two = atPatch(patch, f1x + fwd[0], f1y + fwd[1]);
                if (two >= 0 && !board[two]) push(mkMove(color, p, i, two, {}));
              }
            }
          }
          // 斜吃
          var caps = [[f1x + perp[0], f1y + perp[1]], [f1x - perp[0], f1y - perp[1]]];
          for (var ci = 0; ci < 2; ci++) {
            var tgt = atPatch(patch, caps[ci][0], caps[ci][1]);
            if (tgt < 0) continue;
            var tp = board[tgt];
            if (tp && tp.color !== color) {
              var promo2 = promoRank(CELLS[tgt], color);
              if (promo2) {
                PROMO_TYPES.forEach(function (t) {
                  push(mkMove(color, p, i, tgt, { captured: { type: tp.type, color: tp.color }, promotion: t }));
                });
              } else {
                push(mkMove(color, p, i, tgt, { captured: { type: tp.type, color: tp.color } }));
              }
            } else if (!tp && self.ep >= 0 && tgt === self.ep) {
              // 被吃掉的兵在「目标格的另一侧」：tgt 退一步
              var epIdx = atPatch(patch, caps[ci][0] - fwd[0], caps[ci][1] - fwd[1]);
              var epPawn = epIdx >= 0 ? board[epIdx] : null;
              if (epPawn && epPawn.type === 'p' && epPawn.color !== color) {
                push(mkMove(color, p, i, tgt, { captured: { type: 'p', color: epPawn.color }, epFrom: epIdx }));
              }
            }
          }
          continue;
        }

        if (p.type === 'n' || p.type === 'k') {
          var offs = p.type === 'n' ? KNIGHT_OFF : KING_OFF;
          for (var oi = 0; oi < offs.length; oi++) {
            var nx = x0 + offs[oi][0], ny = y0 + offs[oi][1];
            var nIdx = atPatch(patch, nx, ny);
            if (nIdx < 0) continue;
            var np = board[nIdx];
            if (np && np.color === color) continue;
            push(mkMove(color, p, i, nIdx, { captured: np ? { type: np.type, color: np.color } : null }));
          }
          if (p.type === 'k' && patch.type === 'camp' && cell.f === 4 && cell.r === 0) {
            this.addCastling(color, i, push);
          }
          continue;
        }

        var dirs = p.type === 'r' ? ORTHO : p.type === 'b' ? DIAG : ORTHO.concat(DIAG);
        for (var di = 0; di < dirs.length; di++) {
          var sx = x0 + dirs[di][0], sy = y0 + dirs[di][1];
          while (true) {
            var sq = atPatch(patch, sx, sy);
            if (sq < 0) break;
            var sp = board[sq];
            if (!sp) {
              push(mkMove(color, p, i, sq, {}));
            } else {
              if (sp.color !== color) push(mkMove(color, p, i, sq, { captured: { type: sp.type, color: sp.color } }));
              break;
            }
            sx += dirs[di][0];
            sy += dirs[di][1];
          }
        }
      }
    }
    return list;
  };

  ThreePlayer.prototype.addCastling = function (color, kingIdx, push) {
    var rights = this.castling[color];
    if (!rights || (!rights.k && !rights.q)) return;
    if (this.inCheck(color)) return;
    var board = this.board;
    var sqK = atCamp(color, 7, 0), sqQ = atCamp(color, 0, 0);

    if (rights.k) {
      var rookK = board[sqK];
      if (rookK && rookK.type === 'r' && rookK.color === color &&
          !board[atCamp(color, 5, 0)] && !board[atCamp(color, 6, 0)] &&
          !this.attacked(atCamp(color, 5, 0), color) &&
          !this.attacked(atCamp(color, 6, 0), color)) {
        push(mkMove(color, board[kingIdx], kingIdx, atCamp(color, 6, 0), {
          castle: 'k', rookFrom: sqK, rookTo: atCamp(color, 5, 0)
        }));
      }
    }
    if (rights.q) {
      var rookQ = board[sqQ];
      if (rookQ && rookQ.type === 'r' && rookQ.color === color &&
          !board[atCamp(color, 1, 0)] && !board[atCamp(color, 2, 0)] && !board[atCamp(color, 3, 0)] &&
          !this.attacked(atCamp(color, 3, 0), color) &&
          !this.attacked(atCamp(color, 2, 0), color)) {
        push(mkMove(color, board[kingIdx], kingIdx, atCamp(color, 2, 0), {
          castle: 'q', rookFrom: sqQ, rookTo: atCamp(color, 3, 0)
        }));
      }
    }
  };

  /* 仅改棋盘（不推进回合），用于合法性校验 */
  ThreePlayer.prototype.applyPseudo = function (m) {
    var board = this.board;
    if (m.castle && m.rookFrom >= 0) {
      board[m.rookTo] = board[m.rookFrom];
      board[m.rookFrom] = null;
    }
    if (m.epFrom >= 0) board[m.epFrom] = null;
    var piece = board[m.fromIdx];
    board[m.fromIdx] = null;
    board[m.toIdx] = m.promotion ? { type: m.promotion, color: m.color } : piece;
  };

  ThreePlayer.prototype.generateLegal = function (color) {
    color = color || this.turnColor;
    var pseudo = this.generatePseudo(color);
    var self = this;
    var legal = [];
    for (var i = 0; i < pseudo.length; i++) {
      var snap = self.board;
      self.board = snap.slice();
      self.applyPseudo(pseudo[i]);
      var ok = !self.inCheck(color);
      self.board = snap;
      if (ok) legal.push(pseudo[i]);
    }
    return legal;
  };

  ThreePlayer.prototype.snapshot = function () {
    return {
      board: this.board.slice(),
      turn: this.turnColor,
      castling: {
        b: { k: this.castling.b.k, q: this.castling.b.q },
        r: { k: this.castling.r.k, q: this.castling.r.q },
        g: { k: this.castling.g.k, q: this.castling.g.q }
      },
      ep: this.ep,
      halfmove: this.halfmove,
      fullmove: this.fullmove,
      lastEliminated: this.lastEliminated
    };
  };

  ThreePlayer.prototype.restore = function (snap) {
    this.board = snap.board;
    this.turnColor = snap.turn;
    this.castling = snap.castling;
    this.ep = snap.ep;
    this.halfmove = snap.halfmove;
    this.fullmove = snap.fullmove;
    this.lastEliminated = snap.lastEliminated;
  };

  ThreePlayer.prototype.eliminate = function (color, reason) {
    for (var i = 0; i < NC; i++) {
      var p = this.board[i];
      if (p && p.color === color) this.board[i] = null;
    }
    this.castling[color].k = false;
    this.castling[color].q = false;
    this.lastEliminated = { color: color, reason: reason || 'checkmate' };
  };

  var CORNERS = {};
  COLORS.forEach(function (c) {
    CORNERS[atCamp(c, 0, 0)] = { color: c, side: 'q' };
    CORNERS[atCamp(c, 7, 0)] = { color: c, side: 'k' };
  });

  ThreePlayer.prototype.applyRaw = function (m) {
    var board = this.board;
    this.lastEliminated = null;
    var piece = board[m.fromIdx];
    var captured = board[m.toIdx];

    if (m.castle && m.rookFrom >= 0) {
      board[m.rookTo] = board[m.rookFrom];
      board[m.rookFrom] = null;
    }
    if (m.epFrom >= 0) {
      captured = board[m.epFrom] || captured;
      board[m.epFrom] = null;
    }
    board[m.fromIdx] = null;
    board[m.toIdx] = m.promotion ? { type: m.promotion, color: m.color } : piece;

    if (m.piece === 'k') {
      this.castling[m.color].k = false;
      this.castling[m.color].q = false;
    } else if (m.piece === 'r') {
      var fromCorner = CORNERS[m.fromIdx];
      if (fromCorner && fromCorner.color === m.color) this.castling[m.color][fromCorner.side] = false;
    }
    if (captured && captured.type === 'r') {
      var toCorner = CORNERS[m.toIdx];
      if (toCorner) this.castling[toCorner.color][toCorner.side] = false;
    }

    // 吃过路兵目标：首步两格时，兵所越过的那个格
    this.ep = -1;
    if (m.piece === 'p') {
      var fromCell = CELLS[m.fromIdx];
      var toCell = CELLS[m.toIdx];
      if (fromCell.campIn && toCell.campIn && fromCell.campIn.color === toCell.campIn.color &&
          Math.abs(toCell.campIn.r - fromCell.campIn.r) === 2) {
        this.ep = atCamp(fromCell.campIn.color, fromCell.campIn.f, fromCell.campIn.r + 1);
      }
    }

    if (m.piece === 'p' || captured) this.halfmove = 0;
    else this.halfmove++;

    this.advanceTurn(m.color);
  };

  ThreePlayer.prototype.advanceTurn = function (fromColor) {
    var next = nextColor(fromColor);
    for (var guard = 0; guard < 6; guard++) {
      if (this.hasKing(next) && this.generateLegal(next).length) {
        if (COLORS.indexOf(next) <= COLORS.indexOf(fromColor)) this.fullmove++;
        this.turnColor = next;
        return;
      }
      if (this.hasKing(next)) {
        this.eliminate(next, this.inCheck(next) ? 'checkmate' : 'stalemate');
      }
      next = nextColor(next);
    }
    this.turnColor = next;
  };

  ThreePlayer.prototype.applyMove = function (m) {
    this.history.push(this.snapshot());
    this.applyRaw(m);
  };

  /* ----------------------------------------------------------------------
     SAN
     ---------------------------------------------------------------------- */
  function stripSan(text) {
    return String(text || '').replace(/[+#?!]+$/g, '').trim();
  }

  function fileChar(sq) {
    var cell = BY_ID[sq];
    if (!cell) return '';
    return cell.kind === 'camp' ? FILES8.charAt(cell.f) : (cell.s + 1).toString();
  }

  ThreePlayer.prototype.sanOf = function (m, legal) {
    if (m.castle === 'k') return 'O-O';
    if (m.castle === 'q') return 'O-O-O';
    if (!legal) legal = this.generatePseudo(m.color);

    var rivals = legal.filter(function (x) {
      return x !== m && !x.castle && x.piece === m.piece && x.color === m.color &&
        x.toIdx === m.toIdx && x.fromIdx !== m.fromIdx;
    });
    var dis = rivals.length ? m.from : '';
    var base;

    if (m.piece === 'p') {
      base = (m.captured ? (dis || fileChar(m.from)) + 'x' : '') + m.to;
      if (m.promotion) base += '=' + m.promotion.toUpperCase();
    } else {
      base = m.piece.toUpperCase() + dis + (m.captured ? 'x' : '') + m.to;
    }
    return base;
  };

  ThreePlayer.prototype.matchSan = function (text, legal) {
    var clean = stripSan(text);
    if (!clean) return null;
    if (!legal) legal = this.generateLegal(this.turnColor);

    if (/^(O-O-O|0-0-0)$/.test(clean)) {
      return legal.filter(function (m) { return m.castle === 'q'; })[0] || null;
    }
    if (/^(O-O|0-0)$/.test(clean)) {
      return legal.filter(function (m) { return m.castle === 'k'; })[0] || null;
    }

    var self = this;
    var exact = legal.filter(function (m) { return self.sanOf(m, legal) === clean; });
    if (exact.length === 1) return exact[0];

    // 宽松形式：from-to / fromxto / fromto（均为 3 字符格名），可带升变
    var raw = clean.match(/^([a-z][a-z0-9]{2})[-x]?([a-z][a-z0-9]{2})(?:=?([QRBNqrbn]))?$/);
    if (raw) {
      var fromCell = BY_ID[raw[1]], toCell = BY_ID[raw[2]];
      if (fromCell && toCell) {
        var promo = raw[3] ? raw[3].toLowerCase() : null;
        var cands = legal.filter(function (m) {
          if (m.fromIdx !== fromCell.idx || m.toIdx !== toCell.idx) return false;
          if (promo) return m.promotion === promo;
          return true;
        });
        if (cands.length) return cands[0];
      }
      return null;
    }

    // 退一步：只给了升变与目标格
    if (exact.length > 1) return exact[0];
    return null;
  };

  /* ----------------------------------------------------------------------
     公共接口
     ---------------------------------------------------------------------- */
  ThreePlayer.prototype.generateLegalMoves = function () {
    return this.generateLegal(this.turnColor);
  };

  ThreePlayer.prototype.moves = function (opts) {
    opts = opts || {};
    var all = this.generateLegal(this.turnColor);
    var filtered = all;
    if (opts.square) {
      var cell = BY_ID[opts.square];
      if (!cell) return [];
      filtered = all.filter(function (m) { return m.fromIdx === cell.idx; });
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

  ThreePlayer.prototype.move = function (spec) {
    var legal = this.generateLegal(this.turnColor);
    var found = null;

    if (typeof spec === 'string') {
      found = this.matchSan(spec, legal);
    } else if (spec && typeof spec === 'object') {
      var fromCell = BY_ID[spec.from], toCell = BY_ID[spec.to];
      if (!fromCell || !toCell) return null;
      var promo = spec.promotion ? String(spec.promotion).toLowerCase() : null;
      var cands = legal.filter(function (m) {
        if (m.fromIdx !== fromCell.idx || m.toIdx !== toCell.idx) return false;
        if (promo) return m.promotion === promo;
        return true;
      });
      if (cands.length) found = cands[0];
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

  ThreePlayer.prototype.undo = function () {
    if (!this.history.length) return null;
    this.restore(this.history.pop());
    return null;
  };

  ThreePlayer.prototype.in_checkmate = function () {
    if (!this.hasKing(this.turnColor)) return false;
    return this.inCheck(this.turnColor) && this.generateLegal(this.turnColor).length === 0;
  };
  ThreePlayer.prototype.in_stalemate = function () {
    if (!this.hasKing(this.turnColor)) return false;
    return !this.inCheck(this.turnColor) && this.generateLegal(this.turnColor).length === 0;
  };
  ThreePlayer.prototype.insufficient_material = function () { return false; };
  ThreePlayer.prototype.in_threefold_repetition = function () { return false; };
  ThreePlayer.prototype.in_draw = function () { return false; };
  ThreePlayer.prototype.game_over = function () { return this.alive().length <= 1; };
  ThreePlayer.prototype.winner = function () {
    if (!this.game_over()) return null;
    var alive = this.alive();
    return alive.length === 1 ? alive[0] : null;
  };

  global.ThreePlayer = ThreePlayer;
})(typeof window !== 'undefined' ? window : this);