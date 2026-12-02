(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', scope: 'all', category: 'all', chain: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };
  (function readHash() {
    var h = window.location.hash.replace(/^#/, '');
    if (!h) return;
    var p = new URLSearchParams(h);
    if (p.get('q')) state.q = p.get('q');
    if (p.get('scope')) state.scope = p.get('scope');
    if (p.get('category')) state.category = p.get('category');
    if (p.get('chain')) state.chain = p.get('chain');
    if (p.get('tab')) state.tab = p.get('tab');
    if (p.get('p')) state.selected = p.get('p');
  })();

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    return days >= 365 ? (days / 365).toFixed(1) + 'y' : Math.max(0, Math.round(days)) + 'd';
  }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) node.appendChild(x); });
      else if (typeof c === 'string') node.appendChild(document.createTextNode(c));
      else node.appendChild(c);
    }
    return node;
  }

  function gasProfile(chain) {
    var c = (chain || '').toLowerCase();
    if (c === 'ethereum') return { label: 'Ethereum mainnet', txUsd: 6 };
    if (c === 'bitcoin') return { label: 'Bitcoin', txUsd: 4 };
    if (c === 'solana' || c === 'sui' || c === 'aptos' || c === 'hyperliquid l1') return { label: chain, txUsd: 0.05 };
    return { label: chain || 'its primary chain', txUsd: 0.25 };
  }
  function capitalFor(p) {
    if (p.tvl_usd >= 2e9) return 300;
    if (p.tvl_usd >= 5e8) return 200;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 35;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function primaryActionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' USDC as collateral on ' + p.name + ' (' + chain + ') and borrow 30% against it.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' USDC margin on ' + p.name + ' (' + chain + ') and execute 2-3 delta-neutral trades.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('aggregator') >= 0) return 'Provide $' + capital + ' balanced liquidity to ' + p.name + "'s main pool on " + chain + ' and route one swap.';
    if (c.indexOf('basis') >= 0) return 'Allocate $' + capital + ' USDC into ' + p.name + "'s basis vault on " + chain + ' to accrue funding & points.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a curated ' + p.name + ' vault on ' + chain + ' and hold receipt shares.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' USDC to ' + chain + ' via ' + p.name + ' across two transfers.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of ' + p.name + "'s yield-bearing RWA token on " + chain + ' and hold it.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + ' via ' + p.name + ' on ' + chain + ' and keep the liquid receipt active.';
    return 'Deposit $' + capital + ' USDC into ' + p.name + "'s core vault on " + chain + ' and interact with its contract.';
  }
  function farmSteps(p) {
    var chain = p.chains && p.chains.length > 0 ? p.chains[0] : 'its primary chain';
    var gas = gasProfile(chain);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gasFmt = function (v) { return v < 1 ? '$' + v.toFixed(2) : '$' + Math.round(v); };
    var setupGas = Math.max(0.1, gas.txUsd * 2);
    var weeklyGas = Math.max(0.1, gas.txUsd * 2);
    return [
      { text: 'Isolate a dedicated farming wallet on ' + gas.label + ' funded with $' + (capital + Math.ceil(setupGas + weeklyGas * 4)) + '.', cost: gasFmt(gas.txUsd) + ' transfer gas', time: '5 minutes' },
      { text: primaryActionFor(p, capital, chain), cost: '$' + capital + ' capital + ~' + gasFmt(setupGas) + ' gas', time: '15 minutes' },
      { text: 'Perform 1-2 qualifying actions weekly on ' + p.name + ' (rebalance, compound, or swap).', cost: '~' + gasFmt(weeklyGas) + '/week gas', time: '10 minutes/week' },
      { text: 'Maintain position for ' + hold + ' days across ' + (p.chains.length > 1 ? p.chains.slice(0, 2).join(', ') : chain) + '.', cost: '$' + capital + ' withdrawable capital', time: hold + ' days' },
      { text: 'Verify ' + p.name + "'s official docs and points dashboard weekly before signing claims.", cost: '$0 (read-only)', time: '5 minutes/week' }
    ];
  }

  function uniqueCategories() {
    var set = {};
    DATA.rows.forEach(function (r) { if (r.category) set[r.category] = 1; });
    return Object.keys(set).sort();
  }
  function uniqueChains() {
    var counts = {};
    DATA.rows.forEach(function (r) {
      (r.chains || []).forEach(function (c) { counts[c] = (counts[c] || 0) + 1; });
    });
    return Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); }).slice(0, 20);
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var list = state.tab === 'pre-token' ? DATA.rows.slice() : DATA.live.slice();
    list = list.filter(function (r) {
      if (state.tab === 'pre-token') {
        if (state.scope === 'watchlist' && !r.watchlist) return false;
        if (state.scope === 'early' && r.watchlist) return false;
      }
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (q) {
        var hay = (r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + (r.chains || []).join(' ')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var dir = state.dir;
    list.sort(function (a, b) {
      var av, bv;
      if (state.sort === 'name') return dir * a.name.localeCompare(b.name);
      if (state.sort === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (state.sort === 'growth') { av = a.change_7d ?? -999; bv = b.change_7d ?? -999; }
      else if (state.sort === 'age') { av = a.age_days ?? -1; bv = b.age_days ?? -1; }
      else if (state.sort === 'score') { av = a.readiness_score ?? 0; bv = b.readiness_score ?? 0; }
      else if (state.sort === 'mult') { av = a.category_multiple ?? a.mcap_tvl_ratio ?? 0; bv = b.category_multiple ?? b.mcap_tvl_ratio ?? 0; }
      else { av = a.implied_value_usd ?? a.mcap_usd ?? 0; bv = b.implied_value_usd ?? b.mcap_usd ?? 0; }
      return dir * (av - bv) || (a.rank || 0) - (b.rank || 0);
    });
    return list;
  }

  function sortBtn(label, key) {
    var arrow = state.sort === key ? (state.dir < 0 ? ' ↓' : ' ↑') : '';
    return el('button', {
      type: 'button',
      onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
        render();
      }
    }, label + arrow);
  }

  function renderDetail(dialog, row) {
    dialog.innerHTML = '';
    if (!row) { if (dialog.open) dialog.close(); dialog.hidden = true; return; }
    var head = el('div', { class: 'detail-head' },
      el('div', null,
        el('div', { class: 'proto-top' },
          el('h2', { text: row.name }),
          el('span', { class: row.watchlist ? 'pill wl' : 'pill ok', text: row.watchlist ? 'Watchlist >=$50M' : 'Early Radar' })
        ),
        el('p', { class: 'sub', text: row.slug + ' · ' + (row.category || 'Uncategorized') + ' · Records no token in DefiLlama' })
      ),
      el('button', {
        class: 'close', type: 'button',
        onclick: function () { state.selected = null; render(); }
      }, 'Close')
    );

    var stats = el('div', { class: 'sec' },
      el('h3', { text: 'Snapshot & Valuation' }),
      el('div', { class: 'stat-grid' },
        el('div', { class: 'stat' }, el('span', { text: 'Current TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', { class: 'stat' }, el('span', { text: 'Implied Value' }), el('b', { class: 'pos', text: fmtUsd(row.implied_value_usd) })),
        el('div', { class: 'stat' }, el('span', { text: '7d TVL Change' }), el('b', { class: (row.change_7d || 0) >= 0 ? 'pos' : 'neg', text: fmtPct(row.change_7d) })),
        el('div', { class: 'stat' }, el('span', { text: 'Readiness Score' }), el('b', { text: row.readiness_score + ' / 100' }))
      )
    );

    var breakdown = el('div', { class: 'sec' },
      el('h3', { text: 'Model Multipliers' }),
      el('div', { class: 'mult-row' }, el('span', { text: 'Category Mcap/TVL (' + row.category_peers + ' live peers)' }), el('b', { class: 'num', text: row.category_multiple.toFixed(3) + 'x' })),
      el('div', { class: 'mult-row' }, el('span', { text: '7d Momentum Multiplier' }), el('b', { class: 'num', text: row.growth_multiplier.toFixed(3) + 'x' })),
      el('div', { class: 'mult-row' }, el('span', { text: 'Maturity (' + fmtAge(row.age_days) + ' tracked)' }), el('b', { class: 'num', text: row.maturity_multiplier.toFixed(3) + 'x' })),
      el('div', { class: 'mult-row' }, el('span', { text: 'Multi-Chain (' + row.chains.length + ' chains)' }), el('b', { class: 'num', text: row.chain_multiplier.toFixed(3) + 'x' }))
    );

    var steps = farmSteps(row);
    var plan = el('div', { class: 'sec' },
      el('h3', { text: 'Actionable Farm Plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        return el('li', null, s.text, el('span', { class: 'step-meta', text: 'Cost: ' + s.cost + ' · Time: ' + s.time }));
      }))
    );

    var peers = DATA.live.filter(function (l) { return l.category === row.category; }).slice(0, 4);
    var peerSec = peers.length ? el('div', { class: 'sec' },
      el('h3', { text: 'Live-Token Category Peers' }),
      peers.map(function (p) {
        return el('div', { class: 'mult-row' },
          el('span', { text: p.name + ' (TVL ' + fmtUsd(p.tvl_usd) + ')' }),
          el('b', { class: 'num', text: 'MCap ' + fmtUsd(p.mcap_usd) + ' (' + (p.mcap_tvl_ratio ? p.mcap_tvl_ratio.toFixed(2) + 'x' : 'n/a') + ')' })
        );
      })
    ) : null;

    dialog.appendChild(head);
    dialog.appendChild(stats);
    dialog.appendChild(breakdown);
    dialog.appendChild(plan);
    if (peerSec) dialog.appendChild(peerSec);
    dialog.hidden = false;
  }

  function render() {
    var rows = filteredRows();
    var maxVal = rows.reduce(function (m, r) { return Math.max(m, r.implied_value_usd || r.mcap_usd || 1); }, 1);
    var topMom = DATA.rows.reduce(function (best, r) { return (r.change_7d || -999) > (best.change_7d || -999) ? r : best; }, DATA.rows[0]);

    var cats = uniqueCategories();
    var chains = uniqueChains();
    var selectedRow = state.tab === 'pre-token' ? DATA.rows.find(function (r) { return r.slug === state.selected; }) : null;

    app.innerHTML = '';
    app.setAttribute('aria-busy', 'false');

    var topbar = el('header', { class: 'topbar' },
      el('div', { class: 'brand' }, el('span', { class: 'pulse' }), el('span', { class: 'brand-title', text: 'TOKEN RADAR // LAUNCH MONITOR' })),
      el('div', { class: 'top-meta' },
        el('span', { class: 'pill ok', text: 'Watchlist ' + DATA.watchlist_size + '/' + DATA.watchlist_size }),
        el('span', { class: 'pill', text: 'Snapshot ' + DATA.as_of }),
        el('span', { class: 'pill', text: DATA.model_version })
      )
    );

    var hero = el('section', { class: 'hero' },
      el('div', null,
        el('h1', { text: 'Pre-Token Protocol Valuation & Farm Radar' }),
        el('p', { text: 'Ranks ' + DATA.board_size + ' protocols that record no token in DefiLlama using category-calibrated Mcap/TVL multiples from ' + DATA.live_size + ' live-token peers, 7d TVL momentum, maturity, and multi-chain breadth.' })
      )
    );

    var kpis = el('section', { class: 'kpis' },
      el('div', { class: 'kpi' }, el('span', { class: 'kpi-label', text: 'Pre-Token TVL Tracked' }), el('b', { class: 'kpi-val', text: fmtUsd(DATA.total_pre_tvl_usd) }), el('span', { class: 'kpi-sub', text: DATA.board_size + ' protocols ranked' })),
      el('div', { class: 'kpi' }, el('span', { class: 'kpi-label', text: 'Watchlist Coverage' }), el('b', { class: 'kpi-val pos', text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), el('span', { class: 'kpi-sub', text: '+ ' + DATA.early_size + ' early protocols <$50M' })),
      el('div', { class: 'kpi' }, el('span', { class: 'kpi-label', text: 'Live Median Mcap/TVL' }), el('b', { class: 'kpi-val', text: DATA.model.global_median_multiple.toFixed(3) + 'x' }), el('span', { class: 'kpi-sub', text: 'Bayesian prior across categories' })),
      el('div', { class: 'kpi' }, el('span', { class: 'kpi-label', text: 'Top 7d Momentum' }), el('b', { class: 'kpi-val pos', text: topMom ? fmtPct(topMom.change_7d) : 'n/a' }), el('span', { class: 'kpi-sub', text: topMom ? topMom.name + ' (' + fmtUsd(topMom.tvl_usd) + ')' : '' }))
    );

    var controls = el('section', { class: 'controls' },
      el('div', { class: 'tabs' },
        el('button', { type: 'button', 'aria-pressed': String(state.tab === 'pre-token'), onclick: function () { state.tab = 'pre-token'; state.sort = 'implied'; state.dir = -1; render(); } }, 'Pre-Token Radar (' + DATA.board_size + ')'),
        el('button', { type: 'button', 'aria-pressed': String(state.tab === 'live'), onclick: function () { state.tab = 'live'; state.sort = 'implied'; state.dir = -1; state.selected = null; render(); } }, 'Live-Token Benchmarks (' + DATA.live_size + ')')
      ),
      el('div', { class: 'field' },
        el('label', { for: 'q', text: 'Search' }),
        el('input', { id: 'q', type: 'search', value: state.q, placeholder: 'Protocol, slug, chain...', oninput: function (e) { state.q = e.target.value; render(); } })
      ),
      state.tab === 'pre-token' ? el('div', { class: 'field' },
        el('label', { for: 'scope', text: 'Scope' }),
        el('select', { id: 'scope', onchange: function (e) { state.scope = e.target.value; render(); } },
          el('option', { value: 'all', selected: state.scope === 'all' ? '' : null }, 'All Ranked'),
          el('option', { value: 'watchlist', selected: state.scope === 'watchlist' ? '' : null }, 'Watchlist (>=$50M)'),
          el('option', { value: 'early', selected: state.scope === 'early' ? '' : null }, 'Early Radar (<$50M)')
        )
      ) : null,
      el('div', { class: 'field' },
        el('label', { for: 'cat', text: 'Category' }),
        el('select', { id: 'cat', onchange: function (e) { state.category = e.target.value; render(); } },
          [el('option', { value: 'all' }, 'All Categories')].concat(cats.map(function (c) {
            return el('option', { value: c, selected: state.category === c ? '' : null }, c);
          }))
        )
      ),
      el('div', { class: 'field' },
        el('label', { for: 'ch', text: 'Chain' }),
        el('select', { id: 'ch', onchange: function (e) { state.chain = e.target.value; render(); } },
          [el('option', { value: 'all' }, 'All Chains')].concat(chains.map(function (c) {
            return el('option', { value: c, selected: state.chain === c ? '' : null }, c);
          }))
        )
      ),
      el('span', { class: 'count', text: rows.length + ' shown' })
    );

    var thead = state.tab === 'pre-token'
      ? el('tr', null,
          el('th', { text: '#' }),
          el('th', null, sortBtn('Protocol', 'name')),
          el('th', null, sortBtn('TVL', 'tvl')),
          el('th', null, sortBtn('7d', 'growth')),
          el('th', null, sortBtn('Age', 'age')),
          el('th', null, sortBtn('Score', 'score')),
          el('th', null, sortBtn('Cat Mult', 'mult')),
          el('th', null, sortBtn('Implied Value', 'implied'))
        )
      : el('tr', null,
          el('th', { text: '#' }),
          el('th', null, sortBtn('Protocol', 'name')),
          el('th', null, sortBtn('TVL', 'tvl')),
          el('th', null, sortBtn('7d', 'growth')),
          el('th', null, sortBtn('Mcap/TVL', 'mult')),
          el('th', null, sortBtn('Market Cap', 'implied'))
        );

    var tbody = el('tbody', null, rows.map(function (r, idx) {
      if (state.tab === 'pre-token') {
        var pct = Math.max(4, Math.round((r.implied_value_usd / maxVal) * 100));
        return el('tr', {
          'data-selected': String(state.selected === r.slug),
          onclick: function () { state.selected = r.slug; render(); }
        },
          el('td', { class: 'num', text: String(r.rank) }),
          el('td', null,
            el('div', { class: 'proto-cell' },
              el('div', { class: 'proto-top' },
                el('b', { text: r.name }),
                el('span', { class: r.watchlist ? 'pill wl' : 'pill', text: r.watchlist ? 'Watchlist' : 'Early' })
              ),
              el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') })
            )
          ),
          el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
          el('td', { class: 'num ' + ((r.change_7d || 0) >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
          el('td', { class: 'num', text: fmtAge(r.age_days) }),
          el('td', null, el('span', { class: 'score-pill', text: String(r.readiness_score) })),
          el('td', { class: 'num', text: r.category_multiple.toFixed(2) + 'x' }),
          el('td', null,
            el('div', { class: 'bar-wrap' },
              el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
              el('span', { class: 'bar' }, el('i', { style: 'width:' + pct + '%' }))
            )
          )
        );
      }
      return el('tr', null,
        el('td', { class: 'num', text: String(idx + 1) }),
        el('td', null,
          el('div', { class: 'proto-cell' },
            el('b', { text: r.name }),
            el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + r.chains.slice(0, 3).join(', ') })
          )
        ),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + ((r.change_7d || 0) >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: r.mcap_tvl_ratio ? r.mcap_tvl_ratio.toFixed(2) + 'x' : 'n/a' }),
        el('td', { class: 'num pos', text: fmtUsd(r.mcap_usd) })
      );
    }));

    var tablePanel = el('section', { class: 'panel' },
      rows.length ? el('div', { class: 'table-wrap' }, el('table', null, el('thead', null, thead), tbody))
        : el('div', { class: 'empty', text: 'No protocols match your current filters.' })
    );

    var modelBox = el('section', { class: 'model-box' },
      el('h3', { text: 'Valuation Model (' + DATA.model_version + ')' }),
      el('p', { class: 'formula', text: 'implied_value_usd = round(tvl_usd * cat_multiple * growth_mult * maturity_mult * chain_mult). Category multiples are empirically calibrated from live-token peers in the snapshot via Bayesian shrinkage toward ' + DATA.model.global_median_multiple.toFixed(3) + 'x (prior n=' + DATA.model.shrinkage_prior + ').' })
    );

    var dialog = el('dialog', { class: 'detail', hidden: true });
    renderDetail(dialog, selectedRow);

    var shell = el('div', { class: 'shell' }, topbar, hero, kpis, controls, tablePanel, modelBox, dialog);
    app.appendChild(shell);
    if (selectedRow && !dialog.open && dialog.showModal) dialog.showModal();
  }

  render();
})();
