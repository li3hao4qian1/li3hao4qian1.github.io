/* ==========================================================================
   Chess2B2T Club · 站点脚本
   只做三件事：顶栏移动端展开、主题开关、成员积分表渲染
   成员数据在下方 MEMBERS 数组（用 elo.py 维护），按 67-elo 规则自动算称号与 K 值
   ========================================================================== */
(function () {
  'use strict';

  var STORE_KEY = 'c2b2t-theme';

  /* ----------------------------------------------------------------------
     成员数据：rating 为当前积分（null 表示「积分待定」），wins/draws/losses
     为累计战绩，change 为相对录入值的累计变动。称号与 K 值由积分自动算出。
     ---------------------------------------------------------------------- */
  var MEMBERS = [
    { name: 'LHQ', rating: 1200, wins: 2, draws: 0, losses: 0, change: 0 },
    { name: 'YYS', rating: 785, wins: 2, draws: 0, losses: 3, change: -65 },
    { name: 'GYC', rating: 726, wins: 0, draws: 0, losses: 3, change: -64 },
    { name: 'JZZ', alias: 'a.k.a. JJS / ZHC', rating: 700, wins: 0, draws: 0, losses: 0, change: null },
    { name: 'YYC', rating: 459, wins: 3, draws: 0, losses: 1, change: 159 },
    { name: 'GZH', rating: 250, wins: 0, draws: 0, losses: 0, change: null },
    { name: 'DCX', rating: 314, wins: 1, draws: 0, losses: 1, change: 64 }
  ];

  // 称号区间（照 Hexacontakaiheptaelo.txt 第五节）
  var TIERS = [
    { max: 200, name: '炮灰', cls: 't1' },
    { max: 487, name: '士官', cls: 't2' },
    { max: 670, name: '尉官', cls: 't3' },
    { max: 820, name: '校官', cls: 't4' },
    { max: 1000, name: '将官', cls: 't5' },
    { max: Infinity, name: '特级上将', cls: 't6' }
  ];

  function tierOf(rating) {
    for (var i = 0; i < TIERS.length; i++) {
      if (rating < TIERS[i].max) return TIERS[i];
    }
    return TIERS[TIERS.length - 1];
  }

  function kOf(rating) {
    if (rating <= 300) return 64;
    if (rating <= 600) return 48;
    if (rating <= 900) return 32;
    if (rating < 1200) return 24;
    return 16;
  }

  function num(v) {
    return typeof v === 'number' && isFinite(v) ? String(v) : '—';
  }

  function signed(v) {
    if (typeof v !== 'number' || !isFinite(v)) return '—';
    if (v === 0) return '0';
    return (v > 0 ? '+' : '') + v;
  }

  function esc(text) {
    return String(text).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function renderMembers() {
    var tbody = document.getElementById('memberRows');
    if (!tbody) return;

    if (!MEMBERS.length) {
      tbody.innerHTML = '<tr class="is-empty"><td colspan="7">' +
        '还没有录入成员 —— 成员加进来后在这里显示积分、称号与 K 值。<br>' +
        '数据写在 <code>js/club.js</code> 的 <code>MEMBERS</code> 数组里。' +
        '</td></tr>';
      return;
    }

    var rows = MEMBERS.map(function (m) {
      var has = typeof m.rating === 'number' && isFinite(m.rating);
      var tier = has ? tierOf(m.rating) : null;
      var games = (m.wins || 0) + (m.draws || 0) + (m.losses || 0);
      var nameCell = '<span class="name-wrap">' + esc(m.name) +
        (m.alias ? '<span class="aka">' + esc(m.alias) + '</span>' : '') + '</span>';
      return '<tr>' +
        '<td class="row-name" data-label="成员">' + nameCell + '</td>' +
        '<td class="num" data-label="积分">' + num(m.rating) + '</td>' +
        '<td data-label="称号">' + (tier ? '<span class="tier ' + tier.cls + '">' + tier.name + '</span>' : '—') + '</td>' +
        '<td class="num" data-label="K">' + (has ? kOf(m.rating) : '—') + '</td>' +
        '<td class="num" data-label="对局">' + games + '</td>' +
        '<td class="num col-wdl" data-label="胜 / 和 / 负">' + num(m.wins) + ' / ' + num(m.draws) + ' / ' + num(m.losses) + '</td>' +
        '<td class="num" data-label="变动">' + signed(m.change) + '</td>' +
        '</tr>';
    });

    tbody.innerHTML = rows.join('');
  }

  /* ----------------------------------------------------------------------
     顶栏
     ---------------------------------------------------------------------- */
  function initNav() {
    var btn = document.getElementById('btnNav');
    var nav = document.getElementById('siteNav');
    if (!btn || !nav) return;

    btn.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    nav.addEventListener('click', function (e) {
      if (e.target.tagName === 'A') nav.classList.remove('is-open');
    });
  }

  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(STORE_KEY, theme); } catch (e) { /* ignore */ }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f3f1ec' : '#0e1014');
  }

  function initTheme() {
    // 工具箱页由 app.js 接管主题开关，这里不重复绑定
    if (document.body.classList.contains('toolbox')) return;
    var btn = document.getElementById('btnTheme');
    if (!btn) return;
    btn.addEventListener('click', function () {
      setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initNav();
    initTheme();
    renderMembers();
  });
})();