/* ==========================================================================
   Chess2B2T · 井字棋（Tic-Tac-Toe）规则引擎
   3×3 棋盘，格号按记法排列：
       1 2 3
       4 5 6
       7 8 9
   X 先手（img/3bp.png），O 后手（img/3rp.png），轮流落子。
   记法：落子格号依次拼接，结尾用 X / O / = 表示结果，如 5246713X。
   对外接口与棋类引擎同形：turn() / move() / game_over() / cells() …
   ========================================================================== */
(function (root) {
  'use strict';

  var LINES = [
    [1, 2, 3], [4, 5, 6], [7, 8, 9],   // 三行
    [1, 4, 7], [2, 5, 8], [3, 6, 9],   // 三列
    [1, 5, 9], [3, 5, 7]               // 两斜
  ];

  function TicTacToe() {
    this._cells = ['', '', '', '', '', '', '', '', '']; // 下标 0..8 对应格号 1..9
    this._turn = 'x';
    this._history = [];
    this._winner = null;   // 'X' | 'O' | null
    this._line = null;     // 获胜连线 [a, b, c]（格号）
    this._draw = false;
  }

  TicTacToe.prototype.turn = function () { return this._turn; };

  TicTacToe.prototype.cells = function () { return this._cells.slice(); };

  TicTacToe.prototype.game_over = function () { return !!this._winner || this._draw; };

  TicTacToe.prototype.winner = function () { return this._winner; };

  TicTacToe.prototype.winLine = function () { return this._line ? this._line.slice() : null; };

  TicTacToe.prototype.isDraw = function () { return this._draw; };

  TicTacToe.prototype.history = function () { return this._history.slice(); };

  /* 落子：spec 为格号字符串（'1'..'9'）或 { to: '5' }。
     成功返回 { san, to, from, color, flags }，非法返回 null。 */
  TicTacToe.prototype.move = function (spec) {
    var cell = parseInt(spec && typeof spec === 'object' ? spec.to : spec, 10);
    if (!(cell >= 1 && cell <= 9)) return null;
    if (this.game_over()) return null;
    if (this._cells[cell - 1]) return null;

    var color = this._turn;
    this._cells[cell - 1] = color;
    this._history.push({ cell: cell, color: color });

    for (var i = 0; i < LINES.length; i++) {
      var ln = LINES[i];
      if (this._cells[ln[0] - 1] === color &&
          this._cells[ln[1] - 1] === color &&
          this._cells[ln[2] - 1] === color) {
        this._winner = color.toUpperCase();
        this._line = ln.slice();
        break;
      }
    }
    if (!this._winner && this._history.length === 9) this._draw = true;

    this._turn = color === 'x' ? 'o' : 'x';
    return { san: String(cell), to: String(cell), from: null, color: color, flags: 'n' };
  };

  /* ------------------------------------------------------------------------
     记法
     ------------------------------------------------------------------------ */
  TicTacToe.LINES = LINES;

  /* 是否为井字棋记法：1–9 位格号（1..9），可选结尾 X / O / =（大小写均可） */
  TicTacToe.looksLikeNotation = function (text) {
    return /^[1-9]{1,9}[XOxo=]?$/.test(String(text == null ? '' : text).trim());
  };

  /* 解析记法。
     非井字棋形状返回 null；形状正确但内容非法返回 { error }；
     成功返回 { moves: [move...], result: 'X'|'O'|'='|null }。
     结尾结果符号必须与实际局面一致；未写结果时按实际局面自动判定。 */
  TicTacToe.parse = function (text) {
    var s = String(text == null ? '' : text).trim();
    if (!TicTacToe.looksLikeNotation(s)) return null;

    var last = s.charAt(s.length - 1);
    var suffix = /[XOxo=]/.test(last) ? last.toUpperCase() : null;
    var digits = suffix ? s.slice(0, -1) : s;

    var game = new TicTacToe();
    var moves = [];
    for (var i = 0; i < digits.length; i++) {
      var m = game.move(digits.charAt(i));
      if (!m) {
        return {
          error: '第 ' + (i + 1) + ' 手「' + digits.charAt(i) + '」无效：' +
            (game.game_over() ? '对局已结束，不能再落子' : '该格已有棋子')
        };
      }
      moves.push(m);
    }

    var actual = game.winner() || (game.isDraw() ? '=' : null);
    if (suffix && suffix !== actual) {
      return {
        error: '结果符号「' + suffix + '」与实际局面不符（实际：' +
          (actual ? actual : '未结束' ) + '）'
      };
    }
    return { moves: moves, result: actual };
  };

  /* 生成记法：plies 为 app 的着法数组（san 即格号），result 为 'X'/'O'/'='/'*' */
  TicTacToe.stringify = function (plies, result) {
    var s = (plies || []).map(function (p) { return p.san; }).join('');
    if (result && result !== '*') s += result;
    return s;
  };

  root.TicTacToe = TicTacToe;
})(typeof window !== 'undefined' ? window : globalThis);