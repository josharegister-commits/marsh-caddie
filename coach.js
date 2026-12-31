// Strokes gained and practice maths. No screen code in here, so it can be tested on its own.
// Expected strokes: Mark Broadie (2011), PGA Tour 2003-2010, and his 2008 amateur groups, as packaged in
// strokes-gained 0.2.0, Copyright (c) 2026 Shotto, MIT License (see LICENSE-strokes-gained.txt).
// The handicap attached to each amateur group (5, 17, 30) is that package's estimate.
const Coach = (() => {
  const YD = [10,20,30,40,50,60,70,80,90,100,120,140,160,180,200,220,240,260,280,300,320,340,360,380,400,420,440,460,480,500,520,540,560,580,600],
    LIE = { fairway: [2.18,2.4,2.52,2.6,2.66,2.7,2.72,2.75,2.77,2.8,2.85,2.91,2.98,3.08,3.19,3.32,3.45,3.58,3.69,3.78,3.84,3.88,3.95,4.03,4.11,4.19,4.27,4.34,4.42,4.5,4.58,4.66,4.74,4.82,4.89],
      rough: [2.34,2.59,2.7,2.78,2.87,2.91,2.93,2.96,2.99,3.02,3.08,3.15,3.23,3.31,3.42,3.53,3.64,3.74,3.83,3.9,3.95,4.02,4.11,4.21,4.3,4.4,4.49,4.58,4.68,4.77,4.87,4.96,5.06,5.15,5.25],
      sand: [2.43,2.53,2.66,2.82,2.92,3.15,3.21,3.24,3.24,3.23,3.21,3.22,3.28,3.4,3.55,3.7,3.84,3.93,4.0,4.04,4.12,4.26,4.41,4.55,4.69,4.83,4.97,5.11,5.25,5.4,5.54,5.68,5.82,5.96,6.1],
      recovery: [3.45,3.51,3.57,3.71,3.79,3.83,3.84,3.84,3.82,3.8,3.78,3.8,3.81,3.82,3.87,3.92,3.97,4.03,4.1,4.2,4.31,4.44,4.56,4.66,4.75,4.84,4.94,5.03,5.13,5.22,5.32,5.41,5.51,5.6,5.7] },
    TX = [100,120,140,160,180,200,220,240,260,280,300,320,340,360,380,400,420,440,460,480,500,520,540,560,580,600], TE = [2.92,2.99,2.97,2.99,3.05,3.12,3.17,3.25,3.45,3.65,3.71,3.79,3.86,3.92,3.96,3.99,4.02,4.08,4.17,4.28,4.41,4.54,4.65,4.74,4.79,4.82],
    FT = [1,2,3,4,5,6,7,8,9,10,15,20,30,40,50,60,90], PU = [1.001,1.009,1.04,1.13,1.23,1.34,1.42,1.5,1.56,1.61,1.78,1.87,1.98,2.06,2.13,2.2,2.4],
    HX = [0,5,17,30], LV = {"longGame":[0,-2.2,-9.3,-17.5],"shortGame":[0,-0.8,-3.4,-7.3],"sand":[0,-0.2,-0.6,-1.1],"putting":[0,-0.8,-2.3,-5.1]}, TV = {"longGame":3.7,"shortGame":0.9,"sand":0.15,"putting":0.65};
  const at = (x, X, Y) => { if (x <= X[0]) return Y[0]; for (let i = 1; i < X.length; i++) if (x <= X[i]) return Y[i - 1] + (Y[i] - Y[i - 1]) * (x - X[i - 1]) / (X[i] - X[i - 1]); return Y[Y.length - 1]; };
  const putt = ft => ft > 0 ? at(ft, FT, PU) : 0;
  const from = (yd, lie = 'fairway') => lie === 'tee' && yd >= TX[0] ? at(yd, TX, TE) : at(yd, YD, LIE[lie === 'tee' ? 'fairway' : lie]);
  // Missed green, unknown spot: assume the next shot is from 15 yards in the rough, or in sand if they said so
  const NEAR = 15;
  /* One hole against the Tour table. h = { par, yd, score, putts, pen, p1, ad, al, app, chips, sand }
     p1 first putt in feet, ad distance of the shot to the green, al its lie, app where it finished,
     chips = shots from around the green. Parts that can't be worked out are left out, never guessed. */
  const hole = h => {
    if (!(h.score > 0) || h.putts == null || h.putts > h.score) return null;
    if (h.putts > 0 && !(h.p1 > 0)) return null;
    const pen = h.pen || 0, end = h.putts ? putt(h.p1) : 0, o = { pen, putting: h.putts ? end - h.putts : 0, reach: from(h.yd, 'tee') - end - (h.score - h.putts) };
    o.total = o.putting + o.reach;
    const hit = h.app === 'Green', chips = hit ? 0 : h.chips, three = h.par === 3;
    if (!h.app || chips == null || (!hit && chips < 1) || (hit && !h.putts) || (!three && !(h.ad > 0))) return o;
    const before = h.score - h.putts - pen - 1 - chips;
    if (three ? before !== 0 : before < 1) return o; // the entries don't add up to the score
    const start = three ? from(h.yd, 'tee') : from(h.ad, h.al || 'fairway'), left = hit ? end : from(NEAR, h.sand ? 'sand' : 'rough');
    o.approach = start - left - 1 - (three ? pen : 0);
    o.short = hit ? 0 : left - end - chips;
    o.tee = three ? 0 : from(h.yd, 'tee') - start - before - pen;
    return o;
  };
  const level = (k, h) => at(Math.max(0, h), HX, LV[k]);
  // What a player at this handicap gives the Tour player in each part, per 18 holes (a negative number)
  const SHARE = 14 / 38, expect = h => { const long = level('longGame', h) - TV.longGame, short = level('shortGame', h) - TV.shortGame + level('sand', h) - TV.sand, putting = level('putting', h) - TV.putting; return { tee: long * SHARE, approach: long * (1 - SHARE), short, putting, reach: long + short }; };
  const NAME = { tee: 'Tee and long shots', approach: 'Shots to the green', short: 'Short game', putting: 'Putting', reach: 'Everything before the putter' };
  /* holes = list of h as above, each with round r. Compared with a golfer five strokes better.
     Four parts once nine holes can be split, otherwise putting against everything else. */
  const summary = (holes, hcp) => {
    const known = hcp != null && hcp !== '' && isFinite(hcp), target = known ? Math.max(0, Math.min(30, +hcp) - 5) : 10, E = expect(target), H = holes.map(h => ({ h, s: hole(h) })).filter(x => x.s), F = H.filter(x => x.s.tee != null);
    const sum = (a, k) => a.reduce((t, x) => t + x.s[k], 0), per = (a, k) => sum(a, k) / a.length * 18, rounds = new Set(H.map(x => x.h.r)).size, split = F.length >= 9, D = F.filter(x => x.h.par > 3);
    const A = split ? [['tee', D.length ? sum(D, 'tee') / D.length * 14 : null], ['approach', per(F, 'approach')], ['short', per(F, 'short')], ['putting', per(H, 'putting')]] : H.length ? [['reach', per(H, 'reach')], ['putting', per(H, 'putting')]] : [];
    const areas = A.filter(a => a[1] != null).map(([k, v]) => ({ k, name: NAME[k], tour: v, v: v - E[k] })), low = areas.slice().sort((a, b) => a.v - b.v)[0];
    const short = H.filter(x => x.h.putts && x.h.p1 <= 8), long = H.filter(x => x.h.p1 >= 20), avg = a => a.length ? sum(a, 'putting') / a.length : 0;
    return { n: H.length, split: F.length, rounds, target, known, areas, weak: H.length >= 9 && low && low.v < 0 ? low : null, puttShort: short.length >= 4 && (long.length < 4 || avg(short) <= avg(long)), sandy: F.filter(x => x.h.sand).length * 2 > F.filter(x => x.s.short !== 0).length, conf: rounds >= 10 ? 2 : rounds >= 5 ? 1 : 0 };
  };
  // ---------- Kids: where to start a hole and what par to play it as. d is their usual whole drive, roll included.
  // Starting spots follow published junior guidance (Longleaf tees, Tee It Forward, Operation 36), filled in between its rows.
  const KD = [75, 100, 125, 150, 175], KY = { 3: [50, 62, 80, 98, 150], 4: [50, 142, 180, 218, 300], 5: [50, 192, 242, 290, 420] };
  const kidStart = (par, d, forward) => d >= 200 ? forward : Math.min(forward, d < 50 ? 25 : Math.round(at(d, KD, KY[par]) / 5) * 5);
  // Our own estimate: shots to reach the green, with later shots going 80 percent of a drive, plus two putts
  const kidPar = (yd, d, extra) => (yd <= d ? 1 : 1 + Math.ceil((yd - d) / (.8 * d) - 1e-9)) + 2 + (extra ? 1 : 0);
  // ---------- One goal for the week: the first try sets the starting score, then beat it
  const goal = (first, base, of = 10) => first == null ? null : Math.min(of, Math.max(first + 1, Math.min(first + Math.ceil(of / 5), Math.max(base, first + 1))));
  // ---------- Wedges: which swing covers this distance. card = { PW: { h, q, f } } in yards of carry
  const wedge = (card, yd) => { const a = []; for (const [c, v] of Object.entries(card || {})) for (const k of ['h', 'q', 'f']) if (+v[k] > 0) a.push({ c, k, y: +v[k] }); if (!a.length || yd > Math.max(...a.map(x => x.y)) + 6) return null; return a.sort((x, y) => Math.abs(x.y - yd) - Math.abs(y.y - yd))[0]; };
  // ---------- Tempo from body points. F = [{ t seconds, p: [{x, y}] }] in pixels, 33 MediaPipe points
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const swing = F => {
    F = F.filter(f => f.p); if (F.length < 20) return null;
    const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1], torso = f => gap(mid(f.p[11], f.p[12]), mid(f.p[23], f.p[24])), T = med(F.map(torso)); if (!(T > 0)) return null;
    // Hands in body lengths, smoothed over three frames so one bad reading can't move the result
    const raw = F.map(f => mid(f.p[15], f.p[16])), H = raw.map((_, i) => { const w = raw.slice(Math.max(0, i - 1), i + 2); return { x: med(w.map(q => q.x)) / T, y: med(w.map(q => q.y)) / T }; }), t = F.map(f => f.t), n = H.length;
    const v = H.map((_, i) => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); return gap(H[a], H[b]) / (t[b] - t[a] || 1); });
    const tall = i => mid(F[i].p[11], F[i].p[12]).y / T; // shoulder height
    // Each time the hands come down fast from shoulder height is a possible downswing. The fastest one is the swing
    let best = null;
    for (let i = 1; i < n - 1; i++) {
      if (H[i].y > tall(i) + .35) continue; // hands not up
      if (H[i].y > Math.min(H[i - 1].y, H[i + 1].y) + 1e-9) continue; // not the highest point nearby
      let j = i; while (j < n - 1 && t[j] - t[i] < 2.5 && H[j].y < tall(j) + .75) j++;
      if (H[j].y < tall(j) + .75) continue;
      const drop = (H[j].y - H[i].y) / (t[j] - t[i] || 1); if (!best || drop > best.drop) best = { i, j, drop };
    }
    if (!best) return null;
    // First guess at impact, only to learn how fast this clip runs
    const low = a => { let h = a; for (let i = a + 1; i < n && t[i] - t[a] < 2.5; i++) { if (H[i].y > H[h].y) h = i; if (H[h].y > tall(h) + .75 && H[i].y < H[h].y - .3) break; } return h; };
    let top = best.i, hit = low(top); const D = t[hit] - t[top], pace = gap(H[hit], H[top]) / (D || 1), later = (i, d) => { let k = i; while (k < n - 1 && t[k] < t[i] + d - 1e-6) k++; return k; };
    // Start: the last moment before the top when the hands were low and about to stay nearly still for a quarter of a downswing
    let go = -1; for (let i = top; i >= 0; i--) { if (H[i].y < tall(i) + .75) continue; const k = later(i, D / 4); if (gap(H[i], H[k]) / (t[k] - t[i] || 1) < pace * .12) { go = i; break; } }
    if (go < 0) return null; const set = H[go];
    // Top: the hands' turning point, the slowest moment while they are up high
    let hi = Math.min(...H.slice(go, best.j).map(q => q.y)), c = []; for (let i = go; i < best.j; i++) if (H[i].y < hi + .2) c.push(i); top = c.reduce((a, b) => H[b].y < H[a].y - 1e-9 ? b : a); top = c.filter(i => i >= top).reduce((a, b) => v[b] < v[a] * .8 ? b : a, top);
    // Impact: the hands are lowest on the way through. Take the middle of that low stretch
    hit = low(top); { let u = hit, w = hit; while (u > top && raw[u - 1].y / T > H[hit].y - .05) u--; while (w < n - 1 && raw[w + 1].y / T > H[hit].y - .05) w++; hit = Math.round((u + w) / 2); }
    if (gap(H[hit], set) > .8 || top <= go) return null;
    const back = t[top] - t[go], down = t[hit] - t[top], tilt = i => { const a = mid(F[i].p[11], F[i].p[12]), b = mid(F[i].p[23], F[i].p[24]); return Math.atan2(Math.abs(a.x - b.x), b.y - a.y) * 180 / Math.PI; }, avgTilt = i => med([i - 1, i, i + 1].filter(k => k >= 0 && k < n).map(tilt));
    if (!(down > 0) || back / down > 8 || back / down < .8) return null;
    let head = 0; for (let i = go; i <= hit; i++) head = Math.max(head, gap(F[i].p[0], F[go].p[0]) / T);
    const step = med(t.slice(1).map((q, i) => q - t[i])); // one frame either way is the best this can do
    return { start: t[go], top: t[top], impact: t[hit], back, down, ratio: back / down, lo: Math.max(0, back - step) / (down + step) * .85, hi: (back + step) / Math.max(step / 2, down - step) * 1.15, tilt: [avgTilt(go), avgTilt(hit)], head };
  };
  return { swing, putt, from, hole, expect, summary, NAME, kidStart, kidPar, goal, wedge };
})();
if (typeof module !== 'undefined') module.exports = Coach;
