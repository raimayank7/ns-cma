/* NSTb (byof2-audit-cma, 28 Nov 2026): a trial balance, a balance sheet + profit and loss sheet, or a fixed asset list from the
   visitor's own file -> the figures the Audit and Accounts Kit (audit.) and Bank Loan Reports (cma.) need. Pure, no screen; runs in the
   browser and in Node (node scripts/test_tbread.js).

   Files read:
   - an Excel / CSV trial balance from Tally, Busy, Marg or any software: one row per ledger with Debit and Credit columns, or one
     closing balance column with Dr / Cr (or minus for credit); headings found by NSTpl.fieldIn, also when they sit on two rows
     ("Closing Balance" over "Debit | Credit", Tally's own Excel export). Rows named like a primary group (Sundry Debtors, Current
     Assets...) are taken as group headings when ledgers follow them, so a detailed trial balance is not counted twice.
   - a balance sheet + profit and loss account in Excel: a name column and one or more amount columns (this year, last year): each
     amount column is one year; total rows are left out.
   - Tally XML: Masters (+ Day Book) export, read by NSTallyIn.collect: the trial balance of ANY year end inside the day book, worked
     out from the ledgers' opening balances and the vouchers (balance sheet ledgers: balance to the year end; income and expense
     ledgers: that year's entries only, earlier years' result goes to capital). Also Tally's "Trial Balance" report saved as XML
     (DSPACCNAME / DSPCLDRAMTA / DSPCLCRAMTA).
   - a fixed asset list (Excel / CSV, any headings) or the Fixed Assets ledgers of a Tally export -> asset rows for NSAudit.register.

   Every ledger is put under one HEAD (Sales, Purchases, Sundry debtors...). The head is guessed from its group (Tally / Busy group names)
   or its name; the visitor can change it, and the screen remembers the choice by ledger name. */
(function (G) {
  'use strict';
  var TP = G.NSTpl || (typeof require === 'function' ? require('./tplcore.js') : null);
  function key(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function t(s) { return String(s == null ? '' : s).trim(); }
  function r2(x) { return Math.round((+x + Number.EPSILON) * 100) / 100; }
  function amt(s) { return TP.amt(s); }

  /* ---------- heads: [key, label, natural side, part] ---------- */
  var HEADS = [
    ['sales', 'Sales / revenue from operations', 'cr', 'pl'], ['otherinc', 'Other income', 'cr', 'pl'], ['invinc', 'Interest and dividend received', 'cr', 'pl'],
    ['purch', 'Purchases', 'dr', 'pl'], ['ostock', 'Opening stock', 'dr', 'pl'], ['wages', 'Direct wages', 'dr', 'pl'], ['power', 'Power and fuel', 'dr', 'pl'],
    ['othmfg', 'Other direct expenses', 'dr', 'pl'], ['admin', 'Administrative, selling and other expenses', 'dr', 'pl'], ['intwc', 'Interest on bank borrowing (CC / OD)', 'dr', 'pl'],
    ['inttl', 'Interest on term loans and other loans', 'dr', 'pl'], ['dep', 'Depreciation', 'dr', 'pl'], ['tax', 'Income tax', 'dr', 'pl'],
    ['capital', 'Capital, reserves and profit and loss account', 'cr', 'bs'], ['drawings', 'Drawings / dividend', 'dr', 'bs'], ['tlout', 'Term loans (secured)', 'cr', 'bs'],
    ['unsec', 'Unsecured loans', 'cr', 'bs'], ['bankwc', 'Bank CC / OD (working capital)', 'cr', 'bs'], ['creditors', 'Sundry creditors', 'cr', 'bs'],
    ['othcl', 'Other current liabilities, duties and taxes, provisions', 'cr', 'bs'], ['netfa', 'Fixed assets (net of depreciation)', 'dr', 'bs'], ['invest', 'Investments', 'dr', 'bs'],
    ['othnca', 'Other non-current assets', 'dr', 'bs'], ['rmstock', 'Closing stock: raw material / goods', 'dr', 'bs'], ['wip', 'Closing stock: work in progress', 'dr', 'bs'],
    ['fgstock', 'Closing stock: finished goods', 'dr', 'bs'], ['debtors', 'Sundry debtors', 'dr', 'bs'], ['othca', 'Loans, advances, deposits, other current assets', 'dr', 'bs'],
    ['cash', 'Cash and bank balances', 'dr', 'bs'], ['skip', 'Leave out (a total or not a ledger)', 'dr', '']
  ];
  var H = {}; HEADS.forEach(function (h) { H[h[0]] = { k: h[0], label: h[1], side: h[2], part: h[3] }; });

  /* ---------- guessing the head ---------- */
  var PRIMARY = /^(capital account|capital|reserves (&|and) surplus|reserves|loans \(liability\)|loans|secured loans|unsecured loans|bank od a\/c|bank od accounts?|bank occ a\/c|bank o\/d accounts?|current liabilities|duties (&|and) taxes|provisions?|provisions\/expenses payable|sundry creditors|fixed assets|investments|current assets|bank accounts|cash-in-hand|cash in hand|deposits \(asset\)|loans (&|and) advances \(asset\)|stock-in-hand|stock in hand|sundry debtors|misc\. expenses \(asset\)|suspense a\/c|suspense account|sales accounts|sales|sale|purchase accounts|purchases?|direct incomes?|indirect incomes?|direct expenses|indirect expenses|income \((direct|indirect)[^)]*\)|expenses \((direct|indirect)[^)]*\)|branch \/ divisions|pre-operative expenses|profit (&|and) loss a\/c|liabilities|assets|income|expenses)$/;
  function isGroupName(s) { return PRIMARY.test(key(s).replace(/\s*\(\d+\)\s*$/, '')); }
  function byGroup(g, nm) {
    g = key(g); if (!g) return '';
    var n = key(nm);
    if (/sundry debtors|trade receivable|debtors/.test(g)) return 'debtors';
    if (/sundry creditors|trade payable|creditors/.test(g)) return 'creditors';
    if (/bank o\.?c\.?c|bank o\/?d|bank od|cash credit|overdraft/.test(g)) return 'bankwc';
    if (/cash[- ]in[- ]hand|bank accounts|^bank$|cash and bank/.test(g)) return 'cash';
    if (/duties|taxes|provisions?|current liabilities|expenses payable/.test(g)) return /income ?tax|current tax/.test(n) && /provision/.test(n) ? 'othcl' : 'othcl';
    if (/capital|reserves|profit (&|and) loss/.test(g)) return /drawing/.test(n) ? 'drawings' : 'capital';
    if (/unsecured/.test(g)) return 'unsec';
    if (/secured loans|loans \(liability\)|^loans$|term loan/.test(g)) return /\b(cc|od|o\/d|cash credit|overdraft)\b/.test(n) ? 'bankwc' : /unsecured|director|partner|relative|friend/.test(n) ? 'unsec' : 'tlout';
    if (/fixed assets|property, plant|ppe/.test(g)) return 'netfa';
    if (/investment/.test(g)) return 'invest';
    if (/misc\. expenses \(asset\)|pre-operative/.test(g)) return 'othnca';
    if (/stock[- ]in[- ]hand|inventor|closing stock/.test(g)) return /opening/.test(n) ? 'ostock' : /work in progress|\bwip\b/.test(n) ? 'wip' : /finished/.test(n) ? 'fgstock' : 'rmstock';
    if (/deposits|loans (&|and) advances|current assets|suspense/.test(g)) return 'othca';
    if (/sales|^sale$|revenue/.test(g) && !/return/.test(g)) return 'sales';
    if (/purchase/.test(g)) return 'purch';
    if (/direct income|income \(direct/.test(g)) return /interest|dividend/.test(n) ? 'invinc' : 'otherinc';
    if (/indirect income|income \(indirect|other income|^income$/.test(g)) return /interest|dividend/.test(n) ? 'invinc' : 'otherinc';
    if (/indirect expenses|expenses \(indirect|^expenses$/.test(g)) return indirectOf(n);
    if (/direct expenses|expenses \(direct|manufactur/.test(g)) return directOf(n);
    return '';
  }
  function directOf(n) { return /wage|labour|labor|salar/.test(n) ? 'wages' : /power|electric|fuel|diesel|coal|gas\b/.test(n) ? 'power' : /opening stock/.test(n) ? 'ostock' : 'othmfg'; }
  function indirectOf(n) { return /depreciation/.test(n) ? 'dep' : /interest/.test(n) ? (/term loan|\btl\b|vehicle loan|car loan|loan/.test(n) && !/\b(cc|od|cash credit|overdraft)\b/.test(n) ? 'inttl' : 'intwc') : /income ?tax|current tax|deferred tax/.test(n) ? 'tax' : 'admin'; }
  /* by the ledger's name only (a plain sheet with no group column, or a balance sheet line) */
  function byName(nm) {
    var n = key(nm);
    if (!n) return '';
    if (/^(total|grand total|sub ?total|gross profit|net profit|net loss|profit for the|loss for the|difference in|balance c\/[fd]|balance b\/[fd]|opening balance$|closing balance$)/.test(n)) return 'skip';
    if (/opening stock|stock as on 1|stock at the beginning/.test(n)) return 'ostock';
    if (/closing stock|stock in hand|stock-in-hand|inventor|stock of goods|stock$/.test(n)) return /work in progress|\bwip\b/.test(n) ? 'wip' : /finished/.test(n) ? 'fgstock' : 'rmstock';
    if (/drawing/.test(n)) return 'drawings';
    if (/capital|reserve|surplus|profit (&|and) loss a\/c|retained earning|share premium|share capital/.test(n)) return 'capital';
    if (/\b(cc|od|o\/d|occ)\b|cash credit|overdraft/.test(n)) return /interest/.test(n) ? 'intwc' : 'bankwc';
    if (/depreciation/.test(n)) return /accumulated|provision for/.test(n) ? 'netfa' : 'dep';
    if (/interest/.test(n)) return /received|receivable|income|on fd|on fixed deposit|on deposit/.test(n) ? (/receivable|accrued/.test(n) ? 'othca' : 'invinc') : /loan|tl\b/.test(n) ? 'inttl' : 'intwc';
    if (/dividend/.test(n)) return /paid|payable|proposed/.test(n) ? 'drawings' : 'invinc';
    if (/term loan|vehicle loan|car loan|machinery loan|secured loan|long[- ]term borrow/.test(n)) return 'tlout';
    if (/unsecured|loan from (director|partner|relative|friend)|director'?s? loan/.test(n)) return 'unsec';
    if (/sundry debtor|trade receivable|debtors|receivable from customer/.test(n)) return 'debtors';
    if (/sundry creditor|trade payable|creditors/.test(n)) return 'creditors';
    if (/gst|tds|tcs|duties|tax payable|provision|outstanding|payable|advance from customer|other current liabilit|statutory due/.test(n)) return /income ?tax|current tax/.test(n) && !/payable|provision/.test(n) ? 'tax' : 'othcl';
    if (/income ?tax|current tax|deferred tax/.test(n)) return 'tax';
    if (/cash|bank|hdfc|icici|sbi|axis|kotak|pnb|canara|baroda|current a\/?c|savings/.test(n)) return 'cash';
    if (/investment|mutual fund|shares in|fixed deposit|\bfd\b/.test(n)) return 'invest';
    if (/plant|machiner|building|furniture|computer|vehicle|motor car|equipment|fixed asset|land|premises|tools|property, plant/.test(n)) return 'netfa';
    if (/deposit|advance|prepaid|loan to|loans and advances|other current asset|input tax|itc|security/.test(n)) return 'othca';
    if (/preliminary|pre-operative|deferred revenue/.test(n)) return 'othnca';
    if (/purchase/.test(n)) return 'purch';
    if (/sales|turnover|revenue from operation|receipts from|fees received|job work (charges )?received/.test(n)) return /return/.test(n) ? 'sales' : 'sales';
    if (/discount received|commission received|rent received|other income|misc(ellaneous)? income|income|profit on sale|received/.test(n)) return 'otherinc';
    if (/wage|labour|labor/.test(n)) return 'wages';
    if (/power|electricity|fuel|diesel|coal/.test(n)) return 'power';
    if (/freight inward|carriage inward|factory|manufactur|consumable|stores|job work|packing material/.test(n)) return 'othmfg';
    if (/expense|salary|salaries|rent|charges|fees|repair|audit|insurance|telephone|printing|stationery|travel|conveyance|advertis|commission|discount|bad debt|donation|office|postage|bonus|staff|freight|loss/.test(n)) return 'admin';
    return '';
  }
  /* -> { k, how: 'saved' | 'group' | 'name' | '' } */
  function guess(line, saved) {
    var nk = key(line.name);
    if (saved && saved[nk] && H[saved[nk]]) return { k: saved[nk], how: 'saved' };
    var g = line.group ? byGroup(line.group, line.name) : '';
    if (g) return { k: g, how: 'group' };
    var n = byName(line.name);
    if (n) return { k: n, how: 'name' };
    return { k: line.dr0 != null && line.net < 0 ? 'othcl' : 'othca', how: '' };
  }

  /* ---------- reading a sheet ---------- */
  var COLS = [
    { k: 'name', h: 'Particulars', need: 1, a: ['particulars', 'ledger', 'ledger name', 'account', 'account name', 'name of ledger', 'name of account', 'name', 'head', 'account head', 'description', 'ledger account', 'a/c name', 'accounts'] },
    { k: 'group', h: 'Group', a: ['group', 'under', 'parent', 'group name', 'primary group', 'account group', 'parent group', 'schedule'] },
    { k: 'dr', h: 'Debit', a: ['debit', 'dr', 'dr.', 'debit amount', 'debit balance', 'closing debit', 'closing balance debit', 'dr amount', 'dr balance', 'debit (rs)', 'debit rs', 'closing dr'] },
    { k: 'cr', h: 'Credit', a: ['credit', 'cr', 'cr.', 'credit amount', 'credit balance', 'closing credit', 'closing balance credit', 'cr amount', 'cr balance', 'credit (rs)', 'credit rs', 'closing cr'] },
    { k: 'bal', h: 'Closing balance', a: ['closing balance', 'balance', 'closing', 'net balance', 'closing bal', 'cl balance', 'cl. balance', 'balance amount'] },
    { k: 'side', h: 'Dr/Cr', a: ['dr/cr', 'dr / cr', 'drcr', 'type', 'side', 'd/c'] }
  ];
  /* heading row: one row, or two rows merged (Tally's "Closing Balance" over "Debit | Credit") */
  function heads(rows) {
    var best = null;
    for (var r = 0; r < Math.min(rows.length, 20); r++) {
      [0, 1].forEach(function (two) {
        if (two && !r) return;
        var row = rows[r] || [], up = two ? rows[r - 1] || [] : [], len = Math.max(row.length, up.length), hs = [];
        for (var i = 0; i < len; i++) {
          var a = t(row[i]), b = t(up[i]);
          hs.push(two && b && a && TP.fieldIn(COLS, b + ' ' + a) ? b + ' ' + a : a || (two ? b : ''));
        }
        var map = {}, n = 0;
        hs.forEach(function (h, i) { var f = TP.fieldIn(COLS, h); if (f && !(f in map)) { map[f] = i; n++; } });
        if (!('name' in map)) { /* Tally's export leaves the first heading empty: the first column is the name when the rest are amounts */
          if (('dr' in map || 'bal' in map) && (map.dr || map.bal) > 0 && !t(hs[0])) { map.name = 0; n++; }
        }
        var score = n + ('dr' in map && 'cr' in map ? 3 : 0) + ('bal' in map ? 2 : 0);
        if ('name' in map && n >= 2 && (!best || score > best.score)) best = { row: r, map: map, heads: hs, score: score };
      });
    }
    return best;
  }
  function looksAmount(v) { v = t(v); return !!v && /^[(\-]?\s*(rs\.?|₹)?\s*[\d,]+(\.\d+)?\s*\)?\s*(dr|cr)?\.?$/i.test(v); }
  function stmtCols(rows) {
    /* a balance sheet / P&L: the name column + the columns where most filled cells are amounts */
    var best = null;
    for (var r = 0; r < Math.min(rows.length, 20); r++) {
      var hs = (rows[r] || []).map(t), below = rows.slice(r + 1, r + 80);
      if (!below.length) continue;
      var nameCol = -1, amtCols = [];
      var width = Math.max.apply(null, below.map(function (x) { return x.length; }).concat([hs.length]));
      for (var c = 0; c < width; c++) {
        var filled = below.filter(function (x) { return t(x[c]); }), nums = filled.filter(function (x) { return looksAmount(x[c]); });
        if (filled.length >= 3 && nums.length >= filled.length * 0.7 && !/note|sch(edule)?\b|ref/i.test(hs[c] || '')) amtCols.push(c);
        else if (nameCol < 0 && filled.length >= 3 && nums.length < filled.length * 0.3) nameCol = c;
      }
      var labelled = amtCols.filter(function (c) { return hs[c]; }).length;
      if (nameCol >= 0 && amtCols.length && (!best || labelled > best.labelled)) best = { row: r, name: nameCol, amts: amtCols, heads: hs, labelled: labelled };
      if (best && best.labelled === amtCols.length && labelled) break;
    }
    return best;
  }
  function yearOf(text) {
    var s = t(text), m = s.match(/(20\d\d)\s*[-\/–]\s*(\d{2,4})/);
    if (m) return +m[1];
    m = s.match(/31[.\-\/ ](0?3|mar[a-z]*)[.\-\/ ,]+(20\d\d)/i);
    if (m) return +m[2] - 1;
    m = s.match(/\b(20\d\d)\b/); if (m) return /^(fy|year)/i.test(s) ? +m[1] : null;
    return null;
  }
  /* one sheet -> { mode: 'tb' | 'stmt', periods: [{ label, fy, lines: [{ name, group, net (Dr - Cr), mov, row }] }], probs, headRow, found } */
  function fromSheet(rows, name) {
    rows = rows || [];
    var L = heads(rows), probs = [];
    if (L && ('dr' in L.map || 'bal' in L.map)) {
      var lines = [], grp = '', pend = null;
      for (var r = L.row + 1; r < rows.length; r++) {
        var x = rows[r] || [], nm = t(x[L.map.name]);
        if (!nm) continue;
        var dr = 'dr' in L.map ? amt(x[L.map.dr]).v : 0, cr = 'cr' in L.map ? amt(x[L.map.cr]).v : 0, net;
        if ('dr' in L.map || 'cr' in L.map) net = Math.abs(dr) - Math.abs(cr);
        /* a closing balance column wins: in a Busy / Marg style "Opening | Debit | Credit | Closing" the Debit and Credit are the year's entries */
        if ('bal' in L.map && (t(x[L.map.bal]) || !('dr' in L.map))) {
          var a = amt(x[L.map.bal]), sd = 'side' in L.map ? key(x[L.map.side]) : a.side;
          net = /^c/.test(sd) ? -Math.abs(a.v) : /^d/.test(sd) ? Math.abs(a.v) : a.v;
        }
        var g = 'group' in L.map ? t(x[L.map.group]) : '';
        var isTot = /^(grand )?total\b|^sub ?total|^difference in opening/i.test(nm);
        if (isTot) continue;
        if (!g && isGroupName(nm)) {   /* a group heading: its own amount is used only when no ledger follows it */
          if (pend && !pend.used && pend.net) lines.push(pend.line);
          grp = nm; pend = { used: false, net: net, line: { name: nm, group: nm, net: r2(net || 0), row: r + 1, isGroup: 1 } };
          continue;
        }
        if (!net && !t(x['dr' in L.map ? L.map.dr : L.map.bal])) continue;
        if (pend) pend.used = true;
        lines.push({ name: nm, group: g || grp, net: r2(net || 0), row: r + 1 });
      }
      if (pend && !pend.used && pend.net) lines.push(pend.line);
      lines.forEach(function (l) { l.mov = l.net; });
      return { mode: 'tb', periods: [{ label: name || 'Trial balance', fy: yearOf(name), lines: lines }], probs: probs, headRow: L.row + 1, heads: L.heads, map: L.map };
    }
    var S = stmtCols(rows);
    if (S) {
      var per = S.amts.map(function (c, i) { var lb = S.heads[c] || (i === 0 ? 'This year' : 'Earlier year ' + i); return { label: lb, fy: yearOf(lb), lines: [] }; });
      for (var q = S.row + 1; q < rows.length; q++) {
        var y = rows[q] || [], ln = t(y[S.name]); if (!ln) continue;
        S.amts.forEach(function (c, i) { var v = amt(y[c]).v; if (!v && !t(y[c])) return; per[i].lines.push({ name: ln, group: '', net: r2(v), mov: r2(v), row: q + 1, stmt: 1 }); });
      }
      return { mode: 'stmt', periods: per, probs: probs, headRow: S.row + 1, heads: S.heads };
    }
    return { mode: '', periods: [], probs: [{ row: 0, msg: 'nohead' }] };
  }

  /* ---------- Tally ---------- */
  var NOPOST = /order|delivery note|receipt note|memorandum|rejection|stock journal|physical stock|material in|material out|attendance|payroll/;
  function tallyTop(M, g) {
    var seen = {}, k = key(g);
    while (k && !seen[k]) { seen[k] = 1; if (isGroupName(k)) return k; var p = M.groups[k]; if (!p) return k; k = key(p.parent); }
    return k;
  }
  function fyOf(d) { var y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 4 ? y : y - 1; }
  function posts(v) {
    var f = v.f || {};
    if (/^yes$/i.test(f.ISCANCELLED || '') || /^yes$/i.test(f.ISOPTIONAL || '') || /^yes$/i.test(f.ISDELETED || '')) return false;
    return !NOPOST.test(key(f.VOUCHERTYPENAME || v.a.VCHTYPE));
  }
  function ymd(s) { s = t(s); return /^\d{8}$/.test(s) ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6) : ''; }
  /* M = NSTallyIn.collect(...) -> { fys: [years with vouchers], company, period(fy) -> { label, fy, lines } } */
  function fromTally(M) {
    var L = {}, fys = {};
    Object.keys(M.ledgers).forEach(function (k) { var l = M.ledgers[k]; L[k] = { name: l.name, group: tallyTop(M, l.parent), open: -TP.num(l.opening), by: {} }; });
    M.vouchers.forEach(function (v) {
      if (!posts(v)) return;
      var d = ymd(v.f.DATE); if (!d) return; var y = fyOf(d); fys[y] = 1;
      v.lines.forEach(function (l) {
        var k = key(l.name); if (!L[k]) L[k] = { name: l.name, group: '', open: 0, by: {} };
        L[k].by[y] = r2((L[k].by[y] || 0) + l.amt);
      });
    });
    var years = Object.keys(fys).map(Number).sort();
    function period(fy) {
      var lines = [], earlier = 0;
      Object.keys(L).forEach(function (k) {
        var l = L[k], upto = l.open, mov = 0;
        Object.keys(l.by).forEach(function (y) { if (+y < fy) upto += l.by[y]; else if (+y === fy) mov += l.by[y]; });
        var line = { name: l.name, group: l.group, net: r2(upto + mov), mov: r2(mov) };
        var g = guess(line);
        if (H[g.k] && H[g.k].part === 'pl') { earlier += upto; line.net = r2(mov); line.before = r2(upto); }
        if (line.net || line.mov || line.before) lines.push(line);
      });
      /* earlier years' income and expenses: the result they left in capital (Tally closes them into Profit & Loss A/c) */
      lines.forEach(function (x) { if (x.before) { x.net = x.mov; } });
      if (Math.abs(earlier) > 0.004) lines.push({ name: 'Profit and loss of earlier years (from the day book)', group: 'reserves & surplus', net: r2(earlier), mov: r2(earlier), made: 1 });
      return { label: (M.company ? M.company + ' ' : '') + fy + '-' + String((fy + 1) % 100).padStart(2, '0'), fy: fy, lines: lines };
    }
    return { fys: years.length ? years : [], company: M.company, period: period, ledgers: Object.keys(L).length, vouchers: M.vouchers.length };
  }
  /* Tally's Trial Balance report saved as XML (Display > Trial Balance > Export > XML) */
  function fromTallyReport(text) {
    var out = [], re = /<DSPACCNAME>([\s\S]*?)<\/DSPACCNAME>\s*<DSPACCINFO>([\s\S]*?)<\/DSPACCINFO>/g, m, grp = '';
    function tag(s, n) { var x = new RegExp('<' + n + '>([\\s\\S]*?)</' + n + '>').exec(s); return x ? x[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim() : ''; }
    while ((m = re.exec(text))) {
      var nm = tag(m[1], 'DSPDISPNAME'), dr = Math.abs(TP.num(tag(m[2], 'DSPCLDRAMTA'))), cr = Math.abs(TP.num(tag(m[2], 'DSPCLCRAMTA')));
      if (!nm) continue;
      out.push([nm, dr ? String(dr) : '', cr ? String(cr) : '']);
    }
    if (!out.length) return null;
    var r = fromSheet([['Particulars', 'Debit', 'Credit']].concat(out), 'Tally trial balance');
    void grp; return r;
  }

  /* ---------- adding up ---------- */
  /* lines + chosen heads -> S (every head, natural sign), plus the figures both sites use. st = { open, close, closeHead } typed stock */
  function sums(lines, heads, st) {
    var S = {}; HEADS.forEach(function (h) { S[h[0]] = 0; });
    var dr = 0, cr = 0;
    lines.forEach(function (l, i) {
      var k = heads[i] || 'skip', v = l.net;
      if (k === 'skip') return;
      if (v > 0) dr += v; else cr -= v;
      S[k] += l.stmt ? v : H[k].side === 'dr' ? v : -v;   /* a statement line is already in its natural sign */
    });
    st = st || {};
    var hasClose = lines.some(function (l, i) { return /^(rmstock|wip|fgstock)$/.test(heads[i]); }), hasOpen = lines.some(function (l, i) { return heads[i] === 'ostock'; });
    var stmt = lines.length && lines.every(function (l) { return l.stmt; });
    if (!hasClose && TP.num(st.close)) S[st.closeHead || 'rmstock'] += TP.num(st.close);
    if (!hasOpen && TP.num(st.open)) S.ostock += TP.num(st.open);
    Object.keys(S).forEach(function (k) { S[k] = r2(S[k]); });
    var stock = S.rmstock + S.wip + S.fgstock;
    var D = {};
    /* a balance sheet + P&L sheet already gives the materials consumed when there is no purchases line */
    D.rm = r2(S.purch + S.ostock - (stmt && !S.purch ? 0 : stock));
    if (stmt && !S.purch) D.rm = 0;
    D.cos = r2(D.rm + S.wages + S.power + S.othmfg);
    D.int = r2(S.intwc + S.inttl);
    D.income = r2(S.sales + S.otherinc + S.invinc);
    D.pbt = r2(D.income - D.cos - S.admin - D.int - S.dep);
    D.pat = r2(D.pbt - S.tax);
    /* trial balance: capital ledgers are before this year's result; a balance sheet's capital line is after it */
    D.equity = r2(stmt ? S.capital - S.drawings : S.capital - S.drawings + D.pat);
    D.stock = r2(stock);
    D.debt = r2(S.tlout + S.unsec + S.bankwc);
    D.ca = r2(stock + S.debtors + S.othca + S.cash);
    D.cl = r2(S.creditors + S.othcl + S.bankwc);
    D.liab = r2(D.equity + S.tlout + S.unsec + S.bankwc + S.creditors + S.othcl);
    D.assets = r2(S.netfa + S.invest + S.othnca + D.ca);
    D.gap = r2(D.liab - D.assets);
    D.dr = r2(dr); D.cr = r2(cr); D.tbgap = r2(dr - cr);
    D.typedStock = !hasClose && !!TP.num(st.close);
    return { S: S, D: D };
  }
  /* -> CMA year figures (cmacore.js field names), as text like the screen keeps them */
  function toCma(X) {
    var S = X.S, D = X.D, o = {
      sales: S.sales, otherinc: S.otherinc + S.invinc, rm: D.rm, wages: S.wages, power: S.power, othmfg: S.othmfg, admin: S.admin,
      intwc: S.intwc, inttl: S.inttl, dep: S.dep, tax: S.tax, drawings: S.drawings, capital: D.equity, tlout: S.tlout, unsec: S.unsec,
      bankwc: S.bankwc, creditors: S.creditors, othcl: S.othcl, netfa: S.netfa, invest: S.invest, othnca: S.othnca, rmstock: S.rmstock,
      wip: S.wip, fgstock: S.fgstock, debtors: S.debtors, othca: S.othca, cash: S.cash
    };
    /* a balance sheet sheet: capital already includes the year's profit, CMA keeps net worth the same way */
    Object.keys(o).forEach(function (k) { o[k] = String(r2(o[k])); });
    return o;
  }
  /* -> the Audit kit's ratio inputs (auditcore.js RK) */
  function toRatios(X) {
    var S = X.S, D = X.D;
    var o = { rev: S.sales, cogs: D.cos, purchases: S.purch, pat: D.pat, ebit: D.pbt + D.int, int: D.int, dep: S.dep, equity: D.equity, debt: D.debt,
      ca: D.ca, cl: D.cl, inv: D.stock, rec: S.debtors, pay: S.creditors, invest: S.invest, invIncome: S.invinc };
    Object.keys(o).forEach(function (k) { o[k] = String(r2(o[k])); });
    return o;
  }
  /* -> cash flow inputs (auditcore.js CFK) from this year (c) and last year (p, may be null) */
  function toCashflow(c, p) {
    var C = c.S, Dc = c.D, o = {};
    o.pbt = Dc.pbt; o.dep = C.dep; o.intExp = Dc.int; o.intInc = C.invinc; o.divInc = 0; o.gainFA = 0;
    o.inv1 = Dc.stock; o.rec1 = C.debtors; o.oca1 = C.othca; o.pay1 = C.creditors; o.ocl1 = C.othcl; o.taxPaid = C.tax; o.cash1 = C.cash;
    o.intPaid = Dc.int; o.divPaid = C.drawings;
    if (p) {
      var P = p.S, Dp = p.D;
      o.inv0 = Dp.stock; o.rec0 = P.debtors; o.oca0 = P.othca; o.pay0 = P.creditors; o.ocl0 = P.othcl; o.cash0 = P.cash;
      var fa = C.netfa - P.netfa + C.dep; o.faBought = Math.max(0, fa); o.faSold = Math.max(0, -fa);
      var iv = C.invest + C.othnca - P.invest - P.othnca; o.invBought = Math.max(0, iv); o.invSold = Math.max(0, -iv);
      var bw = Dc.debt - Dp.debt; o.borrowIn = Math.max(0, bw); o.borrowOut = Math.max(0, -bw);
      o.capitalIn = Math.max(0, Dc.equity - Dp.equity - Dc.pat + C.drawings);
      if (Dc.equity - Dp.equity - Dc.pat + C.drawings < 0) o.divPaid = C.drawings - (Dc.equity - Dp.equity - Dc.pat + C.drawings);
    }
    Object.keys(o).forEach(function (k) { o[k] = String(r2(o[k])); });
    return o;
  }

  /* ---------- fixed asset list ---------- */
  var FCOLS = [
    { k: 'name', h: 'Asset', need: 1, a: ['asset', 'asset name', 'name of asset', 'particulars', 'description', 'item', 'name', 'description of asset', 'asset description', 'ledger', 'ledger name'] },
    { k: 'cls', h: 'Class', a: ['class', 'asset class', 'category', 'type', 'asset type', 'group', 'asset group', 'block', 'nature of asset', 'class of asset', 'asset category'] },
    { k: 'date', h: 'Date put to use', a: ['date put to use', 'put to use', 'put to use on', 'date of put to use', 'date of purchase', 'purchase date', 'date of acquisition', 'acquisition date', 'date', 'capitalisation date', 'capitalization date', 'installation date', 'date of installation', 'date of capitalisation', 'bill date', 'invoice date'] },
    { k: 'cost', h: 'Cost', a: ['cost', 'original cost', 'gross block', 'gross value', 'purchase value', 'purchase cost', 'cost of acquisition', 'amount', 'value', 'opening gross block', 'gross block opening', 'cost price', 'historical cost'] },
    { k: 'add', h: 'Additions in the year', a: ['additions', 'addition', 'additions during the year', 'added', 'additions in the year', 'purchases during the year', 'add', 'additions during year'] },
    { k: 'addDate', h: 'Date of addition', a: ['date of addition', 'addition date', 'additions date', 'date added', 'date of additions'] },
    { k: 'openWdv', h: 'Opening WDV', a: ['opening wdv', 'opening written down value', 'wdv as on 1 april', 'wdv as on 01.04', 'opening net block', 'wdv opening', 'opening balance', 'wdv', 'written down value', 'opening value', 'net block opening', 'book value', 'opening book value', 'opening'] },
    { k: 'saleAmt', h: 'Sale money', a: ['sale value', 'sale amount', 'sold for', 'sale proceeds', 'deletion', 'deletions', 'sales', 'sale', 'disposal value', 'sale price', 'amount realised'] },
    { k: 'saleDate', h: 'Date of sale', a: ['date of sale', 'sale date', 'deletion date', 'sold on', 'date of deletion', 'disposal date', 'date of disposal'] },
    { k: 'life', h: 'Useful life (years)', a: ['life', 'useful life', 'useful life (years)', 'life in years', 'life (years)', 'years'] },
    { k: 'method', h: 'Method', a: ['method', 'depreciation method', 'slm/wdv', 'basis'] },
    { k: 'res', h: 'Residual %', a: ['residual', 'residual %', 'residual value %', 'salvage %', 'scrap %'] },
    { k: 'taxRate', h: 'Income-tax rate %', a: ['it rate', 'tax rate', 'income tax rate', 'income-tax rate %', 'it dep rate', 'rate as per it act', 'rate as per income tax', 'tax depreciation rate', 'block rate', 'it rate %'] }
  ];
  var CLASSWORDS = [
    [/factory (building|shed)|factory$|shed/, 'bfac'], [/building|premises|office (space|flat)|flat|godown|warehouse/, 'brcc'], [/fence|well|tube ?well|boundary wall/, 'fence'],
    [/temporary|wooden structure/, 'temp'], [/server|network|router|switch/, 'server'], [/computer|laptop|desktop|printer|scanner|software|tablet|ups\b/, 'comp'],
    [/motor ?cycle|scooter|moped|bike|two wheeler/, 'bike'], [/on hire|taxi|tempo for hire/, 'hire'], [/car|vehicle|truck|lorry|bus|van|tractor|jeep/, 'car'],
    [/hotel|restaurant|school|cinema/, 'furnh'], [/furniture|fixture|fitting|almirah|table|chair|rack/, 'furn'], [/electric|fan|air ?condition|\bac\b|wiring|generator|inverter|light/, 'elec'],
    [/lab(oratory)? equipment/, 'lab'], [/office equipment|mobile|phone|camera|projector|cctv|fax|photocop|equipment/, 'office'], [/continuous process/, 'pmcp'],
    [/plant|machiner|machine|tools|dies|mould|compressor|boiler|crane|lathe/, 'pm']
  ];
  function classOf(txt, A) {
    var s = key(txt);
    if (!s) return '';
    for (var i = 0; i < (A ? A.CLASSES.length : 0); i++) if (key(A.CLASSES[i][1]) === s || A.CLASSES[i][0] === s) return A.CLASSES[i][0];
    for (var j = 0; j < CLASSWORDS.length; j++) if (CLASSWORDS[j][0].test(s)) return CLASSWORDS[j][1];
    return '';
  }
  function iso(v) { return TP.date(v); }
  /* rows -> { assets: [NSAudit asset], probs: [{ row, msg, name }], skipped, L } ; A = NSAudit (classes, tax blocks); fy = the register year */
  function assetsFromSheet(rows, A, fy, saved) {
    var L = TP.matchCols(rows || [], FCOLS);
    if (saved && L) { var s = TP.sig(L.heads); if (saved[s]) L = { row: L.row, map: saved[s].map, heads: L.heads, remembered: true }; }
    if (!L || !('name' in L.map)) return { assets: [], probs: [{ row: 0, msg: 'nohead' }], L: null };
    var out = [], probs = [], S = A.fyStart(fy), last = new Date(S - 864e5).toISOString().slice(0, 10), skipped = 0;
    var mm = L.map;
    function g(x, k) { return k in mm ? t(x[mm[k]]) : ''; }
    for (var r = L.row + 1; r < rows.length; r++) {
      var x = rows[r] || [], name = g(x, 'name');
      if (!name) continue;
      if (/^(grand )?total\b|^sub ?total/i.test(name)) { skipped++; continue; }
      var cls = classOf(g(x, 'cls'), A) || classOf(name, A), row = r + 1;
      var cost = TP.num(g(x, 'cost')), add = TP.num(g(x, 'add')), ow = g(x, 'openWdv'), date = iso(g(x, 'date')), addDate = iso(g(x, 'addDate')) || (add && !cost && !ow ? date : '');
      if (/\bland\b/i.test(name + ' ' + g(x, 'cls')) && !/building|develop/i.test(name)) { probs.push({ row: row, name: name, msg: 'land' }); skipped++; continue; }
      if (!cls) { cls = 'other'; probs.push({ row: row, name: name, msg: 'noclass' }); }
      var life = g(x, 'life'), meth = /wdv|written|reducing/i.test(g(x, 'method')) ? 'wdv' : 'slm';
      var blk = A.CLASS_BLOCK[cls] || 'pm', tr = g(x, 'taxRate') ? String(TP.num(g(x, 'taxRate'))) : String(A.BRATE[blk]);
      if (cls === 'other' && !life) probs.push({ row: row, name: name, msg: 'nolife' });
      var base = { cls: cls, life: life, method: meth, res: g(x, 'res'), taxBlock: g(x, 'taxRate') ? '' : blk, taxRate: tr, saleDate: '', saleAmt: '', src: 'file', row: row };
      var hasOld = cost || ow;
      if (hasOld && !(add && !ow && !cost)) {
        var a = Object.assign({}, base, { name: name, cost: String(cost || TP.num(ow)), date: date, openWdv: ow ? String(TP.num(ow)) : '' });
        if (!date && ow) { a.date = last; probs.push({ row: row, name: name, msg: 'nodate' }); }
        else if (!date) { probs.push({ row: row, name: name, msg: 'nodatebad' }); skipped++; a = null; }
        if (a && !cost && ow) probs.push({ row: row, name: name, msg: 'nocost' });
        if (a && date && ow && Date.parse(date) >= S) a.openWdv = '';
        if (a) { var sa = TP.num(g(x, 'saleAmt')), sd = iso(g(x, 'saleDate')); if (sa || sd) { a.saleAmt = String(sa); a.saleDate = sd; if (!sd) probs.push({ row: row, name: name, msg: 'nosaledate' }); } out.push(a); }
      }
      if (add) {
        if (!addDate) { probs.push({ row: row, name: name, msg: 'noadddate' }); skipped++; continue; }
        out.push(Object.assign({}, base, { name: name + (hasOld ? ' (addition)' : ''), cost: String(add), date: addDate, openWdv: '' }));
      }
      if (!hasOld && !add) { probs.push({ row: row, name: name, msg: 'noamt' }); skipped++; }
    }
    return { assets: out, probs: probs, skipped: skipped, L: L };
  }
  /* Tally: every ledger under Fixed Assets -> one asset (WDV at the year start) + one per addition in the year; credits that are not
     depreciation entries are sales */
  function assetsFromTally(M, A, fy) {
    var out = [], probs = [], S = A.fyStart(fy), E = A.fyEnd(fy), last = new Date(S - 864e5).toISOString().slice(0, 10);
    var fa = {};
    Object.keys(M.ledgers).forEach(function (k) { var l = M.ledgers[k], g = tallyTop(M, l.parent); if (/fixed assets/.test(g)) fa[k] = { name: l.name, parent: l.parent, wdv: -TP.num(l.opening), adds: [], sale: 0, saleDate: '' }; });
    M.vouchers.forEach(function (v) {
      if (!posts(v)) return;
      var d = ymd(v.f.DATE); if (!d) return; var tm = Date.parse(d + 'T00:00:00Z');
      var isDep = v.lines.some(function (l) { return /depreciation/i.test(l.name); });
      v.lines.forEach(function (l) {
        var a = fa[key(l.name)]; if (!a) return;
        if (tm < S) { a.wdv += l.amt; return; }
        if (tm > E) return;
        if (l.amt > 0) a.adds.push({ amt: l.amt, date: d });
        else if (!isDep) { a.sale += -l.amt; a.saleDate = d; }
      });
    });
    Object.keys(fa).forEach(function (k) {
      var a = fa[k], cls = classOf(a.parent, A) || classOf(a.name, A) || 'other', blk = A.CLASS_BLOCK[cls] || 'pm';
      var base = { cls: cls, life: '', method: 'slm', res: '', taxBlock: blk, taxRate: String(A.BRATE[blk]), src: 'tally' };
      if (/\bland\b/i.test(a.name) && !/building/i.test(a.name)) { probs.push({ name: a.name, msg: 'land' }); return; }
      if (cls === 'other') probs.push({ name: a.name, msg: 'noclass' });
      if (r2(a.wdv) > 0) { out.push(Object.assign({}, base, { name: a.name, cost: String(r2(a.wdv)), date: last, openWdv: String(r2(a.wdv)), saleAmt: a.sale ? String(r2(a.sale)) : '', saleDate: a.sale ? a.saleDate : '' })); probs.push({ name: a.name, msg: 'tallyold' }); }
      else if (a.sale) probs.push({ name: a.name, msg: 'salenowdv' });
      a.adds.forEach(function (x) { out.push(Object.assign({}, base, { name: a.name + ' (added ' + x.date.split('-').reverse().join('-') + ')', cost: String(r2(x.amt)), date: x.date, openWdv: '', saleAmt: '', saleDate: '' })); });
    });
    return { assets: out, probs: probs, ledgers: Object.keys(fa).length };
  }

  /* ---------- sample files (made up: "Sharma Steel Works (sample)") ---------- */
  function sample() {
    function tb(fy, k) {   /* k scales the year: last year about 85% of this year */
      function a(x) { return Math.round(x * k / 1000) * 1000; }
      var L = [
        ['Capital Account', null], ['Capital A/c - Ramesh Sharma', 0, fy === 2025 ? 1450000 : 1200000], ['Drawings - Ramesh Sharma', a(300000), 0],
        ['Loans (Liability)', null], ['HDFC Bank Term Loan', 0, fy === 2025 ? 800000 : 1000000], ['Loan from relatives (unsecured)', 0, 200000],
        ['Bank OD A/c', null], ['SBI Cash Credit A/c', 0, a(950000)],
        ['Sundry Creditors', null], ['Gupta Traders', 0, a(620000)], ['Bansal Metals', 0, a(410000)],
        ['Duties & Taxes', null], ['GST Payable', 0, a(85000)], ['TDS Payable', 0, a(15000)],
        ['Provisions', null], ['Audit Fees Payable', 0, 30000],
        ['Fixed Assets', null], ['Plant and Machinery', fy === 2025 ? 1450000 : 1300000, 0], ['Furniture and Fixtures', fy === 2025 ? 120000 : 135000, 0], ['Computers', fy === 2025 ? 80000 : 60000, 0],
        ['Investments', null], ['Fixed Deposit with SBI', 200000, 0],
        ['Sundry Debtors', null], ['Mehta Enterprises', a(740000), 0], ['Kapoor and Sons', a(510000), 0],
        ['Loans & Advances (Asset)', null], ['Advance to suppliers', a(60000), 0], ['Security deposit (electricity)', 40000, 0],
        ['Cash-in-Hand', null], ['Cash', a(35000), 0], ['Bank Accounts', null], ['ICICI Bank Current A/c', a(115000), 0],
        ['Stock-in-Hand', null], ['Opening Stock', fy === 2025 ? 900000 : 780000, 0],
        ['Sales Accounts', null], ['Sales - Local', 0, a(9600000)], ['Sales - Interstate', 0, a(2400000)],
        ['Purchase Accounts', null], ['Purchases', fy === 2025 ? 9200000 : 7500000, 0],
        ['Direct Expenses', null], ['Wages', a(650000), 0], ['Power and Fuel', a(310000), 0], ['Freight Inward', a(140000), 0],
        ['Indirect Incomes', null], ['Interest on FD', 0, 14000], ['Discount Received', 0, a(26000)],
        ['Indirect Expenses', null], ['Salaries', a(420000), 0], ['Rent', 240000, 0], ['Interest on Cash Credit', a(105000), 0], ['Interest on Term Loan', fy === 2025 ? 92000 : 110000, 0],
        ['Depreciation', fy === 2025 ? 210000 : 190000, 0], ['Bank Charges', a(12000), 0], ['Office Expenses', a(118000), 0]
      ];
      var dr = 0, cr = 0; L.forEach(function (x) { if (x[1] != null) { dr += x[1]; cr += x[2]; } });
      L[1][2] += dr - cr;   /* the opening capital balances the made-up figures */
      var rows = [['Sharma Steel Works (sample)'], ['Trial Balance', '', ''], ['1-Apr-' + fy + ' to 31-Mar-' + (fy + 1), '', ''], ['Particulars', 'Closing Balance', ''], ['', 'Debit', 'Credit']];
      L.forEach(function (x) { rows.push(x[1] == null ? [x[0], '', ''] : ['  ' + x[0], x[1] ? String(x[1]) : '', x[2] ? String(x[2]) : '']); });
      rows.push(['Grand Total', String(Math.max(dr, cr)), String(Math.max(dr, cr))]);
      return rows;
    }
    var assets = [['Fixed asset register (sample)'], ['Asset', 'Class', 'Date put to use', 'Cost', 'Opening WDV', 'Additions', 'Date of addition', 'Sale value', 'Date of sale'],
      ['CNC lathe machine', 'Plant and machinery', '15-06-2021', '850000', '612000', '', '', '', ''],
      ['Shearing machine', 'Machinery', '02/09/2019', '4,20,000', '2,52,000', '', '', '', ''],
      ['Welding sets', 'Plant & Machinery', '2025-10-12', '', '', '1,80,000', '12-10-2025', '', ''],
      ['Office furniture', 'Furniture and fittings', '01-04-2020', '2,10,000', '1,26,000', '', '', '', ''],
      ['Laptops (2)', 'Computers', '10-Jan-2024', '1,20,000', '80,000', '', '', '', ''],
      ['Old delivery van', 'Vehicles', '20-05-2018', '6,50,000', '1,95,000', '', '', '1,50,000', '30-11-2025'],
      ['Air conditioner', 'Electrical', '05-03-2026', '', '', '48,000', '05-03-2026', '', ''],
      ['Land at Focal Point', 'Land', '01-04-2015', '15,00,000', '15,00,000', '', '', '', ''],
      ['Total', '', '', '', '', '', '', '', '']];
    return { tb2025: tb(2025, 1), tb2024: tb(2024, 0.85), assets: assets };
  }

  var API = { sample: sample, HEADS: HEADS, H: H, COLS: COLS, FCOLS: FCOLS, key: key, guess: guess, byGroup: byGroup, byName: byName, isGroupName: isGroupName, fromSheet: fromSheet, fromTally: fromTally,
    fromTallyReport: fromTallyReport, sums: sums, toCma: toCma, toRatios: toRatios, toCashflow: toCashflow, classOf: classOf, assetsFromSheet: assetsFromSheet, assetsFromTally: assetsFromTally, yearOf: yearOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.NSTb = API;
})(typeof window !== 'undefined' ? window : this);
