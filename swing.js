// Swing video: two clips side by side, lined up at impact, and a trial read of tempo. Clips stay in this phone's own storage.
const Swing = (() => {
  const el = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.firstElementChild; };
  const once = (t, e, ms = 8000) => new Promise((ok, no) => { const k = setTimeout(() => no(Error(e)), ms); t.addEventListener(e, () => { clearTimeout(k); ok(); }, { once: true }); });
  let S = [], rate = .25, live = false, o, root, frame = null, urls = [];
  const slot = i => ({ i, v: null, blob: null, marks: {}, lines: [], id: null, r: null });
  const html = i => `<div class="sw" data-i="${i}"><div class="vid"><video muted playsinline preload="auto"></video><canvas></canvas><button data-w="pick" class="pickv">${i ? 'Add a clip to compare' : 'Add a swing'}</button></div>
   <div class="ctl" hidden><input type="range" min="0" max="1000" value="0" data-w="seek" aria-label="Move through clip ${i + 1}"><div class="row nowrap"><button data-w="back" aria-label="Back one frame">‹</button><button data-w="fwd" aria-label="Forward one frame">›</button><button data-w="line">Line</button></div>
   <div class="row nowrap"><button data-w="mark" data-k="start">Start</button><button data-w="mark" data-k="top">Top</button><button data-w="mark" data-k="impact">Impact</button></div><div class="row nowrap"><button data-w="tempo" class="tempo">Find them for me</button></div><p class="beat" hidden></p><p class="out dim"></p><div class="row nowrap"><button data-w="save">Save</button><button data-w="pick">Change</button></div></div></div>`;
  const box = s => root.querySelector(`.sw[data-i="${s.i}"]`), q = (s, k) => box(s).querySelector(k);
  const draw = s => { const c = q(s, 'canvas'), r = c.getBoundingClientRect(), d = devicePixelRatio || 1; c.width = r.width * d; c.height = r.height * d; const x = c.getContext('2d'); x.lineWidth = 2.5 * d; x.strokeStyle = '#ffd83d'; for (const [a, b, e, f] of s.lines) { x.beginPath(); x.moveTo(a * c.width, b * c.height); x.lineTo(e * c.width, f * c.height); x.stroke(); } };
  // Backswing time over downswing time, from the three marks
  const beat = m => m.start < m.top && m.top < m.impact ? (m.top - m.start) / (m.impact - m.top) : 0;
  const show = s => { const on = !!s.blob, r = beat(s.marks); q(s, '.beat').hidden = !r; q(s, '.beat').innerHTML = r ? `<b>Tempo ${r.toFixed(1)} to 1</b>` : ''; q(s, '.ctl').hidden = !on; q(s, '.pickv').hidden = on; for (const b of box(s).querySelectorAll('[data-w=mark]')) b.classList.toggle('on', s.marks[b.dataset.k] != null); q(s, '[data-w=line]').classList.toggle('on', !!s.drawing); q(s, '[data-w=line]').textContent = s.lines.length && !s.drawing ? 'Clear' : 'Line'; draw(s); root.querySelector('.both').hidden = !S.some(x => x.blob); };
  const load = async (s, blob, x = {}) => { stop(); s.blob = blob; s.marks = { ...x.marks }; s.lines = x.lines || []; s.id = x.id || null; s.r = null; s.v = q(s, 'video'); if (urls[s.i]) URL.revokeObjectURL(urls[s.i]); s.v.src = urls[s.i] = URL.createObjectURL(blob); q(s, '.out').textContent = ''; try { await once(s.v, 'loadeddata', 15000); } catch (e) { s.blob = null; show(s); o.tip('This phone couldn’t open that video', 5000); return; } s.v.currentTime = s.marks.start || .001; show(s); };
  const stop = () => { live = false; for (const s of S) if (s.blob) s.v.pause(); const b = root?.querySelector('[data-w=play]'); if (b) b.textContent = 'Play'; };
  // Both clips reach impact together. With a start marked on both, the second is stretched to the first one's length, so slow-motion clips match too
  const play = async () => {
    const A = S.filter(s => s.blob); if (!A.length) return; live = true; root.querySelector('[data-w=play]').textContent = 'Stop';
    const both = A.length > 1, hit = both && A.every(s => s.marks.impact != null), len = s => s.marks.impact - s.marks.start, full = hit && A.every(s => s.marks.start != null && len(s) > .05), R = A.map(s => full ? Math.max(.0625, Math.min(4, rate * len(s) / len(A[0]))) : rate), lead = hit ? Math.min(...A.map((s, i) => s.marks.impact / R[i]), full ? len(A[0]) / rate + .6 : 3 / rate) : 0;
    await Promise.all(A.map((s, i) => { s.v.playbackRate = R[i]; const t = hit ? Math.max(0, s.marks.impact - lead * R[i]) : s.v.duration - s.v.currentTime < .1 ? 0 : s.v.currentTime; if (Math.abs(s.v.currentTime - t) < .001) return; const w = once(s.v, 'seeked').catch(() => {}); s.v.currentTime = t; return w; }));
    if (!live) return; await Promise.all(A.map(s => s.v.play().catch(() => {}))); for (const s of A) s.v.onended = () => { if (A.every(x => x.v.ended || x.v.paused)) stop(); };
  };
  const reader = () => frame ||= new Promise((ok, no) => { const f = document.createElement('iframe'); f.hidden = true; f.src = 'pose/index.html'; const k = setTimeout(() => end('pose-failed'), 90000), end = m => { clearTimeout(k); removeEventListener('message', on); if (m === 'pose-ready') ok(f.contentWindow); else { f.remove(); frame = null; no(Error('pose')); } }, on = e => { if (e.source === f.contentWindow && /^pose-/.test(e.data)) end(e.data); }; addEventListener('message', on); document.body.append(f); });
  const seek = async (v, t) => { if (Math.abs(v.currentTime - t) < 1e-4) return; const w = once(v, 'seeked', 4000); v.currentTime = t; await w; };
  const tempo = async s => {
    const out = q(s, '.out'), b = q(s, '.tempo'); if (s.busy) { s.busy = false; return; } stop(); s.busy = true; b.textContent = 'Stop'; const was = s.v.currentTime;
    try {
      out.textContent = 'Getting ready. The first time needs signal and takes a little while.'; const w = await reader(); if (!s.busy) throw 0;
      const v = s.v, c = document.createElement('canvas'), k = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight)); c.width = v.videoWidth * k; c.height = v.videoHeight * k; const x = c.getContext('2d', { willReadFrequently: true });
      // Look through the whole clip first, then look closely at the swing it found
      const a0 = s.marks.start != null ? Math.max(0, s.marks.start - .5) : 0, b0 = s.marks.impact != null ? Math.min(v.duration, s.marks.impact + .6) : v.duration; w.clock ||= 1;
      const scan = async (a, z, n, say) => { const F = []; for (let i = 0; i < n && s.busy; i++) { const t = a + (z - a) * i / n; await seek(v, t); x.drawImage(v, 0, 0, c.width, c.height); const p = w.read(c, w.clock += 34); F.push({ t: v.currentTime, p: p && p.map(m => ({ x: m.x * c.width, y: m.y * c.height })) }); if (i % 6 === 0) { out.textContent = `${say} ${Math.round(i / n * 100)}%`; await new Promise(r => setTimeout(r)); } } return F; };
      let F = await scan(a0, b0, Math.min(150, Math.max(40, Math.round((b0 - a0) * 25))), 'Finding the swing,'), r = Coach.swing(F);
      if (r && s.busy) { const m = (r.impact - r.start) * .25, a = Math.max(0, r.start - m), z = Math.min(v.duration, r.impact + m); const g = Coach.swing(await scan(a, z, Math.min(140, Math.max(50, Math.round((z - a) * 60))), 'Timing it,')); if (g) r = g; }
      if (!s.busy) throw 0; s.r = r;
      if (!r) out.textContent = 'I couldn’t find a clear swing. It works best with one swing in the clip and your whole body in view.';
      else { Object.assign(s.marks, { start: r.start, top: r.top, impact: r.impact }); const dt = Math.round(r.tilt[1] - r.tilt[0]); out.innerHTML = `Found automatically, so likely ${r.lo.toFixed(1)} to ${r.hi.toFixed(1)}. Many good players are near 3 to 1. To sharpen it, step to the right frame and tap Start, Top or Impact.<br>Posture: ${Math.abs(dt) < 4 ? 'held its tilt' : dt < 0 ? `stood up ${-dt}°` : `tipped over ${dt}°`} from start to impact.<br>Head moved ${Math.round(r.head * 100)}% of your back’s length.<br>This part is a trial.`; v.currentTime = r.impact; }
    } catch (e) { out.textContent = e === 0 ? '' : 'The swing reader didn’t load. Try again with a signal.'; s.v.currentTime = was; }
    s.busy = false; b.textContent = 'Find them for me'; show(s);
  };
  const saved = async () => { const a = (await o.store('readonly', s => s.getAll()).catch(() => [])).filter(x => x.kind === 'Swing' && x.pid === o.pid).sort((a, b) => b.id - a.id); root.querySelector('.kept').innerHTML = a.length ? `<h2>Saved swings</h2><ul class="list">${a.map(x => `<li><span>${new Date(x.id).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}${x.tempo ? `<small class="dim"> ${x.tempo} to 1</small>` : ''}</span><button data-w="use" data-id="${x.id}">Open</button><button class="mini" data-w="del" data-id="${x.id}">Delete</button></li>`).join('')}</ul>` : ''; root.kept = a; };
  const mount = (at, opts) => {
    o = opts; stop(); urls.forEach(u => u && URL.revokeObjectURL(u)); urls = []; S = [slot(0), slot(1)];
    root = el(`<div><div class="pairv">${html(0)}${html(1)}</div><div class="both" hidden><div class="row nowrap"><button class="go" data-w="play">Play</button>${[[1, 'Full'], [.5, '1/2'], [.25, '1/4'], [.125, '1/8']].map(([r, t]) => `<button data-w="rate" data-r="${r}" class="${r === rate ? 'on' : ''}">${t}</button>`).join('')}</div><p class="dim">Find the frame where the club meets the ball and tap Impact on each clip. They’ll line up there. Mark Start and Top too for your tempo: backswing time against downswing time. Clips at different speeds then match as well.</p></div>
     <input type="file" accept="video/*" hidden><div class="kept"></div>
     <h2>Filming it</h2><ul class="list tips">${['Phone on a tripod or propped up at hip height, 7 to 12 feet away. Don’t hold it.', 'From behind: line the camera up with your hands, pointing at the target. From the front: square to your chest.', 'Slow motion, 120 or 240 frames a second, in bright light.', 'Whole body and club in the picture, start to finish, one swing in each clip.', 'Use the same club and the same spot when you compare two swings.'].map(t => `<li>${t}</li>`).join('')}</ul>
     <p class="dim">One phone can’t measure clubface, swing path or how far you turn, so this doesn’t try. Clips stay on this phone. They aren’t uploaded or put in your backup file.</p></div>`);
    at.replaceChildren(root); if (window.claude) root.querySelectorAll('.tempo').forEach(b => b.hidden = true);
    let want = 0; const file = root.querySelector('input[type=file]'); file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) load(S[want], f); };
    root.onclick = async e => { const b = e.target.closest('button'); if (!b) return; const w = b.dataset.w, bx = b.closest('.sw'), s = bx && S[+bx.dataset.i];
      if (w === 'pick') { want = s.i; file.click(); } else if (w === 'play') live ? stop() : play(); else if (w === 'rate') { rate = +b.dataset.r; root.querySelectorAll('[data-w=rate]').forEach(x => x.classList.toggle('on', x === b)); if (live) { stop(); play(); } }
      else if (w === 'back' || w === 'fwd') { stop(); s.v.currentTime = Math.max(0, Math.min(s.v.duration, s.v.currentTime + (w === 'fwd' ? 1 : -1) / 30)); }
      else if (w === 'mark') { const k = b.dataset.k; if (s.marks[k] != null && Math.abs(s.marks[k] - s.v.currentTime) < .02) delete s.marks[k]; else s.marks[k] = s.v.currentTime; show(s); }
      else if (w === 'line') { if (s.lines.length && !s.drawing) s.lines = []; else { s.drawing = !s.drawing; if (s.drawing) o.tip('Drag across the picture to draw a line'); } show(s); }
      else if (w === 'tempo') tempo(s);
      else if (w === 'save') { const id = s.id || Date.now(); try { await o.store('readwrite', d => d.put({ id, h: 0, kind: 'Swing', pid: o.pid, marks: s.marks, lines: s.lines, tempo: beat(s.marks) ? beat(s.marks).toFixed(1) : null, blob: s.blob })); s.id = id; o.tip('Swing saved on this phone'); } catch (x) { o.tip('There wasn’t room to save that clip', 5000); } saved(); }
      else if (w === 'use') { const x = root.kept.find(x => x.id === +b.dataset.id), t = S.find(s => !s.blob) || S[1]; load(t, x.blob, x); root.scrollIntoView(); }
      else if (w === 'del') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again'; return; } await o.store('readwrite', d => d.delete(+b.dataset.id)); saved(); } };
    root.addEventListener('input', e => { if (e.target.dataset.w === 'seek') { const s = S[+e.target.closest('.sw').dataset.i]; stop(); s.v.currentTime = e.target.value / 1000 * s.v.duration; } });
    for (const s of S) { q(s, 'video').addEventListener('timeupdate', () => { if (s.v?.duration && document.activeElement !== q(s, '[data-w=seek]')) q(s, '[data-w=seek]').value = s.v.currentTime / s.v.duration * 1000; });
      const c = q(s, 'canvas'); let a = null; const at = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }; c.onpointerdown = e => { if (!s.drawing) return; c.setPointerCapture(e.pointerId); a = at(e); s.lines.push([...a, ...a]); }; c.onpointermove = e => { if (!a) return; s.lines[s.lines.length - 1] = [...a, ...at(e)]; draw(s); }; c.onpointerup = () => { if (a) { a = null; s.drawing = false; show(s); } }; }
    saved();
  };
  const leave = () => { if (!root) return; for (const s of S) s.busy = false; stop(); urls.forEach(u => u && URL.revokeObjectURL(u)); urls = []; root.remove(); root = null; S = []; };
  return { mount, leave };
})();
