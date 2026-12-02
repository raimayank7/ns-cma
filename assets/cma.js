/* Bank loan reports (cma.niveshsahayak.in): CMA data, MPBF and turnover-method limits, ratios, DSCR, loan schedule and a project report.
   Arithmetic: cmacore.js (NSCma, tested by node scripts/test_cma.js). Reports are kept in the Nivesh Sahayak data home on this device
   (meta 'cma-reports'), so they travel with the backup file; nothing is sent anywhere. Screen words: NS.t('cm.*'). The printed forms
   are in English, the language banks use for CMA data. */
(function () {
  'use strict';
  var NS = window.NS, $ = NS.$, esc = NS.esc, C = window.NSCma, root = $('#cm');
  if (!root || !C) return;
  function T(k, v) { return NS.t(k, v); }
  var EN = {   /* printed labels (bank format, English) */
    sales: 'Gross sales (net of GST)', otherinc: 'Other income', rm: 'Raw material consumed', wages: 'Direct wages', power: 'Power and fuel', othmfg: 'Other direct expenses',
    admin: 'Administrative and selling expenses', intwc: 'Interest on working capital', inttl: 'Interest on term loans', dep: 'Depreciation', tax: 'Provision for income tax', drawings: 'Drawings / dividend',
    capital: 'Capital and reserves (net worth)', tlout: 'Term loans', unsec: 'Unsecured loans (long term)', bankwc: 'Bank borrowings for working capital', creditors: 'Sundry creditors (goods)', othcl: 'Other current liabilities and provisions',
    netfa: 'Net fixed assets', invest: 'Investments', othnca: 'Other non-current assets', rmstock: 'Raw material stock', wip: 'Work in progress', fgstock: 'Finished goods stock', debtors: 'Receivables (debtors)', othca: 'Other current assets', cash: 'Cash and bank balances',
    capex: 'New fixed assets bought', capin: 'Fresh capital brought in'
  };
  var GROUPS = [['cm.g.pl', C.PL], ['cm.g.li', C.LI], ['cm.g.as', C.AS], ['cm.g.ex', ['capex', 'capin']]];
  var store = {}, cur = '', tab = 'unit', unitWord = { r: '₹', l: '₹ lakh' };

  function uid() { return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function fresh(name) {
    var fy = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1, lab = function (a) { return a + '-' + String((a + 1) % 100).padStart(2, '0'); };
    return { id: uid(), name: name || T('cm.newname'), unitOf: 'l', at: Date.now(),
      unit: { name: '', constitution: '', activity: '', sector: 'mfg', area: 'urban', cat: 'general', addr: '', promoters: '', bank: '', purpose: '', scheme: 'general', start: '', employment: '' },
      years: [C.blank(lab(fy - 2), 'actual'), C.blank(lab(fy - 1), 'actual'), C.blank(lab(fy), 'estimate'), C.blank(lab(fy + 1), 'projected'), C.blank(lab(fy + 2), 'projected'), C.blank(lab(fy + 3), 'projected'), C.blank(lab(fy + 4), 'projected'), C.blank(lab(fy + 5), 'projected')],
      proj: { growth: '10', wcrate: '10', deprate: '15', taxrate: '25', bankwc: '' }, tl: { amount: '', rate: '10', months: '60', moratorium: '6', method: 'equal' },
      cost: { land: '', building: '', machinery: '', otherfa: '', prelim: '', contingency: '', wcmargin: '', own: '', tl: '', subsidy: '', unsecm: '' }, dpMargin: '25' };
  }
  function rep() { return store[cur]; }
  var saveT;
  function save() {
    var r = rep(); if (r) r.at = Date.now();
    clearTimeout(saveT); saveT = setTimeout(function () { try { localStorage.setItem('ns-cma-cur', cur); } catch (e) {} NSStore.meta('cma-reports', store).catch(function () {}); }, 400);
  }
  var n = C.n, fm = function (x, d) { if (x == null || !isFinite(x)) return '–'; return Number(x).toLocaleString('en-IN', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); };
  var rt = function (x) { return x == null || !isFinite(x) ? '–' : x.toFixed(2); };

  /* ---------- tabs ---------- */
  var TABS = ['unit', 'figs', 'proj', 'cost', 'res', 'report'];
  function shell() {
    var opts = Object.keys(store).sort(function (a, b) { return store[b].at - store[a].at; }).map(function (k) { return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + esc(store[k].name || store[k].unit.name || T('cm.newname')) + '</option>'; }).join('');
    root.innerHTML = '<div class="cm-bar"><label class="cm-pick"><span data-i18n="cm.report">' + esc(T('cm.report')) + '</span> <select id="cm-rep">' + opts + '</select></label>' +
      '<button type="button" class="btn sm" data-cm="new">' + esc(T('cm.new')) + '</button><button type="button" class="btn sm" data-cm="copy">' + esc(T('cm.copyrep')) + '</button><button type="button" class="btn sm" data-cm="del">' + esc(T('cm.del')) + '</button>' +
      '<button type="button" class="btn sm" data-cm="sample">' + esc(T('cm.sample')) + '</button><button type="button" class="btn sm" data-cm="bk">' + esc(T('cm.backup')) + '</button><label class="btn sm cm-file">' + esc(T('cm.restore')) + '<input type="file" accept=".nsbiz,.json,application/json" id="cm-open" hidden></label></div>' +
      '<div class="cm-tabs" role="tablist">' + TABS.map(function (k, i) { return '<button type="button" role="tab" class="btn sm' + (k === tab ? ' primary' : '') + '" aria-selected="' + (k === tab) + '" data-tab="' + k + '">' + (i + 1) + '. ' + esc(T('cm.t.' + k)) + '</button>'; }).join('') + '</div>' +
      '<div id="cm-body"></div>';
    body();
  }
  function inp(path, v, extra) { return '<input data-p="' + path + '" value="' + esc(v == null ? '' : v) + '"' + (extra || ' inputmode="decimal"') + '>'; }
  function fld(lab, path, v, wide, extra) { return '<div class="f' + (wide ? ' wide' : '') + '"><label>' + esc(lab) + '</label>' + inp(path, v, extra) + '</div>'; }
  function sel(lab, path, v, opts) { return '<div class="f"><label>' + esc(lab) + '</label><select data-p="' + path + '">' + opts.map(function (o) { return '<option value="' + o + '"' + (o === v ? ' selected' : '') + '>' + esc(T('cm.o.' + o)) + '</option>'; }).join('') + '</select></div>'; }
  function body() {
    var r = rep(), u = r.unit, h = '';
    if (tab === 'unit') {
      h = '<p class="note">' + esc(T('cm.h.unit')) + '</p><div class="fgrid">' + fld(T('cm.u.name'), 'unit.name', u.name, 0, '') + fld(T('cm.u.constitution'), 'unit.constitution', u.constitution, 0, '') +
        fld(T('cm.u.activity'), 'unit.activity', u.activity, 1, '') + fld(T('cm.u.addr'), 'unit.addr', u.addr, 1, '') + fld(T('cm.u.promoters'), 'unit.promoters', u.promoters, 1, '') +
        fld(T('cm.u.bank'), 'unit.bank', u.bank, 0, '') + fld(T('cm.u.start'), 'unit.start', u.start, 0, '') + fld(T('cm.u.employment'), 'unit.employment', u.employment) +
        sel(T('cm.u.sector'), 'unit.sector', u.sector, ['mfg', 'service', 'trade']) + sel(T('cm.u.scheme'), 'unit.scheme', u.scheme, ['general', 'mudra', 'pmegp', 'cgtmse']) +
        sel(T('cm.u.cat'), 'unit.cat', u.cat, ['general', 'special']) + sel(T('cm.u.area'), 'unit.area', u.area, ['urban', 'rural']) +
        sel(T('cm.u.unitof'), 'unitOf', r.unitOf, ['r', 'l']) + fld(T('cm.u.purpose'), 'unit.purpose', u.purpose, 1, '') + fld(T('cm.u.repname'), 'name', r.name, 1, '') + '</div>' +
        (window.NSTbUi ? '<p class="tbf-go"><button type="button" class="btn sm" data-tab="figs">' + esc(T('tbf.cm.go')) + '</button></p>' : '');
    } else if (tab === 'figs') {
      h = '<p class="note">' + esc(T('cm.h.figs', { u: unitWord[r.unitOf] })) + '</p>' + fileBox() + '<div class="row"><button type="button" class="btn sm" data-cm="addy">' + esc(T('cm.addy')) + '</button><button type="button" class="btn sm" data-cm="dely">' + esc(T('cm.dely')) + '</button></div>' +
        '<div class="cm-scroll"><table class="cm-grid"><thead><tr><th scope="col">' + esc(T('cm.year')) + '</th>' + r.years.map(function (y, i) {
          return '<th scope="col">' + inp('years.' + i + '.label', y.label, ' aria-label="' + esc(T('cm.year')) + '"') + '<select data-p="years.' + i + '.kind" aria-label="' + esc(T('cm.kind')) + '">' + ['actual', 'estimate', 'projected'].map(function (k) { return '<option value="' + k + '"' + (k === y.kind ? ' selected' : '') + '>' + esc(T('cm.o.' + k)) + '</option>'; }).join('') + '</select></th>'; }).join('') + '</tr></thead><tbody>' +
        GROUPS.map(function (g) { return '<tr class="cm-gh"><th colspan="' + (r.years.length + 1) + '" scope="colgroup">' + esc(T(g[0])) + '</th></tr>' + g[1].map(function (k) {
          return '<tr><th scope="row">' + esc(T('cm.f.' + k)) + '</th>' + r.years.map(function (y, i) { return '<td>' + inp('years.' + i + '.' + k, y[k], ' inputmode="decimal" aria-label="' + esc(T('cm.f.' + k) + ', ' + y.label) + '"') + '</td>'; }).join('') + '</tr>'; }).join(''); }).join('') +
        '<tr class="cm-gh"><th scope="row">' + esc(T('cm.diff')) + '</th>' + r.years.map(function (y) { var v = C.calc(y); return '<td class="' + (Math.abs(v.diff) > 1 ? 'bad' : 'okc') + '" data-diff>' + fm(v.diff) + '</td>'; }).join('') + '</tr></tbody></table></div>';
    } else if (tab === 'proj') {
      var p = r.proj, t = r.tl;
      h = '<p class="note">' + esc(T('cm.h.proj')) + '</p><h3>' + esc(T('cm.p.h1')) + '</h3><div class="fgrid">' + fld(T('cm.p.growth'), 'proj.growth', p.growth) + fld(T('cm.p.wcrate'), 'proj.wcrate', p.wcrate) + fld(T('cm.p.deprate'), 'proj.deprate', p.deprate) + fld(T('cm.p.taxrate'), 'proj.taxrate', p.taxrate) + fld(T('cm.p.bankwc'), 'proj.bankwc', p.bankwc) +
        ['rm', 'wip', 'fg', 'debtor', 'creditor'].map(function (k) { return fld(T('cm.p.' + k + 'days'), 'proj.' + k + 'days', p[k + 'days']); }).join('') + '</div>' +
        '<h3>' + esc(T('cm.p.h2')) + '</h3><div class="fgrid">' + fld(T('cm.l.amount'), 'tl.amount', t.amount) + fld(T('cm.l.rate'), 'tl.rate', t.rate) + fld(T('cm.l.months'), 'tl.months', t.months) + fld(T('cm.l.mor'), 'tl.moratorium', t.moratorium) + sel(T('cm.l.method'), 'tl.method', t.method, ['equal', 'emi']) + '</div>' +
        '<div class="row"><button type="button" class="btn primary" data-cm="project">' + esc(T('cm.fill')) + '</button></div><div id="cm-projmsg"></div>' + scheduleHtml(r);
    } else if (tab === 'cost') {
      var c = r.cost, cs = C.costing(c);
      h = '<p class="note">' + esc(T('cm.h.cost')) + '</p><div class="cm-two"><div><h3>' + esc(T('cm.c.h1')) + '</h3><div class="fgrid">' + C.COST.map(function (k) { return fld(T('cm.c.' + k), 'cost.' + k, c[k]); }).join('') + '</div></div>' +
        '<div><h3>' + esc(T('cm.c.h2')) + '</h3><div class="fgrid">' + C.MEANS.map(function (k) { return fld(T('cm.c.' + k), 'cost.' + k, c[k]); }).join('') + '</div></div></div><div id="cm-costmsg">' + costMsg(r, cs) + '</div>';
    } else if (tab === 'res') {
      h = '<div class="row"><button type="button" class="btn primary" data-cm="print">' + esc(T('cm.print')) + '</button><button type="button" class="btn" data-cm="xl">' + esc(T('cm.excel')) + '</button></div>' +
        '<div class="fgrid">' + fld(T('cm.dpmargin'), 'dpMargin', r.dpMargin) + '</div>' + issuesHtml(r) + '<div id="cm-print">' + forms(r) + '</div>';
    } else {
      h = '<div class="row"><button type="button" class="btn primary" data-cm="print">' + esc(T('cm.print')) + '</button></div><p class="note">' + esc(T('cm.h.report')) + '</p><div id="cm-print">' + report(r) + '</div>';
    }
    $('#cm-body').innerHTML = h;
    mountFiles(r);
  }
  /* ---------- bring your own file (byof2-audit-cma, 28 Nov 2026): trial balance(s), balance sheet + P&L Excel or Tally -> the figures grid ---------- */
  var boxOpen = null;
  function fileBox() {
    if (!window.NSTbUi) return '';
    var r = rep(), empty = r.years.every(function (y) { return C.ALL.every(function (k) { return !C.n(y[k]); }); });
    var open = boxOpen != null ? boxOpen : empty;
    return '<details class="tbf" data-tbbox="cm"' + (open ? ' open' : '') + '><summary>' + esc(T('tbf.cm.h')) + '</summary><div id="cm-tbf"></div></details>';
  }
  function mountFiles(r) {
    var el = $('#cm-tbf'), TB = window.NSTb; if (!el || !window.NSTbUi) return;
    window.NSTbUi.tbPanel(el, { key: 'cm-tb', what: T('tbf.cm.fill'), fillNote: T('tbf.cm.fillnote', { u: unitWord[r.unitOf] }),
      targets: r.years.map(function (y, i) { return { id: i, label: (y.label || T('cm.year') + ' ' + (i + 1)) + ' (' + T('cm.o.' + y.kind) + ')', fy: TB.yearOf(y.label) }; }),
      onFill: function (list) {
        var k = r.unitOf === 'l' ? 100000 : 1, done = [];
        list.forEach(function (it) {
          var y = r.years[+it.target]; if (!y) return;
          var v = TB.toCma(it.X); Object.keys(v).forEach(function (f) { y[f] = String(C.r2(C.n(v[f]) / k)); });
          if (y.kind === 'projected') y.kind = 'actual';
          done.push(y.label);
        });
        boxOpen = false; save(); body(); NS.toast(T('tbf.cm.ok', { y: done.join(', ') }));
      } });
  }
  function costMsg(r, cs) {
    var u = r.unit, k = r.unitOf === 'l' ? 100000 : 1, out = [];
    out.push(T('cm.c.total', { t: fm(cs.total), m: fm(cs.means) }));
    if (Math.abs(cs.gap) > 0.5) out.push('⚠ ' + T('cm.c.gap', { g: fm(cs.gap) }));
    if (u.scheme === 'mudra') { var cat = C.mudraCat(C.n(r.cost.tl) * k); out.push(T('cm.c.mudra', { c: cat ? T('cm.o.' + cat) : '–' })); }
    if (u.scheme === 'pmegp') { var pm = C.pmegp(scaled(r.cost, k), u.sector === 'mfg' ? 'mfg' : 'service', u.cat, u.area);
      out.push(T('cm.c.pmegp', { cap: fm(pm.cap / k), own: pm.ownMin, sub: pm.subsidyPc, amt: fm(pm.subsidy / k) }));
      if (pm.overCap) out.push('⚠ ' + T('cm.c.overcap')); if (pm.ownShort) out.push('⚠ ' + T('cm.c.ownshort', { p: pm.ownMin })); }
    return '<ul class="cm-msgs">' + out.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul>';
  }
  function scaled(c, k) { var o = {}; Object.keys(c).forEach(function (x) { o[x] = C.n(c[x]) * k; }); return o; }
  function scheduleHtml(r) {
    var s = C.schedule(r.tl); if (!s.rows.length) return '';
    return '<h3>' + esc(T('cm.l.sched')) + '</h3><div class="cm-scroll"><table class="cm-tbl"><thead><tr><th>' + esc(T('cm.l.yr')) + '</th><th>' + esc(T('cm.l.int')) + '</th><th>' + esc(T('cm.l.prin')) + '</th><th>' + esc(T('cm.l.close')) + '</th></tr></thead><tbody>' +
      s.years.map(function (y, i) { return '<tr><td>' + (i + 1) + '</td><td>' + fm(y.int) + '</td><td>' + fm(y.prin) + '</td><td>' + fm(y.close) + '</td></tr>'; }).join('') + '</tbody></table></div>' + (s.emi ? '<p class="soft">' + esc(T('cm.l.emi', { e: fm(s.emi) })) + '</p>' : '');
  }
  function issuesHtml(r) {
    var A = C.analyse(r); if (!A.issues.length) return '<p class="ok-note">' + esc(T('cm.i.none')) + '</p>';
    return '<div class="callout"><b>' + esc(T('cm.i.h')) + '</b><ul>' + A.issues.map(function (i) { return '<li>' + esc((i.y ? i.y + ': ' : '') + T('cm.i.' + i.k, { v: i.v != null ? (Math.abs(i.v) < 20 ? rt(i.v) : fm(i.v)) : '' })) + '</li>'; }).join('') + '</ul></div>';
  }

  /* ---------- printed CMA forms (English) ---------- */
  function head(r, title) { var u = r.unit; return '<div class="cm-sheet"><p class="cm-tag">' + esc(u.name || '') + '</p><h2>' + esc(title) + '</h2><p class="cm-sub">Amounts in ' + esc(r.unitOf === 'l' ? 'Rs lakh' : 'Rs') + '</p>'; }
  function yrsHead(r) { return '<tr><th>Particulars</th>' + r.years.map(function (y) { return '<th>' + esc(y.label) + '<br><small>' + esc(y.kind === 'actual' ? 'Audited / actual' : y.kind === 'estimate' ? 'Estimate' : 'Projected') + '</small></th>'; }).join('') + '</tr>'; }
  function line(lab, vals, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + esc(lab) + '</td>' + vals.map(function (v) { return '<td class="n">' + (typeof v === 'string' ? esc(v) : fm(v)) + '</td>'; }).join('') + '</tr>'; }
  function forms(r) {
    var A = C.analyse(r), V = A.V, h = '', dpM = C.n(r.dpMargin) / 100;
    function col(f) { return V.map(f); }
    h += head(r, 'Form II: Operating statement') + '<div class="cm-scroll"><table class="cm-tbl">' + yrsHead(r) +
      line(EN.sales, col(function (v) { return v.sales; })) + line(EN.otherinc, col(function (v) { return v.otherinc; })) + line('Total income', col(function (v) { return v.income; }), 'b') +
      ['rm', 'wages', 'power', 'othmfg'].map(function (k) { return line(EN[k], col(function (v) { return v[k]; })); }).join('') + line('Cost of production', col(function (v) { return v.cos; }), 'b') +
      line('Gross profit', col(function (v) { return v.gp; }), 'b') + line(EN.admin, col(function (v) { return v.admin; })) + line(EN.intwc, col(function (v) { return v.intwc; })) + line(EN.inttl, col(function (v) { return v.inttl; })) + line(EN.dep, col(function (v) { return v.dep; })) +
      line('Profit before tax', col(function (v) { return v.pbt; }), 'b') + line(EN.tax, col(function (v) { return v.tax; })) + line('Profit after tax', col(function (v) { return v.pat; }), 'b') + line(EN.drawings, col(function (v) { return v.drawings; })) +
      line('Retained profit', col(function (v) { return v.pat - v.drawings; })) + line('Cash accruals (profit after tax + depreciation)', col(function (v) { return v.cash_accr; }), 'b') + '</table></div></div>';
    h += head(r, 'Form III: Analysis of balance sheet') + '<div class="cm-scroll"><table class="cm-tbl">' + yrsHead(r) + '<tr class="gh"><td colspan="' + (V.length + 1) + '">Liabilities</td></tr>' +
      C.LI.map(function (k) { return line(EN[k], col(function (v) { return v[k]; })); }).join('') + line('Total liabilities', col(function (v) { return v.liab; }), 'b') + '<tr class="gh"><td colspan="' + (V.length + 1) + '">Assets</td></tr>' +
      C.AS.map(function (k) { return line(EN[k], col(function (v) { return v[k]; })); }).join('') + line('Total assets', col(function (v) { return v.assets; }), 'b') + line('Difference (should be nil)', col(function (v) { return v.diff; })) +
      line('Tangible net worth', col(function (v) { return v.tnw; }), 'b') + line('Net working capital', col(function (v) { return v.nwc; })) + '</table></div></div>';
    h += head(r, 'Form IV: Current assets and current liabilities, holding levels') + '<div class="cm-scroll"><table class="cm-tbl">' + yrsHead(r) +
      line('Raw material (days of consumption)', col(function (v) { return v.days.rm == null ? '–' : v.days.rm.toFixed(0); })) + line('Work in progress (days of cost of production)', col(function (v) { return v.days.wip == null ? '–' : v.days.wip.toFixed(0); })) +
      line('Finished goods (days of cost of production)', col(function (v) { return v.days.fg == null ? '–' : v.days.fg.toFixed(0); })) + line('Receivables (days of sales)', col(function (v) { return v.days.debtors == null ? '–' : v.days.debtors.toFixed(0); })) +
      line('Creditors (days of raw material)', col(function (v) { return v.days.creditors == null ? '–' : v.days.creditors.toFixed(0); })) + line('Total current assets', col(function (v) { return v.ca; }), 'b') + line('Current liabilities other than bank', col(function (v) { return v.ocl; })) +
      line('Bank borrowings for working capital', col(function (v) { return v.bankwc; })) + line('Total current liabilities', col(function (v) { return v.cl; }), 'b') + '</table></div></div>';
    h += head(r, 'Form V: Assessment of working capital limit') + '<div class="cm-scroll"><table class="cm-tbl">' + yrsHead(r) + '<tr class="gh"><td colspan="' + (V.length + 1) + '">Second method of lending (Tandon Committee)</td></tr>' +
      line('Total current assets', col(function (v) { return v.ca; })) + line('Current liabilities other than bank borrowing', col(function (v) { return v.ocl; })) + line('Working capital gap', A.L.map(function (l) { return l.wcg; })) +
      line('Minimum stake: 25% of current assets', A.L.map(function (l) { return l.nwc_needed; })) + line('Actual net working capital', A.L.map(function (l) { return l.nwc; })) + line('Maximum permissible bank finance (75% of current assets less other current liabilities)', A.L.map(function (l) { return l.mpbf2; }), 'b') +
      '<tr class="gh"><td colspan="' + (V.length + 1) + '">Turnover method (Nayak Committee, limits up to Rs 5 crore)</td></tr>' + line('Working capital need: 25% of turnover', A.L.map(function (l) { return l.to_need; })) +
      line('Margin from the unit: 5% of turnover', A.L.map(function (l) { return l.to_margin; })) + line('Bank finance: 20% of turnover', A.L.map(function (l) { return l.to_bank; }), 'b') +
      '<tr class="gh"><td colspan="' + (V.length + 1) + '">Drawing power (stock and debtors less creditors, margin ' + fm(dpM * 100, 0) + '%)</td></tr>' +
      line('Drawing power', col(function (v) { return Math.max(0, (v.rmstock + v.wip + v.fgstock + v.debtors - v.creditors) * (1 - dpM)); }), 'b') + '</table></div></div>';
    h += head(r, 'Form VI: Fund flow statement') + '<div class="cm-scroll"><table class="cm-tbl">' + yrsHead(r) + '<tr class="gh"><td colspan="' + (V.length + 1) + '">Long-term sources</td></tr>' +
      [['profit', 'Profit after tax + depreciation'], ['capital', 'Capital brought in'], ['tl', 'Increase in term loans'], ['unsec', 'Increase in unsecured loans'], ['assets', 'Sale of fixed assets / investments']].map(function (x) { return line(x[1], A.FF.map(function (f) { return f ? f.src[x[0]] : '–'; })); }).join('') +
      '<tr class="gh"><td colspan="' + (V.length + 1) + '">Long-term uses</td></tr>' +
      [['capex', 'Fixed assets bought'], ['tl', 'Term loans repaid'], ['unsec', 'Unsecured loans repaid'], ['drawings', 'Drawings / dividend'], ['assets', 'Investments and other non-current assets']].map(function (x) { return line(x[1], A.FF.map(function (f) { return f ? f.use[x[0]] : '–'; })); }).join('') +
      line('Long-term surplus (+) or deficit (-)', A.FF.map(function (f) { return f ? f.lt : '–'; }), 'b') + line('Increase in current assets', A.FF.map(function (f) { return f ? f.dca : '–'; })) +
      line('Increase in current liabilities other than bank', A.FF.map(function (f) { return f ? f.docl : '–'; })) + line('Increase in bank borrowing', A.FF.map(function (f) { return f ? f.dbank : '–'; })) + '</table></div></div>';
    h += head(r, 'Key ratios') + '<div class="cm-scroll"><table class="cm-tbl">' + yrsHead(r) +
      line('Current ratio', col(function (v) { return rt(v.cr); })) + line('Total outside liabilities / tangible net worth', col(function (v) { return rt(v.tol_tnw); })) + line('Debt / equity (long term)', col(function (v) { return rt(v.de); })) +
      line('Interest cover (times)', col(function (v) { return rt(v.icr); })) + line('Net profit to sales (%)', col(function (v) { return rt(v.npm); })) + line('Gross profit to sales (%)', col(function (v) { return rt(v.gpm); })) +
      line('Debt service coverage ratio', A.D.map(rt)) + line('Break-even sales', col(function (v) { return v.bep == null ? '–' : v.bep; })) + line('Break-even as % of sales', col(function (v) { return rt(v.bep_pc); })) +
      '</table></div><p class="cm-foot">Average DSCR over the loan years: <b>' + rt(A.dscrAvg) + '</b>. DSCR = (profit after tax + depreciation + interest on term loan) / (interest on term loan + loan repaid in the year).</p></div>';
    return h + disclaimer();
  }
  function disclaimer() { return '<p class="cm-disc">Prepared with Nivesh Sahayak Bank Loan Reports (cma.niveshsahayak.in) from figures supplied by the borrower. Projections are estimates, not a promise of results. Banks assess loans by their own forms and norms; this is not financial or professional advice.</p>'; }

  /* ---------- project report (English) ---------- */
  function report(r) {
    var u = r.unit, A = C.analyse(r), cs = C.costing(r.cost), s = A.sch, P = A.V.filter(function (v, i) { return r.years[i].kind === 'projected'; }), PY = r.years.filter(function (y) { return y.kind === 'projected'; });
    var U = r.unitOf === 'l' ? 'Rs lakh' : 'Rs', SC = { general: 'Term loan / working capital', mudra: 'Pradhan Mantri MUDRA Yojana', pmegp: 'Prime Minister\'s Employment Generation Programme (PMEGP)', cgtmse: 'Loan under CGTMSE credit guarantee' };
    function row(a, b) { return '<tr><th>' + esc(a) + '</th><td>' + esc(b || '–') + '</td></tr>'; }
    var h = '<div class="cm-sheet"><h2>Project report</h2><p class="cm-sub">' + esc(u.name || 'Name of the unit') + '</p>' +
      '<h3>1. The unit</h3><table class="cm-tbl kv">' + row('Name', u.name) + row('Constitution', u.constitution) + row('Activity', u.activity) + row('Address', u.addr) + row('Promoters', u.promoters) + row('Sector', T('cm.o.' + u.sector)) + row('Date of start', u.start) + row('Employment', u.employment) + row('Bank / branch', u.bank) + row('Loan sought under', SC[u.scheme]) + row('Purpose', u.purpose) + '</table>' +
      '<h3>2. Cost of project and means of finance (' + U + ')</h3><table class="cm-tbl kv">' + C.COST.map(function (k) { return '<tr><th>' + esc(T('cm.c.' + k)) + '</th><td class="n">' + fm(C.n(r.cost[k])) + '</td></tr>'; }).join('') + '<tr class="b"><th>Total cost of project</th><td class="n">' + fm(cs.total) + '</td></tr>' +
      C.MEANS.map(function (k) { return '<tr><th>' + esc(T('cm.c.' + k)) + '</th><td class="n">' + fm(C.n(r.cost[k])) + '</td></tr>'; }).join('') + '<tr class="b"><th>Total means of finance</th><td class="n">' + fm(cs.means) + '</td></tr>' +
      '<tr><th>Promoter\'s share of project cost</th><td class="n">' + fm(cs.ownPc) + '%</td></tr><tr><th>Debt : equity (term loan to own funds and subsidy)</th><td class="n">' + rt(cs.debtEq) + '</td></tr></table>';
    if (P.length) {
      h += '<h3>3. Projected profitability (' + U + ')</h3><div class="cm-scroll"><table class="cm-tbl"><tr><th>Year</th>' + PY.map(function (y) { return '<th>' + esc(y.label) + '</th>'; }).join('') + '</tr>' +
        line('Sales', P.map(function (v) { return v.sales; })) + line('Profit before tax', P.map(function (v) { return v.pbt; })) + line('Profit after tax', P.map(function (v) { return v.pat; })) + line('Cash accruals', P.map(function (v) { return v.cash_accr; })) +
        line('Net profit to sales %', P.map(function (v) { return rt(v.npm); })) + line('Break-even % of sales', P.map(function (v) { return rt(v.bep_pc); })) + '</table></div>';
    }
    if (s.rows.length) {
      h += '<h3>4. Repayment of the term loan</h3><p>Loan ' + fm(C.n(r.tl.amount)) + ' ' + U + ' at ' + esc(r.tl.rate) + '% a year, repaid in ' + esc(r.tl.months) + ' monthly instalments after a moratorium of ' + esc(r.tl.moratorium || '0') + ' months' + (r.tl.method === 'emi' ? ' (equal monthly instalment ' + fm(s.emi) + ')' : ' (equal principal instalments)') + '.</p>' +
        '<div class="cm-scroll"><table class="cm-tbl"><tr><th>Loan year</th><th>Interest</th><th>Principal</th><th>Balance at the end</th><th>DSCR</th></tr>' + s.years.map(function (y, i) { var k = r.years.findIndex(function (x) { return x.kind === 'projected'; }) + i; return '<tr><td>' + (i + 1) + '</td><td class="n">' + fm(y.int) + '</td><td class="n">' + fm(y.prin) + '</td><td class="n">' + fm(y.close) + '</td><td class="n">' + (A.D[k] != null ? rt(A.D[k]) : '–') + '</td></tr>'; }).join('') + '</table></div>' +
        '<p>Average debt service coverage ratio: <b>' + rt(A.dscrAvg) + '</b>.</p>';
    }
    var L = A.L[A.L.length - 1] || {};
    h += '<h3>5. Working capital</h3><p>On the last projected year: working capital gap ' + fm(L.wcg) + ', bank finance by the second method of lending ' + fm(L.mpbf2) + ', and by the turnover method ' + fm(L.to_bank) + ' (' + U + '). The bank decides the limit by its own assessment.</p>' +
      '<h3>6. Conclusion</h3><p>' + esc(A.dscrAvg != null && A.dscrAvg >= 1.25 && !A.issues.some(function (i) { return i.k === 'bs' || i.k === 'cash'; }) ? 'On the figures given, the unit\'s cash accruals cover the interest and repayment of the loan, and the projected balance sheets agree.' : 'Some checks need attention before this report is given to the bank: see the list on the Results tab.') + '</p>' +
      '<p class="cm-sign">Prepared by: ____________________ &nbsp; Date: ____________</p>' + disclaimer() + '</div>';
    return h;
  }

  /* ---------- events ---------- */
  function setPath(o, path, v) { var p = path.split('.'), x = o; for (var i = 0; i < p.length - 1; i++) x = x[p[i]]; x[p[p.length - 1]] = v; }
  root.addEventListener('input', function (e) {
    var p = e.target.getAttribute('data-p'); if (!p) return;
    setPath(rep(), p, e.target.value); save();
    if (tab === 'figs') { var m = /^years\.(\d+)\./.exec(p); if (m) { var td = root.querySelectorAll('[data-diff]')[+m[1]], v = C.calc(rep().years[+m[1]]); if (td) { td.textContent = fm(v.diff); td.className = Math.abs(v.diff) > 1 ? 'bad' : 'okc'; } } }
    if (tab === 'cost') { var cm = $('#cm-costmsg'); if (cm) cm.innerHTML = costMsg(rep(), C.costing(rep().cost)); }
  });
  root.addEventListener('change', function (e) {
    if (e.target.id === 'cm-rep') { cur = e.target.value; save(); shell(); return; }
    if (e.target.id === 'cm-open') { var f = e.target.files[0]; if (!f) return; f.text().then(function (s) { var d = JSON.parse(s), list = d && d.kind === 'ns-cma' ? d.reports : null; if (!list) throw 0; list.forEach(function (x) { x.id = x.id || uid(); store[x.id] = x; cur = x.id; }); save(); shell(); NS.toast(T('cm.restored', { n: list.length })); }).catch(function () { NS.toast(T('cm.badfile')); }); return; }
    var p = e.target.getAttribute('data-p'); if (p && e.target.tagName === 'SELECT') { setPath(rep(), p, e.target.value); save(); if (tab !== 'figs') body(); }
    if (p === 'dpMargin') body();
  });
  root.addEventListener('toggle', function (e) { var d = e.target; if (d && d.getAttribute && d.getAttribute('data-tbbox') === 'cm') boxOpen = d.open; }, true);
  root.addEventListener('click', function (e) {
    var tb = e.target.closest('[data-tab]'); if (tb) { tab = tb.getAttribute('data-tab'); shell(); return; }
    var b = e.target.closest('[data-cm]'); if (!b) return;
    var a = b.getAttribute('data-cm'), r = rep();
    if (a === 'new') { var x = fresh(); store[x.id] = x; cur = x.id; tab = 'unit'; save(); shell(); }
    else if (a === 'copy') { var y = JSON.parse(JSON.stringify(r)); y.id = uid(); y.name = (r.name || '') + ' (2)'; store[y.id] = y; cur = y.id; save(); shell(); }
    else if (a === 'del') { if (!confirm(T('cm.delask'))) return; delete store[cur]; cur = Object.keys(store)[0]; if (!cur) { var z = fresh(); store[z.id] = z; cur = z.id; } save(); shell(); }
    else if (a === 'sample') { var s = sample(); store[s.id] = s; cur = s.id; tab = 'res'; save(); shell(); }
    else if (a === 'bk') { download(new Blob([JSON.stringify({ kind: 'ns-cma', v: 1, at: new Date().toISOString(), reports: Object.keys(store).map(function (k) { return store[k]; }) }, null, 1)], { type: 'application/json' }), 'bank-loan-reports-' + new Date().toISOString().slice(0, 10) + '.nsbiz'); }
    else if (a === 'addy') { var last = r.years[r.years.length - 1], m = /(\d{4})-(\d{2})$/.exec(last ? last.label : ''), lab = m ? (+m[1] + 1) + '-' + String((+m[2] + 1) % 100).padStart(2, '0') : ''; r.years.push(C.blank(lab, 'projected')); save(); body(); }
    else if (a === 'dely') { if (r.years.length > 1) { r.years.pop(); save(); body(); } }
    else if (a === 'project') { r.cost.fa = C.costing(r.cost).fa; var pr = C.project(r); save(); body(); var pm = $('#cm-projmsg'); if (pm) pm.innerHTML = '<p class="' + (pr.length ? 'callout' : 'ok-note') + '">' + esc(pr.length ? pr.map(function (x) { return x === 'nobase' ? T('cm.p.nobase') : T('cm.p.negcash', { y: x.split(':')[1] }); }).join(' ') : T('cm.p.done')) + '</p>'; }
    else if (a === 'print') { window.print(); }
    else if (a === 'xl') { excel(r); }
  });
  function download(blob, name) { var u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = name; document.body.appendChild(l); l.click(); setTimeout(function () { URL.revokeObjectURL(u); l.remove(); }, 1500); }
  function excel(r) {
    if (!NS.xlsx || !NS.xlsx.write) return;
    var A = C.analyse(r), hd = ['Particulars'].concat(r.years.map(function (y) { return y.label + ' (' + y.kind + ')'; }));
    var rows = [hd]; C.ALL.forEach(function (k) { rows.push([EN[k]].concat(r.years.map(function (y) { return C.n(y[k]); }))); });
    var calc = [hd], add = function (l, f) { calc.push([l].concat(A.V.map(function (v, i) { var x = f(v, i); return x == null || !isFinite(x) ? '' : C.r2(x); }))); };
    add('Profit before tax', function (v) { return v.pbt; }); add('Profit after tax', function (v) { return v.pat; }); add('Total current assets', function (v) { return v.ca; }); add('Other current liabilities', function (v) { return v.ocl; });
    add('Working capital gap', function (v) { return v.wcg; }); add('MPBF second method', function (v, i) { return A.L[i].mpbf2; }); add('Turnover method bank finance (20%)', function (v, i) { return A.L[i].to_bank; });
    add('Current ratio', function (v) { return v.cr; }); add('TOL / TNW', function (v) { return v.tol_tnw; }); add('DSCR', function (v, i) { return A.D[i]; }); add('Interest cover', function (v) { return v.icr; }); add('Break-even sales', function (v) { return v.bep; });
    var sch = [['Loan year', 'Interest', 'Principal', 'Balance']].concat(A.sch.years.map(function (y, i) { return [i + 1, C.r2(y.int), C.r2(y.prin), C.r2(y.close)]; }));
    download(NS.xlsx.write([['Figures', rows, [44]], ['Results', calc, [36]], ['Loan schedule', sch]]), (r.unit.name || 'cma-data').replace(/[^\w -]+/g, '') + ' - CMA data.xlsx');
  }
  function sample() {
    var s = fresh(T('cm.samplename'));
    s.unit = { name: 'Sample Steel Fabricators (sample)', constitution: 'Proprietorship', activity: 'Fabrication of steel gates, grills and sheds', sector: 'mfg', area: 'urban', cat: 'general', addr: 'Focal Point, Ludhiana, Punjab', promoters: 'Ram Kumar (sample)', bank: 'Any bank, Ludhiana', purpose: 'New machinery and working capital', scheme: 'general', start: '2019', employment: '12' };
    [0, 1, 2].forEach(function (i) {
      var y = s.years[i], sal = [1800, 2050, 2300][i];
      Object.assign(y, { sales: sal, otherinc: 5, rm: sal * 0.62, wages: sal * 0.08, power: sal * 0.03, othmfg: sal * 0.02, admin: sal * 0.08, intwc: 22, inttl: 0, dep: 25, drawings: 30 });
      var v = C.calc(Object.assign({}, y, { tax: 0 })); y.tax = Math.max(0, v.pbt * 0.25);
      ['sales', 'otherinc', 'rm', 'wages', 'power', 'othmfg', 'admin', 'tax'].forEach(function (k) { y[k] = String(C.r2(+y[k])); });
    });
    var capital = 340;
    [0, 1, 2].forEach(function (i) {
      var y = s.years[i], v0 = C.calc(y); if (i) capital = capital + C.calc(s.years[i - 1]).pat - C.n(s.years[i - 1].drawings);
      y.capital = String(C.r2(capital)); y.tlout = '0'; y.unsec = '40'; y.bankwc = '200'; y.creditors = String(C.r2(C.n(y.rm) * 40 / 365)); y.othcl = '35';
      y.netfa = String(220 - i * 25); y.invest = '0'; y.othnca = '0'; y.rmstock = String(C.r2(C.n(y.rm) * 45 / 365)); y.wip = '20'; y.fgstock = String(C.r2(v0.cos * 15 / 365)); y.debtors = String(C.r2(C.n(y.sales) * 50 / 365)); y.othca = '25';
      var w = C.calc(Object.assign({}, y, { cash: 0 })); y.cash = String(C.r2(w.liab - w.assets));
    });
    s.tl = { amount: '150', rate: '10.5', months: '60', moratorium: '6', method: 'equal' };
    s.cost = { land: '', building: '', machinery: '150', otherfa: '15', prelim: '2', contingency: '8', wcmargin: '25', own: '50', tl: '150', subsidy: '', unsecm: '' };
    s.proj = { growth: '12', wcrate: '10.5', deprate: '15', taxrate: '25', bankwc: '250' };
    s.cost.fa = C.costing(s.cost).fa; C.project(s);
    return s;
  }

  /* ---------- start ---------- */
  try { cur = localStorage.getItem('ns-cma-cur') || ''; } catch (e) {}
  function start(m) {
    store = m && typeof m === 'object' && !Array.isArray(m) ? m : {};
    if (!store[cur]) cur = Object.keys(store)[0] || '';
    if (!cur) { var x = fresh(); store[x.id] = x; cur = x.id; }
    shell();
  }
  NSStore.ready().then(function () { return NSStore.meta('cma-reports'); }).then(start).catch(function () { start(null); });
  document.addEventListener('ns-lang', function () { if (rep()) shell(); });
})();
