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
    { name: 'GYC', rating: 695, wins: 0, draws: 0, losses: 4, change: -95 },
    { name: 'JZZ', alias: 'a.k.a. JJS / ZHC', rating: 700, wins: 0, draws: 0, losses: 0, change: null },
    { name: 'YYC', rating: 505, wins: 4, draws: 0, losses: 1, change: 205 },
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

  // 与 elo.py 完全一致的单场结算：E = 1/(1+10^((Rb-Ra)/200))，
  // Δ = K×(S-E)，0.5 远离零取整；K 按各自赛前积分取档。
  function expectedScore(ra, rb) {
    return 1 / (1 + Math.pow(10, (rb - ra) / 200));
  }

  function roundHalfAway(x) {
    return x >= 0 ? Math.floor(x + 0.5) : -Math.floor(-x + 0.5);
  }

  function eloDeltas(ra, rb, scoreA) {
    var ea = expectedScore(ra, rb);
    var eb = 1 - ea;
    var da = roundHalfAway(kOf(ra) * (scoreA - ea));
    var db = roundHalfAway(kOf(rb) * ((1 - scoreA) - eb));
    return { ea: ea, eb: eb, da: da, db: db };
  }

  function formatDelta(v) {
    if (v > 0) return '+' + v;
    if (v < 0) return '−' + Math.abs(v);
    return '±0';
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
     对局积分预览：只做模拟计算，不修改 MEMBERS，也不写任何文件。
     结算口径与 elo.py 的 cmd_record 完全一致。
     ---------------------------------------------------------------------- */
  function tierIndex(rating) {
    for (var i = 0; i < TIERS.length; i++) {
      if (rating < TIERS[i].max) return i;
    }
    return TIERS.length - 1;
  }

  function initSimulator() {
    var root = document.getElementById('eloSim');
    if (!root) return;

    var selA = document.getElementById('simMemberA');
    var selB = document.getElementById('simMemberB');
    var inA = document.getElementById('simRatingA');
    var inB = document.getElementById('simRatingB');
    var metaA = document.getElementById('simMetaA');
    var metaB = document.getElementById('simMetaB');
    var out = document.getElementById('simOut');
    var switchBox = root.querySelector('.sim-switch');
    if (!selA || !selB || !inA || !inB || !metaA || !metaB || !out || !switchBox) return;

    var result = 'a'; // a = A 胜 | draw = 和棋 | b = B 胜

    function optionHTML() {
      var html = MEMBERS.map(function (m, i) {
        var label = esc(m.name) +
          (typeof m.rating === 'number' ? '（' + m.rating + '）' : '（积分待定）');
        return '<option value="' + i + '">' + label + '</option>';
      }).join('');
      return html + '<option value="custom">自定义积分</option>';
    }

    function firstRated(skip) {
      for (var i = 0; i < MEMBERS.length; i++) {
        if (i !== skip && typeof MEMBERS[i].rating === 'number') return i;
      }
      return null;
    }

    // 默认挑积分最接近的一对，避免首屏强弱悬殊、取整后双方都 ±0
    function closestRatedPair() {
      var idxs = [];
      for (var i = 0; i < MEMBERS.length; i++) {
        if (typeof MEMBERS[i].rating === 'number') idxs.push(i);
      }
      if (idxs.length < 2) return null;
      var pair = [idxs[0], idxs[1]];
      var bestDiff = Math.abs(MEMBERS[pair[0]].rating - MEMBERS[pair[1]].rating);
      for (var x = 0; x < idxs.length; x++) {
        for (var y = x + 1; y < idxs.length; y++) {
          var diff = Math.abs(MEMBERS[idxs[x]].rating - MEMBERS[idxs[y]].rating);
          if (diff < bestDiff) {
            bestDiff = diff;
            pair = [idxs[x], idxs[y]];
          }
        }
      }
      return pair;
    }

    function fillSide(sel, input, idx) {
      if (idx === null || idx === undefined) {
        sel.value = 'custom';
        input.value = '';
      } else {
        sel.value = String(idx);
        input.value = String(MEMBERS[idx].rating);
      }
    }

    selA.innerHTML = optionHTML();
    selB.innerHTML = optionHTML();
    var pair = closestRatedPair();
    if (pair) {
      fillSide(selA, inA, pair[0]);
      fillSide(selB, inB, pair[1]);
    } else {
      // 不足两名有积分成员时，另一方留空手动模拟
      fillSide(selA, inA, firstRated(null));
      fillSide(selB, inB, null);
    }

    function memberOf(sel) {
      if (sel.value === 'custom') return null;
      var idx = parseInt(sel.value, 10);
      return MEMBERS[idx] || null;
    }

    function onSelect(sel, input) {
      var m = memberOf(sel);
      if (m) {
        input.value = typeof m.rating === 'number' ? String(m.rating) : '';
        if (typeof m.rating !== 'number') input.focus();
      }
      recalc();
    }

    function onInput(sel, input) {
      // 手动改动积分后，输入与所选成员不再一致，下拉切到「自定义积分」
      var m = memberOf(sel);
      if (m && input.value.trim() !== String(m.rating)) sel.value = 'custom';
      recalc();
    }

    selA.addEventListener('change', function () { onSelect(selA, inA); });
    selB.addEventListener('change', function () { onSelect(selB, inB); });
    inA.addEventListener('input', function () { onInput(selA, inA); });
    inB.addEventListener('input', function () { onInput(selB, inB); });

    switchBox.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('button[data-result]') : null;
      if (!btn || !switchBox.contains(btn)) return;
      result = btn.getAttribute('data-result');
      var btns = switchBox.querySelectorAll('button[data-result]');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('is-active', btns[i] === btn);
      }
      recalc();
    });

    function readSide(sel, input, fallbackName) {
      var m = memberOf(sel);
      var raw = input.value.trim();
      var valid = /^\d+$/.test(raw);
      return {
        name: m ? m.name : fallbackName,
        raw: raw,
        valid: valid,
        rating: valid ? parseInt(raw, 10) : null
      };
    }

    function updateMeta(side, meta) {
      if (!side.valid) {
        meta.classList.add('is-error');
        meta.textContent = side.raw === '' ? '输入赛前积分后开始预览' : '积分需为 ≥0 的整数';
        return;
      }
      meta.classList.remove('is-error');
      meta.textContent = 'K=' + kOf(side.rating) + ' · 当前称号：' + tierOf(side.rating).name;
    }

    function tierChangeHTML(beforeRating, afterRating) {
      var before = tierOf(beforeRating);
      var after = tierOf(afterRating);
      if (before.name === after.name) {
        return '<span class="tier ' + before.cls + '">' + before.name + '</span>';
      }
      var arrow = tierIndex(afterRating) > tierIndex(beforeRating) ? '↑' : '↓';
      return '<span class="tier ' + before.cls + '">' + before.name + '</span>' +
        '<span class="sim-tier-arrow" aria-hidden="true">' + arrow + '</span>' +
        '<span class="tier ' + after.cls + '">' + after.name + '</span>';
    }

    function cardHTML(label, side, expected, delta, scoreText) {
      var after = side.rating + delta;
      var dir = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
      return '<article class="sim-card ' + dir + '">' +
        '<header class="sim-card-head">' +
          '<span class="sim-who">' + label + ' · ' + esc(side.name) + '</span>' +
          '<span class="sim-tiers">' + tierChangeHTML(side.rating, after) + '</span>' +
        '</header>' +
        '<div class="sim-delta">' + formatDelta(delta) + '</div>' +
        '<div class="sim-line"><b>' + side.rating + '</b>' +
          '<span class="sim-arrow">→</span><b>' + after + '</b></div>' +
        '<div class="sim-sub">预期 ' + (expected * 100).toFixed(1) +
          '% · 实际得分 ' + scoreText + ' · K=' + kOf(side.rating) + '</div>' +
      '</article>';
    }

    function messageHTML(text, warn) {
      return '<div class="sim-msg' + (warn ? ' is-warn' : '') + '">' + esc(text) + '</div>';
    }

    function recalc() {
      var a = readSide(selA, inA, '玩家 A');
      var b = readSide(selB, inB, '玩家 B');
      updateMeta(a, metaA);
      updateMeta(b, metaB);

      if (!a.valid || !b.valid) {
        out.innerHTML = messageHTML('请先输入双方有效的非负整数积分，再选择对局结果。');
        return;
      }

      // 两侧下拉指向同一成员（且都未手动改成自定义）时，不能自己对自己
      if (selA.value !== 'custom' && selB.value !== 'custom' && selA.value === selB.value) {
        out.innerHTML = messageHTML(
          'A、B 是同一名成员，不能和自己对局；可把其中一方改为「自定义积分」模拟其他对手。',
          true
        );
        return;
      }

      var scoreA = result === 'a' ? 1 : result === 'b' ? 0 : 0.5;
      var d = eloDeltas(a.rating, b.rating, scoreA);
      var scoreB = 1 - scoreA;
      var textA = scoreA === 1 ? '1（胜）' : scoreA === 0 ? '0（负）' : '0.5（和）';
      var textB = scoreB === 1 ? '1（胜）' : scoreB === 0 ? '0（负）' : '0.5（和）';

      out.innerHTML =
        '<div class="sim-cards">' +
          cardHTML('A', a, d.ea, d.da, textA) +
          cardHTML('B', b, d.eb, d.db, textB) +
        '</div>';
    }

    recalc();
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
    initSimulator();
  });
})();