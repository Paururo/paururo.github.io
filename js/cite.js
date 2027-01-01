// ============================================================
// How to cite a paper, ready to copy: APA, Vancouver, BibTeX and
// RIS (for Zotero, Mendeley or EndNote). Written from the details
// the library already has, so nothing else is asked of the network.
// ============================================================

const CITE_FORMATS = { apa: 'APA', vancouver: 'Vancouver', bibtex: 'BibTeX', ris: 'RIS' };

const citationOf = (() => {
  // "Ruiz-Rodriguez P" in two parts; a consortium stays in one
  const person = (name) => {
    const m = name.match(/^(.+?)\s+(\p{Lu}[\p{Lu}-]{0,4})(?:\s+(Jr|Sr|II|III|IV))?$/u);
    return m ? { last: m[1], initials: m[2], more: m[3] || '' } : { whole: name };
  };
  // the index repeats a name now and then, or leaves a footnote mark on it
  const authors = (names) => names.map(n => n.replace(/\s*[*†‡]+$/, '')).filter((n, i, all) => n !== all[i - 1]);
  const dotted = (initials) => initials.replace(/(\p{Lu})(?=\p{Lu})/gu, '$1. ').replace(/-/g, '.-') + '.';
  const span = (pages, dash) => pages.replace(/\s*[-–]+\s*/g, dash);
  const ended = (title) => (/[.?!]$/.test(title) ? title : `${title}.`);
  const link = (b) => (b.doi ? `https://doi.org/${b.doi}` : '');

  const as = {
    apa(b, people) {
      const names = people.map(p => p.whole || `${p.last}, ${dotted(p.initials)}${p.more ? `, ${p.more}` : ''}`), n = names.length;
      const by = n > 20 ? `${names.slice(0, 19).join(', ')}, … ${names[n - 1]}` : n > 1 ? `${names.slice(0, -1).join(', ')}, & ${names[n - 1]}` : names[0] || '';
      const where = b.preprint ? `${b.title} [Preprint]. ${b.venue}.` : `${ended(b.title)} ${[b.venue, b.volume && `${b.volume}${b.issue ? `(${b.issue})` : ''}`, b.pages && (/^\d+$/.test(b.pages) || /^[a-z]/i.test(b.pages) ? `Article ${b.pages}` : span(b.pages, '–'))].filter(Boolean).join(', ')}.`;
      return [by && (by.endsWith('.') ? by : `${by}.`), `(${b.year}).`, where, link(b)].filter(Boolean).join(' ');
    },
    vancouver(b, people) {
      const names = people.map(p => p.whole || `${p.last} ${p.initials.replace(/-/g, '')}${p.more ? ` ${p.more}` : ''}`);
      const by = names.length > 6 ? `${names.slice(0, 6).join(', ')}, et al` : names.join(', ');
      const when = `${b.year}${b.volume ? `;${b.volume}${b.issue ? `(${b.issue})` : ''}` : ''}${b.pages ? `:${span(b.pages, '-')}` : ''}`;
      return [by && `${by}.`, b.preprint ? `${b.title} [Preprint].` : ended(b.title), `${b.venue}.`, `${when}.`, b.doi && `doi: ${b.doi}`].filter(Boolean).join(' ');
    },
    bibtex(b, people) {
      const tex = (s) => String(s).replace(/([&%$#_])/g, '\\$1');
      const names = people.map(p => (p.whole ? `{${tex(p.whole)}}` : `${p.last}, ${p.more ? `${p.more}, ` : ''}${dotted(p.initials)}`)).join(' and ');
      const bare = (s) => s.normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();
      const first = people[0] ? bare(people[0].last || people[0].whole) : 'paper', word = b.title.split(/[\s–—-]+/).map(bare).find(w => w.length > 3) || '';
      const fields = { author: names, title: `{${tex(b.title)}}`, journal: tex(b.venue), year: b.year, volume: b.volume, number: b.issue, pages: b.pages && span(b.pages, '--'), note: b.preprint && 'Preprint', doi: b.doi };
      return `@article{${first}${b.year}${word},\n${Object.entries(fields).filter(([, v]) => v).map(([k, v]) => `  ${k.padEnd(7)} = {${v}}`).join(',\n')}\n}`;
    },
    ris(b, people) {
      const [from, to] = (b.pages || '').split(/\s*[-–]+\s*/);
      const lines = [['TY', b.preprint ? 'UNPB' : 'JOUR'], ...people.map(p => ['AU', p.whole || `${p.last}, ${dotted(p.initials)}${p.more ? `, ${p.more}` : ''}`]), ['TI', b.title], [b.preprint ? 'PB' : 'JO', b.venue], ['PY', b.year], ['VL', b.volume], ['IS', b.issue], ['SP', from], ['EP', to], ['DO', b.doi], ['UR', link(b)]];
      return `${lines.filter(([, v]) => v).map(([k, v]) => `${k}  - ${v}`).join('\n')}\nER  - `;
    },
  };
  return (book, format) => as[format]({ ...book, title: book.title.replace(/\.$/, '') }, authors(book.authors || []).map(person));
})();
