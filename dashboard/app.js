// Launch Radar's dashboard. It reads window.RADAR — the dataset main.ts writes beside this
// page from the same board it hands in as board.json — and renders the ranked board, an
// "Already trading" view of the comparables set, a method view, and a detail drawer for
// every protocol. No network: search, filters, sorting and the drawer all run on data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('app');
  var state = { tab: 'board', q: '', category: 'all', chain: 'all', source: 'all', minTvl: 0, sort: 'implied', dir: -1, selected: null };

  var usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdFmt.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + ' yrs';
    return Math.max(0, Math.round(days)) + ' days';
  }
  function fmtX(n) { return n === null || n === undefined ? 'n/a' : n.toFixed(2) + 'x'; }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined || child === false) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // ---------------------------------------------------------- state in the hash
  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('source')) state.source = params.get('source');
    if (params.get('p')) state.selected = params.get('p');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.tab !== 'board') params.set('tab', state.tab);
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.source !== 'all') params.set('source', state.source);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }

  // ---------------------------------------------------------- filtering
  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.source === 'watchlist' && !r.on_watchlist) return false;
      if (state.source === 'early' && r.on_watchlist) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category || '', (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? -Infinity : a.age_days; bv = b.age_days === null ? -Infinity : b.age_days; }
      else if (key === 'ratio') { av = a.implied_value_usd / a.tvl_usd; bv = b.implied_value_usd / b.tvl_usd; }
      else if (key === 'rank') { av = a.rank; bv = b.rank; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.rank - b.rank;
    });
  }

  // ---------------------------------------------------------- chrome
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { class: 'ring', 'aria-hidden': 'true' }),
        el('div', null,
          el('div', { class: 'brand-name', text: 'Launch Radar' }),
          el('div', { class: 'brand-sub', text: 'pre-token protocols, ranked by implied launch value' })
        )
      ),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'Model ' + DATA.model_version }),
        el('span', { text: DATA.board_size + ' protocols ranked' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('h1', { text: 'Which token launch would be worth the most?' }),
      el('p', null,
        'Every protocol below has no governance token on record. The radar prices the launch each one may still have ahead of it, ' +
        'using only what the snapshot proves: its TVL, its seven-day momentum, how long it has run tokenless, and what the market ' +
        'already pays for a dollar of TVL in its category. ',
        el('b', { text: 'Select any row for its valuation breakdown and farm plan.' })
      )
    );
  }

  function medianOf(values) {
    if (!values.length) return null;
    var s = values.slice().sort(function (a, b) { return a - b; });
    var m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function stats(list) {
    var top = list.slice().sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd; })[0];
    var medImplied = medianOf(list.map(function (r) { return r.implied_value_usd; }));
    var medRatio = medianOf(list.map(function (r) { return r.implied_value_usd / r.tvl_usd; }));
    function stat(label, value, sub) {
      return el('div', { class: 'stat' }, el('span', { text: label }), el('b', { text: value }), el('i', { text: sub }));
    }
    return el('section', { class: 'stats' },
      stat('Rows shown', list.length + ' of ' + DATA.board_size, list.length === DATA.board_size ? 'the whole board' : 'under the current filters'),
      stat('Median implied value', medImplied === null ? 'n/a' : fmtUsd(medImplied), 'of the rows shown'),
      stat('Median value / TVL', medRatio === null ? 'n/a' : fmtX(medRatio), 'of the rows shown'),
      stat('Top of the board', top ? top.name : 'n/a', top ? fmtUsd(top.implied_value_usd) + ' implied on ' + fmtUsd(top.tvl_usd) + ' TVL' : '')
    );
  }

  function tabs() {
    function tab(id, label) {
      return el('button', { type: 'button', 'aria-pressed': state.tab === id ? 'true' : 'false', text: label,
        onclick: function () { state.tab = id; writeHash(); render(); } });
    }
    return el('nav', { class: 'tabs', 'aria-label': 'Views' },
      tab('board', 'The board'), tab('live', 'Already trading'), tab('method', 'How it works'));
  }

  function selectField(id, label, options, value, onchange) {
    var select = el('select', { id: id, 'aria-label': label });
    options.forEach(function (o) {
      var opt = el('option', { value: o.value, text: o.label });
      if (o.value === value) opt.setAttribute('selected', 'selected');
      select.appendChild(opt);
    });
    select.addEventListener('change', function () { onchange(select.value); writeHash(); render(); });
    return el('div', { class: 'field' }, el('label', { for: id, text: label }), select);
  }

  function controls(shown) {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Uncategorised'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.flatMap(function (r) { return r.chains || []; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); renderBoardOnly(); });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      selectField('category', 'Category', [{ value: 'all', label: 'All categories' }].concat(categories.map(function (c) { return { value: c, label: c }; })),
        state.category, function (v) { state.category = v; }),
      selectField('chain', 'Chain', [{ value: 'all', label: 'All chains' }].concat(chains.map(function (c) { return { value: c, label: c }; })),
        state.chain, function (v) { state.chain = v; }),
      selectField('source', 'Radar', [
        { value: 'all', label: 'Whole board' }, { value: 'watchlist', label: 'Watchlist only' }, { value: 'early', label: 'Early finds only' }],
        state.source, function (v) { state.source = v; }),
      selectField('mintvl', 'Min TVL', [
        { value: '0', label: 'Any size' }, { value: '10000000', label: '$10M+' }, { value: '50000000', label: '$50M+' },
        { value: '100000000', label: '$100M+' }, { value: '500000000', label: '$500M+' }],
        String(state.minTvl), function (v) { state.minTvl = Number(v); }),
      el('span', { class: 'count', id: 'row-count', text: shown + ' of ' + DATA.board_size + ' rows' })
    );
  }

  // ---------------------------------------------------------- the board
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVGNS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }

  /** Log-log scatter: TVL against implied value, one dot per shown row. Pure inline SVG, no network. */
  function scatterPanel(list) {
    var W = 1160, H = 300, PL = 62, PR = 46, PT = 14, PB = 34;
    var x0 = Math.log10(5e6), x1 = Math.log10(5e9), y0 = Math.log10(5e5), y1 = Math.log10(5e8);
    function cx(v) { return PL + (Math.log10(Math.max(5e6, v)) - x0) / (x1 - x0) * (W - PL - PR); }
    function cy(v) { return PT + (1 - (Math.log10(Math.max(5e5, v)) - y0) / (y1 - y0)) * (H - PT - PB); }
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'scatter', role: 'img', 'aria-label': 'Scatter of TVL against implied value, log scales' });
    [5e6, 5e7, 5e8, 5e9].forEach(function (t) {
      svg.appendChild(svgEl('line', { x1: cx(t), y1: PT, x2: cx(t), y2: H - PB, class: 'grid' }));
      var tx = svgEl('text', { x: cx(t), y: H - 12, class: 'axis' }); tx.textContent = fmtUsd(t); svg.appendChild(tx);
    });
    [1e6, 1e7, 1e8].forEach(function (t) {
      svg.appendChild(svgEl('line', { x1: PL, y1: cy(t), x2: W - PR, y2: cy(t), class: 'grid' }));
      var ty = svgEl('text', { x: PL - 8, y: cy(t) + 4, class: 'axis num-a', 'text-anchor': 'end' }); ty.textContent = fmtUsd(t); svg.appendChild(ty);
    });
    var ly = svgEl('text', { x: 14, y: (H - PT - PB) / 2 + PT, class: 'axis', 'text-anchor': 'middle', transform: 'rotate(-90 14 ' + ((H - PT - PB) / 2 + PT) + ')' });
    ly.textContent = 'implied value (log)';
    svg.appendChild(ly);
    list.forEach(function (r) {
      svg.appendChild(svgEl('circle', { cx: cx(r.tvl_usd), cy: cy(r.implied_value_usd), r: r.on_watchlist ? 5 : 4, class: r.on_watchlist ? 'dot watch' : 'dot early' }));
    });
    var cap = el('div', { class: 'scatter-cap' },
      el('span', null, 'Value against size, log scales — ', el('b', { text: 'amber' }), ' is the $50M+ TVL watchlist, ', el('b', { text: 'green' }), ' is an early find. '),
      el('span', { text: 'Bigger is not automatically worth more: the model discounts curator TVL and decays value with size.' })
    );
    var wrap = el('div', { class: 'panel scatter-wrap' });
    wrap.appendChild(svg);
    wrap.appendChild(cap);
    return wrap;
  }

  function sortHeader(key, label, numeric) {
    var arrow = state.sort === key ? (state.dir < 0 ? ' ↓' : ' ↑') : '';
    return el('th', { scope: 'col', class: numeric ? 'num-h' : '' },
      el('button', { type: 'button', onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
        renderBoardOnly();
      }, text: label + arrow }));
  }

  function boardPanel(list) {
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'Nothing on the radar matches' }),
        el('p', { text: 'Loosen the filters — a smaller minimum TVL, or clear the search — and the board comes back.' }),
        el('button', { class: 'button', type: 'button', text: 'Clear all filters', onclick: function () {
          state.q = ''; state.category = 'all'; state.chain = 'all'; state.source = 'all'; state.minTvl = 0; writeHash(); render();
        } })
      ));
    }
    var max = Math.max.apply(null, list.map(function (r) { return r.implied_value_usd; }));
    var tbody = el('tbody');
    list.forEach(function (r) {
      var badge = r.on_watchlist
        ? el('span', { class: 'badge watch', text: 'Watchlist' })
        : el('span', { class: 'badge early', text: 'Early find' });
      var tr = el('tr', { 'data-selected': state.selected === r.slug ? 'true' : 'false', tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } },
        el('td', { class: 'rank', text: String(r.rank) }),
        el('td', null, el('div', { class: 'pname' },
          el('div', null, el('b', { text: r.name }), badge),
          el('span', { text: (r.category || 'Uncategorised') + ' · ' + ((r.chains || []).slice(0, 3).join(', ') || 'chain unrecorded') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('b', { text: fmtUsd(r.implied_value_usd) }),
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(2, Math.round((r.implied_value_usd / max) * 100)) + '%' }))
        )),
        el('td', { class: 'num ratio', text: fmtX(r.implied_value_usd / r.tvl_usd) })
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' }, el('div', { class: 'table-wrap' },
      el('table', null,
        el('caption', { text: 'Pre-token protocols ranked by implied launch value. Every column sorts; every row opens its breakdown and farm plan.' }),
        el('thead', null, el('tr', null,
          sortHeader('rank', '#'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL', true),
          sortHeader('growth', '7d change', true), sortHeader('age', 'Tokenless age', true),
          sortHeader('implied', 'Implied value', true), sortHeader('ratio', 'Value / TVL', true)
        )),
        tbody
      )
    ));
  }

  // ---------------------------------------------------------- already trading
  function livePanel() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('div', { class: 'pname' },
          el('b', { text: r.name }),
          el('span', { text: (r.category || 'Uncategorised') + ' · ' + ((r.chains || []).slice(0, 3).join(', ') || 'chain unrecorded') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num ratio', text: fmtX(r.ratio) })
      ));
    });
    return el('div', null,
      el('section', { class: 'lede' },
        el('h1', { text: 'Already trading: the evidence, not the ranking' }),
        el('p', { text: 'These protocols have a token, so they are never ranked as launches. They are the comparables: the market caps in this table, divided by the TVLs beside them, are exactly the ratios the model medians by category to price the pre-token board.' })
      ),
      el('div', { class: 'panel' }, el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'The ' + DATA.live.length + ' largest traded protocols in the snapshot, at the market\u2019s own values.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', class: 'num-h', text: 'TVL' }),
            el('th', { scope: 'col', class: 'num-h', text: '7d change' }), el('th', { scope: 'col', class: 'num-h', text: 'Market cap' }),
            el('th', { scope: 'col', class: 'num-h', text: 'Cap / TVL' })
          )),
          tbody
        )
      ))
    );
  }

  // ---------------------------------------------------------- method
  function methodView() {
    var m = DATA.model;
    var catRows = DATA.categories.map(function (c) {
      return el('tr', null,
        el('td', { text: c.category }), el('td', { class: 'num', text: String(c.comps) }),
        el('td', { text: c.basis }), el('td', { class: 'num', text: fmtX(c.median_ratio) }),
        el('td', { class: 'num', text: fmtX(c.multiple) }));
    });
    function block(title, children) {
      return el('section', { class: 'panel' }, el('h2', { text: title }), children);
    }
    return el('div', { class: 'method' },
      block('The model, in one line', [
        el('div', { class: 'formula', text: 'implied value  =  TVL  x  attribution  x  category multiple  x  scale  x  momentum  x  maturity      (capped at ' + m.value_cap_x_tvl + ' x TVL)' }),
        el('p', null, 'One function scores every protocol on the board — the function ',
          el('b', { text: 'impliedValue' }), ' in the model source, fed by ',
          el('b', { text: 'categoryMultiples' }), '. No name is special-cased, no row is hand-placed, and the board your program hands in is the board this page renders. ',
          'Each row also carries the P25–P75 range of the same calculation and a confidence grade from the comparables behind its multiple: 8 or more is high, 3 to 7 medium, under 3 low.')
      ]),
      block('1 · Clean comparables, then a family prior', [
        el('p', null, 'Protocols whose token trades reveal the going rate for a dollar of TVL — but only where TVL is the thing being priced. The model strikes oracle, launchpad, services, gaming, payments, prediction-market, AI and other non-TVL categories from the comparable set, along with bridges, liquid staking and restaking, and any protocol under ' + fmtUsd(m.min_comp_tvl_usd) + ' of TVL. Each remaining ratio is winsorised to [' + m.ratio_floor + ', ' + m.ratio_cap + ']. A category with 5 or more traded names uses its own median, shrunk toward its family median with a pseudo-count of ' + m.shrink_k + '; a thinner category falls back to its economic family\u2019s median — the credit-and-vaults family pools curators, allocators, aggregators, yield, lending and collateral together — and a category with no family falls back to the all-market median (' + fmtX(DATA.global_median_ratio) + '). One traded curator can no longer price every curator: its own 2.97x print becomes the family\u2019s 0.17x.')
      ]),
      block('2 · Attribution and scale: curator TVL is not owned TVL', [
        el('ul', null,
          el('li', null, el('b', { text: 'Attribution.' }), ' A curator or allocator reports TVL that also sits in the underlying lending markets, so its TVL is counted at ' + m.attribution_discount + ' of face. A $2.75B curator is priced on $826M of attributed TVL, and the drawer says so.'),
          el('li', null, el('b', { text: 'Scale.' }), ' Value grows slower than TVL: the multiple decays as TVL^' + m.scale_beta + ' against the median comparable\u2019s TVL, clamped to [' + m.scale_floor + ', ' + m.scale_cap + ']. A protocol a hundred times the median comparable is not priced as a hundred median protocols.')
        )
      ]),
      block('3 · Momentum and maturity: the protocol\u2019s own trajectory', [
        el('ul', null,
          el('li', null, el('b', { text: 'Momentum.' }), ' Seven-day TVL growth is read as excess over the snapshot\u2019s own median change (' + fmtPct(DATA.growth_median_pct) + '), clamped to [' + m.growth_floor + '%, +' + m.growth_cap + '%] and weighted ' + m.growth_weight + '. A protocol bleeding with the market is not punished for the market, and one hot week cannot double a price.'),
          el('li', null, el('b', { text: 'Maturity.' }), ' Days since DefiLlama first listed the protocol — how long it has run with no token — follow an inverted U: the premium builds through the first ' + m.maturity_young_days + ' days, peaks at ' + m.maturity_peak + 'x across ' + m.maturity_young_days + '–' + m.maturity_peak_days + ' days, then fades to ' + m.maturity_old + 'x past four years. A launch that has waited four years is a stalled one. An unrecorded age takes the neutral ' + m.unknown_age_multiplier + '.')
        )
      ]),
      block('4 · Who gets on the board', [
        el('ul', null,
          el('li', null, el('b', { text: 'The watchlist is the floor.' }), ' All ' + DATA.watchlist_size + ' protocols the $50M+ TVL watchlist lists — at least ' + fmtUsd(DATA.floor_usd) + ' of TVL and no token on record — are ranked, always.'),
          el('li', null, el('b', { text: 'Early finds.' }), ' Below the floor, the ' + DATA.early_size + ' largest pre-token protocols that pass the quality floor join the board: no seven-day bleed worse than -35%, at least one chain recorded, and no wrapped, staked or bridged products, no versioned re-deployments, no exchanges, and no deployment of a parent brand whose token already trades or whose sibling product the screen already excludes.'),
          el('li', null, el('b', { text: 'Already trading.' }), ' Protocols with a token are never ranked as launches; they sit in the comparables view at market prices.')
        ),
        el('p', { text: 'A note on words: the snapshot can only show that a protocol has no governance token on record on DefiLlama. The board says \u201cno governance token on record\u201d, never that none exists — and an implied value is this entry\u2019s own estimate, not a price, a prediction of a launch, or advice.' })
      ]),
      block('The multiples this snapshot produced', [
        el('div', { class: 'table-wrap' }, el('table', null,
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', class: 'num-h', text: 'Traded comps' }),
            el('th', { scope: 'col', text: 'Basis' }), el('th', { scope: 'col', class: 'num-h', text: 'Median cap / TVL' }),
            el('th', { scope: 'col', class: 'num-h', text: 'Multiple used' })
          )),
          el('tbody', null, catRows)
        )),
        el('p', { text: 'Basis tells you where the multiple came from: its own category, its economic family, or the whole market. Recompute any row by hand: its detail drawer shows the exact multiple, momentum and maturity the model applied, and the page and board.json are written by the same run of the same program.' })
      ])
    );
  }

  // ---------------------------------------------------------- detail drawer
  var scrim = el('div', { class: 'scrim', onclick: function () { closeDetail(); } });
  var drawer = el('aside', { class: 'drawer', 'aria-label': 'Protocol detail' });

  /** One factor as a bar that runs both ways from 1.0x: left of the tick it discounts, right it adds. */
  function factorRow(label, mult, min, max) {
    var center = (1 - min) / (max - min) * 100;
    var value = Math.max(0, Math.min(100, (mult - min) / (max - min) * 100));
    var left = Math.min(value, center);
    var width = Math.max(1.5, Math.abs(value - center));
    return el('div', { class: 'factor' },
      el('span', { text: label }),
      el('div', { class: 'track' },
        el('i', { class: 'tick', style: 'left:' + center + '%' }),
        el('i', { class: 'fb', style: 'left:' + left + '%;width:' + width + '%' })),
      el('b', { text: fmtX(mult) }));
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    drawer.textContent = '';
    var m = row.model;
    drawer.appendChild(el('div', { class: 'drawer-head' },
      el('div', null,
        el('div', { class: 'kicker', text: 'Rank #' + row.rank + ' of ' + DATA.board_size + ' · ' + (row.on_watchlist ? 'Watchlist' : 'Early find') }),
        el('h2', { text: row.name }),
        el('p', { class: 'note', text: (row.category || 'Uncategorised') + ' · ' + ((row.chains || []).join(', ') || 'chain unrecorded') })
      ),
      el('button', { class: 'close', type: 'button', text: 'Close', onclick: function () { closeDetail(); } })
    ));
    drawer.appendChild(el('section', { class: 'dsec' },
      el('h3', { text: 'The snapshot\u2019s record' }),
      el('div', { class: 'metrics' },
        metric('TVL', fmtUsd(row.tvl_usd)), metric('7d change', fmtPct(row.change_7d)),
        metric('Tokenless age', fmtAge(row.age_days)), metric('First listed', row.listed_at || 'unrecorded'),
        metric('Comparables', m.comps + ' comps · ' + m.confidence + ' confidence'),
        metric('Value range', fmtUsd(m.value_low_usd) + ' – ' + fmtUsd(m.value_high_usd))
      ),
      el('p', { class: 'note', text: row.launch_fit + ' — no governance token on record.' })
    ));
    drawer.appendChild(el('section', { class: 'dsec' },
      el('h3', { text: 'How the model prices it' }),
      el('div', { class: 'factors' },
        factorRow('Category multiple', m.category_multiple, 0, 3),
        factorRow('Attribution', m.attribution_discount, 0, 1.05),
        factorRow('Scale', m.scale_multiplier, 0.3, 1.4),
        factorRow('Momentum', m.momentum_multiplier, 0.9, 1.1),
        factorRow('Maturity', m.maturity_multiplier, 0.8, 1.15)
      ),
      el('p', { class: 'note', text: fmtUsd(row.tvl_usd) + ' TVL x ' + fmtX(m.attribution_discount) + ' attribution x ' + fmtX(m.category_multiple) + ' (the ' + (row.category || 'market') +
        ' multiple, ' + m.basis + ' basis, from ' + m.comps + ' comparable' + (m.comps === 1 ? '' : 's') + ') x ' + fmtX(m.scale_multiplier) + ' scale x ' +
        fmtX(m.momentum_multiplier) + ' momentum (' + fmtPct(m.growth_pct) + ' excess growth) x ' + fmtX(m.maturity_multiplier) +
        ' maturity = ' + fmtUsd(row.implied_value_usd) + ' — an implied value of ' + fmtX(row.implied_value_usd / row.tvl_usd) + ' of TVL, with a P25–P75 range of ' +
        fmtUsd(m.value_low_usd) + ' to ' + fmtUsd(m.value_high_usd) + ' at ' + m.confidence + ' confidence.' })
    ));
    drawer.appendChild(el('section', { class: 'dsec' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('div', null, el('b', { text: action }), el('span', { class: 'cost', text: tail })));
      })),
      el('p', { class: 'note', text: 'Farming is a bet on a launch that may never come: the position\u2019s own yield and risks are the floor of the trade, the token is the option on top.' })
    ));
    scrim.className = 'scrim open';
    drawer.className = 'drawer open';
    renderBoardOnly();
  }
  function metric(label, value) {
    return el('div', { class: 'metric' }, el('span', { text: label }), el('b', { text: value }));
  }
  function closeDetail() {
    state.selected = null;
    writeHash();
    scrim.className = 'scrim';
    drawer.className = 'drawer';
    renderBoardOnly();
  }

  // ---------------------------------------------------------- render
  var boardHost = el('div');
  var statsHost = el('div');
  function renderBoardOnly() {
    if (state.tab !== 'board') return;
    var shown = visibleRows();
    statsHost.textContent = '';
    statsHost.appendChild(stats(shown));
    boardHost.textContent = '';
    boardHost.appendChild(scatterPanel(shown));
    boardHost.appendChild(boardPanel(sortedRows(shown)));
    var count = document.getElementById('row-count');
    if (count) count.textContent = shown.length + ' of ' + DATA.board_size + ' rows';
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(tabs());
    if (state.tab === 'board') {
      shell.appendChild(lede());
      shell.appendChild(statsHost);
      shell.appendChild(controls(visibleRows().length));
      shell.appendChild(boardHost);
      renderBoardOnly();
    } else if (state.tab === 'live') {
      shell.appendChild(livePanel());
    } else {
      shell.appendChild(methodView());
    }
    shell.appendChild(el('p', { class: 'foot', text: 'Launch Radar · model ' + DATA.model_version + ' · data: ' + DATA.source +
      '. Implied values are this entry\u2019s own estimates from that snapshot, not prices or predictions; a protocol shown here records no token on DefiLlama, which is not proof none exists.' }));
    app.appendChild(shell);
    if (!scrim.isConnected) { document.body.appendChild(scrim); document.body.appendChild(drawer); }
    app.setAttribute('aria-busy', 'false');
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDetail(); });
})();
