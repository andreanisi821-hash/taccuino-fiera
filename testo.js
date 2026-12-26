// Nomi, ricerca e doppioni
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const GENERICHE = new Set('srl srls spa sas snc sapa ss sa ag gmbh ltd llc inc bv nv sl kg co ditta societa azienda gruppo group company compagnia italia italy italiana italiano international internazionale europe europa industria industrie industries di de del della dei delle e ed the and by per il la le lo i gli f lli fratelli'.split(' '));
export function chiave(nome) {
  const t = norm(String(nome ?? '').replace(/\b([a-z])\.(?=[a-z]\b)/gi, '$1').replace(/\./g, '')).split(' ');
  const u = t.filter((x) => x && !GENERICHE.has(x));
  return (u.length ? u : t).join(' ');
}
export function distanza(a, b) {
  if (a === b) return 0;
  let r = Array.from({ length: b.length + 1 }, (_, i) => i), pp = r;
  for (let i = 1; i <= a.length; i++) {
    const n = [i];
    for (let j = 1; j <= b.length; j++) {
      n[j] = Math.min(r[j] + 1, n[j - 1] + 1, r[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n[j] = Math.min(n[j], pp[j - 2] + 1); // due lettere scambiate
    }
    pp = r; r = n;
  }
  return r[b.length];
}
// 0 = diversi, 1 = simili, 2 = uguali
export function somiglia(x, y) {
  const a = chiave(x), b = chiave(y);
  if (!a || !b) return 0;
  if (a === b || a.replaceAll(' ', '') === b.replaceAll(' ', '')) return 2;
  const ta = a.split(' '), tb = b.split(' ');
  const [c, l] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (c.join('').length >= 4 && c.every((p) => l.includes(p))) return 1;
  const x1 = a.replaceAll(' ', ''), y1 = b.replaceAll(' ', ''), m = Math.max(x1.length, y1.length);
  return m >= 4 && distanza(x1, y1) <= (m < 10 ? 1 : 2) ? 1 : 0;
}
export const simili = (nome, stand, escluso) => norm(nome).length < 3 ? [] : stand.filter((s) => s.id !== escluso).map((s) => [somiglia(nome, s.nome), s]).filter((x) => x[0]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
export const ordina = (a, b) => {
  const c = (x, y) => (!x - !y) || String(x).localeCompare(String(y), 'it', { numeric: true, sensitivity: 'base' });
  return c(a.pad, b.pad) || c(a.num, b.num) || c(a.nome, b.nome);
};
export const nomeFile = (s, max = 40) => (String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max) || 'senza-nome');
