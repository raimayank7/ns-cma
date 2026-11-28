/* NSTbUi (byof2-audit-cma, 28 Nov 2026): the "bring your own file" boxes of audit.niveshsahayak.in and cma.niveshsahayak.in.
   - tbPanel: drop trial balance(s) (Tally XML / Excel / CSV from Tally, Busy, Marg...) or a balance sheet + P&L Excel -> check what was
     read, choose which year each one is, put each ledger under a head (guessed; the choice is remembered on this device in the data
     home, meta 'tb-heads', and used next time on both sites) -> the site fills its own figures (onFill).
   - assetPanel: drop a fixed asset list (Excel / CSV, any headings) or a Tally export -> rows checked -> replace or add to the register.
   Reading: tbread.js (NSTb), tplcore.js (NSTpl), tallyin.js (NSTallyIn), SheetJS (engine/vendor, offline after the first visit).
   Everything stays in this browser. Screen words: NS.t('tbf.*') (English only for now). */
(function () {
  'use strict';
  var NS = window.NS, TB = window.NSTb, TI = window.NSTallyIn;
  if (!NS || !TB) return;
  var esc = NS.esc, XLJS = '/assets/vendor/xlsx-0.20.3.full.min.js';
  function t(k, v) { return NS.t('tbf.' + k, v); }
  function m(v) { return Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  var HEADS = {}, LKEY = 'ns-tb-heads';
  try { HEADS = JSON.parse(localStorage.getItem(LKEY) || '{}'); } catch (e) {}
  var ready = (window.NSStore ? NSStore.ready().then(function () { return NSStore.meta('tb-heads'); }).then(function (h) { if (h && typeof h === 'object') HEADS = Object.assign({}, h, HEADS); }) : Promise.resolve()).catch(function () {});
  var saveT;
  function keep() { clearTimeout(saveT); saveT = setTimeout(function () { try { localStorage.setItem(LKEY, JSON.stringify(HEADS)); } catch (e) {} if (window.NSStore) NSStore.meta('tb-heads', HEADS).catch(function () {}); }, 400); }

  /* ---------- reading files ---------- */
  function readOne(f) {
    var name = f.name || 'file';
    return f.arrayBuffer().then(function (buf) {
      var b = new Uint8Array(buf);
      var head = new TextDecoder(b[0] === 0xFF && b[1] === 0xFE ? 'utf-16le' : 'utf-8').decode(b.subarray(0, 4000));
      if (/\.xml$/i.test(name) || /<ENVELOPE|<TALLYMESSAGE/i.test(head)) {
        var txt = TI ? TI.decode(b) : new TextDecoder().decode(b);
        if (/<DSPACCNAME/i.test(txt)) { var rep = TB.fromTallyReport(txt); if (rep) return [{ name: name, kind: 'tbrep', read: rep }]; }
        if (!TI) throw new Error('tally');
        return [{ name: name, kind: 'tally', M: TI.collect([b]) }];
      }
      var csv = /\.(csv|txt)$/i.test(name) || !(b[0] === 0x50 && b[1] === 0x4B) && !(b[0] === 0xD0 && b[1] === 0xCF);
      return NS.loadJs(XLJS, '').then(function () {
        var X = window.XLSX, wb = csv ? X.read(new TextDecoder().decode(buf), { type: 'string', raw: true }) : X.read(buf, { type: 'array', cellDates: false });
        return wb.SheetNames.map(function (sn) {
          var rows = X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: '' }).map(function (r) { return r.map(function (c) { return c == null ? '' : String(c).trim(); }); }).filter(function (r) { return r.some(Boolean); });
          return { name: csv || wb.SheetNames.length === 1 ? name : name + ' · ' + sn, kind: 'sheet', rows: rows };
        });
      }, function () {   /* offline before the first visit: the small reader (.xlsx first sheet, .csv) */
        return NS.loadLazy(['xlsx.js']).then(function () { return NS.xlsx.read(f); }).then(function (rows) { return [{ name: name, kind: 'sheet', rows: rows }]; });
      });
    });
  }
  function readAll(files) {
    var all = [];
    return [].slice.call(files || []).reduce(function (p, f) { return p.then(function () { return readOne(f).then(function (l) { all = all.concat(l); }, function (e) { all.push({ name: f.name, kind: 'bad', why: e && e.message === 'xls' ? t('noxls') : t('noread') }); }); }); }, Promise.resolve()).then(function () { return all; });
  }
  function dropBox(id, lead, extra) {
    return '<div class="tbf-drop" data-tbdrop="' + id + '" tabindex="-1"><input type="file" multiple accept=".xlsx,.xls,.csv,.txt,.xml" hidden data-tbfile="' + id + '">' +
      '<p>' + esc(lead) + '</p><div class="row"><button type="button" class="btn primary sm" data-tb="pick" data-ic="upload">' + esc(t('pick')) + '</button>' +
      '<button type="button" class="btn sm" data-tb="sample">' + esc(t('sample')) + '</button><button type="button" class="btn sm" data-tb="blank" data-ic="download">' + esc(t('blank')) + '</button>' + (extra || '') + '</div>' +
      '<p class="soft">' + esc(t('private')) + '</p></div>';
  }
  function wire(el, P) {
    if (el._tbw) return; el._tbw = 1;
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-tb]'); if (!b || !el.contains(b)) return;
      var a = b.getAttribute('data-tb');
      if (a === 'pick') { var inp = el.querySelector('[data-tbfile]'); if (inp) inp.click(); }
      else P.act(a, b, e);
    });
    el.addEventListener('change', function (e) {
      if (e.target.hasAttribute('data-tbfile')) { var fl = e.target.files; if (fl && fl.length) P.files(fl); e.target.value = ''; return; }
      P.change(e);
    });
    el.addEventListener('input', function (e) { if (P.input) P.input(e); });
    ['dragenter', 'dragover'].forEach(function (ev) { el.addEventListener(ev, function (e) { var d = e.target.closest('.tbf-drop'); if (!d) return; e.preventDefault(); d.classList.add('on'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { el.addEventListener(ev, function (e) { var d = e.target.closest('.tbf-drop'); if (!d) return; e.preventDefault(); d.classList.remove('on'); if (ev === 'drop' && e.dataTransfer && e.dataTransfer.files.length) P.files(e.dataTransfer.files); }); });
  }
  function dl(blob, name) { var u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = name; document.body.appendChild(l); l.click(); setTimeout(function () { URL.revokeObjectURL(u); l.remove(); }, 1500); }
  function xl(sheets, name) { return NS.loadLazy ? NS.loadLazy(['xlsx.js']).then(function () { dl(NS.xlsx.write(sheets), name); }) : Promise.resolve(); }

  /* ================= trial balance ================= */
  var STS = {};
  function fyl(y) { return y + '-' + String((y + 1) % 100).padStart(2, '0'); }
  /* opts: { key, targets: [{ id, label, fy }], fy, onFill(list of { target, X, period }), what: words for the fill button, unit: divide by } */
  function tbPanel(el, opts) {
    var ST = STS[opts.key] = STS[opts.key] || { periods: [], only: true, page: 0, msg: '' };
    ST.opts = opts;
    var P = {
      files: function (fl) { el.querySelector('.tbf-out').innerHTML = '<p class="soft" role="status">' + esc(t('reading')) + '</p>'; ready.then(function () { return readAll(fl); }).then(function (srcs) { add(srcs); }); },
      act: function (a, b) {
        if (a === 'sample') { var S = TB.sample(); ready.then(function () { add([{ name: t('sname', { y: '2025-26' }), kind: 'sheet', rows: S.tb2025, st: { close: '1050000' } }, { name: t('sname', { y: '2024-25' }), kind: 'sheet', rows: S.tb2024, st: { close: '900000' } }], true); }); }
        else if (a === 'blank') xl([['Trial balance', [['Particulars', 'Group', 'Debit', 'Credit'], ['Capital A/c', 'Capital Account', '', '500000'], ['Sales', 'Sales Accounts', '', '2400000'], ['Purchases', 'Purchase Accounts', '1800000', ''], ['Cash', 'Cash-in-Hand', '50000', '']], [34, 26, 16, 16]]], 'trial-balance-format.xlsx');
        else if (a === 'clear') { ST.periods = []; ST.msg = ''; draw(); }
        else if (a === 'only') { ST.only = !ST.only; ST.page = 0; draw(); }
        else if (a === 'pg') { ST.page = +b.getAttribute('data-p'); draw(); }
        else if (a === 'fill') fill();
      },
      change: function (e) {
        var x = e.target, pi = x.getAttribute('data-tbp');
        if (x.hasAttribute('data-tbhead')) { var k = x.getAttribute('data-tbhead'); HEADS[k] = x.value; keep(); ST.periods.forEach(function (p) { p.lines.forEach(function (l, i) { if (TB.key(l.name) === k) p.heads[i] = x.value; }); }); sums(); draw(true); return; }
        if (pi != null && x.hasAttribute('data-tbtarget')) { ST.periods[+pi].target = x.value; draw(true); return; }
        if (pi != null && x.hasAttribute('data-tbst')) { ST.periods[+pi].st[x.getAttribute('data-tbst')] = x.value; sums(); draw(true); }
      }
    };
    function add(srcs, isSample) {
      var bad = [];
      srcs.forEach(function (s) {
        if (s.kind === 'bad') { bad.push(s.name + ': ' + s.why); return; }
        if (s.kind === 'tally') {
          var T = TB.fromTally(s.M); if (!T.fys.length) { bad.push(s.name + ': ' + t('notally')); return; }
          T.fys.forEach(function (y) { var p = T.period(y); push(s.name, p.label, y, p.lines, 'tally', {}); });
          return;
        }
        var r = s.kind === 'tbrep' ? s.read : TB.fromSheet(s.rows, s.name);
        if (!r.periods.length) { bad.push(s.name + ': ' + t('nohead')); return; }
        r.periods.forEach(function (p) { var lab = r.mode === 'stmt' ? s.name + ' · ' + p.label : s.name; push(s.name, lab, p.fy != null ? p.fy : TB.yearOf(s.name), p.lines, r.mode, s.st || {}, r.headRow); });
      });
      ST.msg = bad.join('\n'); ST.page = 0;
      if (isSample) ST.periods = ST.periods.filter(function (p) { return p.sample; });
      autoTargets(); sums(); draw();
      var o = el.querySelector('.tbf-out'); if (o && o.scrollIntoView) o.scrollIntoView({ block: 'start', behavior: 'smooth' });
      function push(src, label, fy, lines, mode, st, headRow) {
        ST.periods.push({ src: src, label: label, fy: fy, lines: lines, mode: mode, st: { open: st.open || '', close: st.close || '', closeHead: st.closeHead || '' }, headRow: headRow, target: '', sample: !!isSample,
          heads: lines.map(function (l) { return TB.guess(l, HEADS).k; }), how: lines.map(function (l) { return TB.guess(l, HEADS).how; }) });
      }
    }
    function autoTargets() {
      var T = ST.opts.targets, used = {};
      ST.periods.forEach(function (p) { if (p.target && T.some(function (x) { return String(x.id) === String(p.target); })) used[p.target] = 1; });
      /* by year first */
      ST.periods.forEach(function (p) { if (p.target || p.fy == null) return; var h = T.filter(function (x) { return x.fy === p.fy && !used[x.id]; })[0]; if (h) { p.target = String(h.id); used[h.id] = 1; } });
      /* then the newest file into the first free target in order */
      /* then a file with no year in it: the first target still free (a year that is not in the targets stays unused) */
      ST.periods.forEach(function (p) { if (p.target) return; var h = p.fy == null ? T.filter(function (x) { return !used[x.id]; })[0] : null; if (h) { p.target = String(h.id); used[h.id] = 1; } else p.target = 'no'; });
    }
    function sums() { ST.periods.forEach(function (p) { p.X = TB.sums(p.lines, p.heads, p.st); }); }
    function headSel(k, v) { return '<select data-tbhead="' + esc(k) + '" aria-label="' + esc(t('head')) + '">' + TB.HEADS.map(function (h) { return '<option value="' + h[0] + '"' + (h[0] === v ? ' selected' : '') + '>' + esc(t('h.' + h[0])) + '</option>'; }).join('') + '</select>'; }
    function draw(keepScroll) {
      var h = dropBox(opts.key, opts.lead || t('tblead'), ST.periods.length ? '<button type="button" class="btn sm" data-tb="clear">' + esc(t('clear')) + '</button>' : '');
      h += '<div class="tbf-out" aria-live="polite">';
      if (ST.msg) h += '<p class="callout">' + esc(ST.msg).replace(/\n/g, '<br>') + '</p>';
      if (ST.periods.length) {
        h += '<h4 class="tbf-st"><span>2</span>' + esc(t('s2')) + '</h4>';
        ST.periods.forEach(function (p, i) {
          var D = p.X.D, S = p.X.S, needStock = !p.heads.some(function (k) { return /^(rmstock|wip|fgstock)$/.test(k); }) && p.mode !== 'stmt';
          h += '<div class="tbf-per card"><p><b>' + esc(p.label) + '</b> <span class="soft">' + esc(t('lines', { n: p.lines.length })) + (p.headRow ? ' · ' + esc(t('headrow', { r: p.headRow })) : '') + '</span></p>' +
            '<div class="fgrid"><div class="f"><label>' + esc(t('usefor')) + '</label><select data-tbp="' + i + '" data-tbtarget><option value="no">' + esc(t('nouse')) + '</option>' + opts.targets.map(function (x) { return '<option value="' + esc(String(x.id)) + '"' + (String(x.id) === p.target ? ' selected' : '') + '>' + esc(x.label) + '</option>'; }).join('') + '</select></div>' +
            (needStock ? '<div class="f"><label>' + esc(t('cstock')) + '</label><input data-tbp="' + i + '" data-tbst="close" inputmode="decimal" value="' + esc(p.st.close) + '"></div>' : '') +
            (needStock && !p.heads.some(function (k) { return k === 'ostock'; }) ? '<div class="f"><label>' + esc(t('ostock')) + '</label><input data-tbp="' + i + '" data-tbst="open" inputmode="decimal" value="' + esc(p.st.open) + '"></div>' : '') + '</div>' +
            '<table class="tbf-kv"><tr><th>' + esc(t('k.sales')) + '</th><td class="n">' + m(S.sales) + '</td></tr><tr><th>' + esc(t('k.pbt')) + '</th><td class="n">' + m(D.pbt) + '</td></tr>' +
            '<tr><th>' + esc(t('k.nw')) + '</th><td class="n">' + m(D.equity) + '</td></tr>' +
            (p.mode !== 'stmt' ? '<tr><th>' + esc(t('k.dr')) + '</th><td class="n">' + m(D.dr) + '</td></tr><tr><th>' + esc(t('k.cr')) + '</th><td class="n">' + m(D.cr) + '</td></tr>' : '') +
            '<tr class="' + (Math.abs(D.gap) > 1 ? 'bad' : '') + '"><th>' + esc(t('k.gap')) + '</th><td class="n">' + m(D.gap) + '</td></tr></table>' +
            (p.mode !== 'stmt' && Math.abs(D.tbgap) > 1 ? '<p class="callout">' + esc(t('tbgap', { g: m(D.tbgap) })) + '</p>' : '') +
            (Math.abs(D.gap) > 1 && Math.abs(D.tbgap) <= 1 ? '<p class="callout">' + esc(needStock && !TB.key(p.st.close) ? t('gapstock') : t('gap')) + '</p>' : '') + '</div>';
        });
        /* every ledger once, with its head */
        var all = {}, rows = [];
        ST.periods.forEach(function (p, pi) { p.lines.forEach(function (l, i) { var k = TB.key(l.name); if (all[k]) return; all[k] = 1; rows.push({ k: k, l: l, head: p.heads[i], how: p.how[i], amt: l.net }); }); });
        rows.forEach(function (r) { if (HEADS[r.k]) { r.head = HEADS[r.k]; r.how = 'saved'; } });
        var check = rows.filter(function (r) { return r.how === '' || r.how === 'name'; }), show = ST.only ? check : rows, PER = 100, pages = Math.ceil(show.length / PER);
        h += '<h4 class="tbf-st"><span>3</span>' + esc(t('s3')) + '</h4><p class="soft">' + esc(t('s3n', { a: rows.length, c: check.length })) + '</p>' +
          '<p><button type="button" class="btn sm" data-tb="only">' + esc(ST.only ? t('showall') : t('showcheck')) + '</button></p>';
        if (show.length) {
          h += '<div class="cm-scroll"><table class="cm-grid tbf-map"><thead><tr><th scope="col">' + esc(t('c.led')) + '</th><th scope="col">' + esc(t('c.grp')) + '</th><th scope="col">' + esc(t('c.amt')) + '</th><th scope="col">' + esc(t('c.head')) + '</th></tr></thead><tbody>' +
            show.slice(ST.page * PER, ST.page * PER + PER).map(function (r) { return '<tr><th scope="row">' + esc(r.l.name) + (r.how === '' ? ' <span class="pill warn">' + esc(t('unsure')) + '</span>' : '') + '</th><td>' + esc(r.l.group || '') + '</td><td class="n">' + m(Math.abs(r.amt)) + ' ' + (r.l.stmt ? '' : r.amt >= 0 ? 'Dr' : 'Cr') + '</td><td>' + headSel(r.k, r.head) + '</td></tr>'; }).join('') + '</tbody></table></div>';
          if (pages > 1) { h += '<p class="row">'; for (var g = 0; g < pages; g++) h += '<button type="button" class="btn sm' + (g === ST.page ? ' primary' : '') + '" data-tb="pg" data-p="' + g + '">' + (g + 1) + '</button>'; h += '</p>'; }
        } else h += '<p class="ok-note">' + esc(t('allsure')) + '</p>';
        var go = ST.periods.filter(function (p) { return p.target && p.target !== 'no'; });
        h += '<h4 class="tbf-st"><span>4</span>' + esc(t('s4')) + '</h4><p class="soft">' + esc(opts.fillNote || '') + '</p><p><button type="button" class="btn primary" data-tb="fill"' + (go.length ? '' : ' disabled') + '>' + esc(opts.what || t('fill')) + '</button></p>';
      }
      h += '</div>';
      var y = window.scrollY; el.innerHTML = h; if (keepScroll) window.scrollTo(0, y);
    }
    function fill() {
      var seen = {}, list = [];
      ST.periods.forEach(function (p) { if (!p.target || p.target === 'no' || seen[p.target]) return; seen[p.target] = 1; list.push({ target: p.target, X: p.X, period: p }); });
      if (list.length) opts.onFill(list);
    }
    wire(el, P);
    draw();
    return P;
  }

  /* ================= fixed asset list ================= */
  var AST = {};
  /* opts: { key, fy, A (NSAudit), count (assets already in the register), onFill(assets, how 'replace' | 'add') } */
  function assetPanel(el, opts) {
    var ST = AST[opts.key] = AST[opts.key] || { res: null };
    ST.opts = opts;
    var P = {
      files: function (fl) { el.querySelector('.tbf-out').innerHTML = '<p class="soft" role="status">' + esc(t('reading')) + '</p>'; readAll(fl).then(function (s) { take(s); }); },
      act: function (a) {
        if (a === 'sample') take([{ name: t('aname'), kind: 'sheet', rows: TB.sample().assets }]);
        else if (a === 'blank') xl([['Fixed assets', [TB.FCOLS.map(function (c) { return c.h; }), ['CNC lathe machine', 'Plant and machinery', '15-06-2021', '850000', '', '', '612000', '', '', '', 'SLM', '5', '15']], TB.FCOLS.map(function () { return 18; })]], 'fixed-asset-list-format.xlsx');
        else if (a === 'clear') { ST.res = null; draw(); }
        else if (a === 'areplace' || a === 'aadd') { if (!ST.res || !ST.res.assets.length) return; if (a === 'areplace' && opts.count && !confirm(t('askreplace', { n: opts.count }))) return; var list = ST.res.assets; ST.res = null; opts.onFill(list.map(function (x) { var o = Object.assign({}, x); delete o.src; delete o.row; return o; }), a === 'aadd' ? 'add' : 'replace'); }
      },
      change: function () {}
    };
    function take(srcs) {
      var out = { assets: [], probs: [], names: [], bad: [] };
      srcs.forEach(function (s) {
        if (s.kind === 'bad') { out.bad.push(s.name + ': ' + s.why); return; }
        var r = s.kind === 'tally' ? TB.assetsFromTally(s.M, opts.A, opts.fy) : s.kind === 'sheet' ? TB.assetsFromSheet(s.rows, opts.A, opts.fy) : { assets: [], probs: [{ msg: 'nohead' }] };
        if (s.kind === 'sheet' && !r.L) { out.bad.push(s.name + ': ' + t('anohead')); return; }
        if (s.kind === 'tally' && !r.ledgers) { out.bad.push(s.name + ': ' + t('notallyfa')); return; }
        out.names.push(s.name); out.assets = out.assets.concat(r.assets); r.probs.forEach(function (p) { p.file = s.name; out.probs.push(p); });
      });
      ST.res = out; draw();
    }
    function draw() {
      var h = dropBox(opts.key, t('alead'), ST.res ? '<button type="button" class="btn sm" data-tb="clear">' + esc(t('clear')) + '</button>' : '') + '<div class="tbf-out" aria-live="polite">';
      var R = ST.res;
      if (R) {
        if (R.bad.length) h += '<p class="callout">' + esc(R.bad.join('\n')).replace(/\n/g, '<br>') + '</p>';
        if (R.assets.length || R.probs.length) {
          var cls = {}; opts.A.CLASSES.forEach(function (c) { cls[c[0]] = c[1]; });
          h += '<h4 class="tbf-st"><span>2</span>' + esc(t('as2')) + '</h4><p>' + esc(t('aread', { n: R.assets.length, f: R.names.join(', '), y: fyl(opts.fy) })) + '</p>';
          if (R.probs.length) h += '<details class="tbf-probs"' + (R.probs.length < 8 ? ' open' : '') + '><summary>' + esc(t('aprobs', { n: R.probs.length })) + '</summary><ul>' + R.probs.map(function (p) { return '<li>' + (p.row ? esc(t('row', { r: p.row })) + ' ' : '') + '<b>' + esc(p.name || '') + '</b>: ' + esc(t('ap.' + p.msg)) + '</li>'; }).join('') + '</ul></details>';
          if (R.assets.length) {
            h += '<div class="cm-scroll"><table class="cm-tbl"><tr><th>' + esc(t('c.asset')) + '</th><th>' + esc(t('c.cls')) + '</th><th>' + esc(t('c.date')) + '</th><th>' + esc(t('c.cost')) + '</th><th>' + esc(t('c.wdv')) + '</th><th>' + esc(t('c.sale')) + '</th></tr>' +
              R.assets.slice(0, 200).map(function (a) { return '<tr><td>' + esc(a.name) + '</td><td>' + esc(cls[a.cls] || a.cls) + '</td><td>' + esc(a.date ? NS.fmtDate ? NS.fmtDate(a.date) : a.date : '') + '</td><td class="n">' + m(a.cost) + '</td><td class="n">' + (a.openWdv ? m(a.openWdv) : '–') + '</td><td>' + (a.saleAmt ? m(a.saleAmt) + (a.saleDate ? ' · ' + esc(NS.fmtDate ? NS.fmtDate(a.saleDate) : a.saleDate) : '') : '') + '</td></tr>'; }).join('') + '</table></div>' +
              (R.assets.length > 200 ? '<p class="soft">' + esc(t('more', { n: R.assets.length - 200 })) + '</p>' : '') +
              '<h4 class="tbf-st"><span>3</span>' + esc(t('as3')) + '</h4><p class="row"><button type="button" class="btn primary" data-tb="areplace">' + esc(t('areplace')) + '</button>' + (opts.count ? '<button type="button" class="btn" data-tb="aadd">' + esc(t('aadd', { n: opts.count })) + '</button>' : '') + '</p><p class="soft">' + esc(t('anote')) + '</p>';
          }
        }
      }
      el.innerHTML = h + '</div>';
    }
    wire(el, P);
    draw();
    return P;
  }

  window.NSTbUi = { tbPanel: tbPanel, assetPanel: assetPanel, fyl: fyl };
})();
