/* Bank loan reports (cma.niveshsahayak.in): pure calculations, no screen. Used by cma.js and by node scripts/test_cma.js.
   A report = { unit:{...}, years:[{label, kind:'actual'|'estimate'|'projected', <figures>}], proj:{...}, tl:{...}, cost:{...} }.
   Figures are typed in one unit (rupees or lakh: the screen only shows the label). Nothing here is a bank's own rule book:
   banks use their own forms and norms; the methods below are the common ones (sources in the guide pages):
   - turnover method (Nayak Committee, RBI MSME FAQ): working capital need 25% of projected turnover, bank finance at least 20%,
     promoter margin 5%, for limits up to Rs 5 crore;
   - second method of lending (Tandon Committee): bank finance = 75% of current assets - current liabilities other than bank borrowing. */
(function (root) {
  'use strict';
  var PL = ['sales', 'otherinc', 'rm', 'wages', 'power', 'othmfg', 'admin', 'intwc', 'inttl', 'dep', 'tax', 'drawings'];
  var LI = ['capital', 'tlout', 'unsec', 'bankwc', 'creditors', 'othcl'];
  var AS = ['netfa', 'invest', 'othnca', 'rmstock', 'wip', 'fgstock', 'debtors', 'othca', 'cash'];
  var ALL = PL.concat(LI, AS);
  function n(v) { var x = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(x) ? x : 0; }
  function r2(x) { return Math.round((+x + Number.EPSILON) * 100) / 100; }
  function div(a, b) { return b ? a / b : null; }
  function blank(label, kind) { var y = { label: label || '', kind: kind || 'projected' }; ALL.forEach(function (k) { y[k] = ''; }); return y; }

  /* the derived figures of one year */
  function calc(y, prev) {
    var v = {}; ALL.forEach(function (k) { v[k] = n(y[k]); });
    v.income = v.sales + v.otherinc;
    v.cos = v.rm + v.wages + v.power + v.othmfg;                         // cost of production (stock change ignored: typed consumption)
    v.gp = v.sales - v.cos;
    v.int = v.intwc + v.inttl;
    v.pbt = v.income - v.cos - v.admin - v.int - v.dep;
    v.pat = v.pbt - v.tax;
    v.cash_accr = v.pat + v.dep;
    v.ca = v.rmstock + v.wip + v.fgstock + v.debtors + v.othca + v.cash;
    v.ocl = v.creditors + v.othcl;                                         // current liabilities other than bank borrowing
    v.cl = v.ocl + v.bankwc;
    v.tnw = v.capital;
    v.liab = v.capital + v.tlout + v.unsec + v.cl;
    v.assets = v.netfa + v.invest + v.othnca + v.ca;
    v.diff = r2(v.liab - v.assets);
    v.nwc = v.ca - v.cl;
    v.wcg = v.ca - v.ocl;                                                  // working capital gap
    v.tol = v.tlout + v.unsec + v.cl;
    v.cr = div(v.ca, v.cl);
    v.tol_tnw = div(v.tol, v.tnw);
    v.de = div(v.tlout + v.unsec, v.tnw);
    v.icr = div(v.pbt + v.int, v.int);
    v.npm = div(v.pat * 100, v.sales);
    v.gpm = div(v.gp * 100, v.sales);
    v.days = {
      rm: div(v.rmstock * 365, v.rm), wip: div(v.wip * 365, v.cos), fg: div(v.fgstock * 365, v.cos),
      debtors: div(v.debtors * 365, v.sales), creditors: div(v.creditors * 365, v.rm)
    };
    /* break-even: costs that move with sales vs costs that do not */
    var variable = v.rm + v.power + v.othmfg, fixed = v.wages + v.admin + v.int + v.dep, contrib = v.sales - variable;
    v.bep = contrib > 0 ? fixed / contrib * v.sales : null;
    v.bep_pc = v.bep != null && v.sales ? v.bep * 100 / v.sales : null;
    return v;
  }

  /* MPBF (second method) and turnover method for one year */
  function limits(v) {
    var mpbf2 = 0.75 * v.ca - v.ocl, mpbf1 = 0.75 * (v.ca - v.ocl);
    return {
      wcg: v.wcg, mpbf1: mpbf1, mpbf2: mpbf2,
      to_need: 0.25 * v.sales, to_bank: 0.20 * v.sales, to_margin: 0.05 * v.sales,
      nwc_needed: 0.25 * v.ca, nwc: v.nwc, nwc_ok: v.nwc >= 0.25 * v.ca - 0.5
    };
  }

  /* term loan: equal principal instalments or equal monthly instalments (EMI), after a moratorium (interest is paid in it) */
  function schedule(tl) {
    var P = n(tl.amount), r = n(tl.rate) / 1200, N = Math.round(n(tl.months)), M = Math.round(n(tl.moratorium)), emi = tl.method === 'emi';
    var rows = [], bal = P, inst = 0;
    if (!P || !N) return { rows: rows, years: [], emi: 0 };
    if (emi) inst = r ? P * r * Math.pow(1 + r, N) / (Math.pow(1 + r, N) - 1) : P / N;
    for (var m = 1; m <= M + N; m++) {
      var i = bal * r, p = 0;
      if (m > M) p = emi ? Math.min(bal, inst - i) : Math.min(bal, P / N);
      bal = bal - p; if (bal < 0.005) bal = 0;
      rows.push({ m: m, int: i, prin: p, bal: bal });
    }
    var years = [];
    rows.forEach(function (x) { var k = Math.floor((x.m - 1) / 12); years[k] = years[k] || { int: 0, prin: 0, close: 0 }; years[k].int += x.int; years[k].prin += x.prin; years[k].close = x.bal; });
    return { rows: rows, years: years, emi: inst };
  }

  /* fill the projected years from the last actual or estimated year: growth, cost shares of sales, holding days, loan schedule.
     Cash is the balancing figure, so every projected balance sheet agrees. Returns the problems found (negative cash). */
  function project(rep) {
    var Y = rep.years, P = rep.proj || {}, base = -1, out = [];
    Y.forEach(function (y, i) { if (y.kind !== 'projected') base = i; });
    if (base < 0) return ['nobase'];
    var b = calc(Y[base]), sch = schedule(rep.tl || {}), share = function (k) { return b.sales ? b[k] / b.sales : 0; };
    var g = n(P.growth) / 100, wcr = n(P.wcrate) / 100, dr = n(P.deprate) / 100, tr = n(P.taxrate) / 100, ti = 0;
    var dd = { rm: n(P.rmdays), fg: n(P.fgdays), wip: n(P.wipdays), debtors: n(P.debtordays), creditors: n(P.creditordays) };
    ['rm', 'fg', 'wip', 'debtors', 'creditors'].forEach(function (k) { if (!P[k + 'days'] && P[k + 'days'] !== 0) dd[k] = b.days[k] || 0; });
    var prev = b;
    for (var i = base + 1; i < Y.length; i++) {
      var y = Y[i], s = sch.years[ti] || { int: 0, prin: 0, close: 0 }, capex = n(y.capex), capin = n(y.capin), newfa = ti === 0 ? n((rep.cost || {}).fa) : 0;
      if (y.kind !== 'projected') continue;
      var x = {};
      x.sales = prev.sales * (1 + g);
      x.otherinc = prev.otherinc;
      ['rm', 'wages', 'power', 'othmfg', 'admin'].forEach(function (k) { x[k] = x.sales * share(k); });
      x.dep = (prev.netfa + newfa + capex) * dr;
      x.inttl = s.int + (b.tlout ? b.inttl : 0);   // interest on loans already running is kept at the last year's figure
      x.bankwc = P.bankwc === '' || P.bankwc == null ? prev.bankwc : n(P.bankwc);
      x.intwc = x.bankwc * wcr;
      x.drawings = prev.drawings;
      var cosx = x.rm + x.wages + x.power + x.othmfg, pbt = x.sales + x.otherinc - cosx - x.admin - x.intwc - x.inttl - x.dep;
      x.tax = pbt > 0 ? pbt * tr : 0;
      var pat = pbt - x.tax;
      x.netfa = prev.netfa + newfa + capex - x.dep;
      x.invest = prev.invest; x.othnca = prev.othnca; x.othca = prev.othca; x.othcl = prev.othcl; x.unsec = prev.unsec;
      x.tlout = b.tlout + s.close;   // loans of the last actual year are carried as they are; the new loan follows its schedule
      x.capital = prev.capital + capin + pat - x.drawings + (ti === 0 ? n((rep.cost || {}).own) + n((rep.cost || {}).subsidy) : 0);
      x.rmstock = x.rm * dd.rm / 365; x.wip = cosx * dd.wip / 365; x.fgstock = cosx * dd.fg / 365;
      x.debtors = x.sales * dd.debtors / 365; x.creditors = x.rm * dd.creditors / 365;
      var liab = x.capital + x.tlout + x.unsec + x.bankwc + x.creditors + x.othcl;
      var other = x.netfa + x.invest + x.othnca + x.rmstock + x.wip + x.fgstock + x.debtors + x.othca;
      x.cash = liab - other;
      if (x.cash < 0) out.push('negcash:' + (y.label || i));
      ALL.forEach(function (k) { if (x[k] != null) y[k] = String(r2(x[k])); });
      prev = calc(y); ti++;
    }
    return out;
  }

  /* fund flow between two years (Form VI): long-term sources and uses, and the change in working capital they pay for */
  function fundflow(a, b) {
    var src = { profit: b.pat + b.dep, capital: Math.max(0, b.capital - a.capital - b.pat + b.drawings), tl: Math.max(0, b.tlout - a.tlout), unsec: Math.max(0, b.unsec - a.unsec), assets: Math.max(0, a.netfa - b.netfa - b.dep) + Math.max(0, a.invest - b.invest) + Math.max(0, a.othnca - b.othnca) };
    var use = { capex: Math.max(0, b.netfa - a.netfa + b.dep), tl: Math.max(0, a.tlout - b.tlout), unsec: Math.max(0, a.unsec - b.unsec), drawings: b.drawings + Math.max(0, a.capital - b.capital + b.pat - b.drawings), assets: Math.max(0, b.invest - a.invest) + Math.max(0, b.othnca - a.othnca) };
    var S = 0, U = 0; Object.keys(src).forEach(function (k) { S += src[k]; }); Object.keys(use).forEach(function (k) { U += use[k]; });
    var dca = b.ca - a.ca, docl = b.ocl - a.ocl, dbank = b.bankwc - a.bankwc;
    return { src: src, use: use, S: S, U: U, lt: S - U, dca: dca, docl: docl, dbank: dbank, check: r2((S - U) - (dca - docl - dbank)) };
  }

  /* DSCR: (profit after tax + depreciation + term loan interest) / (term loan interest + principal repaid) */
  function dscr(v, s) {
    var num = v.pat + v.dep + v.inttl, den = v.inttl + (s ? s.prin : 0);
    return den ? num / den : null;
  }

  function analyse(rep) {
    var Y = rep.years || [], V = [], sch = schedule(rep.tl || {}), firstP = -1, issues = [];
    Y.forEach(function (y, i) { V.push(calc(y, V[i - 1])); if (firstP < 0 && y.kind === 'projected') firstP = i; });
    var D = V.map(function (v, i) { var k = firstP < 0 ? -1 : i - firstP; return k >= 0 ? dscr(v, sch.years[k]) : (v.inttl ? dscr(v, null) : null); });
    var dsN = 0, dsD = 0;
    V.forEach(function (v, i) { if (firstP >= 0 && i >= firstP) { var s = sch.years[i - firstP]; dsN += v.pat + v.dep + v.inttl; dsD += v.inttl + (s ? s.prin : 0); } });
    var avg = dsD ? dsN / dsD : null;
    V.forEach(function (v, i) {
      var l = Y[i].label || ('#' + (i + 1));
      if (Math.abs(v.diff) > 1) issues.push({ k: 'bs', y: l, v: v.diff });
      if (v.cash < 0) issues.push({ k: 'cash', y: l });
      if (v.cr != null && v.cr < 1.33 && v.bankwc) issues.push({ k: 'cr', y: l, v: v.cr });
      if (v.tnw <= 0 && (v.liab || v.assets)) issues.push({ k: 'tnw', y: l });
      if (v.tol_tnw != null && v.tol_tnw > 3) issues.push({ k: 'tol', y: l, v: v.tol_tnw });
    });
    if (avg != null && avg < 1.25) issues.push({ k: 'dscr', v: avg });
    var FF = V.map(function (v, i) { return i ? fundflow(V[i - 1], v) : null; });
    FF.forEach(function (f, i) { if (f && Math.abs(f.check) > 1 && Math.abs(V[i].diff) <= 1 && Math.abs(V[i - 1].diff) <= 1) issues.push({ k: 'ff', y: Y[i].label, v: f.check }); });
    return { V: V, L: V.map(limits), D: D, dscrAvg: avg, sch: sch, FF: FF, issues: issues };
  }

  /* project cost and means of finance, with the scheme limits we could read from the official pages */
  var COST = ['land', 'building', 'machinery', 'otherfa', 'prelim', 'contingency', 'wcmargin'];
  var MEANS = ['own', 'tl', 'subsidy', 'unsecm'];
  function costing(c) {
    var t = 0, m = 0; COST.forEach(function (k) { t += n(c[k]); }); MEANS.forEach(function (k) { m += n(c[k]); });
    var fa = n(c.land) + n(c.building) + n(c.machinery) + n(c.otherfa);
    return { total: t, means: m, gap: r2(t - m), fa: fa, ownPc: t ? n(c.own) * 100 / t : 0, debtEq: n(c.own) + n(c.subsidy) ? n(c.tl) / (n(c.own) + n(c.subsidy)) : null };
  }
  /* PMMY (Mudra): Shishu up to 50,000; Kishore to 5 lakh; Tarun to 10 lakh; Tarun Plus 10 to 20 lakh, only for borrowers who repaid a Tarun loan
     (Department of Financial Services, effective 24 Oct 2024). PMEGP: project cost up to 50 lakh (manufacturing) / 20 lakh (business or service);
     own contribution 10% general, 5% special category; margin money subsidy 15% urban / 25% rural general, 25% / 35% special (KVIC scheme). */
  function mudraCat(amtRupees) {
    var a = n(amtRupees);
    if (a <= 0) return '';
    if (a <= 50000) return 'shishu'; if (a <= 500000) return 'kishore'; if (a <= 1000000) return 'tarun'; if (a <= 2000000) return 'tarunplus'; return 'over';
  }
  function pmegp(c, sector, cat, area) {
    var C = costing(c), cap = sector === 'mfg' ? 5000000 : 2000000, own = cat === 'special' ? 5 : 10;
    var sub = cat === 'special' ? (area === 'rural' ? 35 : 25) : (area === 'rural' ? 25 : 15);
    return { cap: cap, ownMin: own, subsidyPc: sub, subsidy: C.total * sub / 100, overCap: C.total > cap, ownShort: C.ownPc < own - 0.001 };
  }

  var API = { PL: PL, LI: LI, AS: AS, ALL: ALL, COST: COST, MEANS: MEANS, n: n, r2: r2, blank: blank, calc: calc, limits: limits, schedule: schedule, project: project, fundflow: fundflow, dscr: dscr, analyse: analyse, costing: costing, mudraCat: mudraCat, pmegp: pmegp };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.NSCma = API;
})(this);
