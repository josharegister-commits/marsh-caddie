'use strict';
// Bets, strokes, spoken scores, launch monitor files and the results PDF. No screen code here, so it can be tested alone.
// ctx = { si:[18 hole handicaps], hcp:{id:number}, sc:{id:[18 scores, null or 'X' for picked up]}, names:{id:text} }
const Games = (() => {
  const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
  const num = v => v === 'X' ? 99 : v;
  // n strokes over some holes, hardest first, going round again if there are more strokes than holes
  const alloc = (n, si, from = 0, to = 18) => {
    const o = Array(18).fill(0), r = range(from, to).sort((a, b) => si[a] - si[b]);
    for (let i = 0; i < Math.max(0, Math.round(n || 0)); i++) o[r[i % r.length]]++;
    return o;
  };
  // strokes each player gets, by hole
  const strokesFor = (g, ids, ctx) => {
    const o = {}; ids.forEach(i => o[i] = Array(18).fill(0));
    if (g.mode === 'set' && o[g.to]) { const f = alloc(g.f, ctx.si, 0, 9), b = alloc(g.b9, ctx.si, 9, 18); o[g.to] = f.map((v, i) => v + b[i]); }
    if (g.mode === 'hcp') { const h = ids.map(i => +ctx.hcp[i] || 0), low = Math.min(...h); ids.forEach((id, i) => o[id] = alloc(h[i] - low, ctx.si)); }
    return o;
  };
  // d > 0 means the first side is ahead. A bet closes once the lead is bigger than the holes left.
  const run = (res, from, to) => {
    let d = 0, n = 0;
    for (let h = from; h < to; h++) {
      const r = res(h); if (r == null) continue;
      d += r; n++; const left = to - from - n;
      if (Math.abs(d) > left) return { d, n, left, done: true };
    }
    return { d, n, left: to - from - n, done: n === to - from };
  };
  const segs = (g, res) => {
    const b = g.bets || [0, 0, 0], L = [];
    const add = (label, from, to, bet) => { if (bet > 0) L.push({ label, from, to, bet, ...run(res, from, to) }); };
    [['Front 9', 0, 9, b[0]], ['Back 9', 9, 18, b[1]]].forEach(([label, from, to, bet]) => {
      add(label, from, to, bet);
      if (g.auto && bet > 0) {
        let d = 0;
        for (let h = from; h < to; h++) { const r = res(h); if (r == null) break; d += r; if (Math.abs(d) >= 2 && h + 1 < to) { add('Press, ' + (h + 2) + ' to ' + to, h + 1, to, bet); d = 0; } }
      }
    });
    (g.presses || []).forEach(p => add('Press, ' + (p.from + 1) + ' to ' + p.to, p.from, p.to, p.bet));
    add('Overall', 0, 18, b[2]);
    return L;
  };
  const best = (ids, st, ctx, h) => { const v = ids.map(i => ctx.sc[i]?.[h]); return v.some(x => x == null) ? null : Math.min(...v.map((x, k) => num(x) - (x === 'X' ? 0 : st[ids[k]][h]))); };
  const duel = (A, B, st, ctx) => h => { const a = best(A, st, ctx, h), b = best(B, st, ctx, h); return a == null || b == null ? null : Math.sign(b - a); };
  const idsOf = g => g.type === 'match' ? [g.a, g.b] : g.type === 'team' ? [...g.A, ...g.B] : g.ids;
  // One game: pays(a, b, dollars) is called when b owes a
  const play = (g, ctx) => {
    const ids = idsOf(g), st = strokesFor(g, ids, ctx), nm = a => a.map(i => ctx.names[i]).join(' and '), pays = [], pay = (a, b, v) => { if (v) pays.push(v > 0 ? [a, b, v] : [b, a, -v]); };
    const out = { g, ids, st, pays, bets: [], holes: null, note: '', title: '' };
    if (g.type === 'match' || g.type === 'team') {
      const A = g.type === 'match' ? [g.a] : g.A, B = g.type === 'match' ? [g.b] : g.B, res = duel(A, B, st, ctx);
      out.title = nm(A) + ' v ' + nm(B); out.A = A; out.B = B; out.holes = range(0, 18).map(res); out.bets = segs(g, res);
      for (const b of out.bets) { const v = Math.sign(b.d) * b.bet; A.forEach((a, i) => pay(a, B[i], v)); }
      out.done = out.bets.every(b => b.done);
      out.note = g.mode === 'set' ? `${ctx.names[g.to]} gets ${g.f} on the front and ${g.b9} on the back` : g.mode === 'hcp' ? 'Strokes by handicap' : 'Straight up';
    } else if (g.type === 'skins') {
      out.title = 'Skins'; out.won = {}; ids.forEach(i => out.won[i] = 0); out.list = []; let pot = 1, h = 0;
      for (; h < 18; h++) {
        const v = ids.map(i => best([i], st, ctx, h)); if (v.some(x => x == null)) break;
        const m = Math.min(...v), w = ids.filter((_, i) => v[i] === m);
        if (w.length === 1 && m < 90) { out.won[w[0]] += pot; out.list.push({ h, id: w[0], n: pot }); ids.forEach(i => i !== w[0] && pay(w[0], i, pot * g.bet)); pot = 1; } else if (g.carry !== false) pot++;
      }
      out.pot = pot; out.thru = h; out.done = h === 18; out.note = g.mode === 'hcp' ? 'Strokes by handicap' : 'Straight up';
    } else if (g.type === 'wolf') {
      out.title = 'Wolf'; out.pts = {}; ids.forEach(i => out.pts[i] = 0); let n = 0;
      for (let h = 0; h < 18; h++) {
        const w = ids[h % ids.length], p = g.picks?.[h]; if (p == null) continue;
        const mine = p === 'lone' || !ids.includes(p) || p === w ? [w] : [w, p], rest = ids.filter(i => !mine.includes(i)), r = duel(mine, rest, st, ctx)(h);
        if (r == null) continue; n++;
        if (r > 0) mine.forEach(i => out.pts[i] += mine.length === 1 ? 4 : 2); else if (r < 0) rest.forEach(i => out.pts[i] += mine.length === 1 ? 1 : 3);
      }
      ids.forEach((a, i) => ids.slice(i + 1).forEach(b => pay(a, b, (out.pts[a] - out.pts[b]) * g.bet)));
      out.thru = n; out.done = n === 18; out.note = g.mode === 'hcp' ? 'Strokes by handicap' : 'Straight up';
    }
    return out;
  };
  const tally = (games, ctx) => {
    const list = games.map(g => play(g, ctx)), net = {}, pair = {};
    for (const p of list) { p.ids.forEach(i => net[i] ??= 0); for (const [a, b, v] of p.pays) { net[a] += v; net[b] -= v; const k = a < b ? a + '|' + b : b + '|' + a; pair[k] = (pair[k] || 0) + (a < b ? v : -v); } }
    return { list, net, pair, done: list.length > 0 && list.every(p => p.done) };
  };
  // fewest payments that square everyone
  const settle = net => {
    const w = Object.entries(net).filter(x => x[1] > .004).map(x => [...x]).sort((a, b) => b[1] - a[1]), l = Object.entries(net).filter(x => x[1] < -.004).map(x => [x[0], -x[1]]).sort((a, b) => b[1] - a[1]), o = [];
    while (w.length && l.length) { const v = Math.min(w[0][1], l[0][1]); o.push({ from: +l[0][0], to: +w[0][0], v }); w[0][1] -= v; l[0][1] -= v; if (w[0][1] < .005) w.shift(); if (l[0][1] < .005) l.shift(); }
    return o;
  };
  const usd = v => '$' + (Math.abs(v % 1) < .005 ? Math.abs(Math.round(v)) : Math.abs(v).toFixed(2)), signed = v => (v > .004 ? '+' : v < -.004 ? '-' : '') + usd(v);
  const says = (b, A, B, names) => { const w = b.d > 0 ? A : B, n = w.map(i => names[i]).join(' and '); return !b.n ? ['Not started', ''] : !b.d ? b.done ? ['Tied', 'no money'] : ['Even', 'thru ' + b.n] : [n, b.done ? (b.left ? Math.abs(b.d) + ' & ' + b.left : Math.abs(b.d) + ' up') : Math.abs(b.d) + ' up, thru ' + b.n]; };

  // "Sam 4, Alex five, Pat picked up", "everyone par", "me bogey"
  const WORD = { one: 1, won: 1, two: 2, to: 2, too: 2, three: 3, tree: 3, four: 4, for: 4, fore: 4, five: 5, six: 6, seven: 7, eight: 8, ate: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const REL = { par: 0, birdie: -1, birdy: -1, bird: -1, eagle: -2, bogey: 1, bogie: 1, bogy: 1, double: 2, triple: 3, quad: 4, quadruple: 4 };
  const near = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; const d = [...Array(a.length + 1)].map((_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1])); return d[a.length][b.length] <= 1; };
  const hear = (text, players, par, meId) => {
    const t = text.toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' '), out = {}; let who = [];
    const first = p => p.name.toLowerCase().split(/\s+/)[0], find = w => players.find(p => first(p) === w) || (w.length > 3 && !(w in WORD) && !(w in REL) ? players.find(p => first(p).length > 3 && near(first(p), w)) : null);
    const put = v => { who.forEach(i => out[i] = v); who = []; };
    for (let i = 0; i < t.length; i++) {
      const w = t[i], p = find(w);
      if (p) { who.push(p.id); continue; }
      if (/^(me|i|my|mine)$/.test(w) && meId != null) { who.push(meId); continue; }
      if (/^(everyone|everybody|all)$/.test(w)) { who = players.map(q => q.id); continue; }
      if (!who.length) continue;
      if (w === 'picked' || w === 'x' || w === 'pickup') { put('X'); continue; }
      if (w in REL) { put(Math.max(1, par + REL[w])); if (t[i + 1] === 'bogey' || t[i + 1] === 'bogie') i++; continue; }
      // "to" and "for" only count as numbers when a player was just named and no number follows
      const n = /^\d{1,2}$/.test(w) ? +w : WORD[w]; if (n == null) continue;
      const nx = t[i + 1]; if ((w === 'to' || w === 'for') && nx && (/^\d{1,2}$/.test(nx) || nx in WORD || nx in REL)) continue;
      if (n >= 1 && n <= 15) put(n);
    }
    return out;
  };

  // Launch monitor CSV: finds the header row, the club and carry columns, and the middle carry for each club
  const clubName = s => {
    const c = String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); if (!c) return null;
    if (/^(d|dr|1w|driver|1 wood)$/.test(c) || /driver/.test(c)) return 'Driver';
    if (/hyb|rescue|^hy ?\d|^\d ?h$|^h ?\d$/.test(c)) return 'Hybrid';
    let m = c.match(/^([357]) ?(w|wood)$|^w ?([357])$|^([357]) wood/); if (m) { const n = m[1] || m[3] || m[4]; return n === '3' ? '3W' : '5W'; }
    m = c.match(/^([4-9]) ?(i|iron)$|^i ?([4-9])$|^iron ?([4-9])$|^([4-9]) iron/); if (m) return (m[1] || m[3] || m[4] || m[5]) + 'i';
    if (/^(pw|p)$|pitch/.test(c)) return 'PW'; if (/^(gw|aw|uw|a|g)$|gap|approach|attack/.test(c)) return 'GW'; if (/^(sw|s)$|sand/.test(c)) return 'SW'; if (/^(lw|l)$|lob/.test(c)) return 'LW';
    m = c.match(/\b(4[4-9]|5\d|6[0-4])\b/); if (m) { const d = +m[1]; return d < 49 ? 'PW' : d < 54 ? 'GW' : d < 58 ? 'SW' : 'LW'; }
    return null;
  };
  const rows = text => {
    const first = text.split(/\r?\n/, 12).join('\n'), sep = [',', ';', '\t'].map(s => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0], out = [[]]; let c = '', q = false;
    text = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) { const k = text[i]; if (q) { if (k === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += k; } else if (k === '"') q = true; else if (k === sep) { out[out.length - 1].push(c.trim()); c = ''; } else if (k === '\n') { out[out.length - 1].push(c.trim()); c = ''; out.push([]); } else if (k !== '\r') c += k; }
    out[out.length - 1].push(c.trim()); return out;
  };
  const launch = text => {
    const R = rows(text), low = r => r.map(c => c.toLowerCase());
    const at = R.findIndex(r => { const l = low(r); return l.some(c => /club/.test(c)) && l.some(c => /carry/.test(c)); }); if (at < 0) return null;
    const H = low(R[at]), col = f => H.findIndex(f), club = [col(c => /^club ?(type|name)?$/.test(c)), col(c => /club/.test(c) && !/speed|path|face|angle|brand|model|data/.test(c))].find(i => i >= 0) ?? -1;
    const carry = [col(c => /^carry( distance)?\b/.test(c) && !/dev|side|time|angle/.test(c)), col(c => /carry/.test(c) && !/dev|side|time|angle/.test(c))].find(i => i >= 0) ?? -1;
    if (club < 0 || carry < 0) return null;
    const unit = (H[carry] + ' ' + (R[at + 1]?.[carry] || '')).toLowerCase(), k = /\(m\)|\[m\]|met(er|re)s?\b|\bm\b/.test(unit) ? 1.09361 : 1, by = {}, off = {}; let skipped = 0;
    // How far left (minus) or right (plus) it finished: "12.3 L", "R 4", "-12.3"
    const side = [col(c => /^(side carry|carry side|carry deviation( distance)?|carry offline|offline carry)\b/.test(c) && !/angle/.test(c)), col(c => /^(offline|lateral|side|side distance|side total|total side|total deviation( distance)?|deviation( distance)?)\b/.test(c) && !/spin|angle|speed/.test(c))].find(i => i >= 0) ?? -1;
    const su = side < 0 ? '' : (H[side] + ' ' + (/\d/.test(R[at + 1]?.[side] || '') ? '' : R[at + 1]?.[side] || '')).toLowerCase(), sk = /\(m\)|\[m\]|met(er|re)s?\b|\bm\b/.test(su) ? 1.09361 : /\bft\b|feet/.test(su) ? 1 / 3 : 1;
    const lr = x => { const t = String(x ?? '').replace(/−/g, '-').toUpperCase(), n = parseFloat((t.match(/-?\d+(\.\d+)?/) || [])[0]); if (!isFinite(n)) return null; return (/\bL(EFT)?\b|\dL/.test(t) ? -Math.abs(n) : /\bR(IGHT)?\b|\dR/.test(t) ? Math.abs(n) : n) * sk; };
    for (const r of R.slice(at + 1)) { const v = parseFloat(String(r[carry] ?? '').replace(/,/g, '')), c = clubName(r[club] ?? ''); if (!(v > 5)) continue; if (!c) { skipped++; continue; } (by[c] ??= []).push(v * k); (off[c] ??= []).push(side < 0 ? null : lr(r[side])); }
    const med = a => { a = a.slice().sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }, clubs = {};
    for (const [c, a] of Object.entries(by)) { const m = med(a), good = a.filter(v => v > m * .7 && v < m * 1.3), s = good.slice().sort((x, y) => x - y); clubs[c] = { n: a.length, carry: Math.round(med(good)), lo: Math.round(s[Math.floor(s.length * .1)]), hi: Math.round(s[Math.ceil(s.length * .9) - 1]) }; const d = off[c].filter((x, i) => x != null && a[i] > m * .7 && a[i] < m * 1.3); if (d.length > 2) { const mid = med(d); clubs[c].side = Math.round(mid) || 0; clubs[c].wide = Math.round(med(d.map(x => Math.abs(x - mid))) * 1.5); } }
    return Object.keys(clubs).length ? { clubs, skipped } : null;
  };

  // ---------- A small PDF writer (letter size, Helvetica)
  const pdf = measure => {
    const pages = []; let cur; const f = v => (+v).toFixed(2), rgb = c => [1, 3, 5].map(i => (parseInt(c.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
    const latin = s => String(s).replace(/[–—−]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7e\xa1-\xff]/g, '?');
    const page = () => { cur = []; pages.push(cur); };
    const rect = (x, y, w, h, c) => cur.push(`${rgb(c)} rg ${f(x)} ${f(792 - y - h)} ${f(w)} ${f(h)} re f`);
    const text = (x, y, s, o = {}) => { s = latin(s); const z = o.size || 11, w = measure(s, z, o.bold); if (o.fit && w > o.fit) return text(x, y, s, { ...o, size: z * o.fit / w, fit: 0 }); if (o.align === 'center') x -= w / 2; if (o.align === 'right') x -= w; cur.push(`BT /F${o.bold ? 2 : 1} ${f(z)} Tf ${rgb(o.color || '#10201a')} rg ${f(x)} ${f(792 - y)} Td (${s.replace(/[\\()]/g, '\\$&')}) Tj ET`); };
    const build = title => {
      const O = [], n = pages.length; O[1] = '<< /Type /Catalog /Pages 2 0 R >>'; O[2] = `<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => 6 + i * 2 + ' 0 R').join(' ')}] >>`;
      O[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'; O[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'; O[5] = `<< /Title (${latin(title).replace(/[\\()]/g, '\\$&')}) >>`;
      pages.forEach((p, i) => { const s = p.join('\n'); O[6 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`; O[7 + i * 2] = `<< /Length ${s.length} >>\nstream\n${s}\nendstream`; });
      let b = '%PDF-1.4\n'; const at = []; for (let i = 1; i < O.length; i++) { at[i] = b.length; b += `${i} 0 obj\n${O[i]}\nendobj\n`; } const x = b.length; b += `xref\n0 ${O.length}\n0000000000 65535 f \n` + at.slice(1).map(v => String(v).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${O.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${x}\n%%EOF`;
      return Uint8Array.from(b, c => c.charCodeAt(0));
    };
    return { page, rect, text, build };
  };
  // e = saved round { id, ids, names, sc, par, si, hcp, games }
  const report = (e, measure) => {
    const P = pdf(measure), T = tally(e.games || [], e), C = ['#0b6b3f', '#1b4fc4', '#b03a0c', '#6a2c91', '#7a5a00', '#0d6b75'], col = i => C[Math.max(0, e.ids.indexOf(i)) % C.length], G = '#0d3b26', day = new Date(e.id).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    let y; const X = 45, W = 522, fresh = () => { P.page(); P.rect(0, 0, 612, 20, G); P.text(X, 772, 'Marsh Landing results, ' + day, { size: 9 }); y = 62; }, room = h => { if (y + h > 745) fresh(); }, head = s => { room(60); y += 20; P.text(X, y, s, { size: 15, bold: 1, color: G }); y += 18; }, para = s => { let l = ''; for (const w of s.split(' ')) { if (measure(l + ' ' + w, 11) > W && l) { room(16); P.text(X, y, l); y += 15; l = w; } else l = l ? l + ' ' + w : w; } if (l) { room(16); P.text(X, y, l); y += 17; } };
    const total = i => e.sc[i].reduce((a, v) => a + (typeof v === 'number' ? v : 0), 0), order = Object.entries(T.net).sort((a, b) => b[1] - a[1]), top = order[0], ply = e.ids.filter(i => e.sc[i].some(v => v != null));
    const low = ply.slice().sort((a, b) => total(a) - total(b))[0], full = ply.length && ply.every(i => e.sc[i].every(v => typeof v === 'number'));
    fresh(); P.text(X, y, top && top[1] > 0 ? `${e.names[top[0]]} ${T.done ? 'wins' : 'leads by'} ${usd(top[1])}` : full ? `${e.names[low]} shoots ${total(low)}` : 'Round results', { size: 28, bold: 1, color: G, fit: W }); y += 20; P.text(X, y, `Marsh Landing, ${day}`); y += 18;
    if (T.list.length) {
      const n = order.length, w = W / n; order.forEach(([i, v], k) => { P.rect(X + k * w, y, w, 58, col(+i)); P.text(X + k * w + w / 2, y + 21, e.names[i], { size: 12, align: 'center', color: '#ffffff', fit: w - 8 }); P.text(X + k * w + w / 2, y + 46, signed(v), { size: 21, bold: 1, align: 'center', color: '#ffffff', fit: w - 8 }); }); y += 62;
      head(T.done ? 'Who pays whom' : 'If it ended now'); const s = settle(T.net); if (!s.length) para('Everyone is even.'); s.forEach(p => para(`${e.names[p.from]} pays ${e.names[p.to]} ${usd(p.v)}.`));
      head('Every bet');
      for (const p of T.list) {
        const L = p.bets.length ? p.bets.map(b => { const t = says(b, p.A, p.B, e.names); return [b.label, `${t[0]}${t[1] ? ', ' + t[1] : ''}`, b.d ? usd(b.bet) : '']; }) : p.g.type === 'skins' ? p.ids.map(i => [e.names[i], `${p.won[i]} skin${p.won[i] === 1 ? '' : 's'}${p.won[i] ? ', on hole ' + p.list.filter(q => q.id === i).map(q => q.h + 1).join(', ') : ''}`, '']) : p.ids.map(i => [e.names[i], `${p.pts[i]} points`, '']);
        room(26 + L.length * 19); P.rect(X, y, W, 20, G); P.text(X + 6, y + 14, p.title, { bold: 1, color: '#ffffff', fit: 260 }); P.text(X + W - 6, y + 14, p.note, { size: 10, align: 'right', color: '#ffffff', fit: 245 }); y += 20;
        L.forEach((r, i) => { if (i % 2) P.rect(X, y, W, 19, '#f1f5ee'); P.text(X + 6, y + 13.5, r[0]); P.text(X + 190, y + 13.5, r[1], { bold: 1, fit: 260 }); P.text(X + W - 6, y + 13.5, r[2], { align: 'right' }); y += 19; }); y += 10;
      }
    }
    fresh(); y -= 26; head('The scorecard'); const mark = {}; T.list.filter(p => p.g.type === 'match').forEach(p => p.ids.forEach(i => p.st[i].forEach((v, h) => { if (v) mark[i + '|' + h] = 1; })));
    for (const f of [0, 9]) {
      const cw = (W - 92) / 10, R = [['Hole', ...range(f, f + 9).map(h => h + 1), f ? 'In' : 'Out'], ['Par', ...e.par.slice(f, f + 9), e.par.slice(f, f + 9).reduce((a, b) => a + b, 0)], ...ply.map(i => [e.names[i], ...e.sc[i].slice(f, f + 9).map(v => v ?? ''), e.sc[i].slice(f, f + 9).reduce((a, v) => a + (typeof v === 'number' ? v : 0), 0) || ''])];
      room(R.length * 22 + 14); R.forEach((r, k) => { if (!k) P.rect(X, y, W, 22, G); else if (k === 1) P.rect(X, y, W, 22, '#f1f5ee'); r.forEach((v, j) => { if (k > 1 && j && j < 10 && mark[ply[k - 2] + '|' + (f + j - 1)]) P.rect(X + 92 + (j - 1) * cw + 1, y + 1, cw - 2, 20, '#ffd83d'); if (j) P.text(X + 92 + (j - .5) * cw, y + 15, v, { align: 'center', bold: !k || j === 10, color: k ? '#10201a' : '#ffffff' }); else P.text(X + 6, y + 15, v, { bold: 1, fit: 82, color: !k ? '#ffffff' : k > 1 ? col(ply[k - 2]) : '#10201a' }); }); y += 22; }); y += 14;
    }
    if (Object.keys(mark).length) para('Yellow holes are where that player got a stroke in a match.');
    head('Scoring'); for (const i of ply) { const v = e.sc[i], d = v.map((s, h) => typeof s === 'number' ? s - e.par[h] : null).filter(x => x != null), n = k => d.filter(k).length, x = v.filter(s => s === 'X').length, sum = d.reduce((a, b) => a + b, 0); para(`${e.names[i]}: ${total(i)} on ${d.length} holes, ${sum ? (sum > 0 ? '+' : '-') + Math.abs(sum) : 'even'}. Under par: ${n(q => q < 0)}. Pars: ${n(q => q === 0)}. Bogeys: ${n(q => q === 1)}. Doubles or worse: ${n(q => q > 1)}${x ? `. Picked up: ${x}` : ''}.`); }
    return P.build('Marsh Landing results');
  };
  return { alloc, strokesFor, run, play, tally, settle, usd, signed, says, hear, launch, clubName, report, idsOf };
})();
if (typeof module !== 'undefined') module.exports = Games;
