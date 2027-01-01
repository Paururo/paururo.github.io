// ============================================================
// The covers of the library: one drawing per paper, printed in
// the colours of its journal. All drawn here, none of them is
// the publisher's own cover. content.js says which drawing goes
// with which paper (BOOK_COVERS).
// ============================================================

const bookCover = (() => {
  // ---------- Colours: background, ink, second, third ----------
  const JOURNALS = {
    'biorxiv': ['#F3E6D2', '#7A1F2B', '#D0503F', '#E0A030'],
    'medrxiv': ['#D5E8E6', '#12506B', '#2F8FA6', '#E8A33A'],
    'microbial genomics': ['#163B3A', '#F4EFDC', '#5CC4A1', '#F0B542'],
    'journal of environmental management': ['#2E6B3F', '#F7F2DA', '#B4DB74', '#8FD3EA'],
    'emerging infectious diseases': ['#F2C14B', '#2A2140', '#C9402F', '#FFF6DB'],
    'virus evolution': ['#2B1F5C', '#F6EBFF', '#FF7AA8', '#6BD0E8'],
    'infection genetics and evolution': ['#E6DFCC', '#26324A', '#C2603A', '#4F8583'],
    'frontiers in microbiology': ['#F8F3E8', '#1D4E89', '#F26B4E', '#73B37A'],
    'plos pathogens': ['#1E2A5A', '#FFFFFF', '#F5C542', '#EF6A5A'],
    'biomolecules': ['#EFD6C2', '#4A2C4D', '#D86C4A', '#3E8E8A'],
    'clinical microbiology and infection': ['#0F5E7A', '#F3F7F2', '#F4A259', '#9ED8DB'],
    'mbio': ['#DB4A24', '#FFF4E0', '#2B2D42', '#FFC857'],
    'nature genetics': ['#F3EFE6', '#1F3B2C', '#4C9F70', '#E07A5F'],
    'nature': ['#A81E28', '#FFF3E6', '#F7B538', '#3A0D12'],
    'eurosurveillance': ['#D6E3F2', '#1B3A6B', '#E0A62C', '#D0503F'],
  };
  const SPARE = [
    ['#274060', '#FBF5E6', '#F2A65A', '#8CC7C4'], ['#F1E3C6', '#3B2A4A', '#C8553D', '#588B8B'],
    ['#3D5A40', '#FBF7E4', '#F2C14B', '#E88873'], ['#E9C9C0', '#472D30', '#B23A48', '#3E7C7B'],
  ];

  const seedOf = (text) => { let h = 2166136261; for (const c of String(text)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  function dice(seed) {   // the same paper always gets the same drawing
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const colours = (journal, seed) => JOURNALS[String(journal || '').toLowerCase().replace(/,/g, '').trim()] || SPARE[seed % SPARE.length];

  // ---------- Small drawing helpers (on a 200 x 200 sheet) ----------
  const n = (v) => Math.round(v * 10) / 10;
  const dot = (x, y, r, fill, more = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" ${more}/>`;
  const ring = (x, y, r, col, w = 2) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="none" stroke="${col}" stroke-width="${w}"/>`;
  const line = (d, col, w = 2, more = '', cap = 'round') => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="${cap}" stroke-linejoin="round" ${more}/>`;
  const shape = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`;
  const rod = (x, y, len, w, deg, col) => `<rect x="${n(-len / 2)}" y="${n(-w / 2)}" width="${n(len)}" height="${n(w)}" rx="${n(w / 2)}" fill="${col}" transform="translate(${n(x)} ${n(y)}) rotate(${n(deg)})"/>`;
  const at = (cx, cy, r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  function virion(x, y, r, body, knob, spikes = 12) {
    let s = '';
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2, [x1, y1] = at(x, y, r, a), [x2, y2] = at(x, y, r * 1.34, a);
      s += line(`M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`, knob, Math.max(1, r * 0.09)) + dot(x2, y2, r * 0.13, knob);
    }
    return s + dot(x, y, r, body);
  }
  function blob(cx, cy, r, wob, rnd, k = 9) {   // a soft closed outline
    const pts = Array.from({ length: k }, (_, i) => at(cx, cy, r * (1 - wob / 2 + rnd() * wob), (i / k) * Math.PI * 2));
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    let d = '';
    pts.forEach((p, i) => { const m = mid(p, pts[(i + 1) % k]); d += i ? `Q${n(p[0])} ${n(p[1])} ${n(m[0])} ${n(m[1])}` : `M${n(m[0])} ${n(m[1])}`; });
    const m0 = mid(pts[0], pts[1]);
    return d + `Q${n(pts[0][0])} ${n(pts[0][1])} ${n(m0[0])} ${n(m0[1])}Z`;
  }

  // ---------- The drawings ----------
  const ART = {
    // every order in which a few mutations can arise, and the one way through
    paths([, ink, a, b]) {
      const rows = [1, 3, 5, 3, 1], pos = rows.map((k, r) => Array.from({ length: k }, (_, i) => [100 + (i - (k - 1) / 2) * 36, 176 - r * 38]));
      const way = [0, 1, 3, 2, 0];
      let s = '', hot = '';
      for (let r = 0; r < 4; r++) pos[r].forEach((p, i) => pos[r + 1].forEach((q, j) => {
        if (Math.abs(p[0] - q[0]) > 40) return;
        const on = way[r] === i && way[r + 1] === j, d = `M${p[0]} ${p[1]}L${q[0]} ${q[1]}`;
        if (on) hot += line(d, a, 6); else s += line(d, ink, 1.4, 'opacity=".45"');
      }));
      s += hot;
      pos.forEach((row, r) => row.forEach((p, i) => { s += way[r] === i ? dot(p[0], p[1], r === 4 ? 13 : 9, r === 4 ? b : a) + ring(p[0], p[1], r === 4 ? 18 : 13, a, 2) : dot(p[0], p[1], 5.5, ink); }));
      return s;
    },
    // a macrophage with bacilli inside
    macrophage([bg, ink, a, b], rnd) {
      let s = shape(blob(100, 102, 88, 0.3, rnd, 13), a) + shape(blob(100, 102, 72, 0.18, rnd, 11), bg, 'opacity=".28"');
      s += shape(blob(70, 76, 27, 0.2, rnd), ink) + dot(64, 70, 7, a);
      for (const [x, y, d] of [[122, 70, 30], [136, 96, -20], [112, 112, 62], [84, 130, -35], [128, 140, 15], [62, 118, 80], [104, 156, -8]]) s += dot(x, y, 17, bg, 'opacity=".55"') + rod(x, y, 24, 7.5, d, b);
      return s + rod(20, 30, 24, 7.5, 40, b) + rod(182, 176, 24, 7.5, -30, b);
    },
    // a field sprinkler
    sprinkler([, ink, a, b], rnd) {
      let s = '';
      for (let k = 0; k < 7; k++) for (const side of [-1, 1]) {
        const reach = 22 + k * 13, top = 128 - k * 15;
        for (let i = 1; i <= 11; i++) {
          const t = i / 11, x = 100 + side * reach * t * 1.02, y = 120 - 4 * (120 - top) * t * (1 - t * 0.72);
          s += dot(x, y, 1.4 + t * 2.8, rnd() < 0.14 ? a : b);
        }
      }
      s += line('M100 178V122', ink, 7) + line('M84 122H116', ink, 7);
      for (let x = 6; x < 200; x += 13) { const h = 12 + rnd() * 16; s += line(`M${x} 192Q${n(x - 5)} ${n(192 - h * 0.6)} ${n(x - 7)} ${n(192 - h)}M${x} 192Q${n(x + 5)} ${n(192 - h * 0.6)} ${n(x + 7)} ${n(192 - h)}`, a, 3); }
      return s + line('M0 193H200', ink, 4);
    },
    // what goes down the drain
    wastewater([, ink, a, b]) {
      const wave = (y, h) => { let d = `M-10 ${y}`; for (let x = -10; x < 210; x += 40) d += `q10 ${-h} 20 0t20 0`; return d + 'V210H-10Z'; };
      let s = virion(62, 44, 17, b, ink) + virion(140, 30, 10, a, ink, 10);
      s += shape(wave(84, 12), a) + shape(wave(112, 12), ink, 'opacity=".85"') + virion(138, 128, 13, b, b, 10);
      s += shape(wave(144, 11), a, 'opacity=".9"') + virion(58, 158, 10, b, ink, 10) + shape(wave(174, 9), ink);
      return s + dot(112, 62, 3, ink) + dot(96, 72, 2.2, ink);
    },
    // a tree in the round, its lineages in colour
    roundtree([, ink, a, b], rnd) {
      let s = '', k = 0;
      const grow = (r, a0, a1, depth) => {
        const mid = (a0 + a1) / 2, last = depth === 5, r2 = last ? 82 : r + 13 + rnd() * 5;
        const [x1, y1] = at(100, 100, r, mid), [x2, y2] = at(100, 100, r2, mid);
        s += line(`M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`, ink, depth < 2 ? 3 : 1.7);
        if (last) { const col = [a, ink, '#3E7C7B', a][Math.floor(k++ / 8) % 4], [x3, y3] = at(100, 100, 92, mid); s += line(`M${n(x2)} ${n(y2)}L${n(x3)} ${n(y3)}`, col, 6.4, '', 'butt'); return; }
        const q0 = a0 + (a1 - a0) * 0.25, q1 = a0 + (a1 - a0) * 0.75, [p1, p2] = at(100, 100, r2, q0), [p3, p4] = at(100, 100, r2, q1);
        s += line(`M${n(p1)} ${n(p2)}A${n(r2)} ${n(r2)} 0 0 1 ${n(p3)} ${n(p4)}`, ink, depth < 2 ? 3 : 1.7);
        grow(r2, a0, (a0 + a1) / 2, depth + 1); grow(r2, (a0 + a1) / 2, a1, depth + 1);
      };
      grow(6, -2.4, 3.6, 0);
      return dot(100, 100, 60, b, 'opacity=".55"') + s + dot(100, 100, 6, a);
    },
    // reads over a genome, and the piece that looks missing
    deletion([bg, ink, a, b], rnd) {
      let s = '';
      for (let r = 0; r < 9; r++) {
        const y = 22 + r * 18, hole = r > 1 && r < 7;
        for (let x = 6; x < 194; x += 13.4) {
          const gap = hole && x > 82 && x < 122;
          if (gap) continue;
          s += `<rect x="${n(x)}" y="${y}" width="11" height="12" rx="2" fill="${rnd() < 0.12 ? a : (r % 2 ? b : ink)}" opacity="${n(0.55 + rnd() * 0.45)}"/>`;
        }
        if (hole) s += line(`M88 ${y + 6}H122`, a, 2.4, 'stroke-dasharray="1 5"');
      }
      return s + line('M105 180V190M84 54H126V150H84Z', a, 3) + dot(105, 102, 15, bg) + line('M98 95L112 109M112 95L98 109', a, 4.5);
    },
    // relatives, and the odd one out
    relatives([, ink, a, b], rnd) {
      const ys = [24, 50, 76, 102, 128, 154, 180];
      let s = line('M16 92H34M34 58V128M34 58H62M62 37V89M62 37H92M92 24V50M92 24H140M92 50H140M62 89H112M112 76V102M112 76H140M112 102H140M34 128H74M74 128V167M74 167H104M104 154V180M104 154H140M104 180H140', ink, 3.4) + line('M74 128H140', a, 6);
      ys.forEach((y, i) => { const hit = i === 4; for (let k = 0; k < 3; k++) s += rod(152 + k * 15, y + (rnd() - 0.5) * 7, hit ? 15 : 12, hit ? 11 : 8.5, rnd() * 180, hit ? a : (i < 4 ? b : ink)); });
      return s;
    },
    // VIPERA is a viper
    viper([bg, ink, a, b]) {
      const body = 'M30 172C70 200 176 190 168 150C160 116 40 140 38 102C36 66 150 92 152 58C153 40 128 30 104 38';
      let s = line(body, a, 25) + line(body, ink, 9, 'stroke-dasharray="1 17"') + line(body, b, 3.4, 'stroke-dasharray="1 17" stroke-dashoffset="8"');
      s += shape('M112 20C88 14 66 24 58 38C62 54 88 62 112 54Z', a) + dot(84, 32, 4.6, bg) + dot(84, 32, 2, ink);
      return s + line('M58 39L40 43M40 43L31 37M40 43L32 51', b, 2.8);
    },
    // a colony on the plate
    colony([, ink, a, b], rnd) {
      let s = ring(100, 100, 92, ink, 4) + ring(100, 100, 85, ink, 1.2);
      [[62, b], [50, ink], [38, b], [25, a]].forEach(([r, col], i) => { s += shape(blob(96, 104, r, 0.22, rnd, 15 - i * 2), col, `opacity="${[0.55, 0.9, 1, 1][i]}"`); });
      for (let i = 0; i < 26; i++) { const an = rnd() * 6.283, [x, y] = at(96, 104, 64 + rnd() * 14, an); s += rod(x, y, 10, 3.4, rnd() * 180, rnd() < 0.3 ? a : ink); }
      return s;
    },
    // the spike from above, one of its three arms up
    trimer([, ink, a, b]) {
      let s = ring(100, 104, 90, ink, 1.4) + ring(100, 104, 82, ink, 0.8);
      for (let i = 0; i < 3; i++) {
        const up = i === 0, turn = `transform="rotate(${i * 120} 100 104)"`;
        s += `<g ${turn}>` + shape('M100 98C66 92 52 62 70 42C86 26 110 34 116 54C120 72 112 88 100 98Z', up ? a : ink, up ? '' : 'opacity=".9"')
          + shape(up ? 'M84 50C74 30 88 8 108 14C124 20 122 42 108 50Z' : 'M112 62C130 54 142 66 138 80C132 94 114 90 110 80Z', up ? b : a, up ? '' : 'opacity=".75"')
          + line('M78 56C88 50 98 58 92 68S82 82 94 86', up ? ink : b, 2.6) + '</g>';
      }
      return s + dot(100, 104, 10, b);
    },
    // the metabolism of a bacillus as a map
    network([, ink, a, b], rnd) {
      const pts = [];
      for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) pts.push([24 + c * 30 + (r % 2 ? 14 : 0) + (rnd() - 0.5) * 9, 22 + r * 31 + (rnd() - 0.5) * 9]);
      let s = '';
      pts.forEach((p, i) => pts.forEach((q, j) => { if (j > i) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < 40 && rnd() < 0.74) s += line(`M${n(p[0])} ${n(p[1])}L${n(q[0])} ${n(q[1])}`, ink, rnd() < 0.2 ? 5 : 1.6); } }));
      const way = [0, 7, 8, 14, 21, 22, 28, 35];
      s += line('M' + way.map(i => pts[i].map(n).join(' ')).join('L'), a, 6.5);
      pts.forEach((p, i) => { s += dot(p[0], p[1], way.includes(i) ? 8.5 : 3.5 + rnd() * 3.5, way.includes(i) ? a : (rnd() < 0.35 ? b : ink)); });
      return s;
    },
    // an infection that keeps coming back
    relapse([bg, ink, a, b]) {
      let s = '';
      for (let r = 0; r < 9; r++) {
        const y = 52 + r * 16; let d = `M0 ${y}`;
        for (let x = 0; x <= 200; x += 4) { const h = [38, 92, 150].reduce((t, c, i) => t + Math.exp(-((x - c - r * 1.5) ** 2) / (90 + i * 30)) * (26 + i * 9) * (1 - Math.abs(r - 4) / 9), 0); d += `L${x} ${n(y - h)}`; }
        s += shape(d + 'V210H0Z', bg) + line(d, r === 4 ? a : (r % 2 ? b : ink), r === 4 ? 5 : 2.2);
      }
      return virion(170, 28, 11, a, ink, 10) + s;
    },
    // a spike in profile, with its two mutations low on the stalk
    stalk([, ink, a, b]) {
      let s = shape('M-10 176Q100 148 210 176V210H-10Z', a);
      for (let x = 8; x < 200; x += 16) s += dot(x, 172 - 12 * Math.sin((x / 200) * Math.PI), 4, ink, 'opacity=".55"');
      s += shape('M100 22C60 8 34 34 46 62C54 84 82 90 88 104H112C118 90 146 84 154 62C166 34 140 8 100 22Z', ink);
      s += line('M64 40C78 28 92 42 82 54S70 72 88 78M136 40C122 28 108 42 118 54S130 72 112 78', a, 3.6);
      s += line('M93 104C88 122 98 132 92 160M107 104C112 122 102 132 108 160', ink, 8);
      return s + dot(100, 124, 11, b) + dot(100, 146, 11, b) + ring(100, 124, 16, b, 2) + ring(100, 146, 16, b, 2);
    },
    // one case, then many
    firstwave([, ink, a, b], rnd) {
      let s = '', tips = '';
      for (const [cx, cy, R, k] of [[78, 108, 62, 30], [152, 52, 30, 14], [150, 160, 24, 11]]) {
        for (let i = 0; i < k; i++) {
          const an = (i / k) * 6.283 + rnd() * 0.12, r = R * (0.62 + rnd() * 0.42), [x, y] = at(cx, cy, r, an);
          s += line(`M${cx} ${cy}L${n(x)} ${n(y)}`, ink, 1.5); tips += dot(x, y, 3 + rnd() * 3.4, rnd() < 0.3 ? b : a);
        }
        tips += dot(cx, cy, R * 0.19, b) + ring(cx, cy, R * 0.27, ink, 2);
      }
      return line('M78 108L152 52M78 108L150 160', b, 4) + s + tips;
    },
    // a summer of travelling
    summer([, ink, a, b]) {
      let s = '';
      for (let i = 0; i < 24; i++) { const an = (i / 24) * 6.283, [x1, y1] = at(138, 60, 40, an), [x2, y2] = at(138, 60, i % 2 ? 50 : 56, an); s += line(`M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`, a, 4); }
      s += dot(138, 60, 33, a);
      const from = [44, 158];
      for (const [x, y] of [[96, 142], [128, 118], [168, 134], [182, 98], [70, 92], [104, 66], [34, 62], [150, 168]]) {
        const mx = (from[0] + x) / 2, my = Math.min(from[1], y) - Math.abs(x - from[0]) * 0.28 - 14;
        s += line(`M${from[0]} ${from[1]}Q${n(mx)} ${n(my)} ${x} ${y}`, ink, 2.6, 'stroke-dasharray="1 6"') + dot(x, y, 6, ink) + dot(x, y, 2.4, b);
      }
      return s + line('M0 184q12 -9 25 0t25 0t25 0t25 0t25 0t25 0t25 0t25 0', ink, 3.4) + dot(from[0], from[1], 11, ink) + dot(from[0], from[1], 5.5, a);
    },
    // a tree that gains a branch
    newbranch([, ink, a, b], rnd) {
      let s = '';
      const tip = (x, y, col, w) => { s += line(`M${x} ${y}H${n(168 + rnd() * 12)}`, col, w); };
      s += line('M12 104H30M30 60V150M30 60H58M58 34V86M30 150H72M72 130V172', ink, 4);
      [[58, 34, [18, 26, 34, 42, 50]], [58, 86, [66, 74, 82, 90, 98]], [72, 172, [154, 163, 172, 181, 190]]].forEach(([x, y, tips], g) => {
        s += line(`M${x} ${y}H${x + 34}M${x + 34} ${tips[0]}V${tips[4]}`, ink, 3);
        tips.forEach(t => tip(x + 34, t, g === 1 ? a : ink, 3));
      });
      s += line('M72 130H116M116 122V138', b, 7);
      [122, 130, 138].forEach(y => { s += line(`M116 ${y}H176`, b, 5) + dot(178, y, 4.4, b); });
      return s;
    },
    // clades taking over from one another, month by month
    clades([, ink, a, b], rnd) {
      const k = 21, tops = Array.from({ length: 5 }, () => []), cols = [ink, a, '#6F9BD1', b, '#3E7C7B'];
      for (let i = 0; i < k; i++) {
        const t = i / (k - 1), w = [1.4 - t * 1.2, 0.5 + Math.sin(t * 3) * 0.5, 0.2 + t * 0.5, 0.15 + t * t * 1.5, 0.5 * (1 - t) + 0.12].map(v => Math.max(0.06, v + rnd() * 0.06));
        const sum = w.reduce((x, y) => x + y, 0); let y = 24;
        w.forEach((v, c) => { y += (v / sum) * 152; tops[c].push([i * 10, y]); });
      }
      let prev = Array.from({ length: k }, (_, i) => [i * 10, 24]), s = '';
      tops.forEach((row, c) => { s += shape('M' + prev.map(p => p.map(n).join(' ')).join('L') + 'L' + [...row].reverse().map(p => p.map(n).join(' ')).join('L') + 'Z', cols[c]); prev = row; });
      for (let x = 0; x <= 200; x += 33.3) s += line(`M${n(x)} 180V188`, ink, 2.4);
      return s;
    },
    // for a paper without a drawing of its own
    virus([, ink, a, b], rnd) {
      let s = virion(96, 104, 48, a, ink, 16) + virion(168, 36, 15, b, ink, 10) + virion(30, 34, 11, b, ink, 9) + virion(172, 170, 12, a, ink, 9);
      for (let i = 0; i < 9; i++) s += dot(70 + rnd() * 52, 78 + rnd() * 52, 3 + rnd() * 5, b, 'opacity=".8"');
      return s;
    },
    bacilli([, ink, a, b], rnd) {
      let s = '';
      for (let i = 0; i < 44; i++) s += rod(14 + rnd() * 172, 14 + rnd() * 172, 28 + rnd() * 14, 9, -35 + rnd() * 70, [ink, a, b, a][i % 4]);
      return s;
    },
  };

  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function drawing(book) {
    const own = (typeof BOOK_COVERS !== 'undefined' && BOOK_COVERS[book.key]) || {};
    if (own.image) return { image: own.image };
    const art = ART[own.art] || (book.topic === 'tb' ? ART.bacilli : book.topic === 'cov' ? ART.virus : ART.network);
    const pal = colours(book.venue, seedOf(book.venue));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${art(pal, dice(seedOf(book.key || book.title)))}</svg>`;
    return { pal, url: `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}")` };
  }

  // ---------- Cover, spine and back, as HTML ----------
  return function bookCover(book) {
    const art = drawing(book), pal = art.pal || colours(book.venue, seedOf(book.venue));
    const vars = `--bg:${pal[0]};--ik:${pal[1]};--c2:${pal[2]};--c3:${pal[3]}`;
    const name = book.venue || 'Preprint', words = name.split(' ');
    // as big as the longest word allows, and smaller the more lines it takes
    const size = n(Math.min(27, 138 / Math.max(...words.map(w => w.length)), words.length > 1 ? 14.6 : 27, name.length > 24 ? 12 : 27));
    const issue = book.volume ? `vol. ${esc(book.volume)}${book.issue ? ` no. ${esc(book.issue)}` : ''}` : (book.preprint ? 'preprint' : '');
    const front = art.image
      ? `<div class="cv cv--image" style="${vars};background-image:url('${esc(art.image)}')"></div>`
      : `<div class="cv" style="${vars}"><span class="cv-mast" style="font-size:${size}cqw">${esc(name)}</span><span class="cv-strip"><span>${issue}</span><span>${esc(book.year)}</span></span><span class="cv-art" style='background-image:${art.url}'></span><span class="cv-title">${esc(book.title).replace(/SARS-CoV-2/g, '<span class="nb">$&</span>')}</span></div>`;
    return { vars, front, art: art.url || `url('${esc(art.image)}')`, spine: `<span class="cv-spine-name">${esc(name)}</span><span class="cv-spine-year">${esc(book.year)}</span>` };
  };
})();
