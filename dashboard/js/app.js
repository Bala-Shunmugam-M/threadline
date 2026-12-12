/* THREADLINE app.js — routing, state, rendering. Reads window.THREADLINE (results.json); formulas live in calc.js.
   Rule: every number shown comes from the data or from a calc.js function on it. Missing keys -> "not available". */
(function () {
  'use strict';
  var R = window.THREADLINE || null, C = window.TLCalc, P = function () { return window.Plotly; };
  var COL = { teal: '#0F6E6E', deep: '#0B4F55', mint: '#7CC6B0', soft: '#DDF1EA', coral: '#E07A5F', amber: '#E9B44C', navy: '#1B2A41', grey: '#6B7280', grid: '#EEE9E1', axis: '#D9D3C8' };
  var CAT_COL = { Dresses: '#0F6E6E', Jackets: '#E07A5F', Jeans: '#1B2A41', 'T-shirts': '#E9B44C' };
  var FONT = '"Inter", "Segoe UI", system-ui, sans-serif';

  // ---------- small utilities ----------
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function get(path, fb) {
    var o = R; if (!o) return fb;
    var parts = path.split('.');
    for (var i = 0; i < parts.length; i++) { if (o === null || o === undefined || !(parts[i] in Object(o))) return fb; o = o[parts[i]]; }
    return o === undefined || o === null ? fb : o;
  }
  function val(x) { return x && typeof x === 'object' && !Array.isArray(x) && 'value' in x ? x.value : x; }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function num(v) { v = val(v); return v === null || v === undefined || v === '' ? NaN : +v; }
  var F = {
    int: function (v) { v = num(v); return isFinite(v) ? Math.round(v).toLocaleString('en-US') : 'n/a'; },
    dec: function (v, d) { v = num(v); return isFinite(v) ? v.toLocaleString('en-US', { minimumFractionDigits: d === undefined ? 1 : d, maximumFractionDigits: d === undefined ? 1 : d }) : 'n/a'; },
    usd: function (v, d) { v = num(v); return isFinite(v) ? '$' + v.toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }) : 'n/a'; },
    frac: function (v, d) { v = num(v); return isFinite(v) ? (v * 100).toFixed(d === undefined ? 1 : d) + '%' : 'n/a'; }, // fraction -> %
    pct: function (v, d) { v = num(v); return isFinite(v) ? v.toFixed(d === undefined ? 2 : d) + '%' : 'n/a'; },        // already in %
    p: function (v) { v = num(v); return !isFinite(v) ? 'n/a' : v < 0.001 ? 'p < 0.001' : 'p = ' + v.toFixed(3); },
    auto: function (v) {
      if (typeof v === 'boolean') return v ? 'yes' : 'no';
      if (Array.isArray(v)) return v.length > 8 ? v.length + ' items' : v.map(F.auto).join(', ');
      if (v && typeof v === 'object') return Object.keys(v).map(function (k) { return k + ': ' + F.auto(v[k]); }).join('; ');
      if (isNum(v)) return Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : Number.isInteger(v) ? String(v) : (+v.toPrecision(4)).toString();
      return v === null || v === undefined ? '' : String(v);
    },
    month: function (d) { var t = new Date(String(d).slice(0, 10) + 'T00:00:00'); return isNaN(t) ? String(d) : t.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }); }
  };
  function na(what, key) { return '<div class="na" role="note">' + esc(what) + ' not available' + (key ? ' — results key <code>' + esc(key) + '</code> is missing.' : '.') + '</div>'; }
  // Normalise list-or-dict tables into rows; dict keys become `key`.
  function rows(x) {
    if (!x) return [];
    if (Array.isArray(x)) return x.filter(function (r) { return r && typeof r === 'object'; });
    if (typeof x === 'object') return Object.keys(x).map(function (k) { var v = x[k]; return v && typeof v === 'object' && !Array.isArray(v) ? Object.assign({ key: k }, v) : { key: k, value: v }; });
    return [];
  }
  function pick(r, names) { for (var i = 0; i < names.length; i++) { if (r && r[names[i]] !== undefined && r[names[i]] !== null) return r[names[i]]; } return undefined; }
  function labelOf(r) { var v = pick(r, ['key', 'label', 'name', 'category', 'Category', 'size', 'Size', 'color', 'Color', 'band', 'price_band', 'discount', 'Discount', 'month', 'segment', 'sku', 'line']); if (v !== undefined) return v; for (var k in r) if (typeof r[k] === 'string') return r[k]; return ''; }
  function findKey(obj, re) { return obj ? Object.keys(obj).filter(function (k) { return re.test(k); })[0] : undefined; }
  function table(rs, opts) {
    opts = opts || {};
    if (!rs.length) return na(opts.what || 'Table', opts.key);
    var cols = opts.cols || rs.reduce(function (a, r) { Object.keys(r).forEach(function (k) { if (a.indexOf(k) < 0) a.push(k); }); return a; }, []);
    return '<div class="table-wrap"><table><caption class="sr-only">' + esc(opts.caption || opts.what || '') + '</caption><thead><tr>' +
      cols.map(function (c) { return '<th scope="col" class="' + (isNum(rs[0][c]) ? 'num' : '') + '">' + esc((opts.labels && opts.labels[c]) || c.replace(/_/g, ' ')) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + rs.map(function (r) { return '<tr>' + cols.map(function (c) { return '<td class="' + (isNum(r[c]) ? 'num' : '') + '">' + esc(F.auto(r[c])) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function kv(obj) { var ks = Object.keys(obj || {}); return ks.length ? '<dl class="kv">' + ks.map(function (k) { return '<dt>' + esc(k.replace(/_/g, ' ')) + '</dt><dd>' + esc(F.auto(obj[k])) + '</dd>'; }).join('') + '</dl>' : ''; }
  function download(name, text) {
    var blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  // ---------- Plotly theming ----------
  function layout(o) {
    o = o || {};
    var axis = { gridcolor: COL.grid, linecolor: COL.axis, zeroline: false, tickfont: { color: COL.grey }, title: { font: { color: COL.grey, size: 12 } }, automargin: true };
    var L = { paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font: { family: FONT, color: COL.navy, size: 12 },
      margin: { l: 56, r: 16, t: 12, b: 40 }, hovermode: 'closest', showlegend: false,
      legend: { orientation: 'h', x: 0, y: 1.12, font: { size: 12 } },
      hoverlabel: { bgcolor: '#fff', bordercolor: COL.axis, font: { family: FONT, color: COL.navy } } };
    Object.keys(o).forEach(function (k) { if (k !== 'xaxis' && k !== 'yaxis') L[k] = o[k]; });
    L.xaxis = Object.assign({}, axis, o.xaxis || {}); L.yaxis = Object.assign({}, axis, o.yaxis || {});
    ['xaxis', 'yaxis'].forEach(function (a) { if (o[a] && typeof o[a].title === 'string') L[a].title = { text: o[a].title, font: axis.title.font }; });
    return L;
  }
  function plot(id, traces, lay) {
    var el = document.getElementById(id); if (!el) return;
    if (!P()) { el.innerHTML = na('Chart library (vendor/plotly.min.js)'); el.style.height = 'auto'; return; }
    P().react(el, traces, layout(lay), { displayModeBar: false, responsive: true });
  }

  // ---------- data access ----------
  var SEG = get('segments', {});
  var SEG_KEYS = Object.keys(SEG);
  var parts = function (k) { return k.split('|'); };
  // Hierarchy: "All|All" total, "Cat|All" category, "Cat|Lnn" line (leaf). Leaves = keys with no "All" part.
  var NP = SEG_KEYS.length ? parts(SEG_KEYS[0]).length : 2;
  var SKU_KEYS = SEG_KEYS.filter(function (k) { return parts(k).indexOf('All') < 0; });
  var allKey = function (first) { var p = [first]; while (p.length < NP) p.push('All'); return p.join('|'); };
  var TOTAL_KEY = allKey('All'), catKey = allKey;
  var SEG_INDEX = rows(get('segment_index', null));
  function segLabel(k) { var r = SEG_INDEX.filter(function (x) { return x.key === k; })[0]; return r && r.label ? String(r.label) : k.split('|').join(' · '); }
  function cats() { var s = {}; SEG_KEYS.forEach(function (k) { var p = parts(k)[0]; if (p !== 'All') s[p] = 1; }); return Object.keys(s); }
  function linesOf(c) { return SKU_KEYS.filter(function (k) { return parts(k)[0] === c; }).map(function (k) { return parts(k).slice(1).join('|'); }); }
  function dims(i) { return i === 0 ? cats() : []; }
  var MODELS = rows(get('models', []));
  function modelName(id) { var m = MODELS.filter(function (x) { return x.id === id; })[0]; return m ? (m.name || id) : id; }
  function modelFamily(id) { var m = MODELS.filter(function (x) { return x.id === id; })[0]; return m && m.family ? m.family : ''; }
  var CHOSEN = get('evaluation.selection.chosen_model', null);
  function segModels(seg) { return seg && seg.forecast ? Object.keys(seg.forecast) : []; }
  function skuCount(key) { var p = parts(key); return SKU_KEYS.filter(function (k) { var q = parts(k); return p.every(function (v, i) { return v === 'All' || v === q[i]; }); }).length; }
  function testIndex(hist, n) {
    var ts = get('meta.test_start', null), dates = (hist && hist.dates) || [];
    if (ts) { for (var i = 0; i < dates.length; i++) if (String(dates[i]).slice(0, 10) >= String(ts).slice(0, 10)) return i; }
    return Math.max(0, dates.length - n);
  }
  function evalLevels(win) { return Object.keys(get('evaluation.' + win, {})); }
  var LVL_RE = { Total: /total|^all$/i, Category: /^cat/i, Line: /line|sku/i };
  function levelKey(win, want) { var re = LVL_RE[want]; return evalLevels(win).filter(function (k) { return re.test(k); })[0]; }
  function wapeOf(win, level, model) { var lk = levelKey(win, level); var m = lk && get('evaluation.' + win + '.' + lk + '.' + model, null); return m ? num(m.WAPE) : NaN; }
  function scenario(re) { var d = get('inventory.defaults', {}); var k = findKey(d, re); return k === undefined ? NaN : num(d[k]); }
  var RHO = (function () { var r = num(get('inventory.risk_pooling.rho', NaN)); if (!isFinite(r)) r = num(get('tests.mean_pairwise_rho', NaN)); if (!isFinite(r)) r = num(get('tests.mean_pairwise_rho.stat', NaN)); if (!isFinite(r)) r = num(get('tests.mean_pairwise_rho.rho', NaN)); return r; })();
  function testP(name) { var t = get('tests.' + name, null); if (!t) return NaN; return num(t.p !== undefined ? t.p : t.pvalue !== undefined ? t.pvalue : t.p_value); }
  function testVerdict(name) { var t = get('tests.' + name, null); return t && (t.verdict || t.interpretation || t.text) || ''; }

  // ---------- state ----------
  var S = {
    seg: { c: 'All', l: 'All' }, model: CHOSEN, horizon: 12, from: 0, to: null,
    discount: 0, win: 'holdout', level: 'Line', labModel: CHOSEN, sort: { key: 'units', dir: -1 },
    inv: (function () {
      function pc(re, fb) { var v = scenario(re); return isFinite(v) ? +(v <= 1 && !/lead/.test(String(re)) ? v * 100 : v).toFixed(4) : fb; }
      return { leadTime: isFinite(scenario(/^lead_time(_months)?$/)) ? scenario(/^lead_time(_months)?$/) : 1, leadTimeSd: isFinite(scenario(/lead_time_sd/)) ? scenario(/lead_time_sd/) : 0,
        csl: pc(/csl|service/, 95), orderCost: isFinite(scenario(/order_cost/)) ? scenario(/order_cost/) : 50, holdingPct: pc(/holding/, 25), unitCostPct: pc(/unit_cost/, 50), salvagePct: pc(/salvage/, 20),
        seasonMonths: isFinite(num(get('inventory.newsvendor.season_months', NaN))) ? num(get('inventory.newsvendor.season_months', NaN)) : 3 };
    })()
  };
  function segKey() { return S.seg.c === 'All' ? TOTAL_KEY : S.seg.l === 'All' ? catKey(S.seg.c) : S.seg.c + '|' + S.seg.l; }

  // ---------- shared controls ----------
  function selectField(id, label, opts, cur) {
    return '<label class="field" for="' + id + '"><span>' + esc(label) + '</span><select id="' + id + '">' + opts.map(function (o) { var v = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') + '</select></label>';
  }
  function lineOpts() { var c = S.seg.c; return [['All', c === 'All' ? 'All lines' : 'All ' + c + ' lines']].concat(c === 'All' ? [] : linesOf(c).map(function (l) { return [l, segLabel(c + '|' + l)]; })); }
  function segFilters() {
    return selectField('f-cat', 'Category', [['All', 'All categories']].concat(cats()), S.seg.c) + selectField('f-line', 'Line (24-month series)', lineOpts(), S.seg.l);
  }
  function bindSeg(update) {
    var fc = document.getElementById('f-cat'), fl = document.getElementById('f-line');
    if (fc) fc.addEventListener('change', function () { S.seg.c = fc.value; S.seg.l = 'All'; if (fl) { fl.innerHTML = lineOpts().map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join(''); fl.disabled = S.seg.c === 'All'; } update(); });
    if (fl) { fl.disabled = S.seg.c === 'All'; fl.addEventListener('change', function () { S.seg.l = fl.value; update(); }); }
  }
  function on(id, ev, fn) { var el = document.getElementById(id); if (el) el.addEventListener(ev, fn); }
  function head(title, desc, extra) { return '<div class="view-head"><div><h1 id="view-title" tabindex="-1">' + esc(title) + '</h1><p>' + desc + '</p></div>' + (extra || '') + '</div>'; }

  // ================= 1. Executive overview =================
  function viewOverview() {
    var t = get('eda.totals', {}), tot = SEG[TOTAL_KEY], fc = tot && CHOSEN && tot.forecast && tot.forecast[CHOSEN];
    var band = fc && fc.mean && fc.lo95 && fc.hi95 ? C.totalBand(fc.mean, fc.lo95, fc.hi95) : null;
    var cats = rows(get('eda.by_category', null));
    var wape = wapeOf('holdout', 'Line', CHOSEN);
    var kpi = function (label, value, unit, note) { return '<div class="kpi"><p class="k-label">' + esc(label) + '</p><div class="k-value">' + value + (unit ? '<span class="k-unit">' + esc(unit) + '</span>' : '') + '</div>' + (note ? '<p class="k-note">' + note + '</p>' : '') + '</div>'; };
    var shareTile = cats.length ? '<div class="kpi"><p class="k-label">Category share of units</p>' + cats.map(function (r) {
      var sh = num(pick(r, ['share', 'units_share'])); return '<div class="share-row"><span>' + esc(labelOf(r)) + '</span><span class="share-bar" aria-hidden="true"><i style="width:' + (isFinite(sh) ? sh * 100 : 0) + '%"></i></span><span>' + F.frac(sh) + '</span></div>';
    }).join('') + '</div>' : kpi('Category share of units', 'n/a', '', 'eda.by_category missing');
    var html = head('Executive overview', 'Status, trend and detail for ' + dims(0).length + ' categories and ' + F.int(SKU_KEYS.length) + ' 24-month line series (' + esc(F.month(get('meta.date_min', ''))) + ' – ' + esc(F.month(get('meta.date_max', ''))) + ').') +
      finding() +
      '<section class="kpis" aria-label="Headline KPIs">' +
      kpi('Total units sold', F.int(t.total_units), 'units', esc(F.month(get('meta.date_min', ''))) + ' – ' + esc(F.month(get('meta.date_max', '')))) +
      kpi('Average monthly units', F.int(t.avg_monthly_units), 'units/mo', 'All lines combined') +
      kpi('Revenue', F.usd(t.revenue_usd), 'USD', 'Units × price × (1 − discount)') +
      shareTile +
      kpi('Chosen model', esc(CHOSEN ? modelName(CHOSEN) : 'n/a'), '', 'Hold-out WAPE ' + F.pct(wape, 1) + ' · accuracy ' + F.pct(100 - wape, 1) + ' (line level)') +
      kpi('Next 12 months forecast', band ? F.int(band.total) : 'n/a', 'units', band ? '95% band ' + F.int(band.lo) + ' – ' + F.int(band.hi) + ' units (independent monthly errors)' : 'Total forecast missing') +
      '</section><div class="grid">' +
      '<section class="card c-8"><h2>Demand trend and 12-month forecast</h2><p class="sub">All lines, units per month; shaded band = 95% prediction interval of the chosen model.</p><div id="ov-trend" class="chart" role="img" aria-label="Line chart of monthly units with forecast"></div><p class="caption" id="ov-trend-cap"></p></section>' +
      '<section class="card c-4"><h2>Alerts</h2><p class="sub">Every RED item carries an owner, action and date.</p>' + alerts() + '</section>' +
      '<section class="card c-5"><h2>Category contribution</h2><p class="sub">Total units sold by category.</p><div id="ov-cat" class="chart short" role="img" aria-label="Bar chart of units by category"></div><p class="caption" id="ov-cat-cap"></p></section>' +
      '<section class="card c-7"><h2>Model performance</h2><p class="sub">Hold-out WAPE pooled over all lines (Σ|A − F| ÷ ΣA). Lower is better; the bar marker is the naive benchmark.</p>' + leaderboard('holdout', 'Line', 6, false) + '<p class="caption"><a href="#/models">Open Model Lab</a> for every model, level and metric.</p></section>' +
      '</div>';
    return { html: html, mount: function () {
      if (tot && tot.history) {
        trendChart('ov-trend', tot, CHOSEN, 12, 0, tot.history.dates.length - 1);
        var u = tot.history.units; document.getElementById('ov-trend-cap').textContent = 'History ranges ' + F.int(Math.min.apply(null, u)) + '–' + F.int(Math.max.apply(null, u)) + ' units/month' + (fc ? '; forecast averages ' + F.int(C.mean(fc.mean)) + ' units/month.' : '.');
      } else document.getElementById('ov-trend').outerHTML = na('Total series', 'segments["' + TOTAL_KEY + '"]');
      if (cats.length) {
        plot('ov-cat', [{ type: 'bar', x: cats.map(labelOf), y: cats.map(function (r) { return num(r.units); }), marker: { color: cats.map(function (r) { return CAT_COL[labelOf(r)] || COL.teal; }) }, hovertemplate: '%{x}: %{y:,.0f} units<extra></extra>' }],
          { yaxis: { title: 'Units sold', rangemode: 'tozero' }, bargap: 0.45 });
        var mx = cats.slice().sort(function (a, b) { return num(b.units) - num(a.units); });
        document.getElementById('ov-cat-cap').textContent = 'Largest: ' + labelOf(mx[0]) + ' (' + F.int(mx[0].units) + ' units); smallest: ' + labelOf(mx[mx.length - 1]) + ' (' + F.int(mx[mx.length - 1].units) + ' units).';
      } else document.getElementById('ov-cat').outerHTML = na('Category totals', 'eda.by_category');
    } };
  }
  function finding() {
    var adf = testP('adf'), lbk = findKey(get('tests', {}), /ljung/), m = testP('anova_month'), cat = testP('anova_category');
    var sel = get('evaluation.selection', null);
    if (!get('tests', null)) return '<section class="finding">' + na('Forecastability finding', 'tests') + '</section>';
    var trendKey = findKey(get('tests', {}), /trend/), trendP = trendKey ? testP(trendKey) : NaN;
    var stationary = isFinite(adf) && adf < 0.05, noSeason = isFinite(m) && m >= 0.05;
    var headline = stationary && noSeason ? 'Demand is consistent with stationary noise around a stable level' : 'Evidence on forecastability is mixed — read the tests below';
    var li = function (label, p, key) { var v = testVerdict(key); return isFinite(p) ? '<li><strong>' + esc(label) + '</strong>: ' + F.p(p) + (v ? ' — ' + esc(v) : '') + '</li>' : ''; };
    var lbItem = '';
    if (lbk) { var lb = get('tests.' + lbk, {}); lbItem = '<li><strong>Ljung-Box autocorrelation</strong>: ' + esc(lb.verdict || F.auto(lb)) + '</li>'; }
    return '<section class="finding" aria-labelledby="finding-h"><div class="icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><path d="M3 12h3l2-6 4 12 3-9 2 3h4"/></svg></div><div>' +
      '<h2 id="finding-h">Forecastability finding: ' + esc(headline) + '</h2>' +
      '<p class="note">Statistical tests on the total series; these describe association patterns in 24 months of data and do not prove the generating process.</p><ul>' +
      li('Stationarity (ADF)', adf, 'adf') + li('Trend (OLS slope)', trendP, trendKey || 'trend') + li('Seasonality (ANOVA by calendar month)', m, 'anova_month') + li('Category effect (ANOVA)', cat, 'anova_category') + lbItem +
      (sel ? '<li><strong>Model selection</strong>: ' + esc(modelName(sel.chosen_model)) + ' chosen; beats naive: ' + esc(F.auto(sel.beats_naive)) + (sel.stable_rolling !== undefined ? '; stable on rolling origin: ' + esc(F.auto(sel.stable_rolling)) : '') + '</li>' : '') +
      '</ul></div></section>';
  }
  function alerts() {
    var a = rows(get('insights.alerts', null));
    if (!a.length) return na('Alerts', 'insights.alerts');
    var icon = { RED: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1 11 10H1z" fill="currentColor"/></svg>', AMBER: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5" fill="currentColor"/></svg>', GREEN: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.5 5 9l5-6" stroke="currentColor" stroke-width="2" fill="none"/></svg>' };
    return '<ul class="alerts">' + a.map(function (x) {
      var lv = String(x.level || '').toUpperCase();
      return '<li class="alert"><span class="status ' + lv.toLowerCase() + '">' + (icon[lv] || '') + esc(lv || 'INFO') + '</span><div><p>' + esc(x.text) + '</p><p class="meta-line">Owner: ' + esc(x.owner || 'unassigned') + ' · Action: ' + esc(x.action || '—') + ' · By ' + esc(x.date || '—') + '</p></div></li>';
    }).join('') + '</ul>';
  }

  // Shared trend/forecast chart: history (range), hold-out backtest with coral error segments, future mean + 80/95 bands.
  function trendChart(id, seg, model, h, from, to) {
    var hist = seg.history, dates = hist.dates.slice(from, to + 1), units = hist.units.slice(from, to + 1), tr = [];
    var bt = seg.backtest && seg.backtest[model];
    var fc = seg.forecast && seg.forecast[model] ? C.sliceHorizon(seg.forecast[model], h) : null;
    if (fc && fc.lo95 && fc.hi95) {
      tr.push({ x: fc.dates, y: fc.hi95, mode: 'lines', line: { width: 0 }, hoverinfo: 'skip', showlegend: false });
      tr.push({ x: fc.dates, y: fc.lo95, mode: 'lines', line: { width: 0 }, fill: 'tonexty', fillcolor: 'rgba(124,198,176,0.25)', name: '95% interval', hovertemplate: '%{x|%b %Y} 95% low: %{y:,.0f} units<extra></extra>' });
    }
    if (fc && fc.lo80 && fc.hi80) {
      tr.push({ x: fc.dates, y: fc.hi80, mode: 'lines', line: { width: 0 }, hoverinfo: 'skip', showlegend: false });
      tr.push({ x: fc.dates, y: fc.lo80, mode: 'lines', line: { width: 0 }, fill: 'tonexty', fillcolor: 'rgba(124,198,176,0.45)', name: '80% interval', hovertemplate: '%{x|%b %Y} 80% low: %{y:,.0f} units<extra></extra>' });
    }
    tr.push({ x: dates, y: units, mode: 'lines+markers', name: 'Actual', line: { color: COL.teal, width: 2 }, marker: { size: 6, color: COL.teal }, hovertemplate: '%{x|%b %Y}: %{y:,.0f} units actual<extra></extra>' });
    if (bt && bt.length) {
      var i0 = testIndex(hist, bt.length), bx = [], by = [], ex = [], ey = [];
      bt.forEach(function (v, j) { var i = i0 + j; if (i >= from && i <= to) { bx.push(hist.dates[i]); by.push(v); ex.push(hist.dates[i], hist.dates[i], null); ey.push(hist.units[i], v, null); } });
      if (bx.length) {
        tr.push({ x: ex, y: ey, mode: 'lines', name: 'Error (A − F)', line: { color: COL.coral, width: 2 }, hoverinfo: 'skip' });
        tr.push({ x: bx, y: by, mode: 'lines+markers', name: 'Hold-out forecast', line: { color: COL.navy, width: 2, dash: 'dot' }, marker: { size: 7, symbol: 'diamond', color: COL.navy }, hovertemplate: '%{x|%b %Y}: %{y:,.0f} units forecast (hold-out)<extra></extra>' });
      }
    }
    if (fc && fc.mean) tr.push({ x: fc.dates, y: fc.mean, mode: 'lines+markers', name: 'Forecast', line: { color: COL.deep, width: 2, dash: 'dash' }, marker: { size: 6, color: COL.deep }, hovertemplate: '%{x|%b %Y}: %{y:,.0f} units forecast<extra></extra>' });
    plot(id, tr, { showlegend: true, hovermode: 'x unified', yaxis: { title: 'Units per month' }, xaxis: { type: 'date', tickformat: '%b %Y' }, margin: { l: 60, r: 16, t: 36, b: 40 } });
  }

  // ================= 2. Demand forecasting =================
  function viewForecast() {
    var seg = SEG[segKey()], dates = seg && seg.history ? seg.history.dates : [];
    if (S.to === null || S.to >= dates.length) S.to = dates.length - 1;
    var ms = segModels(seg); if (ms.indexOf(S.model) < 0) S.model = ms.indexOf(CHOSEN) >= 0 ? CHOSEN : ms[0];
    var html = head('Demand forecasting', 'Pick a segment and a model. The chart shows history, the 6-month hold-out backtest (forecast made without seeing those months) and the future forecast with 80% and 95% prediction intervals.') +
      '<div class="controls" role="group" aria-label="Forecast controls">' + segFilters() +
      selectField('f-model', 'Model', ms.map(function (m) { return [m, modelName(m) + (m === CHOSEN ? ' (chosen)' : '')]; }), S.model) +
      '<label class="field" for="f-h"><span>Horizon: <output id="f-h-out">' + S.horizon + '</output> months</span><input type="range" id="f-h" min="1" max="12" step="1" value="' + S.horizon + '"></label>' +
      selectField('f-from', 'History from', dates.map(function (d, i) { return [i, F.month(d)]; }), S.from) +
      selectField('f-to', 'History to', dates.map(function (d, i) { return [i, F.month(d)]; }), S.to) +
      '<button class="btn ghost" id="f-dl" type="button">Download forecast CSV</button></div>' +
      '<div id="f-strip" aria-live="polite"></div><section class="card"><h2 id="f-title"></h2><p class="sub">Units per month. Coral segments show hold-out errors (Actual − Forecast).</p><div id="f-chart" class="chart tall" role="img" aria-label="Forecast chart for selected segment"></div><p class="caption" id="f-cap" aria-live="polite"></p></section>';
    function update() {
      seg = SEG[segKey()];
      var title = document.getElementById('f-title'), strip = document.getElementById('f-strip'), cap = document.getElementById('f-cap');
      if (!seg || !seg.history) { strip.innerHTML = na('Segment ' + segKey(), 'segments["' + segKey() + '"]'); document.getElementById('f-chart').innerHTML = ''; title.textContent = segKey(); cap.textContent = ''; return; }
      var ms2 = segModels(seg); if (ms2.indexOf(S.model) < 0) S.model = ms2.indexOf(CHOSEN) >= 0 ? CHOSEN : ms2[0];
      var from = Math.min(S.from, S.to), to = Math.max(S.from, S.to);
      title.textContent = segLabel(segKey()) + ' — ' + modelName(S.model);
      var m = seg.metrics && seg.metrics[S.model], fc = seg.forecast && seg.forecast[S.model] ? C.sliceHorizon(seg.forecast[S.model], S.horizon) : null;
      var sb = fc && fc.lo95 ? C.totalBand(fc.mean, fc.lo95, fc.hi95) : null;
      var cell = function (l, v, u) { return '<div><div class="s-label">' + esc(l) + '</div><div class="s-value">' + v + (u ? ' <small>' + esc(u) + '</small>' : '') + '</div></div>'; };
      strip.innerHTML = '<div class="strip">' + (m ? cell('Hold-out WAPE', F.pct(m.WAPE, 1)) + cell('Accuracy (100 − WAPE)', F.pct(m.Accuracy, 1)) + cell('MAE', F.dec(m.MAE), 'units') + cell('RMSE', F.dec(m.RMSE), 'units') + cell('Bias (A − F)', F.dec(m.Bias), 'units') + cell('MASE', F.dec(m.MASE, 2)) : cell('Hold-out metrics', 'n/a') + cell('', '') + cell('', '') + cell('', '') + cell('', '')) +
        cell('Next ' + S.horizon + ' mo total', sb ? F.int(sb.total) : 'n/a', 'units') + '</div>';
      trendChart('f-chart', seg, S.model, S.horizon, from, to);
      cap.textContent = sb ? 'Forecast for the next ' + S.horizon + ' months totals ' + F.int(sb.total) + ' units (95% band ' + F.int(sb.lo) + '–' + F.int(sb.hi) + ', assuming independent monthly errors). History shown ' + F.month(seg.history.dates[from]) + ' – ' + F.month(seg.history.dates[to]) + '.' : 'No forecast for this model and segment.';
    }
    return { html: html, mount: function () {
      bindSeg(function () { var ms3 = segModels(SEG[segKey()]); var sel = document.getElementById('f-model'); sel.innerHTML = ms3.map(function (m) { return '<option value="' + esc(m) + '"' + (m === S.model ? ' selected' : '') + '>' + esc(modelName(m) + (m === CHOSEN ? ' (chosen)' : '')) + '</option>'; }).join(''); update(); });
      on('f-model', 'change', function (e) { S.model = e.target.value; update(); });
      on('f-h', 'input', function (e) { S.horizon = +e.target.value; document.getElementById('f-h-out').textContent = S.horizon; update(); });
      on('f-from', 'change', function (e) { S.from = +e.target.value; update(); });
      on('f-to', 'change', function (e) { S.to = +e.target.value; update(); });
      on('f-dl', 'click', function () {
        var sg = SEG[segKey()]; if (!sg) return; var out = [], hst = sg.history, from = Math.min(S.from, S.to), to = Math.max(S.from, S.to);
        var bt = sg.backtest && sg.backtest[S.model], i0 = bt ? testIndex(hst, bt.length) : -1;
        for (var i = from; i <= to; i++) { var b = bt && i >= i0 && i < i0 + bt.length ? bt[i - i0] : ''; out.push({ segment: segKey(), model: S.model, date: hst.dates[i], type: b === '' ? 'history' : 'holdout', actual_units: hst.units[i], forecast_units: b, error_A_minus_F: b === '' ? '' : hst.units[i] - b }); }
        var fc = sg.forecast && sg.forecast[S.model] ? C.sliceHorizon(sg.forecast[S.model], S.horizon) : null;
        if (fc) fc.dates.forEach(function (d, j) { out.push({ segment: segKey(), model: S.model, date: d, type: 'forecast', forecast_units: fc.mean[j], lo80: fc.lo80 && fc.lo80[j], hi80: fc.hi80 && fc.hi80[j], lo95: fc.lo95 && fc.lo95[j], hi95: fc.hi95 && fc.hi95[j] }); });
        download('threadline_forecast_' + segKey().split('|').join('_') + '_' + S.model + '_h' + S.horizon + '.csv', C.toCSV(out, ['segment', 'model', 'date', 'type', 'actual_units', 'forecast_units', 'error_A_minus_F', 'lo80', 'hi80', 'lo95', 'hi95']));
      });
      update();
    } };
  }

  // ================= 3. Product intelligence =================
  function segTotal(k) { var s = SEG[k]; return s && s.history ? C.sum(s.history.units) : NaN; }
  function heat(id, rowsL, colsL, keyFn, unit) {
    var z = rowsL.map(function (r) { return colsL.map(function (c, j) { return keyFn(r, c, j); }); });
    if (z.every(function (r) { return r.every(function (v) { return !isFinite(v); }); })) { document.getElementById(id).outerHTML = na('Heatmap', 'segments'); return null; }
    plot(id, [{ type: 'heatmap', z: z, x: colsL, y: rowsL, colorscale: [[0, '#F1F8F5'], [1, COL.teal]], xgap: 2, ygap: 2, colorbar: { title: { text: unit, side: 'right' }, thickness: 10, outlinewidth: 0 },
      text: z.map(function (r) { return r.map(function (v) { return F.int(v); }); }), texttemplate: '%{text}', hovertemplate: '%{y} × %{x}: %{z:,.0f} ' + unit + '<extra></extra>' }],
      { margin: { l: 72, r: 8, t: 8, b: 40 }, yaxis: { autorange: 'reversed', gridcolor: 'rgba(0,0,0,0)' }, xaxis: { gridcolor: 'rgba(0,0,0,0)' } });
    var flat = [].concat.apply([], z).filter(isFinite), mn = Math.min.apply(null, flat), mx = Math.max.apply(null, flat);
    return 'Cells range ' + F.int(mn) + '–' + F.int(mx) + ' units; the spread is ' + F.frac((mx - mn) / C.mean(flat)) + ' of the cell mean; the shading is stretched from lowest to highest cell, so it exaggerates these small differences.';
  }
  function abcRows() { return rows(get('inventory.abc_xyz', null)); }
  function abcOf(r, kind) { var k = findKey(r, kind === 'abc' ? /^abc/i : /^xyz/i); return k ? String(r[k]).slice(0, 1) : ''; }
  function skuOf(r) { var k = pick(r, ['key', 'segment', 'line', 'sku', 'series']); if (k && SEG[k]) return k; var c = pick(r, ['Category', 'category']); return c && k && SEG[c + '|' + k] ? c + '|' + k : k; }
  function viewProduct() {
    var html = head('Product intelligence', 'Where demand sits across categories, lines and months, how variable each line is, and which lines to prioritise.') + '<div class="grid">' +
      ['category', 'size', 'color'].map(function (d) { return '<section class="card c-4"><h2>By ' + d + (d === 'category' ? '' : ' <span class="badge">CALENDAR-MONTH ALIAS</span>') + '</h2><p class="sub">' + (d === 'category' ? 'Total units sold, with share of all units.' : esc(get('eda.attribute_note', 'In this data each ' + d + ' is tied to fixed calendar months, so this is a month grouping, not a product preference.'))) + '</p><div id="p-' + d + '" class="chart short" role="img" aria-label="Units by ' + d + '"></div><p class="caption" id="p-' + d + '-cap"></p></section>'; }).join('') +
      '<section class="card c-6"><h2>Category × Line</h2><p class="sub">Total units sold per 24-month line series. Size × colour heatmaps are not shown: size and colour only select calendar months in this data.</p><div id="p-hs" class="chart short" role="img" aria-label="Heatmap of units by category and line"></div><p class="caption" id="p-hs-cap"></p></section>' +
      '<section class="card c-6"><h2>Category × Month</h2><p class="sub">Units sold per category per month.</p><div id="p-hc" class="chart short" role="img" aria-label="Heatmap of units by category and month"></div><p class="caption" id="p-hc-cap"></p></section>' +
      '<section class="card c-7"><h2>Line demand variability</h2><p class="sub">Coefficient of variation (sd ÷ mean of monthly units) for each of the line series, sorted.</p><div id="p-cv" class="chart" role="img" aria-label="Dot plot of line coefficient of variation"></div><p class="caption" id="p-cv-cap"></p></section>' +
      '<section class="card c-5"><h2>ABC-XYZ matrix</h2><p class="sub">Count of lines: ABC by revenue, XYZ by demand CV.</p><div id="p-abc" class="chart" role="img" aria-label="ABC by XYZ count matrix"></div><p class="caption" id="p-abc-cap"></p></section>' +
      '<section class="card c-12"><h2>Line prioritisation</h2><p class="sub">Select a column heading to sort. Forecast = next 12 months from the chosen model.</p><div id="p-table"></div></section></div>';
    return { html: html, mount: function () {
      ['category', 'size', 'color'].forEach(function (d) {
        var rs = rows(get('eda.by_' + d, null)); if (!rs.length) { document.getElementById('p-' + d).outerHTML = na('By ' + d, 'eda.by_' + d); return; }
        rs.sort(function (a, b) { return num(a.units) - num(b.units); });
        plot('p-' + d, [{ type: 'bar', orientation: 'h', y: rs.map(labelOf), x: rs.map(function (r) { return num(r.units); }), marker: { color: rs.map(function (r) { return d === 'category' ? (CAT_COL[labelOf(r)] || COL.teal) : COL.teal; }) },
          text: rs.map(function (r) { return F.frac(r.share); }), textposition: 'inside', insidetextanchor: 'end', textfont: { color: '#fff' }, hovertemplate: '%{y}: %{x:,.0f} units (%{text})<extra></extra>' }],
          { xaxis: { title: 'Units sold', rangemode: 'tozero' }, margin: { l: 70, r: 12, t: 8, b: 40 }, bargap: 0.4 });
        var hi = rs[rs.length - 1], lo = rs[0];
        document.getElementById('p-' + d + '-cap').textContent = labelOf(hi) + ' leads with ' + F.frac(hi.share) + '; ' + labelOf(lo) + ' trails with ' + F.frac(lo.share) + '.';
      });
      var cats = dims(0), lineIds = cats.length ? linesOf(cats[0]) : [], tk = SEG[TOTAL_KEY], months = tk && tk.history ? tk.history.dates : [];
      var c1 = heat('p-hs', cats, lineIds, function (r, c) { return segTotal(r + '|' + c); }, 'units'); if (c1) document.getElementById('p-hs-cap').textContent = c1;
      var c2 = heat('p-hc', cats, months.map(F.month), function (r, c, j) { var sg = SEG[catKey(r)]; return sg && sg.history ? num(sg.history.units[j]) : NaN; }, 'units'); if (c2) document.getElementById('p-hc-cap').textContent = c2;
      // CV strip
      var cv = SKU_KEYS.map(function (k) { return { k: k, cv: num(SEG[k].cv) }; }).filter(function (r) { return isFinite(r.cv); }).sort(function (a, b) { return a.cv - b.cv; });
      if (cv.length) {
        plot('p-cv', cats.map(function (c) { var rr = cv.filter(function (r) { return parts(r.k)[0] === c; }); return { type: 'scatter', mode: 'markers', name: c, x: rr.map(function (r) { return segLabel(r.k); }), y: rr.map(function (r) { return r.cv; }), marker: { size: 9, color: CAT_COL[c] || COL.teal, line: { color: '#fff', width: 2 } }, hovertemplate: '%{x}: CV %{y:.3f}<extra></extra>' }; }),
          { showlegend: true, xaxis: { categoryorder: 'array', categoryarray: cv.map(function (r) { return segLabel(r.k); }), showticklabels: false, title: 'line series (sorted by CV)' }, yaxis: { title: 'CV (sd ÷ mean)' }, margin: { l: 60, r: 12, t: 36, b: 40 } });
        document.getElementById('p-cv-cap').textContent = 'CV ranges ' + cv[0].cv.toFixed(3) + ' (' + segLabel(cv[0].k) + ') to ' + cv[cv.length - 1].cv.toFixed(3) + ' (' + segLabel(cv[cv.length - 1].k) + ').';
      } else document.getElementById('p-cv').outerHTML = na('line CV', 'segments[*].cv');
      // ABC-XYZ
      var ar = abcRows();
      if (ar.length && abcOf(ar[0], 'abc')) {
        var A = ['A', 'B', 'C'], X = ['X', 'Y', 'Z'], z = A.map(function (a) { return X.map(function (x) { return ar.filter(function (r) { return abcOf(r, 'abc') === a && abcOf(r, 'xyz') === x; }).length; }); });
        plot('p-abc', [{ type: 'heatmap', z: z, x: X, y: A, colorscale: [[0, '#F7F4EF'], [1, COL.teal]], xgap: 2, ygap: 2, showscale: false, text: z.map(function (r) { return r.map(String); }), texttemplate: '%{text} lines', hovertemplate: '%{y}%{x}: %{z} lines<extra></extra>' }],
          { yaxis: { autorange: 'reversed', title: 'ABC (revenue)', gridcolor: 'rgba(0,0,0,0)' }, xaxis: { title: 'XYZ (variability)', side: 'top', gridcolor: 'rgba(0,0,0,0)' }, margin: { l: 70, r: 8, t: 40, b: 12 } });
        var cellMax = 0, cellName = ''; A.forEach(function (a, i) { X.forEach(function (x, j) { if (z[i][j] > cellMax) { cellMax = z[i][j]; cellName = a + x; } }); });
        document.getElementById('p-abc-cap').textContent = 'Largest cell: ' + cellName + ' with ' + cellMax + ' of ' + ar.length + ' lines.';
      } else document.getElementById('p-abc').outerHTML = na('ABC-XYZ classes', 'inventory.abc_xyz');
      prioTable();
    } };
  }
  function prioTable() {
    var abc = {}; abcRows().forEach(function (r) { abc[skuOf(r)] = r; });
    var data = SKU_KEYS.map(function (k) {
      var s = SEG[k], a = abc[k] || {}, fc = s.forecast && CHOSEN && s.forecast[CHOSEN];
      var rev = num(pick(a, ['revenue', 'revenue_usd']));
      return { sku: segLabel(k), units: C.sum(s.history && s.history.units), revenue: rev, price: num(s.mean_price), cv: num(s.cv), abc: abcOf(a, 'abc') + abcOf(a, 'xyz'), fc12: fc ? C.sum(fc.mean) : NaN, wape: s.metrics && CHOSEN && s.metrics[CHOSEN] ? num(s.metrics[CHOSEN].WAPE) : NaN };
    });
    var cols = [['sku', 'Line', null], ['units', 'Units sold', F.int], ['revenue', 'Revenue (USD)', F.usd], ['price', 'Mean price (USD)', function (v) { return F.usd(v, 2); }], ['cv', 'CV', function (v) { return F.dec(v, 3); }], ['abc', 'ABC-XYZ', null], ['fc12', 'Forecast 12 mo (units)', F.int], ['wape', 'Hold-out WAPE', function (v) { return F.pct(v, 1); }]];
    var key = S.sort.key, dir = S.sort.dir;
    data.sort(function (a, b) { var x = a[key], y = b[key]; return (typeof x === 'string' ? x.localeCompare(y) : (isFinite(x) ? x : -Infinity) - (isFinite(y) ? y : -Infinity)) * dir; });
    var el = document.getElementById('p-table'); if (!el) return;
    if (!data.length) { el.innerHTML = na('line table', 'segments'); return; }
    el.innerHTML = '<div class="table-wrap"><table><caption class="sr-only">Line prioritisation, sorted by ' + esc(key) + '</caption><thead><tr>' + cols.map(function (c) {
      return '<th scope="col" class="' + (c[2] && c[0] !== 'abc' ? 'num' : '') + '" aria-sort="' + (c[0] === key ? (dir > 0 ? 'ascending' : 'descending') : 'none') + '"><button type="button" data-sort="' + c[0] + '">' + esc(c[1]) + '</button></th>';
    }).join('') + '</tr></thead><tbody>' + data.map(function (r) { return '<tr>' + cols.map(function (c) { return '<td class="' + (c[2] ? 'num' : '') + '">' + esc(c[2] ? c[2](r[c[0]]) : r[c[0]] || '—') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
    el.querySelectorAll('button[data-sort]').forEach(function (b) { b.addEventListener('click', function () { var k = b.getAttribute('data-sort'); S.sort = { key: k, dir: S.sort.key === k ? -S.sort.dir : (k === 'sku' || k === 'abc' ? 1 : -1) }; prioTable(); var nb = document.querySelector('button[data-sort="' + k + '"]'); if (nb) nb.focus(); }); });
  }

  // ================= 4. Promotion intelligence =================
  function feReg() { var r = get('tests.discount_fe_regression', null) || get('marketing.discount_effect', null); return r; }
  function viewPromo() {
    var fe = feReg();
    var html = head('Promotion intelligence', 'How price and discount relate to units sold. The discount effect is an <strong>association, not a causal effect</strong>: discounts were not randomised.') +
      '<div class="grid">' +
      '<section class="card c-6"><h2>Units by price band</h2><p class="sub">Mean units per line-month within each price band (USD).</p><div id="m-bands" class="chart short" role="img" aria-label="Units by price band"></div><p class="caption" id="m-bands-cap"></p></section>' +
      '<section class="card c-6"><h2>Units by discount level</h2><p class="sub">Mean units per line-month at each discount level.</p><div id="m-disc" class="chart short" role="img" aria-label="Units by discount level"></div><p class="caption" id="m-disc-cap"></p></section>' +
      '<section class="card c-7"><h2>Discount incidence by month</h2><p class="sub">How often discounts were applied each month.</p><div id="m-inc" class="chart short" role="img" aria-label="Discount incidence by month"></div><p class="caption" id="m-inc-cap"></p></section>' +
      '<section class="card c-5"><h2>Discount coefficient <span class="badge">ASSOCIATION, NOT CAUSAL</span></h2><p class="sub">Line fixed-effects regression of units on discount; dot = estimate, whisker = 95% CI.</p><div id="m-coef" class="chart short" role="img" aria-label="Discount coefficient with confidence interval"></div><p class="caption" id="m-coef-cap"></p></section>' +
      '</div><h2 style="margin:24px 0 8px">Discount scenario <span class="badge">SCENARIO</span></h2>' +
      '<div class="controls" role="group" aria-label="Promotion scenario controls">' + segFilters() +
      '<div class="field"><span id="disc-lbl">Discount applied to every line in the segment</span><div class="seg-toggle" role="group" aria-labelledby="disc-lbl">' + [0, 10, 20, 30].map(function (d) { return '<button type="button" data-d="' + d + '" aria-pressed="' + (S.discount === d) + '">' + d + '%</button>'; }).join('') + '</div></div></div>' +
      '<section class="card"><h2 id="m-sc-title"></h2><p class="sub">Units per month: chosen-model forecast vs forecast + β̂ × discount × lines in segment; band from the coefficient\'s 95% CI.</p><div id="m-sc" class="chart" role="img" aria-label="Promotion scenario chart"></div><p class="caption" id="m-sc-cap" aria-live="polite"></p></section>';
    function scen() {
      var seg = SEG[segKey()], t = document.getElementById('m-sc-title'), cap = document.getElementById('m-sc-cap');
      document.querySelectorAll('[data-d]').forEach(function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-d') === S.discount)); });
      t.textContent = segLabel(segKey()) + ' at ' + S.discount + '% discount';
      var fc = seg && seg.forecast && CHOSEN && seg.forecast[CHOSEN];
      if (!fc || !fe) { document.getElementById('m-sc').innerHTML = na('Scenario inputs', !fe ? 'tests.discount_fe_regression' : 'segments["' + segKey() + '"].forecast'); cap.textContent = ''; return; }
      var n = skuCount(segKey()), sc = C.promoScenario(fc.mean, num(fe.coef), num(fe.ci_low), num(fe.ci_high), S.discount, n);
      // At 0% every series is the same flat line; pad the axis to at least ±1% of the level so ticks stay readable.
      var all = sc.lo.concat(sc.hi, fc.mean).filter(isFinite), ylo = Math.min.apply(null, all), yhi = Math.max.apply(null, all),
          mid = (ylo + yhi) / 2, half = Math.max((yhi - ylo) / 2 * 1.1, Math.abs(mid) * 0.01, 1);
      plot('m-sc', [
        { x: fc.dates, y: sc.hi, mode: 'lines', line: { width: 0 }, hoverinfo: 'skip', showlegend: false },
        { x: fc.dates, y: sc.lo, mode: 'lines', line: { width: 0 }, fill: 'tonexty', fillcolor: 'rgba(124,198,176,0.35)', name: 'Scenario 95% CI (coefficient)', hovertemplate: '%{x|%b %Y} CI low: %{y:,.0f} units<extra></extra>' },
        { x: fc.dates, y: fc.mean, mode: 'lines+markers', name: 'Baseline forecast (0%)', line: { color: COL.grey, width: 2, dash: 'dot' }, marker: { size: 6, color: COL.grey }, hovertemplate: '%{x|%b %Y}: %{y:,.0f} units baseline<extra></extra>' },
        { x: fc.dates, y: sc.mean, mode: 'lines+markers', name: 'Scenario', line: { color: COL.teal, width: 2 }, marker: { size: 7, color: COL.teal }, hovertemplate: '%{x|%b %Y}: %{y:,.0f} units with ' + S.discount + '% discount<extra></extra>' }],
        { showlegend: true, hovermode: 'x unified', yaxis: { title: 'Units per month', range: [mid - half, mid + half], tickformat: ',.0f' }, xaxis: { type: 'date', tickformat: '%b %Y' }, margin: { l: 60, r: 16, t: 36, b: 40 } });
      cap.textContent = 'Associated change: ' + (sc.uplift >= 0 ? '+' : '') + F.dec(sc.uplift) + ' units/month (95% CI ' + F.dec(num(fe.ci_low) * S.discount * n) + ' to ' + F.dec(num(fe.ci_high) * S.discount * n) + ') across ' + n + ' line(s); coefficient ' + F.p(fe.p) + '. 12-month total ' + F.int(C.sum(sc.mean)) + ' vs ' + F.int(C.sum(fc.mean)) + ' units baseline.' + (isFinite(num(fe.ci_low)) && num(fe.ci_low) < 0 && num(fe.ci_high) > 0 ? ' The CI includes zero: no reliable association.' : '');
    }
    return { html: html, mount: function () {
      var bands = rows(get('marketing.price_bands', null));
      if (bands.length) {
        var yk = findKey(bands[0], /mean_?(sales|units)|units_mean|avg/i) || findKey(bands[0], /units|sales/i);
        plot('m-bands', [{ type: 'bar', x: bands.map(function (r) { return String(labelOf(r)); }), y: bands.map(function (r) { return num(r[yk]); }), marker: { color: COL.teal }, hovertemplate: '%{x}: %{y:,.1f} units<extra></extra>' }], { xaxis: { title: 'Price band (USD)', type: 'category' }, yaxis: { title: 'Mean units per line-month' }, bargap: 0.4 });
        var ys = bands.map(function (r) { return num(r[yk]); }); document.getElementById('m-bands-cap').textContent = 'Band means range ' + F.dec(Math.min.apply(null, ys)) + '–' + F.dec(Math.max.apply(null, ys)) + ' units.';
      } else document.getElementById('m-bands').outerHTML = na('Price bands', 'marketing.price_bands');
      var dsum = get('eda.discount_summary', null);
      var ds = dsum && Array.isArray(dsum.levels_pct) ? dsum.levels_pct.map(function (l, i) { return { discount: l, mean_units: (dsum.mean_units || [])[i], n: (dsum.n_records || [])[i] }; }) : rows(dsum);
      if (ds.length) {
        var dy = findKey(ds[0], /mean_?(sales|units)|units_mean|avg/i) || findKey(ds[0], /units|sales/i);
        plot('m-disc', [{ type: 'bar', x: ds.map(function (r) { return String(labelOf(r)) + (/%/.test(String(labelOf(r))) ? '' : '%'); }), y: ds.map(function (r) { return num(r[dy]); }), marker: { color: COL.teal }, hovertemplate: '%{x}: %{y:,.1f} units<extra></extra>' }], { xaxis: { title: 'Discount', type: 'category' }, yaxis: { title: 'Mean units per line-month' }, bargap: 0.4 });
        var dvs = ds.map(function (r) { return num(r[dy]); }); document.getElementById('m-disc-cap').textContent = 'Means range ' + F.dec(Math.min.apply(null, dvs)) + '–' + F.dec(Math.max.apply(null, dvs)) + ' units across discount levels.';
      } else document.getElementById('m-disc').outerHTML = na('Discount summary', 'eda.discount_summary');
      var inc = rows(get('marketing.discount_by_month', null));
      if (inc.length) {
        var ik = findKey(inc[0], /share|incidence|pct|rate/i) || findKey(inc[0], /mean/i), isFrac = inc.every(function (r) { return num(r[ik]) <= 1; });
        plot('m-inc', [{ type: 'bar', x: inc.map(function (r) { return pick(r, ['month', 'date', 'key']); }), y: inc.map(function (r) { return num(r[ik]) * (isFrac ? 100 : 1); }), marker: { color: COL.mint }, hovertemplate: '%{x}: %{y:.1f}%<extra></extra>' }], { yaxis: { title: (ik || '').replace(/_/g, ' ') + ' (%)', rangemode: 'tozero' }, bargap: 0.3 });
        var iv = inc.map(function (r) { return num(r[ik]) * (isFrac ? 100 : 1); }); document.getElementById('m-inc-cap').textContent = (ik || '').replace(/_/g, ' ') + ' ranges ' + F.pct(Math.min.apply(null, iv), 1) + ' to ' + F.pct(Math.max.apply(null, iv), 1) + ' across ' + inc.length + ' months.';
      } else document.getElementById('m-inc').outerHTML = na('Discount incidence', 'marketing.discount_by_month');
      if (fe && isFinite(num(fe.coef))) {
        var co = num(fe.coef), lo = num(fe.ci_low), hi = num(fe.ci_high);
        plot('m-coef', [{ type: 'scatter', mode: 'markers', x: [co], y: ['Discount'], error_x: { type: 'data', symmetric: false, array: [hi - co], arrayminus: [co - lo], color: COL.teal, thickness: 2, width: 8 }, marker: { size: 12, color: COL.teal }, hovertemplate: 'β̂ = %{x:.3f} units per discount point<extra></extra>' }],
          { xaxis: { title: 'Units per line-month per 1 pp discount', zeroline: true, zerolinecolor: COL.grey }, yaxis: { showticklabels: false }, margin: { l: 20, r: 16, t: 8, b: 44 } });
        document.getElementById('m-coef-cap').textContent = 'β̂ = ' + F.dec(co, 3) + ' (95% CI ' + F.dec(lo, 3) + ' to ' + F.dec(hi, 3) + ', ' + F.p(fe.p) + '). ' + (fe.verdict || '');
      } else document.getElementById('m-coef').outerHTML = na('Discount regression', 'tests.discount_fe_regression');
      bindSeg(scen);
      document.querySelectorAll('[data-d]').forEach(function (b) { b.addEventListener('click', function () { S.discount = +b.getAttribute('data-d'); scen(); }); });
      scen();
    } };
  }

  // ================= 5. Inventory planner =================
  var INV_FIELDS = [['leadTime', 'Lead time', 'months', '0.25'], ['leadTimeSd', 'Lead-time sd', 'months', '0.05'], ['csl', 'Cycle service level', '%', '0.5'], ['orderCost', 'Ordering cost', 'USD/order', '1'], ['holdingPct', 'Holding cost', '%/yr of unit cost', '1'], ['unitCostPct', 'Unit cost', '% of price', '1'], ['salvagePct', 'Salvage value', '% of unit cost', '1'], ['seasonMonths', 'Newsvendor season', 'months', '1']];
  function policy(key, v) {
    var s = SEG[key], fc = s && s.forecast && CHOSEN && s.forecast[CHOSEN], m = s && s.metrics && CHOSEN && s.metrics[CHOSEN];
    // sigma = rolling 1-step forecast-error RMSE (12 errors, as the engine uses); hold-out RMSE (6 errors) as fallback.
    var sd = m ? num(m.rolling && isFinite(num(m.rolling.RMSE)) ? m.rolling.RMSE : m.RMSE) : NaN;
    if (!fc || !isFinite(sd)) return null;
    var Dm = C.mean(fc.mean), z = C.zFromCSL(v.csl / 100), sLT = C.leadTimeSigma(Dm, sd, +v.leadTime, +v.leadTimeSd);
    var ss = z * sLT, price = num(s.mean_price), cost = price * v.unitCostPct / 100, H = cost * v.holdingPct / 100, Da = 12 * Dm, Q = C.eoq(Da, +v.orderCost, H), cst = C.annualCosts(Da, Q, ss, +v.orderCost, H);
    return { key: key, D: Dm, sigma: sd, sigLabel: m.rolling && isFinite(num(m.rolling.RMSE)) ? 'rolling 1-step RMSE' : 'hold-out RMSE', z: z, sLT: sLT, ss: ss, rop: C.reorderPoint(Dm, +v.leadTime, ss), q: Q, fill: C.fillRate(Q, sLT, z), hold: cst.holding, order: cst.ordering, total: cst.total, price: price, cost: cost };
  }
  function viewInventory() {
    var html = head('Inventory planner', 'Continuous-review (Q, R) policy for a segment, using the chosen model\'s forecast mean as demand and its rolling 1-step forecast-error RMSE as σ (safety stock protects against forecast error). Lead time, costs and service level are not in the data: they are <strong>scenario inputs</strong>.') +
      '<div class="controls" role="group" aria-label="Segment">' + segFilters() + '<p class="note" style="margin:0">Model: ' + esc(CHOSEN ? modelName(CHOSEN) : 'n/a') + ' (pre-registered choice)</p></div>' +
      '<section class="card" style="margin-bottom:16px"><h2>Inputs <span class="badge">SCENARIO INPUT</span></h2><p class="sub">Defaults from the engine\'s scenario settings. Change any value; outputs recompute immediately.</p><form class="inputs" id="inv-form" novalidate onsubmit="return false">' +
      INV_FIELDS.map(function (f) { return '<label class="field" for="i-' + f[0] + '"><span>' + esc(f[1]) + ' (' + esc(f[2]) + ') <span class="badge">SCENARIO INPUT</span></span><input type="number" id="i-' + f[0] + '" name="' + f[0] + '" step="' + f[3] + '" value="' + esc(S.inv[f[0]]) + '" aria-describedby="e-' + f[0] + '"><span class="err" id="e-' + f[0] + '" role="alert"></span></label>'; }).join('') +
      '</form></section><div class="grid"><section class="card c-12" aria-live="polite"><h2 id="inv-title"></h2><div id="inv-out"></div></section>' +
      '<section class="card c-7"><h2>Risk pooling</h2><p class="sub">Safety stock when each of the 48 lines holds its own buffer, at the inputs above.</p><div id="inv-pool"></div></section>' +
      '<section class="card c-5"><h2>Newsvendor one-season buy</h2><p class="sub">Single order for a season, using segment price, unit cost and salvage.</p><div id="inv-nv" aria-live="polite"></div></section>' +
      '<section class="card c-12"><h2>Monte Carlo policy check <span class="badge teal">ENGINE RESULT</span></h2><p class="sub">Simulated by the engine at the default scenario inputs (demand drawn from empirical residuals); does not change with the inputs above.</p><div id="inv-mc"></div></section></div>';
    function readInputs() { var v = {}; INV_FIELDS.forEach(function (f) { var el = document.getElementById('i-' + f[0]); v[f[0]] = el ? el.value.trim() : S.inv[f[0]]; }); return v; }
    function update() {
      var v = readInputs(), errs = C.validateInventory(v);
      if (!(v.seasonMonths !== '' && +v.seasonMonths >= 1 && +v.seasonMonths <= 12 && Number.isInteger(+v.seasonMonths))) errs.seasonMonths = 'Season must be a whole number of months from 1 to 12.';
      INV_FIELDS.forEach(function (f) { var e = document.getElementById('e-' + f[0]), i = document.getElementById('i-' + f[0]); e.textContent = errs[f[0]] || ''; i.setAttribute('aria-invalid', errs[f[0]] ? 'true' : 'false'); });
      var out = document.getElementById('inv-out'), title = document.getElementById('inv-title');
      title.textContent = 'Policy for ' + segLabel(segKey());
      if (Object.keys(errs).length) { out.innerHTML = '<div class="na" role="alert">Fix the highlighted inputs to recalculate. Outputs are not computed from invalid inputs.</div>'; document.getElementById('inv-pool').innerHTML = ''; document.getElementById('inv-nv').innerHTML = ''; return; }
      Object.keys(v).forEach(function (k) { S.inv[k] = +v[k]; }); v = S.inv;
      var p = policy(segKey(), v);
      if (!p) { out.innerHTML = na('Forecast or RMSE for this segment', 'segments["' + segKey() + '"].metrics.' + CHOSEN + '.RMSE'); return; }
      var o = function (l, val2, u, note) { return '<div class="out"><div class="o-label">' + esc(l) + '</div><div class="o-value">' + val2 + (u ? ' <small>' + esc(u) + '</small>' : '') + '</div>' + (note ? '<div class="o-note">' + note + '</div>' : '') + '</div>'; };
      out.innerHTML = '<div class="out-grid">' +
        o('Safety stock', F.int(p.ss), 'units', 'z = ' + F.dec(p.z, 3) + ' × σ<sub>LT</sub> ' + F.dec(p.sLT) + ' units') +
        o('Reorder point', F.int(p.rop), 'units', 'D·L ' + F.int(p.D * v.leadTime) + ' + SS') +
        o('Order quantity (EOQ)', F.int(p.q), 'units/order', '√(2DS/H), D = ' + F.int(12 * p.D) + ' units/yr') +
        o('Expected fill rate', F.frac(p.fill, 2), '', '1 − σ<sub>LT</sub>·G(z) ÷ Q') +
        o('Annual holding cost', F.usd(p.hold), 'USD/yr', 'H × (Q/2 + SS), H = ' + F.usd(p.cost * v.holdingPct / 100, 2) + '/unit/yr') +
        o('Annual ordering cost', F.usd(p.order), 'USD/yr', F.dec(12 * p.D / p.q) + ' orders/yr × ' + F.usd(v.orderCost)) +
        '</div><p class="caption">Demand D = ' + F.dec(p.D) + ' units/month (mean of 12-month forecast); σ = ' + F.dec(p.sigma) + ' units (' + esc(p.sigLabel) + '); price ' + F.usd(p.price, 2) + ', unit cost ' + F.usd(p.cost, 2) + '.</p>';
      pool(v); nv(v);
    }
    function pool(v) {
      var el = document.getElementById('inv-pool');
      var sku = SKU_KEYS.map(function (k) { return policy(k, v); });
      if (sku.some(function (x) { return !x; })) { el.innerHTML = na('line-level RMSE for pooling', 'segments[*].metrics'); return; }
      var skuSS = C.sum(sku.map(function (x) { return x.ss; }));
      var eng = get('inventory.risk_pooling', {});
      // ponytail: pooled (category/total) figures stay in the report only — user decision 2026-12-06.
      el.innerHTML = '<div id="inv-pool-chart" class="chart short" role="img" aria-label="Line-by-line safety stock"></div><p class="caption">Each line holds z × its own lead-time forecast error; the bar is the sum over ' + sku.length + ' lines. It scales with forecast error, not sales volume. Engine at default inputs: ' + F.int(eng.line_sum_ss != null ? eng.line_sum_ss : eng.sku_sum_ss) + ' units.</p>';
      var xs = ['Per line (sum of ' + sku.length + ')'], ys = [skuSS];
      plot('inv-pool-chart', [{ type: 'bar', x: xs, y: ys, marker: { color: [COL.navy] }, text: ys.map(F.int), textposition: 'outside', hovertemplate: '%{x}: %{y:,.0f} units<extra></extra>', cliponaxis: false }], { yaxis: { title: 'Safety stock (units)', rangemode: 'tozero' }, bargap: 0.7, margin: { l: 60, r: 12, t: 20, b: 40 } });
    }
    function nv(v) {
      var el = document.getElementById('inv-nv'), s = SEG[segKey()], fc = s && s.forecast && CHOSEN && s.forecast[CHOSEN], m = s && s.metrics && CHOSEN && s.metrics[CHOSEN];
      var pp = policy(segKey(), v); if (!fc || !pp) { el.innerHTML = na('Forecast for this segment', 'segments["' + segKey() + '"]'); return; }
      var mo = +v.seasonMonths, mu = C.sum(fc.mean.slice(0, mo)), sig = pp.sigma * Math.sqrt(mo), price = num(s.mean_price), cost = price * v.unitCostPct / 100, salv = cost * v.salvagePct / 100, r = C.newsvendor(price, cost, salv, mu, sig);
      el.innerHTML = '<dl class="kv"><dt>Underage cost Cu = p − c</dt><dd>' + F.usd(r.Cu, 2) + '/unit</dd><dt>Overage cost Co = c − salvage</dt><dd>' + F.usd(r.Co, 2) + '/unit</dd><dt>Critical ratio Cu ÷ (Cu + Co)</dt><dd>' + F.dec(r.cr, 3) + '</dd><dt>Season demand μ (' + mo + ' mo)</dt><dd>' + F.int(mu) + ' units</dd><dt>σ = ' + esc(pp.sigLabel) + ' × √' + mo + '</dt><dd>' + F.dec(sig) + ' units</dd><dt>Optimal buy Q* = μ + zσ</dt><dd>' + F.int(r.q) + ' units (z = ' + F.dec(r.z, 3) + ')</dd><dt>Stock-out probability</dt><dd>' + F.frac(r.stockoutProb) + '</dd></dl>';
    }
    return { html: html, mount: function () {
      bindSeg(update); document.getElementById('inv-form').addEventListener('input', update);
      var mc = get('inventory.monte_carlo', null);
      var mcEl = document.getElementById('inv-mc'), pols = mc ? Object.keys(mc).filter(function (k) { return mc[k] && Array.isArray(mc[k].trajectory_p50); }) : [];
      if (!pols.length) mcEl.innerHTML = na('Monte Carlo summary', 'inventory.monte_carlo');
      else {
        var MCC = { QR: COL.coral, base_stock: COL.teal }, pname = function (k) { return k === 'QR' ? '(Q, R) continuous review' : k === 'base_stock' ? 'Monthly base stock' : k; };
        var mrow = function (k) { var r = mc[k]; return '<tr><td>' + esc(pname(k)) + '</td><td class="num">' + F.frac(r.fill_rate_mean, 1) + '</td><td class="num">' + F.frac(r.fill_rate_p5, 1) + '</td><td class="num">' + F.frac(r.csl_realised, 1) + '</td><td class="num">' + F.dec(r.stockout_line_months_per_line_year, 2) + '</td><td class="num">' + F.int(r.avg_on_hand_units_total) + '</td><td class="num">' + F.dec(r.orders_per_line_year, 1) + '</td></tr>'; };
        mcEl.innerHTML = '<div class="table-wrap"><table><caption class="sr-only">Monte Carlo results by policy</caption><thead><tr><th scope="col">Policy</th><th scope="col" class="num">Fill rate, mean</th><th scope="col" class="num">Fill rate, P5</th><th scope="col" class="num">Realised CSL</th><th scope="col" class="num">Stock-out line-months / line / yr</th><th scope="col" class="num">Avg on-hand (units, all lines)</th><th scope="col" class="num">Orders / line / yr</th></tr></thead><tbody>' + pols.map(mrow).join('') + '</tbody></table></div>' +
          '<div id="inv-mc-chart" class="chart short" role="img" aria-label="Simulated end-of-month on-hand stock by policy, median with P5 to P95 band"></div><p class="caption">' + esc(F.int(mc.runs)) + ' runs × ' + esc(F.int(mc.months)) + ' months, seed ' + esc(mc.seed) + '. Demand: ' + esc(mc.demand_model || 'n/a') + '. Lines show median end-of-month on-hand summed over all lines; shading is P5–P95.</p>';
        var tr = [];
        pols.forEach(function (k) { var r = mc[k], x = r.trajectory_p50.map(function (_, i) { return i + 1; }), c = MCC[k] || COL.navy;
          tr.push({ x: x.concat(x.slice().reverse()), y: r.trajectory_p95.concat(r.trajectory_p5.slice().reverse()), fill: 'toself', fillcolor: c, opacity: 0.15, line: { width: 0 }, hoverinfo: 'skip', showlegend: false, type: 'scatter' });
          tr.push({ x: x, y: r.trajectory_p50, name: pname(k), line: { color: c, width: 2.5 }, type: 'scatter', hovertemplate: 'Month %{x}: %{y:,.0f} units<extra>' + esc(pname(k)) + '</extra>' }); });
        plot('inv-mc-chart', tr, { xaxis: { title: 'Simulated month', dtick: 1 }, yaxis: { title: 'On-hand (units, all lines)', rangemode: 'tozero' } });
      }
      update();
    } };
  }

  // ================= 6. Model lab =================
  var METRICS = [['WAPE', '%'], ['Accuracy', '%'], ['MAE', 'units'], ['RMSE', 'units'], ['MAPE', '%'], ['sMAPE', '%'], ['Bias', 'units'], ['MASE', '']];
  function leaderRows(win, level) { var lk = levelKey(win, level), ev = lk ? get('evaluation.' + win + '.' + lk, {}) : {}; return Object.keys(ev).map(function (m) { return Object.assign({ model: m }, ev[m]); }).filter(function (r) { return isFinite(num(r.WAPE)); }).sort(function (a, b) { return num(a.WAPE) - num(b.WAPE); }); }
  function leaderboard(win, level, limit, full) {
    var rs = leaderRows(win, level); if (!rs.length) return na('Leaderboard (' + win + ', ' + level + ')', 'evaluation.' + win);
    var naive = rs.filter(function (r) { return r.model === 'naive'; })[0], mx = Math.max.apply(null, rs.map(function (r) { return num(r.WAPE); }));
    var shown = limit ? rs.slice(0, limit) : rs; if (limit && naive && shown.indexOf(naive) < 0) shown.push(naive);
    var bar = function (r) { return '<div class="bar-cell"><span class="track" aria-hidden="true"><span class="fill" style="display:block;width:' + (num(r.WAPE) / mx * 100) + '%"></span>' + (naive ? '<span class="mark" style="left:' + (num(naive.WAPE) / mx * 100) + '%"></span>' : '') + '</span><span>' + F.pct(r.WAPE, 2) + '</span></div>'; };
    var cols = full ? METRICS : [['WAPE', '%']];
    return '<div class="table-wrap"><table><caption class="sr-only">Model leaderboard, ' + esc(win) + ', ' + esc(level) + ' level, ranked by WAPE</caption><thead><tr><th scope="col" class="num">Rank</th><th scope="col">Model</th>' + (full ? '<th scope="col">Family</th>' : '') +
      cols.map(function (c) { return '<th scope="col" class="' + (c[0] === 'WAPE' ? '' : 'num') + '">' + c[0] + (c[1] ? ' (' + c[1] + ')' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
      shown.map(function (r) { var rank = rs.indexOf(r) + 1; return '<tr' + (full ? ' data-model="' + esc(r.model) + '" tabindex="0"' : '') + ' class="' + (r.model === CHOSEN ? 'hl' : r.model === 'naive' ? 'naive' : '') + '"><td class="num">' + rank + '</td><td>' + esc(modelName(r.model)) + (r.model === CHOSEN ? ' <span class="badge teal">CHOSEN</span>' : '') + (r.model === 'naive' ? ' <span class="badge">BENCHMARK</span>' : '') + '</td>' + (full ? '<td>' + esc(modelFamily(r.model)) + '</td>' : '') +
        cols.map(function (c) { return c[0] === 'WAPE' ? '<td>' + bar(r) + '</td>' : '<td class="num">' + (c[1] === '%' ? F.pct(r[c[0]], 2) : F.dec(r[c[0]], c[0] === 'MASE' ? 3 : 2)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function viewModels() {
    var sel = get('evaluation.selection', {}), notFit = MODELS.filter(function (m) { return m.fitted === false; });
    var lvlBtns = ['Total', 'Category', 'Line'].map(function (l) { return '<button type="button" data-lvl="' + l + '" aria-pressed="' + (S.level === l) + '">' + l + '</button>'; }).join('');
    var html = head('Model lab', 'Every fitted model scored on the same hold-out (Jul–Dec 2020) and on rolling-origin 1-step forecasts. Error = Actual − Forecast; WAPE = Σ|e| ÷ ΣA.') +
      '<div class="controls" role="group" aria-label="Leaderboard controls"><div class="field"><span id="win-lbl">Evaluation</span><div class="seg-toggle" role="group" aria-labelledby="win-lbl"><button type="button" data-win="holdout" aria-pressed="' + (S.win === 'holdout') + '">6-month hold-out</button><button type="button" data-win="rolling" aria-pressed="' + (S.win === 'rolling') + '">Rolling origin</button></div></div>' +
      '<div class="field"><span id="lvl-lbl">Level</span><div class="seg-toggle" role="group" aria-labelledby="lvl-lbl">' + lvlBtns + '</div></div><p class="note" style="margin:0">Select a row to inspect its residuals.</p></div>' +
      '<div class="grid"><section class="card c-12"><h2 id="lb-title">Leaderboard</h2><p class="sub">Ranked by WAPE; the dark marker on each bar is the naive benchmark.</p><div id="lb" aria-live="polite"></div></section>' +
      '<section class="card c-6"><h2>Pre-registered selection rule</h2><p>' + esc(sel.rule || 'Rule text not available (evaluation.selection.rule).') + '</p><dl class="kv"><dt>Chosen model</dt><dd>' + esc(sel.chosen_model ? modelName(sel.chosen_model) : 'n/a') + '</dd><dt>Beats naive</dt><dd>' + esc(F.auto(sel.beats_naive)) + '</dd><dt>Stable on rolling origin</dt><dd>' + esc(F.auto(sel.stable_rolling)) + '</dd>' + (sel.ranking ? '<dt>Hold-out ranking</dt><dd>' + esc(rows(sel.ranking).length && typeof sel.ranking[0] === 'object' ? sel.ranking.map(function (r) { return modelName(r.model || r.id || labelOf(r)); }).join(' → ') : [].concat(sel.ranking).map(modelName).join(' → ')) + '</dd>' : '') + '</dl></section>' +
      '<section class="card c-6"><h2>Models not fitted</h2>' + (notFit.length ? '<ul>' + notFit.map(function (m) { return '<li><strong>' + esc(m.name || m.id) + '</strong>: ' + esc(m.reason_if_not || 'no reason recorded') + '</li>'; }).join('') + '</ul>' : (MODELS.length ? '<p>All listed models were fitted.</p>' : na('Model list', 'models'))) + '</section>' +
      '<section class="card c-12"><h2 id="res-title">Residual diagnostics</h2><p class="sub">Hold-out residuals (Actual − Forecast) across all line series for the selected model.</p><div class="grid"><div class="c-6"><div id="res-hist" class="chart short" role="img" aria-label="Histogram of residuals"></div></div><div class="c-6"><div id="res-month" class="chart short" role="img" aria-label="Residuals by hold-out month"></div></div></div><p class="caption" id="res-cap" aria-live="polite"></p></section>' +
      '<section class="card c-6"><h2>Reconciliation (Total level)</h2><p class="sub">Direct vs bottom-up vs top-down forecasts of the total.</p>' + table(rows(get('evaluation.reconciliation', null)), { what: 'Reconciliation table', key: 'evaluation.reconciliation' }) + '</section>' +
      '<section class="card c-6"><h2>Prediction-interval coverage</h2><p class="sub">Share of hold-out actuals inside the 80% / 95% intervals, at the level selected above. Well-calibrated ≈ 80% / 95%.</p><div id="cov" aria-live="polite"></div></section></div>';
    function lb() {
      document.querySelectorAll('[data-win]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-win') === S.win)); });
      document.querySelectorAll('[data-lvl]').forEach(function (b) { b.disabled = !levelKey(S.win, b.getAttribute('data-lvl')); b.setAttribute('aria-pressed', String(b.getAttribute('data-lvl') === S.level)); });
      document.getElementById('lb-title').textContent = 'Leaderboard — ' + (S.win === 'holdout' ? '6-month hold-out' : 'rolling origin, 1-step') + ', ' + S.level + ' level';
      var el = document.getElementById('lb'); el.innerHTML = leaderboard(S.win, S.level, 0, true);
      var ic = get('evaluation.interval_coverage', {}), ck = findKey(ic, LVL_RE[S.level]), cv = ck ? ic[ck] : null;
      document.getElementById('cov').innerHTML = cv && typeof cv === 'object' ? '<div class="table-wrap"><table><caption class="sr-only">Interval coverage, ' + esc(S.level) + ' level</caption><thead><tr><th scope="col">Model</th><th scope="col" class="num">80% coverage</th><th scope="col" class="num">95% coverage</th><th scope="col" class="num">n</th></tr></thead><tbody>' + Object.keys(cv).map(function (m) { var r = cv[m] || {}; return '<tr class="' + (m === CHOSEN ? 'hl' : '') + '"><td>' + esc(modelName(m)) + (m === CHOSEN ? ' <span class="badge teal">CHOSEN</span>' : '') + '</td><td class="num">' + F.frac(r.coverage80, 0) + '</td><td class="num">' + F.frac(r.coverage95, 0) + '</td><td class="num">' + F.int(r.n) + '</td></tr>'; }).join('') + '</tbody></table></div>' : na('Interval coverage (' + S.level + ')', 'evaluation.interval_coverage');
      el.querySelectorAll('tr[data-model]').forEach(function (tr) { var go = function () { S.labModel = tr.getAttribute('data-model'); resid(); }; tr.addEventListener('click', go); tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }); });
    }
    function resid() {
      var m = S.labModel, res = [], byM = {}, fit = [], ts = [];
      SKU_KEYS.forEach(function (k) { var s = SEG[k], bt = s.backtest && s.backtest[m]; if (!bt) return; var i0 = testIndex(s.history, bt.length), le = []; bt.forEach(function (f, j) { var a = s.history.units[i0 + j], d = s.history.dates[i0 + j], e = a - f; res.push(e); le.push(e); fit.push(f); (byM[d] = byM[d] || []).push(e); });
        var mad = C.mean(le.map(Math.abs)); if (mad > 0) ts.push(C.sum(le) / mad); });
      document.getElementById('res-title').textContent = 'Residual diagnostics — ' + modelName(m);
      if (!res.length) { document.getElementById('res-cap').textContent = 'No line-level backtest stored for ' + modelName(m) + ' (segments[sku].backtest.' + m + ').'; if (P()) { P().purge('res-hist'); P().purge('res-month'); } return; }
      var mu = C.mean(res), sd = Math.sqrt(C.mean(res.map(function (e) { return (e - mu) * (e - mu); })));
      plot('res-hist', [{ type: 'histogram', x: res, marker: { color: COL.teal, line: { color: '#fff', width: 1 } }, nbinsx: 24, hovertemplate: '%{x} units: %{y} residuals<extra></extra>' }], { xaxis: { title: 'Residual A − F (units)' }, yaxis: { title: 'Count of line-months' }, bargap: 0.05 });
      var ds = Object.keys(byM).sort();
      plot('res-month', ds.map(function (d) { return { type: 'box', y: byM[d], name: F.month(d), marker: { color: COL.teal }, line: { color: COL.teal, width: 1.5 }, fillcolor: 'rgba(124,198,176,0.3)', boxpoints: false, hovertemplate: '%{y:.0f} units<extra>' + F.month(d) + '</extra>' }; }), { yaxis: { title: 'Residual A − F (units)', zeroline: true, zerolinecolor: COL.grey }, xaxis: { type: 'category' } });
      document.getElementById('res-cap').textContent = res.length + ' residuals: mean ' + F.dec(mu) + ' units (positive = under-forecast), sd ' + F.dec(sd) + ' units. Tracking signal (Σe ÷ MAD, per line): ' + ts.filter(function (t) { return Math.abs(t) > 4; }).length + ' of ' + ts.length + ' lines beyond ±4. (Not pooled: a signal summed over all line-months grows with their count, so ±4 would not apply.)';
    }
    return { html: html, mount: function () {
      document.querySelectorAll('[data-win]').forEach(function (b) { b.addEventListener('click', function () { S.win = b.getAttribute('data-win'); if (!levelKey(S.win, S.level)) S.level = ['Line', 'Category', 'Total'].filter(function (l) { return levelKey(S.win, l); })[0] || 'Line'; lb(); }); });
      document.querySelectorAll('[data-lvl]').forEach(function (b) { b.addEventListener('click', function () { S.level = b.getAttribute('data-lvl'); lb(); }); });
      if (!levelKey(S.win, S.level)) S.level = ['Line', 'Category', 'Total'].filter(function (l) { return levelKey(S.win, l); })[0] || 'Line';
      lb(); resid();
    } };
  }

  // ================= 7. Reports & exports =================
  function resolves(path) { return path && get(String(path).replace(/\[(\w+)\]/g, '.$1'), undefined) !== undefined; }
  function viewReports() {
    var recs = rows(get('insights.recommendations', null)), meta = get('meta', {});
    var docs = [['../reports/final_capstone_report.pdf', 'Final capstone report', 'PDF'], ['../reports/final_capstone_report.docx', 'Final capstone report', 'Word'], ['../presentation/capstone_presentation.pptx', 'Capstone presentation', 'PowerPoint'], ['../excel/capstone_analysis.xlsx', 'Analysis workbook', 'Excel'], ['../notebooks/demand_forecasting_analysis.ipynb', 'Annotated notebook', 'Jupyter']];
    var icon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/></svg>';
    var html = head('Reports & exports', 'Deliverables generated from the same results file, CSV exports of what this dashboard shows, and where every number comes from.', '<button class="btn no-print" id="r-print" type="button">Print current view to PDF</button>') +
      '<div class="grid"><section class="card c-6"><h2>Documents</h2><p class="sub">Open from the project folder (generated by the pipeline).</p><ul class="links">' + docs.map(function (d) { return '<li><a href="' + d[0] + '">' + icon + esc(d[1]) + '<small>' + esc(d[2]) + '</small></a></li>'; }).join('') + '</ul></section>' +
      '<section class="card c-6"><h2>CSV exports</h2><p class="sub">Built in the browser from the loaded results.</p><div style="display:grid;gap:8px;justify-items:start">' +
      '<button class="btn ghost" type="button" id="x-models">Model comparison (hold-out, line level)</button><button class="btn ghost" type="button" id="x-recs">Recommendations</button><button class="btn ghost" type="button" id="x-inv">Inventory plan (current scenario inputs)</button></div>' +
      '<h3 style="margin-top:20px">Data provenance</h3>' + (Object.keys(meta).length ? '<dl class="kv"><dt>Raw file sha256</dt><dd><code>' + esc(meta.raw_sha256 || 'n/a') + '</code></dd><dt>Generated at</dt><dd>' + esc(meta.generated_at || 'n/a') + '</dd><dt>Rows</dt><dd>' + F.int(meta.n_rows) + '</dd><dt>Series</dt><dd>' + F.int(meta.n_series) + '</dd><dt>Train end / test start</dt><dd>' + esc((meta.train_end || 'n/a') + ' / ' + (meta.test_start || 'n/a')) + '</dd><dt>Random seed</dt><dd>' + esc(F.auto(meta.seed)) + '</dd></dl>' : na('Provenance', 'meta')) + '</section>' +
      '<section class="card c-12"><h2>Recommendations</h2><p class="sub">Each cites the results key that supports it; "scenario" items depend on assumed inputs.</p>' +
      (recs.length ? recs.map(function (r) { var ok = resolves(r.evidence_key); return '<article class="rec"><h3>' + esc(r.title || r.id) + ' <span class="badge' + (r.type === 'finding' ? ' teal' : '') + '">' + esc(String(r.type || 'finding').toUpperCase()) + '</span></h3><p>' + esc(r.finding) + '</p><p><strong>Action:</strong> ' + esc(r.action) + '</p><p class="meta-line">Owner: ' + esc(r.owner || '—') + ' · By ' + esc(r.date || '—') + ' · Evidence: <code>' + esc(r.evidence_key || 'none') + '</code> ' + (r.evidence_key ? (ok ? '(found in results)' : '(not found in results)') : '') + '</p></article>'; }).join('') : na('Recommendations', 'insights.recommendations')) +
      (get('insights.kaizen', null) ? '<h3 style="margin-top:16px">Kaizen note</h3><p>' + esc(F.auto(get('insights.kaizen'))) + '</p>' : '') + '</section></div>';
    return { html: html, mount: function () {
      on('r-print', 'click', function () { window.print(); });
      on('x-models', 'click', function () { var rs = leaderRows('holdout', 'Line').map(function (r, i) { var o = { rank: i + 1, model_id: r.model, model: modelName(r.model), family: modelFamily(r.model) }; METRICS.forEach(function (m) { o[m[0] + (m[1] ? '_' + (m[1] === '%' ? 'pct' : m[1]) : '')] = r[m[0]]; }); o.TS = r.TS; return o; }); download('threadline_model_comparison.csv', C.toCSV(rs)); });
      on('x-recs', 'click', function () { download('threadline_recommendations.csv', C.toCSV(recs.map(function (r) { return { id: r.id, type: r.type, title: r.title, finding: r.finding, action: r.action, owner: r.owner, date: r.date, evidence_key: r.evidence_key }; }))); });
      on('x-inv', 'click', function () {
        var keys = [TOTAL_KEY].concat(cats().map(catKey), SKU_KEYS), v = S.inv;
        var out = keys.map(function (k) { return policy(k, v); }).filter(Boolean).map(function (p) { return { segment: p.key, demand_units_per_month: +p.D.toFixed(2), sigma_rmse_units: +p.sigma.toFixed(2), safety_stock_units: Math.round(p.ss), reorder_point_units: Math.round(p.rop), eoq_units: Math.round(p.q), fill_rate: +p.fill.toFixed(4), holding_cost_usd_yr: +p.hold.toFixed(2), ordering_cost_usd_yr: +p.order.toFixed(2), lead_time_months: v.leadTime, lead_time_sd_months: v.leadTimeSd, csl_pct: v.csl, order_cost_usd: v.orderCost, holding_pct_yr: v.holdingPct, unit_cost_pct_price: v.unitCostPct, inputs: 'scenario' }; });
        download('threadline_inventory_plan.csv', C.toCSV(out));
      });
    } };
  }

  // ---------- router ----------
  var ROUTES = [
    ['overview', 'Executive overview', viewOverview, '<path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z"/>'],
    ['forecast', 'Demand forecasting', viewForecast, '<path d="M3 17l5-5 4 3 8-8"/><path d="M15 7h5v5"/>'],
    ['product', 'Product intelligence', viewProduct, '<path d="M12 4a2 2 0 1 1 2 2c-1 0-2 .8-2 2l8 6H4l8-6"/><path d="M4 14v2h16v-2"/>'],
    ['promo', 'Promotion intelligence', viewPromo, '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>'],
    ['inventory', 'Inventory planner', viewInventory, '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'],
    ['models', 'Model lab', viewModels, '<path d="M9 3h6M10 3v6l-5 10a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/><path d="M7 15h10"/>'],
    ['reports', 'Reports & exports', viewReports, '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>']
  ];
  function buildNav() {
    document.getElementById('nav').innerHTML = ROUTES.map(function (r) { return '<li><a href="#/' + r[0] + '" data-route="' + r[0] + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + r[3] + '</svg>' + esc(r[1]) + '</a></li>'; }).join('');
    var foot = document.getElementById('side-foot'); if (foot) foot.textContent = R && R.meta ? 'Data ' + F.month(R.meta.date_min) + ' – ' + F.month(R.meta.date_max) + ' · ' + F.int(R.meta.n_rows) + ' rows' : '';
    var btn = document.getElementById('menu-btn'), side = document.getElementById('sidebar');
    if (btn) btn.addEventListener('click', function () { var open = side.classList.toggle('open'); btn.setAttribute('aria-expanded', String(open)); });
  }
  function route() {
    var id = (location.hash.replace(/^#\/?/, '') || 'overview').split('?')[0], r = ROUTES.filter(function (x) { return x[0] === id; })[0] || ROUTES[0];
    document.querySelectorAll('[data-route]').forEach(function (a) { if (a.getAttribute('data-route') === r[0]) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    var side = document.getElementById('sidebar'), btn = document.getElementById('menu-btn'); side.classList.remove('open'); if (btn) btn.setAttribute('aria-expanded', 'false');
    var main = document.getElementById('view'); main.setAttribute('aria-busy', 'true');
    document.title = r[1] + ' — THREADLINE';
    try { var v = r[2](); main.innerHTML = v.html; v.mount(); }
    catch (e) { window.__TL_ERRORS.push(r[0] + ': ' + e.message); document.body.setAttribute('data-errors', window.__TL_ERRORS.join(' | ')); main.innerHTML += '<div class="na" role="alert">Part of this view could not be drawn from the loaded results (' + esc(e.message) + ').</div>'; if (window.console) console.error(e); }
    main.setAttribute('aria-busy', 'false');
    var h = document.getElementById('view-title'); if (h && window.__TL_FOCUS) h.focus({ preventScroll: false });
    window.__TL_FOCUS = true; window.scrollTo(0, 0);
  }
  function boot() {
    buildNav();
    if (!R) {
      document.getElementById('view').innerHTML = '<div class="card boot-error"><h1>Results not loaded</h1><p>THREADLINE reads <code>dashboard/data/threadline-data.js</code>, which the analysis pipeline writes. Run <code>run_pipeline.py</code>, then reload this page.</p></div>';
      document.getElementById('view').setAttribute('aria-busy', 'false'); return;
    }
    window.addEventListener('hashchange', route); route();
  }
  window.TLApp = { routes: ROUTES.map(function (r) { return r[0]; }), state: S };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
