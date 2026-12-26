// Esportazione in un file unico e ripristino
import { scrivi, tutti, leggi } from './db.js';
import { creaZip, apriZip } from './zip.js';
import { creaExcel, esc } from './fogli.js';
import { nomeFile, norm, ordina } from './testo.js';
import { preparaFoto, durataTesto } from './media.js';
const due = (n) => String(n).padStart(2, '0');
export const giorno = (t) => { const d = new Date(t); return `${due(d.getDate())}/${due(d.getMonth() + 1)}/${d.getFullYear()}`; };
export const ora = (t) => { const d = new Date(t); return `${due(d.getHours())}:${due(d.getMinutes())}`; };
const estensione = (m) => (/mp4/.test(m) ? 'm4a' : /ogg/.test(m) ? 'ogg' : 'webm');
const TIPI = { foto: 'Foto', nota: 'Nota', vocale: 'Vocale' };

export async function esporta(avanti) {
  const creato = Date.now();
  const stand = (await tutti('stand')).sort(ordina), voci = (await tutti('voci')).sort((a, b) => a.ts - b.ts);
  const per = new Map(stand.map((s) => [s.id, s])), presi = new Set(), mancanti = [];
  const libero = (n, est) => { let k = n + '.' + est, i = 2; while (presi.has(k)) k = `${n}-${i++}.${est}`; presi.add(k); return k; };
  const piano = [];
  const nomi = new Map();
  for (const v of voci) {
    const s = per.get(v.stand); if (!s) continue;
    const d = new Date(v.ts), base = [nomeFile(s.nome), nomeFile(s.num || 'x', 12), `${d.getFullYear()}${due(d.getMonth() + 1)}${due(d.getDate())}-${due(d.getHours())}${due(d.getMinutes())}`].join('_');
    const n = {};
    if (v.foto) piano.push([(n.foto = libero('foto/' + base, 'jpg')), v.foto, v, 'foto']);
    if (v.audio) piano.push([(n.audio = libero('vocali/' + base, estensione(v.audio.mime))), v.audio.file, v, 'audio']);
    nomi.set(v.id, n);
  }
  const totale = piano.length + 3;
  async function* file() {
    for (const [nome, id, v, campo] of piano) {
      const f = await leggi('file', id);
      if (f) yield { nome, dati: f.dati };
      else { mancanti.push(nome); delete nomi.get(v.id)[campo]; }
    }
    const buone = voci.filter((v) => per.has(v.stand));
    const righe = [['Stand', 'Padiglione', 'N. stand', 'Reparto', 'Etichette stand', 'Tipo', 'Giorno', 'Ora', 'Commento', 'Etichette', 'Foto', 'Vocale', 'Durata vocale']];
    for (const s of stand) for (const v of buone.filter((x) => x.stand === s.id)) {
      const n = nomi.get(v.id);
      righe.push([s.nome, s.pad, s.num, s.reparto, s.tags.join(', '), TIPI[v.tipo], giorno(v.ts), ora(v.ts), v.testo, v.tags.join(', '),
        n.foto ? { t: 'Apri foto', link: n.foto } : '', n.audio ? { t: 'Ascolta', link: n.audio } : '', v.audio ? durataTesto(v.audio.dur) : '']);
    }
    const conta = (s, f) => buone.filter((v) => v.stand === s.id && f(v)).length;
    const elenco = [['Stand', 'Padiglione', 'N. stand', 'Reparto', 'Etichette', 'Visitato', 'Foto', 'Vocali', 'Note'],
      ...stand.map((s) => [s.nome, s.pad, s.num, s.reparto, s.tags.join(', '), conta(s, () => 1) ? 'Sì' : 'No', conta(s, (v) => v.foto), conta(s, (v) => v.audio), conta(s, (v) => v.tipo === 'nota')])];
    yield { nome: 'Taccuino.xlsx', dati: await creaExcel([{ nome: 'Appunti', larghezze: [28, 11, 11, 18, 24, 9, 12, 8, 50, 24, 12, 12, 14], righe }, { nome: 'Stand', larghezze: [32, 11, 11, 20, 28, 10, 8, 8, 8], righe: elenco }]) };
    yield { nome: 'Sfoglia.html', dati: pagina(stand, buone, nomi, creato) };
    yield { nome: 'dati.json', dati: JSON.stringify({ app: 'taccuino-fiera', formato: 1, creato, stand, voci: buone.map((v) => ({ ...v, nomi: nomi.get(v.id) })) }) };
  }
  const zip = await creaZip(file(), (n) => avanti?.(n, totale));
  const z = await apriZip(zip); // rilettura di controllo
  const letti = JSON.parse(await z.testo('dati.json'));
  if (z.nomi.length !== totale - mancanti.length || letti.voci.length !== voci.filter((v) => per.has(v.stand)).length) throw new Error('Il file creato non è completo');
  const d = new Date(creato);
  return { zip, creato, mancanti, foto: piano.filter((p) => p[3] === 'foto').length, vocali: piano.filter((p) => p[3] === 'audio').length, nome: `Taccuino-fiera_${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}_${due(d.getHours())}${due(d.getMinutes())}.zip` };
}

function pagina(stand, voci, nomi, creato) {
  const v = (x) => { const n = nomi.get(x.id); return `<article>${n.foto ? `<a href="${n.foto}"><img loading="lazy" src="${n.foto}" alt=""></a>` : ''}<p><small>${TIPI[x.tipo]}, ${giorno(x.ts)} ${ora(x.ts)}${x.tags.length ? ' · ' + esc(x.tags.join(', ')) : ''}</small></p>${x.testo ? `<p class="t">${esc(x.testo)}</p>` : ''}${n.audio ? `<audio controls preload="none" src="${n.audio}"></audio>` : ''}</article>`; };
  return `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Taccuino fiera</title><style>body{max-width:1100px;margin:0 auto;padding:24px;font:16px/1.45 'Segoe UI',Roboto,sans-serif;color:#111827;background:#f8f9fa}h2{margin:32px 0 4px}small{color:#4b5563}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px;margin-top:12px}article{background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:12px}img{width:100%;height:220px;object-fit:contain;background:#111827;border-radius:8px}audio{width:100%}p{margin:6px 0}.t{white-space:pre-wrap}</style><h1>Taccuino fiera</h1><p>Copia del ${giorno(creato)} alle ${ora(creato)}. Se foto e vocali non si aprono, estrai prima tutto lo zip in una cartella.</p>${stand.map((s) => [s, voci.filter((x) => x.stand === s.id)]).filter(([s, l]) => l.length || s.tags.length).map(([s, l]) => `<h2>${esc(s.nome)}</h2><small>${esc([s.pad && 'Pad. ' + s.pad, s.num, s.reparto, s.tags.join(', ')].filter(Boolean).join(' · '))}</small><div class="g">${l.map(v).join('')}</div>`).join('')}</html>`;
}

// Aggiunge ciò che manca e aggiorna ciò che nel file è più recente. Non cancella niente.
export async function ripristina(file, avanti) {
  const z = await apriZip(file);
  const g = JSON.parse((await z.testo('dati.json')) || 'null');
  if (g?.app !== 'taccuino-fiera' || g.formato !== 1 || !Array.isArray(g.stand) || !Array.isArray(g.voci)) throw new Error('Non è una copia del Taccuino');
  const miei = await tutti('stand'), mieVoci = new Map((await tutti('voci')).map((v) => [v.id, v]));
  const vuoto = !mieVoci.size;
  const perId = new Map(miei.map((s) => [s.id, s])), k = (s) => norm(s.nome) + '|' + norm(s.num), perNome = new Map(miei.map((s) => [k(s), s]));
  const id = new Map(), ops = [];
  const T = (x) => String(x ?? ''), L = (x) => (Array.isArray(x) ? x.map(T) : []);
  for (const s of g.stand) {
    const c = perId.get(s.id) || perNome.get(k(s));
    id.set(s.id, c?.id || T(s.id));
    if (!c || s.agg > c.agg) ops.push(['put', 'stand', { id: c?.id || T(s.id), nome: T(s.nome), pad: T(s.pad), num: T(s.num), reparto: T(s.reparto), tags: L(s.tags), creato: +s.creato || g.creato, agg: +s.agg || 0 }]);
  }
  if (ops.length) await scrivi(ops);
  let fatte = 0, nuove = 0, saltate = 0;
  for (const v of g.voci) {
    avanti?.(++fatte, g.voci.length);
    const c = mieVoci.get(v.id);
    if ((c && c.agg >= v.agg) || !id.has(v.stand) || !(v.tipo in TIPI)) continue;
    const o = [], n = v.nomi || {}, x = { id: T(v.id), stand: id.get(v.stand), tipo: v.tipo, testo: T(v.testo), tags: L(v.tags), ts: +v.ts || g.creato, agg: +v.agg || 0, foto: null, audio: null };
    try {
      if (n.foto) {
        const dati = new Blob([await z.leggi(n.foto)], { type: 'image/jpeg' });
        x.foto = T(v.foto);
        o.push(['put', 'file', { id: x.foto, dati }], ['put', 'file', { id: x.foto + '-m', dati: (await preparaFoto(dati)).mini }]);
      }
      if (n.audio) {
        x.audio = { file: T(v.audio.file), dur: +v.audio.dur || 0, mime: T(v.audio.mime) };
        o.push(['put', 'file', { id: x.audio.file, dati: new Blob([await z.leggi(n.audio)], { type: x.audio.mime }) }]);
      }
    } catch { saltate++; continue; }
    await scrivi([...o, ['put', 'voci', x]]); nuove++;
  }
  if (vuoto && !saltate) await scrivi([['put', 'meta', { k: 'copia', v: g.creato }]]);
  return { nuove, saltate, stand: g.stand.length };
}
