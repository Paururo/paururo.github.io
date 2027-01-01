// ============================================================
// The library: every paper as a magazine on a shelf. Take one,
// turn it in your hands, open it and read it. The list comes
// from ORCID (main.js), the full text of the openly licensed
// papers from PubMed Central (or Europe PMC, when that one is
// slow) and their figures from PubMed Central's open-access
// store. Nothing is copied into this site.
// ============================================================

(() => {
  const EPMC = 'https://www.ebi.ac.uk/europepmc/webservices/rest/';
  const NCBI = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pmc&id=';
  const FIGURES = 'https://pmc-oa-opendata.s3.amazonaws.com/';
  const CACHE = 'library_v1';
  const ME = 'Ruiz-Rodriguez';
  const BOOK_FONT = 'https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400..700;1,6..72,400..700&display=swap';
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (sel, root = document) => root.querySelector(sel);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  let books = [];          // one per paper, in the order of the list
  const texts = new Map(); // full texts already fetched, by PMC number

  // ==================== THE SHELF ====================
  const plain = (html) => { const d = new DOMParser().parseFromString(String(html || ''), 'text/html'); return d.body.textContent.replace(/\s+/g, ' ').trim(); };
  const NAMES = { 'plos pathogens': 'PLOS Pathogens', 'frontiers in microbiology': 'Frontiers in Microbiology', 'infection genetics and evolution': 'Infection, Genetics and Evolution' };

  function makeBook(pub, idx) {
    const key = (pub.doi || '').toLowerCase(), led = SELECTED_WORK.find(w => w.doi.toLowerCase() === key);
    const venue = pub.journal || (pub.type === 'preprint' ? preprintServer(pub.doi) : '') || '';
    return {
      idx, key, doi: pub.doi, title: plain(pub.title), year: pub.year, topic: pathogenOf(pub), role: pubRole(pub.doi),
      venue: NAMES[venue.toLowerCase()] || venue, preprint: pub.type === 'preprint', inShort: led ? plain(led.summary) : '',
    };
  }

  function addDetails(details) {
    books.forEach(b => {
      const d = details[b.key];
      if (!d) return;
      Object.assign(b, d);
      b.open = !!(d.pmcid && d.free && /^cc/i.test(d.license || ''));
    });
  }

  async function fetchDetails() {
    const saved = cacheGet(CACHE), dois = books.map(b => b.key).filter(Boolean);
    if (saved && dois.every(d => d in saved)) return saved;
    const query = dois.map(d => `DOI:"${d}"`).join(' OR ');
    const res = await fetch(`${EPMC}search?format=json&resultType=core&pageSize=100&query=${encodeURIComponent(query)}`);
    if (!res.ok) throw new Error(`Europe PMC answered ${res.status}`);
    const details = Object.fromEntries(dois.map(d => [d, null]));
    for (const r of (await res.json()).resultList?.result || []) {
      const key = (r.doi || '').toLowerCase();
      if (!(key in details)) continue;
      details[key] = {
        pmcid: r.pmcid || '', free: r.isOpenAccess === 'Y', license: r.license || '', pages: r.pageInfo || '',
        volume: r.journalInfo?.volume || '', issue: r.journalInfo?.issue || '',
        authors: (r.authorString || '').replace(/\.$/, '').split(', ').filter(Boolean),
        abstract: r.license ? r.abstractText || '' : '',
      };
    }
    cacheSet(CACHE, details);
    return details;
  }

  // a magazine as a box: front, back, spine and the edges of its pages
  const boxHTML = (b) => {
    const c = bookCover(b);
    return `<span class="bx-front">${c.front}</span><span class="bx-spine" style="${c.vars}">${c.spine}</span><span class="bx-edge"></span>`;
  };

  function renderShelf() {
    const list = $('#libShelf');
    list.innerHTML = books.map(b => `
      <li class="lib-slot"><button type="button" class="lib-book" data-idx="${b.idx}" aria-haspopup="dialog" aria-label="${escapeHtml(`${b.title}. ${b.venue}, ${b.year}. ${b.open ? 'Full text inside' : 'Summary and link'}`)}">
        <span class="bx" aria-hidden="true">${boxHTML(b)}${b.open ? '<span class="bx-ribbon"></span>' : ''}</span>
      </button></li>`).join('');
    $('#library').hidden = false;
    filterShelf();
  }

  function filterShelf() {
    document.querySelectorAll('.lib-book').forEach(btn => btn.classList.toggle('is-out', !pubMatches(+btn.dataset.idx)));
  }

  function showLabel(btn) {
    const label = $('#libLabel'), b = btn && books[+btn.dataset.idx];
    label.textContent = b ? `${b.title} · ${b.venue}, ${b.year}` : label.dataset.rest;
    label.classList.toggle('is-on', !!b);
  }

  // main.js calls this with the papers from ORCID
  async function stockLibrary(pubs) {
    if (!$('#library')) return;
    books = pubs.map(makeBook);
    renderShelf();
    try { addDetails(await fetchDetails()); renderShelf(); } catch (err) { console.warn('The library has no details yet:', err); }
  }

  // ==================== FROM THE PAPER'S XML TO THE PAGE ====================
  // Only the tags listed here get through, and always as new elements.
  const INLINE = { italic: 'em', bold: 'strong', sup: 'sup', sub: 'sub', underline: 'u', monospace: 'code' };
  const SKIP = new Set(['fig', 'table-wrap', 'fig-group', 'graphic', 'media', 'supplementary-material', 'object-id', 'alt-text', 'permissions', 'fn', 'label', 'title']);
  const safeLink = (url) => (/^https?:\/\//i.test(url || '') ? url : '');
  const href = (node) => node.getAttribute('xlink:href') || node.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '';
  const kids = (node, tag) => [...node.children].filter(c => c.localName === tag);

  function inline(node, out) {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) { out.append(c.data.replace(/\s+/g, ' ')); continue; }
      if (c.nodeType !== 1 || SKIP.has(c.localName)) continue;
      const tag = c.localName;
      if (tag === 'xref') {
        const type = c.getAttribute('ref-type'), rid = (c.getAttribute('rid') || '').split(' ')[0];
        if (rid && ['bibr', 'fig', 'table'].includes(type)) { const a = el('a', `rd-ref rd-ref--${type}`); a.href = '#'; a.setAttribute('role', 'button'); a.dataset.to = rid; inline(c, a); out.append(a); } else inline(c, out);
      } else if (tag === 'ext-link' || tag === 'uri') {
        const url = safeLink(href(c));
        if (url) { const a = el('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; inline(c, a); out.append(a); } else inline(c, out);
      } else if (tag === 'math') out.append(mathOf(c));
      else if (tag === 'tex-math') continue;
      else if (tag === 'break') out.append(' ');
      else if (tag === 'sc') { const s = el('span', 'rd-sc'); inline(c, s); out.append(s); }
      else if (INLINE[tag]) { const s = el(INLINE[tag]); inline(c, s); out.append(s); }
      else if (tag === 'list' || tag === 'p') { out.append(' '); inline(c, out); }
      else inline(c, out);
    }
    return out;
  }
  function mathOf(node) {   // formulas, without any attribute
    const m = document.createElementNS('http://www.w3.org/1998/Math/MathML', node.localName);
    for (const c of node.childNodes) { if (c.nodeType === 3) m.append(c.data); else if (c.nodeType === 1 && c.localName !== 'annotation' && c.localName !== 'annotation-xml') m.append(mathOf(c)); }
    return m;
  }

  function tableOf(node) {
    const t = el(node.localName);
    for (const at of ['colspan', 'rowspan']) { const v = parseInt(node.getAttribute(at), 10); if (v > 1 && v < 200) t.setAttribute(at, v); }
    if (['td', 'th'].includes(node.localName)) return inline(node, t);
    for (const c of node.children) if (['thead', 'tbody', 'tfoot', 'tr', 'td', 'th'].includes(c.localName)) t.append(tableOf(c));
    return t;
  }

  // figures and tables open larger with a click, Enter or the space bar
  // Some journals send a reference as bare pieces, with no spaces or commas
  // between them. This puts them back on a copy of it.
  function spaced(cite) {
    const c = cite.cloneNode(true), doc = c.ownerDocument, bare = c.localName === 'element-citation';
    const glued = (n) => n.previousSibling && n.previousSibling.nodeType === 1, before = (n, text) => n.before(doc.createTextNode(text));
    c.querySelectorAll('pub-id').forEach(n => { if (n.getAttribute('pub-id-type') !== 'doi' && !/pm(c?id|c)\W*$/i.test(n.previousSibling?.data || '')) n.remove(); else if (!bare && n.getAttribute('pub-id-type') === 'doi' && !/doi\W*$|doi\.org\/$/i.test(n.previousSibling?.textContent || n.parentNode.previousSibling?.textContent || '')) before(n, ' doi '); });
    c.querySelectorAll('person-group, element-citation').forEach(g => g.childNodes.forEach(n => { if (n.nodeType === 3 && !n.data.trim()) n.remove(); }));
    c.querySelectorAll('given-names').forEach(n => { if (glued(n)) before(n, ' '); });
    c.querySelectorAll('name, string-name, collab, etal').forEach(n => { if (n.localName === 'etal' && !n.textContent.trim()) n.textContent = /^\s*\./.test((n.nextSibling || n.parentNode.nextSibling)?.data || '') ? 'et al' : 'et al.'; if (glued(n)) before(n, ', '); });
    if (bare) {
      const sign = { volume: ';', issue: '(', fpage: ':', 'elocation-id': ':', lpage: '–', year: ' ', 'pub-id': '. doi ' };
      kids(c, 'issue').forEach(n => n.after(doc.createTextNode(')')));
      [...c.children].forEach((n, i) => { if (i) before(n, sign[n.localName] || (/[.?!]$/.test(n.previousElementSibling.textContent.trim()) ? ' ' : '. ')); });
    }
    return c;
  }
  const pressable = (node, name) => { node.tabIndex = 0; node.setAttribute('role', 'button'); if (name) node.setAttribute('aria-label', name); };

  const isNotes = (t) => /^(associated data|supplementary (material|data|materials)|supporting information|contributor information)$/i.test(t);

  // the paper as a flat run of blocks, in reading order
  function readPaper(xml, book) {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    if (doc.querySelector('parsererror')) throw new Error('unreadable XML');
    const blocks = [], refs = new Map(), heads = [];
    const push = (node, kind = 'text', more = {}) => { blocks.push({ node, kind, at: blocks.length, ...more }); return node; };
    const heading = (text, level) => { const h = el(`h${clamp(level + 1, 2, 4)}`, 'rd-h'); h.append(text); push(h, 'head'); if (level === 1) heads.push({ title: h.textContent, at: h }); };

    function figure(f) {
      const box = el('figure', 'rd-fig'), id = f.getAttribute('id') || '', g = f.querySelector('graphic');
      const name = g && [...f.querySelectorAll('graphic')].map(href).find(h => /\.(jpe?g|png|webp)$/i.test(h)) || (g && href(g));
      if (!name) return;
      const img = el('img'); img.dataset.name = name.split('/').pop(); pressable(img);
      box.append(img);
      const cap = el('p', 'rd-cap'), lab = kids(f, 'label')[0], c = kids(f, 'caption')[0];
      if (lab) cap.append(el('strong', '', `${lab.textContent.trim().replace(/[.:]$/, '')}. `));
      if (c) { kids(c, 'title').forEach(t => { const s = el('strong'); inline(t, s); cap.append(s, ' '); }); kids(c, 'p').forEach(p => { inline(p, cap); cap.append(' '); }); }
      img.alt = lab ? `${lab.textContent.trim()} of the paper, described in its caption` : 'Figure of the paper';
      push(box, 'float', { id, cap });
    }
    function table(w) {
      const t = w.querySelector('table'); if (!t) return;
      const box = el('div', 'rd-table'), cap = el('p', 'rd-cap'), lab = kids(w, 'label')[0], c = kids(w, 'caption')[0];
      if (lab) cap.append(el('strong', '', `${lab.textContent.trim().replace(/[.:]$/, '')}. `));
      if (c) for (const p of c.children) { inline(p, cap); cap.append(' '); }
      kids(w, 'table-wrap-foot').forEach(f => { cap.append(el('br')); for (const n of f.querySelectorAll('p')) { inline(n, cap); cap.append(' '); } });
      box.append(tableOf(t)); pressable(box, 'See the whole table'); push(box, 'float', { id: w.getAttribute('id') || '', cap });
    }
    const float = (n) => (n.localName === 'fig' ? figure(n) : n.localName === 'table-wrap' ? table(n) : n.localName === 'fig-group' ? kids(n, 'fig').forEach(figure) : null);
    // some papers keep their figures apart from the text: each one goes in
    // after the first paragraph that mentions it
    const apart = new Map([...doc.querySelectorAll('article > floats-group > *')].map((n, i) => [n.getAttribute('id') || `apart-${i}`, n]));
    const bring = (id) => { const n = apart.get(id); if (n) { apart.delete(id); float(n); } };
    function block(node, level) {
      const tag = node.localName;
      if (tag === 'sec' || tag === 'app' || tag === 'ack') {
        const t = kids(node, 'title')[0], text = t ? t.textContent.trim() : (tag === 'ack' ? 'Acknowledgments' : '');
        if (isNotes(text)) return;
        if (text) { const f = document.createDocumentFragment(); inline(t || el('i', '', text), f); heading(f.textContent.trim() ? f : text, level); }
        for (const c of node.children) if (c.localName !== 'title' && c.localName !== 'label') block(c, level + 1);
      } else if (tag === 'p') {
        const p = inline(node, el('p')); if (p.textContent.trim()) push(p);
        node.querySelectorAll('fig, table-wrap').forEach(float);
        if (apart.size) node.querySelectorAll('xref').forEach(x => (x.getAttribute('rid') || '').split(' ').forEach(bring));
      } else if (tag === 'fig' || tag === 'fig-group' || tag === 'table-wrap') float(node);
      else if (tag === 'list') kids(node, 'list-item').forEach(i => push(inline(i, el('p', 'rd-li'))));
      else if (tag === 'disp-formula') push(inline(node, el('p', 'rd-math')));
      else if (tag === 'boxed-text' || tag === 'disp-quote') for (const c of node.children) { if (c.localName === 'caption' || c.localName === 'title') { const p = el('p'), s = el('strong'); inline(c, s); p.append(s); if (p.textContent.trim()) push(p); } else block(c, level + 1); }
      else if (tag === 'ref-list') references(node);
      else if (tag === 'fn-group') node.querySelectorAll('p').forEach(p => block(p, level));
    }
    function references(list) {
      if (!heads.length || !/^references$/i.test(heads[heads.length - 1].title)) heading('References', 1);
      list.querySelectorAll('ref').forEach((r, i) => {
        const p = el('p', 'rd-bib'), cite = r.querySelector('mixed-citation, element-citation'), lab = r.querySelector('label');
        p.append(el('span', 'rd-bib-n', `${(lab ? lab.textContent : String(i + 1)).trim().replace(/\.$/, '')}.`), ' ');
        if (cite) inline(spaced(cite), p);
        p.normalize();
        refs.set(r.getAttribute('id'), push(p, 'text', { id: r.getAttribute('id') }));
      });
    }

    push(frontMatter(book, doc), 'page');
    const abs = [...doc.querySelectorAll('article-meta > abstract')].filter(a => !/graphical|teaser|toc/.test(a.getAttribute('abstract-type') || ''));
    abs.forEach((a, i) => {
      const t = kids(a, 'title')[0]; heading(t ? t.textContent.trim() : (i ? 'Summary' : 'Abstract'), 1);
      for (const c of a.children) if (c.localName !== 'title') block(c, 2);
    });
    const body = doc.querySelector('article > body');
    if (body) for (const c of body.children) block(c, 1);
    [...apart.keys()].forEach(bring);
    const back = doc.querySelector('article > back');
    if (back) for (const c of back.children) block(c, 1);
    return { blocks, refs, heads };
  }

  // SARS-CoV-2 in one piece at the end of a line
  function keepWhole(h) {
    const walk = document.createTreeWalker(h, NodeFilter.SHOW_TEXT), found = [];
    while (walk.nextNode()) if (walk.currentNode.data.includes('SARS-CoV-2')) found.push(walk.currentNode);
    found.forEach(t => t.replaceWith(...t.data.split(/(SARS-CoV-2)/).map(x => (x === 'SARS-CoV-2' ? el('span', 'nb', x) : x))));
  }

  // title, authors, where it came out and under which licence
  function frontMatter(book, doc) {
    const page = el('div', 'rd-title');
    page.append(el('p', 'rd-title-venue', `${book.venue || 'Paper'} · ${book.year}`));
    const h = el('h2'), t = doc && doc.querySelector('article-meta article-title');
    if (t) inline(t, h); else h.textContent = book.title;
    keepWhole(h); page.append(h);
    let names = book.authors || [];
    if (doc) {
      const own = [...doc.querySelectorAll('article-meta contrib-group contrib')].filter(c => (c.getAttribute('contrib-type') || 'author') === 'author').map(c => [c.querySelector('given-names'), c.querySelector('surname')].filter(Boolean).map(x => x.textContent.trim()).join(' ')).filter(Boolean);
      if (own.length) names = own;
    }
    if (names.length) {
      const by = el('p', 'rd-title-by'), mine = names.findIndex(x => x.includes(ME));
      const write = (count) => {
        by.replaceChildren();
        names.slice(0, count).forEach((x, i) => { if (i) by.append(', '); by.append(x.includes(ME) ? el('mark', '', x) : x); });
        if (count < names.length) { by.append(` and ${names.length - count} more`); if (mine >= count) by.append(', ', el('mark', '', names[mine]), ' among them'); }
      };
      write(names.length);
      // as many names as the page has room for
      page.fit = () => {
        const over = () => by.scrollHeight > by.clientHeight + 2;
        if (!over()) return;
        let lo = 1, hi = names.length - 1;
        while (lo < hi) { const m = (lo + hi + 1) >> 1; write(m); if (over()) hi = m - 1; else lo = m; }
        write(lo);
      };
      page.append(by);
    }
    const where = [book.volume && `vol. ${book.volume}`, book.issue && `no. ${book.issue}`, book.pages].filter(Boolean).join(', ');
    const cite = el('p', 'rd-title-cite', where ? `${where}. ` : '');
    if (book.doi) { const a = el('a', '', `doi.org/${book.doi}`); a.href = `https://doi.org/${book.doi}`; a.target = '_blank'; a.rel = 'noopener'; cite.append(a); }
    page.append(cite);
    if (/^cc/i.test(book.license || '')) page.append(licence(book));
    return page;
  }
  function licence(book) {
    const kind = book.license.toLowerCase().replace(/^cc[ -]?/, '').trim(), p = el('p', 'rd-title-cc');
    const from = book.open && !book.failed ? ' Text from PubMed Central, laid out here for the screen.' : '';
    if (book.key.startsWith('10.3201/')) { p.textContent = `In the public domain.${from}`; return p; }   // a journal of the US government
    const a = el('a', '', `CC ${kind.toUpperCase()}`);
    a.href = kind === '0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : `https://creativecommons.org/licenses/${kind}/4.0/`; a.target = '_blank'; a.rel = 'noopener';
    p.append('© the authors, under a ', a, ' licence.', from);
    return p;
  }

  // what there is to read when the full text cannot be shown here
  function shortBook(book) {
    const blocks = [], heads = [], push = (node, kind = 'text') => blocks.push({ node, kind, at: blocks.length });
    push(frontMatter(book), 'page');
    const abs = book.abstract && /^cc/i.test(book.license) ? new DOMParser().parseFromString(book.abstract, 'text/html').body : null;
    if (book.inShort) { push(el('h2', 'rd-h', 'In short'), 'head'); push(el('p', '', book.inShort)); }
    if (abs) {
      const h = el('h2', 'rd-h', 'Abstract'); push(h, 'head'); heads.push({ title: 'Abstract', at: h });
      let p = el('p');
      for (const c of abs.childNodes) { if (c.nodeType === 1 && /^H\d$/.test(c.tagName)) { if (p.textContent.trim()) push(p); p = el('p'); p.append(el('strong', '', `${c.textContent.trim()}. `)); } else p.append(c.textContent); }
      if (p.textContent.trim()) push(p);
    }
    const end = el('div', 'rd-away');
    const why = book.failed ? 'The full text did not arrive this time. You can read it at the journal, or close this and try again later.'
      : book.preprint ? `The full preprint is on ${book.venue}, free to read.`
      : /^cc/i.test(book.license || '') ? 'The full text is free to read on the journal’s own site.'
      : 'The journal keeps the rights to this one, so the full text stays on its site.';
    end.append(el('p', '', why));
    if (book.doi) { const a = el('a', 'rd-go', book.preprint ? `Read it on ${book.venue}` : `Read it in ${book.venue}`); a.href = `https://doi.org/${book.doi}`; a.target = '_blank'; a.rel = 'noopener'; end.append(a); }
    if (blocks.length === 1) { const art = el('div', 'rd-art'), c = bookCover(book); art.style.cssText = c.vars; art.style.backgroundImage = c.art; end.classList.add('rd-away--alone'); end.prepend(art); }   // nothing else to show: the drawing of the cover, large
    push(end, 'solid');
    return { blocks, heads, refs: new Map() };
  }

  // some journals number their papers instead of their pages
  const articleNumber = (xml) => xml.match(/<article-meta>[\s\S]*?<\/article-meta>/)?.[0].replace(/<related-article[\s\S]*?<\/related-article>/g, '').match(/<elocation-id[^>]*>([^<]+)</)?.[1].trim() || '';

  async function fetchText(book) {
    if (!texts.has(book.pmcid)) {
      const job = (async () => {
        const xml = await fetchXML(book.pmcid);
        const names = [...new Set([...xml.matchAll(/<graphic\b[^>]*?href="([^"]+\.(?:jpe?g|png|webp))"/gi)].map(m => m[1].split('/').pop()))];
        return { xml, figures: await findFigures(book.pmcid, names) };
      })();
      texts.set(book.pmcid, job);
      job.catch(() => texts.delete(book.pmcid));
    }
    return texts.get(book.pmcid);
  }

  // PubMed Central first; if it fails or takes its time, Europe PMC as well,
  // and whichever arrives first is the one that is read
  async function getXML(url) {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
    const xml = await res.text();
    if (!/<body[\s>]/.test(xml)) throw new Error(`${new URL(url).hostname} sent no text`);
    return xml;
  }
  function fetchXML(pmcid) {
    const first = getXML(NCBI + pmcid.replace(/\D/g, ''));
    const late = Promise.race([first.then(() => 0, () => 0), new Promise(r => setTimeout(r, 2500))]);
    let arrived = false; first.then(() => { arrived = true; }, () => {});
    const second = late.then(() => (arrived ? first : getXML(`${EPMC}${pmcid}/fullTextXML`)));
    return Promise.any([first, second]);
  }

  // The store keeps each version of a paper in its own folder (PMC123.1,
  // PMC123.2): the first figure says which one it is. Sizes are needed before
  // the pages can be laid out.
  const sizeOf = (url, ms = 9000) => new Promise(done => {
    const img = new Image(), t = setTimeout(() => done(null), ms);
    img.onload = () => { clearTimeout(t); done({ url, w: img.naturalWidth, h: img.naturalHeight }); };
    img.onerror = () => { clearTimeout(t); done(null); };
    img.src = url;
  });
  async function findFigures(pmcid, names) {
    const found = {};
    if (!names.length) return found;
    for (const v of [1, 2, 3]) {
      const base = `${FIGURES}${pmcid}.${v}/`, first = await sizeOf(base + names[0]);
      if (!first) continue;
      found[names[0]] = first;
      const rest = await Promise.all(names.slice(1).map(x => sizeOf(base + x)));
      rest.forEach((f, i) => { if (f) found[names[i + 1]] = f; });
      break;
    }
    return found;
  }

  // ==================== LAYING OUT THE PAGES ====================
  // Each page is a real page: the text is cut where the sheet ends, so it can
  // be selected, searched and read aloud, and only the open pages are shown.
  async function layOut(paper, figures, sheet, alive) {
    const pages = [], where = new Map(), waiting = [];
    let body, H = 0, page;
    const fits = () => body.scrollHeight <= H + 1;
    const fresh = () => {
      page = el('div', 'rd-page'); body = el('div', 'rd-body'); page.append(body);
      sheet.replaceChildren(page); H = body.clientHeight; pages.push(page);
      page.dataset.at = page.dataset.at || '';
    };
    // the place of a page is that of its first words: figures can come later than where they belong
    const note = (b) => {
      const pic = b.kind === 'float';
      if (page.dataset.at === '' || (page.dataset.pic && !pic)) { page.dataset.at = b.at; if (pic) page.dataset.pic = '1'; else delete page.dataset.pic; }
      if (b.id) where.set(b.id, page);
    };
    const lastHeads = () => { const out = []; let c = body.lastElementChild; while (c && c.classList.contains('rd-h')) { out.unshift(c); c = c.previousElementSibling; } return out; };
    const turn = () => {
      const carry = lastHeads(), all = carry.length === body.children.length;
      if (!all) carry.forEach(c => c.remove());
      fresh();
      if (!all) {
        while (waiting.length && !carry.length) { const f = waiting.shift(); setFloat(f, true); if (body.scrollHeight > H * 0.6) break; }
        carry.forEach(c => { body.append(c); where.set(c, page); });
      }
    };

    function setFloat(b, force) {   // a figure or a table, with its caption
      const img = b.node.querySelector('img'), before = body.children.length, W = body.clientWidth;
      if (img) {
        const f = figures[img.dataset.name];
        if (!f) { b.node.replaceChildren(el('p', 'rd-gone', 'This figure did not load. It is in the paper at the journal.')); }
        else {
          const room = force ? H * 0.66 : H * 0.5, w = Math.min(W, room * f.w / f.h, f.w);
          img.decoding = 'sync'; img.src = f.url; img.width = Math.round(w); img.height = Math.round(w * f.h / f.w);
        }
      } else b.node.style.maxHeight = `${Math.round(H * 0.72)}px`;
      const cap = b.cap.cloneNode(true);
      if (img) body.append(b.node, cap); else body.append(cap, b.node);
      if (fits()) { note(b); return true; }
      if (!force) { while (body.children.length > before) body.lastElementChild.remove(); return false; }
      note(b);
      if (img && figures[img.dataset.name]) {   // a long caption: a smaller figure first
        const over = body.scrollHeight - H, h = img.height, h2 = Math.min(h, Math.max(H * 0.36, h - over));
        img.width = Math.round(img.width * h2 / h); img.height = Math.round(h2);
      } else if (!img) b.node.style.maxHeight = `${Math.round(Math.max(H * 0.4, H * 0.72 - (body.scrollHeight - H)))}px`;
      if (!fits()) {   // still too long: the caption goes on overleaf, whole if there is no room to start it here
        if (!img) body.append(cap);
        let rest = cut(cap);
        if (!rest || !fits()) { if (rest) cap.append(...rest.childNodes); cap.remove(); rest = cap; }
        fresh(); setText({ node: rest, at: b.at, kind: 'float' });
      }
      return true;
    }

    // cuts a paragraph where the page ends and gives back what is left over
    function cut(p, spare = 0) {   // spare: lines to leave empty
      const lh = parseFloat(getComputedStyle(p).lineHeight) || 20, end = body.getBoundingClientRect().top + H - spare * lh;
      const top = p.getBoundingClientRect().top;
      if (end - top < lh * 2) return null;
      const nodes = [], walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let total = 0;
      while (walk.nextNode()) { nodes.push([walk.currentNode, total]); total += walk.currentNode.length; }
      const find = (i) => { let lo = 0, hi = nodes.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (nodes[m][1] <= i) lo = m; else hi = m - 1; } return [nodes[lo][0], i - nodes[lo][1]]; };
      const range = document.createRange();
      const over = (i) => {
        for (let k = i; k < total; k++) { const [n, o] = find(k); range.setStart(n, o); range.setEnd(n, o + 1); const r = range.getBoundingClientRect(); if (r.height) return (r.top + r.bottom) / 2 > end - lh * 0.45; }
        return true;
      };
      let lo = 0, hi = total;
      while (lo < hi) { const m = (lo + hi) >> 1; if (over(m)) hi = m; else lo = m + 1; }
      if (lo < 2 || lo >= total) return null;
      const all = p.textContent; let k = lo;   // back to the start of the word
      while (k > lo - 40 && k > 0 && !/\s/.test(all[k - 1])) k--;
      if (k <= lo - 40 || k <= 0) k = lo;
      const [n, o] = find(k); range.setStart(n, o); range.setEnd(p, p.childNodes.length);
      const tail = p.cloneNode(false); tail.append(range.extractContents()); tail.classList.add('rd-cont');
      return tail;
    }

    function setText(b) {
      let node = b.node;
      const whole = node.textContent.length || 1, at = () => b.at + 0.99 * (1 - node.textContent.length / whole);
      for (let guard = 0; guard < 60; guard++) {
        const start = at();
        body.append(node);
        if (fits()) { note({ at: start, id: guard ? '' : b.id, kind: b.kind }); return; }
        let tail = null;
        for (let spare = 0; spare < 3 && !tail && b.kind !== 'head' && b.kind !== 'solid'; spare++) {
          tail = cut(node, spare);
          if (tail && !fits()) { node.append(...tail.childNodes); node.normalize(); tail = null; }
        }
        if (tail) { note({ at: start, id: guard ? '' : b.id, kind: b.kind }); node = tail; turn(); continue; }
        node.remove();
        if (!body.children.length) { body.append(node); note(b); return; }   // taller than a page: leave it
        turn();
      }
    }

    fresh();
    let pause = performance.now();
    for (const b of paper.blocks) {
      if (b.kind === 'page') {
        body.append(b.node); b.node.fit?.(); note(b);
        for (let k = 1; !fits() && k > 0.7; k -= 0.06) { b.node.classList.add('is-tight'); b.node.style.fontSize = `${k}em`; b.node.fit?.(); }   // a low screen
        page.classList.add('rd-page--title'); fresh(); continue; }
      if (b.kind === 'float') { if (waiting.length || !setFloat(b, !body.children.length)) waiting.push(b); }
      else setText(b);
      if (b.kind === 'head') where.set(b.node, b.node.closest('.rd-page'));
      if (performance.now() - pause > 24) { await new Promise(r => setTimeout(r)); if (!alive()) return null; pause = performance.now(); }
    }
    while (waiting.length) { if (body.children.length) fresh(); setFloat(waiting.shift(), true); }
    if (!body.children.length) pages.pop();
    sheet.replaceChildren();
    const index = new Map(pages.map((p, i) => [p, i]));
    pages.forEach((p, i) => { if (i) p.append(el('span', 'rd-folio', String(i + 1))); });
    return { pages, pageOf: (x) => index.get(where.get(x)) };
  }

  // ==================== THE READER ====================
  const R = { book: null, paper: null, pages: [], page: 0, spread: 0, two: true, far: false, flat: false, state: 'shut', zoom: 0, ry: 24, rx: -6, tilt: 24, yaw: 0, job: 0, open: false };
  let dlg, bk;

  function buildReader() {
    dlg = el('dialog', 'rd'); dlg.id = 'reader'; dlg.setAttribute('aria-labelledby', 'rdName');
    dlg.innerHTML = `
      <header class="rd-bar">
        <p class="rd-name" id="rdName"></p>
        <div class="rd-tools">
          <span class="rd-open-only"><button type="button" class="rd-btn" data-do="contents" aria-expanded="false" aria-controls="rdContents"><i class="fas fa-list" aria-hidden="true"></i><span class="rd-word">contents</span></button>
          <button type="button" class="rd-btn" data-do="view"></button>
          <button type="button" class="rd-btn" data-do="smaller" aria-label="Smaller text">A&minus;</button>
          <button type="button" class="rd-btn" data-do="bigger" aria-label="Bigger text">A+</button></span>
          <button type="button" class="rd-btn" data-do="cite" aria-expanded="false" aria-controls="rdCite"><i class="fas fa-quote-right" aria-hidden="true"></i><span class="rd-word">cite</span></button>
          <a class="rd-btn" id="rdJournal" target="_blank" rel="noopener"><i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i><span class="rd-word">journal</span></a>
          <button type="button" class="rd-btn" data-do="close" aria-label="Put it back on the shelf"><i class="fas fa-xmark" aria-hidden="true"></i></button>
        </div>
      </header>
      <div class="rd-contents" id="rdContents" hidden></div>
      <div class="rd-contents rd-cite" id="rdCite" role="group" aria-label="Cite this paper" hidden>
        <div class="rd-cite-as" role="group" aria-label="Format">${Object.entries(CITE_FORMATS).map(([k, name]) => `<button type="button" data-do="cite-as" data-as="${k}">${name}</button>`).join('')}</div>
        <p class="rd-cite-text" id="rdCiteText" tabindex="0"></p>
        <button type="button" class="btn btn--ink" data-do="copy">copy</button><span class="rd-cite-said" id="rdCiteSaid" role="status"></span>
      </div>
      <div class="rd-stage" id="rdStage">
        <button type="button" class="rd-side rd-side--prev rd-open-only" data-do="prev" aria-label="Previous page"><i class="fas fa-chevron-left" aria-hidden="true"></i></button>
        <div class="bk" id="rdBook"></div>
        <button type="button" class="rd-side rd-side--next rd-open-only" data-do="next" aria-label="Next page"><i class="fas fa-chevron-right" aria-hidden="true"></i></button>
      </div>
      <footer class="rd-foot">
        <div class="rd-shut-only"><button type="button" class="btn btn--ink" data-do="open">open it</button><button type="button" class="btn btn--paper" data-do="flip">turn it over</button><p class="rd-hint">drag it to spin it</p></div>
        <div class="rd-open-only rd-where"><input type="range" id="rdScrub" min="0" value="0" aria-label="Page"><span class="rd-count" id="rdCount" aria-live="polite"></span></div>
      </footer>
      <div class="rd-note" id="rdNote" role="note" hidden></div>
      <div class="rd-zoom" id="rdZoom" hidden><button type="button" class="rd-btn" data-do="unzoom" aria-label="Close the figure"><i class="fas fa-xmark" aria-hidden="true"></i></button><div class="rd-zoom-in" id="rdZoomIn" tabindex="0"></div></div>
      <div class="rd-sheet" id="rdSheet" aria-hidden="true"></div>`;
    document.body.append(dlg);
    bk = $('#rdBook');
    wireReader();
  }

  function dressBook(b) {
    const c = bookCover(b), blurb = b.inShort || (/^cc/i.test(b.license || '') ? plain(b.abstract) : '');
    const bands = '<div class="sd-band"><i class="sd-shade"></i></div>'.repeat(BANDS.length);
    bk.style.cssText = c.vars; bk.className = 'bk';
    const half = (side, cls, outside) => `<div class="sd sd--${side}"><div class="sd-out">${outside}</div><div class="sd-board"><i></i><i></i><i></i></div><div class="sd-wall"></div><div class="sd-head"></div><div class="sd-foot"></div><div class="sd-fore"></div>${bands}<div class="sd-main ${cls}"></div></div>`;
    bk.innerHTML = `<div class="bk-desk"></div><div class="bk-shadow"></div><div class="bk-spine">${c.spine}</div><div class="bk-gutter"></div>
      ${half('l', 'bk-left', c.front)}${half('r', 'bk-right', '<div class="bk-back-in"><p class="bk-blurb"></p><p class="bk-doi"></p></div>')}
      <div class="bk-leaf" hidden></div>`;
    $('.bk-blurb', bk).textContent = blurb || b.title;
    $('.bk-doi', bk).textContent = b.doi ? `doi ${b.doi}` : '';
  }

  // ---------- Size ----------
  const TILT = 21;   // how far back the open magazine leans, as if on a table
  function measure() {
    const s = $('#rdStage').getBoundingClientRect(), w = dlg.clientWidth, h = s.height;
    R.two = w >= 700 || w > h * 1.25;   // only a phone held upright gets one page at a time
    let ph, pw;
    if (R.two) { ph = Math.min((h - 34) / 0.95, 940); pw = Math.min(ph * clamp(480 / ph, 0.76, 1.2), (w - clamp(w * 0.1, 40, 120)) / 2.18); if (pw / ph < 0.62) ph = pw / 0.62; }
    else { pw = Math.min((w - 34) / 1.04, 620); ph = Math.min((h - 18) / 0.98, pw * 1.75); }
    R.w = w; R.h = h; R.pw = Math.floor(pw); R.ph = Math.floor(ph); R.t = Math.round(clamp(pw * 0.085, 18, 46)); R.g = R.pw * (R.two ? 0.075 : 0.055);
    R.font = clamp((R.two ? Math.max(13, R.pw / 33) : 16) + R.zoom * 1.5, 11.5, 26);
    Object.entries({ '--pw': `${R.pw}px`, '--ph': `${R.ph}px`, '--t': `${R.t}px`, '--g': `${R.g}px`, '--fs': `${R.font.toFixed(2)}px` }).forEach(([k, v]) => dlg.style.setProperty(k, v));
    dlg.classList.toggle('is-two', R.two);
    if (R.two) R.far = false;
  }

  // Every pose is written the same way, so one can turn into another smoothly.
  // The last shift says which point of the book it turns around.
  const pose = ({ x = 0, y = 0, s = 1, rx = 0, ry = 0, tx = 0 }) => `translate3d(${x}px, ${y}px, 0px) scale(${s}) rotateX(${rx}deg) rotateY(${ry}deg) translate3d(${tx}px, 0px, ${R.t / 2}px)`;
  // shut, the cover is shown a little smaller, with room around it to spin
  const shutPose = () => pose({ s: Math.min(R.two ? 0.84 : 0.76, (R.h * 0.84) / R.ph), rx: R.rx, ry: R.ry });
  // how large the open magazine can be at that angle without leaving the stage
  const DEPTH = 2300;   // the perspective of .rd-stage
  function roomFor(rx, ry, most) {
    const a = rx * Math.PI / 180, b = ry * Math.PI / 180;
    let s = most;
    for (let turn = 0; turn < 6; turn++) {
      let far = 0;
      for (const x of [-R.pw - 8, R.pw + 8]) for (const y of [-R.ph / 2 - 7, R.ph / 2 + 7]) {
        const z = -x * Math.sin(b), near = DEPTH / (DEPTH - s * (y * Math.sin(a) + z * Math.cos(a)));
        far = Math.max(far, Math.abs(x * Math.cos(b)) * s * near / (R.w / 2 - 8), Math.abs(y * Math.cos(a) - z * Math.sin(a)) * s * near / (R.h / 2));
      }
      if (far <= 1.002) break;
      s /= far;
    }
    return s;
  }
  // open, it leans back around its spine; on a phone the eye comes down to one
  // page at a time, or stands back to see both (R.far)
  function openPose() {
    if (R.two || R.far) {
      const rx = R.flat && R.two ? 0 : R.tilt, ry = R.flat && R.two ? 0 : R.yaw;
      return pose({ s: roomFor(rx, ry, 1), rx, ry, tx: R.pw / 2 });
    }
    return pose({ rx: 11, tx: R.page % 2 ? 0 : R.pw });
  }

  // the node ends in the last frame whatever happens to the animation
  function play(node, frames, ms, easing = 'cubic-bezier(.3,.7,.2,1)') {
    node.getAnimations().forEach(a => a.cancel());
    node.style.transform = frames[frames.length - 1].transform;
    return calm() ? Promise.resolve() : node.animate(frames, { duration: ms, easing }).finished.catch(() => {});
  }
  const now = () => getComputedStyle(bk).transform;   // where the book is at this moment, also half way
  const moveTo = (pose, ms = 420, easing) => play(bk, [{ transform: now() }, { transform: pose }], ms, easing);

  // ---------- The shape of the magazine ----------
  // Two halves, each a stack of paper on its cover, hinged at the spine. The
  // left one lies face down on the right one when the magazine is shut. Open,
  // a half is a sheet that dips into the spine in narrow bands (in the margin,
  // so no word is bent), the page itself going gently down to its edge, and
  // the cut edges of the paper. Both halves are always the same height: the
  // two pages meet in the fold and their lines stay level.
  const BOARD = 3, BANDS = [60, 46, 33, 21, 11, 4], RAD = Math.PI / 180;
  function shapeHalf(half, left, open) {
    const T = R.t, W = R.pw, thick = T / 2, len = R.g / BANDS.length, main = W - R.g, sign = left ? -1 : 1;
    const up = BANDS.map(a => (open ? a : 0)), bump = open ? Math.min(W * 0.02, 3 + thick / 2) : 0, edge = thick - T, top = edge + bump;
    const low = top - up.reduce((s, a) => s + len * Math.sin(a * RAD), 0);
    let x = 0, z = low;
    const line = [[0, top - z]], wall = $('.sd-wall', half);   // the inner side of the stack, down to the cover
    wall.style.width = `${Math.max(0, z + T)}px`; wall.style.transform = `translate3d(${open ? 0 : sign}px, 0px, ${z}px) rotateY(${sign * 90}deg)`;
    half.querySelectorAll('.sd-band').forEach((band, i) => {
      band.style.width = `${len + 0.8}px`; band.style.transform = `translate3d(${sign * x}px, 0px, ${z}px) rotateY(${-sign * up[i]}deg)`;
      band.style.setProperty('--x', `${left ? i * len + len + 0.8 - W : -i * len}px`);   // its piece of the light on the page
      x += len * Math.cos(up[i] * RAD); z += len * Math.sin(up[i] * RAD); line.push([x, top - z]);
    });
    const fall = Math.asin(bump / main) / RAD, out = x + main * Math.cos(fall * RAD);
    const page = $('.sd-main', half); page.style.width = `${main}px`; page.style.transform = `translate3d(${sign * x}px, 0px, ${top}px) rotateY(${sign * fall}deg)`;
    line.push([out, bump], [out, top + T], [0, top + T]);
    const cut = `polygon(${line.map(([px, d]) => `${(left ? W - px : px).toFixed(2)}px ${d.toFixed(2)}px`).join(', ')})`;
    half.querySelectorAll('.sd-foot, .sd-head').forEach(f => { f.style.height = `${top + T}px`; f.style.transform = `translateZ(${top}px) rotateX(-90deg)`; f.style.clipPath = cut; });
    const fore = $('.sd-fore', half); fore.style.width = `${thick}px`; fore.style.transform = `translate3d(${sign * out}px, 0px, ${edge}px) rotateY(${sign * 90}deg)`;
    return { low, up, fall };   // what a leaf needs to lie exactly on it
  }
  function shape(open = R.open) {
    shapeHalf($('.sd--l', bk), true, open);
    R.form = shapeHalf($('.sd--r', bk), false, open);
    $('.bk-gutter', bk).style.transform = `translateZ(${R.form.low - 0.6}px)`;   // behind the seam, so no light comes through
  }

  // The hinge: 180 is shut, 0 is open. The spine follows the two covers.
  const leftAt = (a) => `translateZ(${-R.t / 2}px) rotateY(${a}deg) translateZ(${R.t / 2}px)`;
  const spineAt = (a) => `translateZ(${-R.t - BOARD}px) rotateY(${a / 2 - 180}deg) scaleX(${Math.max(0.001, Math.sin(a * RAD / 2)).toFixed(4)})`;
  function hinge(a) { [['.sd--l', leftAt], ['.bk-spine', spineAt]].forEach(([sel, at]) => { const n = $(sel, bk); n.getAnimations().forEach(x => x.cancel()); n.style.transform = at(a); }); }
  function swing(from, to, ms, easing) {
    moving(ms); shape();
    play($('.bk-spine', bk), Array.from({ length: 17 }, (_, i) => ({ transform: spineAt(from + (to - from) * i / 16) })), ms, easing);
    return play($('.sd--l', bk), [{ transform: leftAt(from) }, { transform: leftAt(to) }], ms, easing);
  }
  // while it moves, the paper goes from one shape to the next little by little
  function moving(ms) { bk.style.setProperty('--ms', `${ms}ms`); bk.classList.toggle('is-moving', ms > 0); }

  // ---------- Take it, open it, put it back ----------
  async function take(idx, from) {
    const b = books[idx];
    if (!b || (dlg && dlg.open)) return;   // one at a time: the last one is still on its way back
    if (!dlg) buildReader();
    if (!$('#bookFont')) { const l = el('link'); l.id = 'bookFont'; l.rel = 'stylesheet'; l.href = BOOK_FONT; document.head.append(l); }
    Object.assign(R, { book: b, paper: null, source: null, pages: [], page: 0, spread: 0, state: 'shut', ry: 24, rx: -6, tilt: TILT, yaw: 0, far: false, busy: null, open: false, place: null, from, job: R.job + 1 });
    dressBook(b);
    $('#rdName').textContent = b.title;
    $('#rdJournal').hidden = !b.doi; if (b.doi) $('#rdJournal').href = `https://doi.org/${b.doi}`;
    hideNote(); $('#rdZoom').hidden = true; panel();
    setState('shut');
    document.documentElement.classList.add('rd-lock');
    dlg.showModal();
    measure(); hinge(180); show();
    $('[data-do="open"]', dlg).focus({ preventScroll: true });
    prepare(R.job);
    const box = from && from.getBoundingClientRect(), stage = $('#rdStage').getBoundingClientRect();
    if (from) from.classList.add('is-taken');
    if (box && box.width) {
      const dx = box.left + box.width / 2 - (stage.left + stage.width / 2), dy = box.top + box.height / 2 - (stage.top + stage.height / 2);
      play(bk, [{ transform: pose({ x: dx, y: dy, s: box.height / R.ph, ry: 26 }) }, { transform: pose({ x: dx * 0.3, y: dy * 0.3 - 30, s: 0.7, rx: -4, ry: -38 }), offset: 0.55 }, { transform: shutPose() }], 900);
    } else bk.style.transform = shutPose();
  }

  // fetches the paper and lays it out while the cover is being looked at
  async function prepare(job) {
    const b = R.book, alive = () => job === R.job && dlg.open;
    b.failed = false;
    if (b.open) {
      try { R.source = await fetchText(b); b.pages ||= articleNumber(R.source.xml); } catch (err) { console.warn('No full text:', err); b.failed = true; }
      if (!alive()) return;
    }
    await Promise.race([Promise.all(['400 16px Newsreader', 'italic 400 16px Newsreader', '700 16px Newsreader'].map(f => document.fonts.load(f).catch(() => {}))), new Promise(r => setTimeout(r, 2500))]);
    if (alive()) await paginate(job);
  }

  async function paginate(job, keep) {
    const b = R.book;
    let paper;
    try { paper = R.source && !b.failed ? readPaper(R.source.xml, b) : shortBook(b); } catch (err) { console.warn('Could not read the paper:', err); b.failed = true; paper = shortBook(b); }
    const laid = await layOut(paper, R.source?.figures || {}, $('#rdSheet'), () => job === R.job && dlg.open);
    if (!laid || job !== R.job) return;
    await settle();
    if (job !== R.job || !dlg.open) return;
    R.paper = paper; R.pages = laid.pages; R.pageOf = laid.pageOf;
    let page = 0;
    if (keep != null) R.pages.forEach((p, i) => { if (!p.dataset.pic && +p.dataset.at <= keep + 1e-6) page = i; });
    R.page = page; R.spread = page >> 1;
    const list = $('#rdContents');
    list.replaceChildren(...paper.heads.map(h => { const btn = el('button', '', h.title); btn.type = 'button'; const n = R.pageOf(h.at); btn.dataset.page = n; btn.append(el('span', '', String((n || 0) + 1))); return btn; }));
    $('[data-do="contents"]', dlg).hidden = !paper.heads.length;
    show();
    if (R.state === 'open') bk.style.transform = openPose();
  }

  // Two pages side by side from the first moment: the title on the left, the
  // text on the right. R.page is the one asked for, R.spread the open pair.
  const spreads = () => Math.max(1, Math.ceil(R.pages.length / 2));
  const put = (box, page) => { box.replaceChildren(...(page ? [page] : []), el('i', 'sd-shade')); box.parentElement.classList.toggle('is-end', !page); };

  function show() {   // the pages that are open now, with nothing moving
    const left = $('.bk-left', bk), right = $('.bk-right', bk);
    put(left, R.pages[2 * R.spread]); put(right, R.pages[2 * R.spread + 1]);
    const leaf = $('.bk-leaf', bk); leaf.hidden = true; leaf.replaceChildren();
    if (!R.pages.length) { const p = el('div', 'rd-page rd-wait'); p.append(el('p', '', 'fetching the paper...')); put(right, p); }
    shape(); count();
    // the figures of the next pages are got ready now, so turning to them does not stumble
    R.pages.slice(Math.max(0, 2 * R.spread - 2), 2 * R.spread + 6).forEach(p => p.querySelectorAll('img').forEach(i => i.decode().catch(() => {})));
  }
  function count(page = R.page) {
    const n = R.pages.length, both = R.two || R.far, a = both ? 2 * (page >> 1) + 1 : page + 1, z = both ? Math.min(n, a + 1) : a;
    const scrub = $('#rdScrub'); scrub.max = (R.two ? spreads() : Math.max(1, n)) - 1; scrub.value = R.two ? page >> 1 : page; scrub.disabled = +scrub.max < 1;
    const text = n ? `${a === z ? a : `${a}–${z}`} of ${n}` : '';
    $('#rdCount').textContent = text; scrub.setAttribute('aria-valuetext', text ? `page ${text}` : '');
    // not "disabled": that would drop the focus, and the keyboard with it
    $('[data-do="prev"]', dlg).setAttribute('aria-disabled', String(a <= 1)); $('[data-do="next"]', dlg).setAttribute('aria-disabled', String(z >= n));
    const view = $('[data-do="view"]', dlg), [icon, word, name] = R.two ? (R.flat ? ['cube', '3D', 'See it in 3D'] : ['book-open', 'flat', 'Lay the pages flat']) : (R.far ? ['magnifying-glass-plus', 'one page', 'Come closer to one page'] : ['book-open', 'both pages', 'See both pages']);
    if (view.title !== name) { view.innerHTML = `<i class="fas fa-${icon}" aria-hidden="true"></i><span class="rd-word">${word}</span>`; view.setAttribute('aria-label', name); view.title = name; }
  }

  function setState(state) {
    R.state = state;
    dlg.classList.toggle('is-open', state === 'open' || state === 'opening');
    bk.classList.toggle('is-laid', state === 'open' || state === 'opening'); bk.classList.toggle('is-still', state === 'open');
    bk.querySelectorAll('.sd-main').forEach(m => { m.inert = state !== 'open'; });
  }

  async function openBook() {
    if (R.state !== 'shut') return;
    const job = R.job;
    panel(); R.far = !R.two; R.open = true; setState('opening'); count();
    moveTo(openPose(), 1100);
    await swing(180, 0, 1150, 'cubic-bezier(.45,.05,.3,1)');
    if (R.state !== 'opening') return;
    moving(0); setState('open');
    $(R.pages.length > 2 ? '[data-do="next"]' : '[data-do="close"]', dlg).focus({ preventScroll: true });
    if (!R.two) {   // a phone: a look at both pages, and down to the first
      await new Promise(r => setTimeout(r, calm() ? 0 : 650));
      if (R.state === 'open' && R.far && R.book && !R.busy && job <= R.job) { R.far = false; count(); moveTo(openPose(), 700); }
    }
  }

  async function closeReader() {
    if (!dlg.open || R.state === 'closing') return;
    const wasOpen = R.open, from = R.from;
    R.job++; setState('closing'); dlg.classList.add('is-leaving');
    hideNote(); panel();
    await settle();
    if (wasOpen) {   // from the angle it has now: it may not have been open all the way
      const m = new DOMMatrix(getComputedStyle($('.sd--l', bk)).transform);
      R.open = false; swing(Math.abs(Math.atan2(-m.m13, m.m11)) / RAD, 180, 520, 'cubic-bezier(.4,.1,.4,1)');
    }
    const box = from && from.isConnected && from.getBoundingClientRect(), stage = $('#rdStage').getBoundingClientRect();
    // back to its place, or out of the window on that side if the shelf is out of view
    const out = (v, size, room) => clamp(v + size / 2, -size, room + size);
    const end = box && box.width ? pose({ x: out(box.left, box.width, innerWidth) - stage.left - stage.width / 2, y: out(box.top, box.height, innerHeight) - stage.top - stage.height / 2, s: box.height / R.ph, ry: 26 }) : pose({ y: 60, s: 0.05, ry: 26 });
    await moveTo(end, wasOpen ? 680 : 560, 'cubic-bezier(.5,0,.3,1)');
    dlg.close(); afterClose();
  }
  // also for the browser's own ways of closing a dialog; its event can arrive
  // late, when the next paper is already open, and must not touch that one
  function afterClose() {
    if (dlg.open || !R.book) return;
    R.book = null; R.job++; R.state = 'shut'; R.open = false; R.pages = []; R.finish?.(); bk.replaceChildren(); moving(0);
    dlg.classList.remove('is-leaving', 'is-open');
    document.documentElement.classList.remove('rd-lock');
    document.querySelectorAll('.lib-book.is-taken').forEach(x => x.classList.remove('is-taken'));
    if (R.from && R.from.isConnected) R.from.focus({ preventScroll: true });
  }

  // ---------- Turning a page ----------
  // The leaf is cut into upright strips, each one hinged on the one before.
  // It starts with the exact shape of the page it is lifted from and ends with
  // that of the one it falls on. In between it rolls over, as paper does: the
  // outer edge goes first and the part next to the spine follows.
  const LAG = 0.5;   // how far behind the outer edge the spine goes
  function cutLeaf(front, back) {
    const n = R.two ? 11 : 8, len = R.g / BANDS.length, w = (R.pw - R.g) / n, strips = [];
    const face = (cls, x, page) => {   // x: where this piece begins on its page
      const f = el('div', `lf-face ${cls}`);
      if (page) { const copy = page.cloneNode(true); copy.style.left = `${-x}px`; f.append(copy); } else f.style.setProperty('--x', `${-x}px`);
      f.append(el('i', 'lf-shade'), el('i', 'lf-shade lf-shade--b'));
      return f;
    };
    let hingeOn = $('.bk-leaf', bk), step = 0;
    for (let i = 0; i < BANDS.length + n; i++) {
      const s = el('div', 'lf-strip'), j = i - BANDS.length, wide = j < 0 ? len : w, from = j < 0 ? i * len : R.g + j * w;
      s.style.width = `${wide}px`;
      s.append(face('lf-front', from, j < 0 ? null : front), face('lf-back', R.pw - from - wide, j < 0 ? null : back));
      hingeOn.append(s); hingeOn = s; strips.push({ node: s, step, out: (from + wide) / R.pw }); step = wide;
    }
    return strips;
  }
  const lying = (left, count) => [...R.form.up.map(a => (left ? 180 - a : a)), ...Array(count).fill(left ? 180 + R.form.fall : -R.form.fall)];

  async function turn(t) {
    if (calm()) { R.spread = t; show(); return; }
    const s = R.spread, ahead = t > s, lo = Math.min(s, t), hi = Math.max(s, t), ms = R.two ? 950 : 760, steps = 28;
    getSelection()?.removeAllRanges();
    const strips = cutLeaf(R.pages[2 * lo + 1], R.pages[2 * hi]), n = strips.length - BANDS.length;
    if (ahead) put($('.bk-right', bk), R.pages[2 * t + 1]); else put($('.bk-left', bk), R.pages[2 * t]);
    bk.style.setProperty('--ms', `${ms}ms`); bk.classList.add('is-turning'); bk.classList.toggle('is-back', !ahead);
    const a = lying(!ahead, n), b = lying(ahead, n), moves = [];
    const soft = (v) => v * v * (3 - 2 * v), at = (i, p) => a[i] + (b[i] - a[i]) * soft(clamp(p * (1 + LAG) - LAG * (1 - strips[i].out), 0, 1));
    // the light on the edge two strips share is the same on both, so no fold shows
    const dark = (i, p) => 1 - Math.abs(Math.cos((at(Math.max(0, i - 1), p) + at(Math.min(strips.length - 1, i), p)) / 2 * RAD));
    const times = Array.from({ length: steps + 1 }, (_, k) => k / steps), timing = { duration: ms, fill: 'both' };
    strips.forEach(({ node, step }, i) => {
      moves.push(node.animate(times.map(p => ({ transform: `translate3d(${step}px, 0px, ${i ? 0 : R.form.low + 0.9}px) rotateY(${-(at(i, p) - (i ? at(i - 1, p) : 0))}deg)` })), timing));
      const [front, back] = node.children, light = (shade, edge, most) => moves.push(shade.animate(times.map(p => ({ opacity: most * dark(edge, p) })), timing));
      const [f1, f2] = front.querySelectorAll(':scope > .lf-shade'), [b1, b2] = back.querySelectorAll(':scope > .lf-shade');
      light(f1, i, 0.34); light(f2, i + 1, 0.34); light(b1, i + 1, 0.24); light(b2, i, 0.24);
    });
    $('.bk-leaf', bk).hidden = false;
    R.rush = () => moves.forEach(m => m.updatePlaybackRate(4));
    R.finish = () => moves.forEach(m => { try { m.finish(); } catch {} });
    await Promise.all(moves.map(m => m.finished)).catch(() => {});
    R.rush = R.finish = null;
    if (!R.pages.length || !R.book) return;
    R.spread = t; bk.classList.remove('is-turning', 'is-back');
    show();
  }
  // Asked for again while a leaf is in the air: that one hurries up, and the
  // next one goes straight to the last page asked for.
  function go(page) {
    if (R.state !== 'open' || !R.pages.length) return;
    page = clamp(page, 0, R.pages.length - 1);
    if (page === R.page) return;
    hideNote(); R.page = page; R.place = null; count();
    if (!R.two && !R.far) moveTo(openPose(), page >> 1 === R.spread ? 420 : 720);
    if (R.busy) { R.rush?.(); return; }
    if (page >> 1 === R.spread) return;
    R.busy = (async () => { while (R.state === 'open' && R.pages.length && R.page >> 1 !== R.spread) await turn(R.page >> 1); })().finally(() => { R.busy = null; });
  }
  async function settle() { while (R.busy) { R.finish?.(); await R.busy; } }
  const step = (d) => go(R.two || R.far ? 2 * ((R.page >> 1) + d) : R.page + d);
  const toPage = (n) => { if (n != null && !Number.isNaN(n)) go(n); };
  function changeView() {
    if (R.two) { R.flat = !R.flat; R.tilt = TILT; R.yaw = 0; } else R.far = !R.far;
    count(); moveTo(openPose(), 520);
  }

  // ---------- Notes, contents and figures ----------
  function hideNote() { const n = $('#rdNote'); if (n) n.hidden = true; }
  function showNote(btn, ref) {
    const box = $('#rdNote'), copy = ref.cloneNode(true);
    copy.querySelectorAll('.rd-ref').forEach(b => b.replaceWith(...b.childNodes));
    box.replaceChildren(copy); box.hidden = false;
    const r = btn.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
    box.style.left = `${clamp(r.left + r.width / 2 - w / 2, 10, innerWidth - w - 10)}px`;
    box.style.top = `${r.top - h - 8 > 60 ? r.top - h - 8 : r.bottom + 8}px`;
  }
  // the two lists that drop from the bar: one at a time, none without a name
  const PANELS = { contents: '#rdContents', cite: '#rdCite' };
  function panel(name) {
    for (const [k, sel] of Object.entries(PANELS)) { const c = $(sel); c.hidden = k !== name || !c.hidden; $(`[data-do="${k}"]`, dlg).setAttribute('aria-expanded', String(!c.hidden)); }
  }
  function cite(as = R.citeAs || 'apa') {
    R.citeAs = as;
    dlg.querySelectorAll('[data-as]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.as === as)));
    const text = $('#rdCiteText'), ready = !!R.book.authors?.length;   // without its authors it would be half a citation
    text.textContent = ready ? citationOf(R.book, as) : 'The authors of this paper have not arrived yet. Try again in a moment.'; $('[data-do="copy"]', dlg).disabled = !ready; text.classList.toggle('is-code', ready && (as === 'bibtex' || as === 'ris')); text.scrollTop = 0;
    $('#rdCiteSaid').textContent = '';
  }
  async function copyCitation() {
    const text = $('#rdCiteText'), said = $('#rdCiteSaid');
    let done = true;
    try { await navigator.clipboard.writeText(text.textContent); } catch {   // not allowed here: the old way, and if not, it stays selected
      getSelection().selectAllChildren(text);
      try { done = document.execCommand('copy'); } catch { done = false; }
    }
    said.textContent = done ? 'copied' : 'selected: copy it with Ctrl+C';
  }
  function zoomIn(node) {
    const box = $('#rdZoomIn'), copy = node.cloneNode(true);
    ['style', 'width', 'height', 'role', 'tabindex'].forEach(x => copy.removeAttribute(x)); copy.className = 'rd-zoomed';
    box.replaceChildren(copy); box.classList.remove('is-real'); $('#rdZoom').hidden = false;
    box.focus({ preventScroll: true });
  }

  const resize = (() => { let t; return () => { clearTimeout(t); t = setTimeout(relay, 160); }; })();
  async function relay() {   // new size: same place in the text, new pages
    if (!dlg || !dlg.open || R.state === 'closing') return;
    await settle();
    [bk, ...bk.children].forEach(n => n.getAnimations().forEach(a => a.finish()));
    await new Promise(r => setTimeout(r));   // what was waiting for them goes first
    if (!dlg.open || R.state === 'closing') return;
    // the same words stay in view through any number of changes, until a page is turned
    if (R.place == null && R.pages[R.page]) R.place = +R.pages[R.page].dataset.at;
    const keep = R.place, open = R.open;
    measure(); hideNote(); hinge(open ? 0 : 180); shape(); count();
    bk.style.transform = open ? openPose() : shutPose();
    if (R.pages.length) { R.job++; await paginate(R.job, keep); }
  }

  function wireReader() {
    const acts = {
      close: closeReader, open: openBook, prev: () => step(-1), next: () => step(1), contents: () => panel('contents'), view: changeView,
      cite: () => { cite(); panel('cite'); }, 'cite-as': (btn) => cite(btn.dataset.as), copy: copyCitation,
      flip: () => { const a = shutPose(); R.ry = Math.abs(((R.ry % 360) + 360) % 360 - 180) < 90 ? 384 : 204; const b = shutPose(); play(bk, [{ transform: a }, { transform: b }], 800); R.ry %= 360; },
      smaller: () => { R.zoom = Math.max(-2, R.zoom - 1); relay(); }, bigger: () => { R.zoom = Math.min(5, R.zoom + 1); relay(); },
      unzoom: () => { $('#rdZoom').hidden = true; },
    };
    dlg.addEventListener('click', e => {
      const act = e.target.closest('[data-do]');
      if (act) { acts[act.dataset.do](act); return; }
      const half = R.far && R.state === 'open' && e.target.closest('.sd');
      if (half) { e.preventDefault(); R.far = false; R.place = null; R.page = Math.min(R.pages.length - 1, 2 * (R.page >> 1) + half.classList.contains('sd--r')); count(); moveTo(openPose(), 520); return; }
      const ref = e.target.closest('.rd-ref');
      if (ref) { e.preventDefault(); const note = R.paper?.refs.get(ref.dataset.to); if (note) showNote(ref, note); else toPage(R.pageOf(ref.dataset.to)); return; }
      if (!e.target.closest('.rd-note')) hideNote();
      const item = e.target.closest('.rd-contents button');
      if (item) { panel(); toPage(+item.dataset.page); return; }
      if (!e.target.closest('.rd-contents')) panel();
      if (e.target.closest('.rd-zoom')) { const z = e.target.closest('.rd-zoomed'); if (z && z.tagName === 'IMG') $('#rdZoomIn').classList.toggle('is-real'); else if (!z) $('#rdZoom').hidden = true; return; }
      const pic = e.target.closest('.rd-fig img, .rd-table');
      if (pic) zoomIn(pic.tagName === 'IMG' ? pic : $('table', pic));
    });
    // one step back: what is open over the magazine first, and then the magazine
    const back = () => {
      const list = Object.keys(PANELS).find(k => !$(PANELS[k]).hidden);
      if (!$('#rdZoom').hidden) $('#rdZoom').hidden = true;
      else if (!$('#rdNote').hidden) hideNote();
      else if (list) { panel(); $(`[data-do="${list}"]`, dlg).focus({ preventScroll: true }); }
      else closeReader();
    };
    dlg.addEventListener('cancel', e => { e.preventDefault(); back(); });   // the back gesture of a phone
    dlg.addEventListener('close', afterClose);
    // on the document: a click on the paper leaves the focus nowhere
    document.addEventListener('keydown', e => {
      if (!dlg.open) return;
      if (e.key === 'Escape') { e.preventDefault(); if (!e.repeat) back(); return; }   // taken here: browsers let a page hold back only the first one
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.rd-fig img, .rd-table, .rd-ref')) { e.preventDefault(); e.target.click(); return; }
      if (e.target.matches('input') || !$('#rdZoom').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
      if (R.state === 'shut') { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { R.ry += e.key === 'ArrowLeft' ? -20 : 20; bk.style.transform = shutPose(); e.preventDefault(); } return; }
      const move = { ArrowLeft: () => step(-1), PageUp: () => step(-1), ArrowRight: () => step(1), PageDown: () => step(1), Home: () => go(0), End: () => go(R.pages.length - 1) }[e.key];
      if (move) { e.preventDefault(); move(); }
    });
    $('#rdScrub').addEventListener('input', e => count(+e.target.value * (R.two ? 2 : 1)));
    $('#rdScrub').addEventListener('change', e => go(+e.target.value * (R.two ? 2 : 1)));
    window.addEventListener('resize', resize);

    // shut: drag to spin, press to open. Open: swipe over a page to turn it,
    // drag the table around the magazine to look at it from another side
    const stage = $('#rdStage');
    let grab = null;
    stage.addEventListener('pointerdown', e => {
      if (e.button || e.target.closest('button, a')) return;
      const table = R.state === 'open' && (R.two || R.far) && !R.flat && !e.target.closest('.sd-main, .bk-leaf');
      grab = { x: e.clientX, y: e.clientY, ry: R.ry, rx: R.rx, tilt: R.tilt, yaw: R.yaw, far: 0, onBook: !!e.target.closest('.bk'), table };
      if (R.state === 'shut' || table) { bk.getAnimations().forEach(a => a.finish()); stage.setPointerCapture(e.pointerId); }
    });
    stage.addEventListener('pointermove', e => {
      if (!grab) return;
      const dx = e.clientX - grab.x, dy = e.clientY - grab.y;
      grab.far = Math.max(grab.far, Math.hypot(dx, dy));
      if (R.state === 'shut' && grab.far > 5) { R.ry = grab.ry + dx * 0.55; R.rx = clamp(grab.rx - dy * 0.3, -50, 50); bk.style.transform = shutPose(); }
      if (grab.table && R.state === 'open') { R.yaw = clamp(grab.yaw + dx * 0.12, -24, 24); R.tilt = clamp(grab.tilt - dy * 0.12, 10, 44); bk.style.transform = openPose(); }
    });
    stage.addEventListener('pointerup', e => {
      if (!grab) return;
      const g = grab, dx = e.clientX - g.x, dy = e.clientY - g.y; grab = null;
      if (R.state === 'shut') { if (g.far <= 5 && g.onBook) openBook(); return; }
      if (R.state === 'open' && !g.table && e.pointerType !== 'mouse' && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    });
    stage.addEventListener('pointercancel', () => { grab = null; });
    stage.addEventListener('dragstart', e => { if (e.target.tagName === 'IMG') e.preventDefault(); });   // a figure is not to be carried away by mistake
  }

  // ==================== START ====================
  function initLibrary() {
    const lib = $('#library');
    if (!lib || typeof HTMLDialogElement === 'undefined') return;
    const label = $('#libLabel'); label.dataset.rest = label.textContent;
    lib.addEventListener('click', e => { const btn = e.target.closest('.lib-book'); if (btn) take(+btn.dataset.idx, btn); });
    lib.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') showLabel(e.target.closest('.lib-book')); });
    lib.addEventListener('pointerleave', () => showLabel(null));
    lib.addEventListener('focusin', e => showLabel(e.target.closest('.lib-book')));
    lib.addEventListener('focusout', () => showLabel(null));
    // the same magazine, from its row on the departures board
    $('#pubList')?.addEventListener('click', e => { const b = e.target.closest('[data-book]'); if (b) take(+b.dataset.book, $(`.lib-book[data-idx="${b.dataset.book}"]`)); });
  }

  Object.assign(window, { initLibrary, stockLibrary, filterShelf });
})();
