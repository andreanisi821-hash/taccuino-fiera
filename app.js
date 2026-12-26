import { scrivi, tutti, meta, setMeta, apri } from './db.js';
import { norm, simili, somiglia, ordina } from './testo.js';
import { esc, leggiFileElenco, leggiTesto, elencoDaRighe } from './fogli.js';
import { nuovoId, preparaFoto, apriCamera, avviaRec, recAttiva, vocaliInterrotti, durataTesto, leggiFile } from './media.js';
import { esporta, ripristina, ora, giorno } from './copia.js';

export const VERSIONE = '1.0.0';
const TAG = [['🔥', 'Novità Top'], ['💰', 'Promo'], ['🤝', 'Da ricontattare'], ['🛒', 'Da ordinare']];
const app = document.getElementById('app'), avvisi = document.getElementById('avvisi'), dlg = document.getElementById('dialogo');
const S = new Map(), V = new Map();
let copia = 0, protetta = false, installa = null, urls = [], pulisci = [], vista = 0;
const filtro = { testo: '', stato: 'tutti', tag: '' };
let scorri = 0, bozza = null, importa = null;

const I = { ind: '<path d="M15 5l-7 7 7 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', cestino: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', cerca: '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>', penna: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>' };
const ic = (n) => `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${I[n]}</svg>`;
const em = (e) => `<span aria-hidden="true">${e}</span>`;
const pil = (t, ok) => `<span class="pil${ok ? ' ok' : ''}">${t}</span>`;
const emo = (t) => TAG.find((x) => x[1] === t)?.[0] || '🏷️';
const mini = (l) => (l.length ? `<span class="mini">${l.map((t) => `<span>${em(emo(t))} ${esc(t)}</span>`).join('')}</span>` : '');
const tagHtml = (l) => `<div class="tags">${[...new Set([...TAG.map((t) => t[1]), ...l])].map((t) => `<button type="button" class="tag" data-a="tag" data-v="${esc(t)}" aria-pressed="${l.includes(t)}">${em(emo(t))}${esc(t)}</button>`).join('')}</div>`;
const plur = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const vociDi = (id) => [...V.values()].filter((v) => v.stand === id).sort((a, b) => a.ts - b.ts);
const luogo = (s) => [s.pad && 'Pad. ' + s.pad, s.num].filter(Boolean).join(', ');
const daCopiare = () => [...S.values()].filter((s) => s.agg > copia);

function avviso(t, { bottone, fai, ms = 4000 } = {}) {
  const d = document.createElement('div'); d.className = 'toast';
  const p = document.createElement('span'); p.textContent = t; d.append(p);
  const via = () => d.remove();
  if (bottone) { const b = document.createElement('button'); b.type = 'button'; b.textContent = bottone; b.onclick = () => { via(); fai?.(); }; d.append(b); }
  avvisi.append(d); while (avvisi.children.length > 3) avvisi.firstChild.remove();
  if (ms) setTimeout(via, ms);
}
function guasto(e) {
  console.error(e);
  const pieno = e?.name === 'QuotaExceededError', no = e?.name === 'NotAllowedError';
  avviso(pieno ? 'Spazio finito sul telefono: NON salvato. Libera spazio e riprova.' : no ? 'Permesso negato: consenti fotocamera e microfono nelle impostazioni di Chrome per questo sito.' : (e?.message || 'Qualcosa non ha funzionato') + '.', { bottone: 'Ho capito', ms: 0 });
}
const prova = (f) => async (...a) => { try { return await f(...a); } catch (e) { guasto(e); } };
function chiedi(titolo, testo, si, no = 'Annulla', rosso) {
  dlg.innerHTML = `<form method="dialog"><h2>${esc(titolo)}</h2><p>${esc(testo)}</p><div class="due"><button class="b" value="no">${esc(no)}</button><button class="b ${rosso ? 'r' : 'v'}" value="si">${esc(si)}</button></div></form>`;
  dlg.returnValue = ''; dlg.showModal();
  return new Promise((ok) => dlg.addEventListener('close', () => ok(dlg.returnValue === 'si'), { once: true }));
}

// ---- dati
async function salvaStand(s) { const n = { ...s, agg: Date.now() }; await scrivi([['put', 'stand', n]]); S.set(n.id, n); return n; }
async function salvaVoce(v, altre = []) {
  const t = Date.now(), n = { ...v, agg: t }, s = { ...S.get(v.stand), agg: t };
  await scrivi([...altre, ['put', 'voci', n], ['put', 'stand', s]]);
  V.set(n.id, n); S.set(s.id, s); return n;
}
const nuovaVoce = (stand, tipo, x) => ({ id: nuovoId(), stand, tipo, testo: '', tags: [], ts: Date.now(), agg: 0, foto: null, audio: null, ...x });
const fileDi = (v) => [...(v.foto ? [v.foto, v.foto + '-m'] : []), ...(v.audio ? [v.audio.file] : [])];
async function togliVoci(l) { await scrivi(l.flatMap((v) => [['del', 'voci', v.id], ...fileDi(v).map((f) => ['del', 'file', f])])); l.forEach((v) => V.delete(v.id)); }
function eliminaVoce(v) {
  V.delete(v.id);
  const t = setTimeout(prova(async () => { await togliVoci([v]); const s = S.get(v.stand); if (s) await salvaStand(s); }), 6000);
  avviso('Eliminata.', { bottone: 'Annulla', ms: 5500, fai: () => { clearTimeout(t); V.set(v.id, v); disegna(); } });
}
async function salvaVocale(r, recuperato) {
  if (!r) return null;
  const { info, blob, dur, pulizia } = r, file = nuovoId(), audio = { file, dur, mime: info.mime };
  if (!S.has(info.stand)) { await scrivi(pulizia); return null; }
  const c = info.voce && V.get(info.voce);
  const v = c && !c.audio ? { ...c, audio } : nuovaVoce(info.stand, 'vocale', { ts: info.ts, audio, testo: recuperato ? 'Vocale interrotto, recuperato' : '' });
  return salvaVoce(v, [['put', 'file', { id: file, dati: blob }], ...pulizia]);
}

// ---- navigazione (il tasto Indietro di Android funziona)
const prof = () => history.state?.d || 0;
const vai = (h) => { history.pushState({ d: prof() + 1 }, '', h); disegna(); };
const cambia = (h) => { history.replaceState({ d: prof() }, '', h); disegna(); };
const indietro = (h) => (prof() > 0 ? history.back() : cambia(h));
addEventListener('popstate', () => disegna());

let attesa = null; // testo non ancora salvato
function differisci(f) { clearTimeout(attesa?.t); attesa = { f, t: setTimeout(scarica, 350) }; stato('Salvo…'); }
async function scarica() {
  const a = attesa; if (!a) return; attesa = null; clearTimeout(a.t);
  try { await a.f(); stato('Solo sul telefono'); } catch (e) { stato('NON salvato'); guasto(e); }
}
const stato = (t) => { const p = app.querySelector('#stato'); if (p) p.textContent = t; };
document.addEventListener('visibilitychange', () => { if (document.hidden) scarica(); });
addEventListener('pagehide', () => scarica());

async function disegna() {
  const n = ++vista;
  await scarica();
  if (recAttiva()) await recAttiva().ferma();
  if (n !== vista) return;
  pulisci.forEach((f) => f()); pulisci = [];
  urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
  if (!location.hash.startsWith('#/nota/')) for (const v of V.values()) if (v.tipo === 'nota' && !v.testo && !v.tags.length && !v.audio && !location.hash.includes(v.id)) { V.delete(v.id); togliVoci([v]).catch(guasto); }
  const [, p = '', id = ''] = location.hash.split('/');
  (PAGINE[p] || PAGINE[''])(id);
  for (const i of app.querySelectorAll('img[data-f]')) leggiFile(i.dataset.f).then((b) => { if (!b || n !== vista) return; const u = URL.createObjectURL(b); urls.push(u); i.src = u; }).catch(guasto);
}
const alto = (dove, destra = '') => `<div class="cima"><button type="button" class="ind" data-a="indietro" data-v="${dove}">${ic('ind')}Indietro</button><span>${destra}</span></div>`;
const statoStand = (s) => (s.agg > copia ? pil('Sul telefono') : pil('Copiato', 1));

const PAGINE = {
  // elenco
  ''() {
    scorriDa = scorri;
    app.innerHTML = `<header><div class="cima"><h1>Taccuino Fiera</h1><button type="button" class="tag" aria-pressed="true" data-a="vai" data-v="#/esporta">Esporta</button></div>
      <div class="cerca" role="search">${ic('cerca')}<input id="cerca" type="search" aria-label="Cerca" autocomplete="off" enterkeyhint="search" placeholder="Cerca fra ${plur(S.size, 'stand', 'stand')}" value="${esc(filtro.testo)}"><button type="button" class="ic" id="svuota" aria-label="Svuota la ricerca" data-a="svuota" hidden>${ic('x')}</button></div>
      <div class="filtri" id="stati"></div><div class="filtri" id="ftag"></div></header>
      <main class="lista" id="lista"></main><button type="button" class="b n fab" data-a="nuovo">+ Nuovo Stand</button>`;
    elenco();
    const l = app.querySelector('#lista'); l.scrollTop = scorriDa;
    l.addEventListener('scroll', () => { scorri = l.scrollTop; }, { passive: true });
    app.querySelector('#cerca').addEventListener('input', (e) => { filtro.testo = e.target.value; l.scrollTop = 0; elenco(); });
  },
  nuovo() { moduloStand(null); },
  modifica(id) { S.has(id) ? moduloStand(S.get(id)) : cambia('#/'); },
  stand(id) {
    const s = S.get(id); if (!s) return cambia('#/');
    const l = vociDi(id), agg = s.agg ? `Aggiornato: ${giorno(s.agg).slice(0, 5)}, ${ora(s.agg)}` : '';
    app.innerHTML = `<header>${alto('#/', `${s.agg ? statoStand(s) : ''}<button type="button" class="ic" aria-label="Modifica lo stand" data-a="vai" data-v="#/modifica/${id}">${ic('penna')}</button>`)}
      <h1>${esc(s.nome)}</h1><p class="meta">${esc([luogo(s), s.reparto, agg].filter(Boolean).join(' • '))}</p>${tagHtml(s.tags)}</header>
      <main class="${l.length ? 'crono' : ''}">${l.length ? `<div class="filo">${l.map(cardVoce).join('')}</div>` : '<div class="vuoto"><strong>Ancora nessun appunto</strong><span>Scatta una foto, registra un vocale o scrivi una nota con i pulsanti in basso.</span></div>'}</main>
      <footer id="piede">${piedeStand()}</footer>`;
    const m = app.querySelector('main'); m.scrollTop = m.scrollHeight;
    app.dataset.id = id;
  },
  voce: paginaVoce, nota: paginaVoce,
  scatta(id) { if (!S.has(id)) return cambia('#/'); camera(id); },
  esporta: paginaEsporta,
  importa: paginaImporta,
};
let scorriDa = 0;
const piedeStand = () => `<div class="tre"><button type="button" class="b v" data-a="scatta">${em('📷')}Foto</button><button type="button" class="b n" data-a="rec">${em('🎙️')}Vocale</button><button type="button" class="b" data-a="nota">${em('📝')}Nota</button></div>`;
const player = (a) => `<div class="play"><button type="button" class="go" aria-label="Ascolta il vocale" data-a="ascolta" data-f="${esc(a.file)}" data-d="${a.dur}"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg></button><span class="q"><span class="bar"><i></i></span><span class="n"><span class="ora">0:00</span><span>${durataTesto(a.dur)}</span></span></span></div>`;
function cardVoce(v) {
  const [e, n] = { foto: ['📷', 'Foto'], nota: ['📝', 'Nota'], vocale: ['🎙️', 'Vocale'] }[v.tipo];
  return `<article class="card voce ${v.tipo}"><div class="t">${em(e)}<strong>${n}</strong><time>${giorno(v.ts) === giorno(Date.now()) ? '' : giorno(v.ts).slice(0, 5) + ' '}${ora(v.ts)}</time>${v.agg > copia ? pil('Sul telefono') : pil('Copiato', 1)}<button type="button" class="ic" aria-label="Elimina ${n.toLowerCase()}" data-a="elimina" data-v="${v.id}">${ic('x')}</button></div>
    ${v.audio && v.tipo === 'vocale' ? player(v.audio) : ''}<button type="button" class="apri" data-a="vai" data-v="#/voce/${v.id}" aria-label="Apri ${n.toLowerCase()}">${v.foto ? `<img alt="Foto dell'articolo" data-f="${esc(v.foto)}-m">` : ''}<span class="testo${v.testo ? '' : ' meta'}">${esc(v.testo) || 'Aggiungi un commento'}</span>${mini(v.tags)}</button>${v.audio && v.tipo !== 'vocale' ? player(v.audio) : ''}</article>`;
}

function elenco() {
  const parole = norm(filtro.testo).split(' ').filter(Boolean), tutte = [...S.values()].sort(ordina);
  const per = new Map(); for (const v of V.values()) per.has(v.stand) ? per.get(v.stand).push(v) : per.set(v.stand, [v]);
  const vis = (s) => per.has(s.id), tagDi = (s) => new Set([...s.tags, ...(per.get(s.id) || []).flatMap((v) => v.tags)]);
  const nv = tutte.filter(vis).length;
  const tr = (s) => { const t = norm([s.nome, 'pad ' + s.pad, s.num, s.reparto, ...tagDi(s), ...(per.get(s.id) || []).map((v) => v.testo)].join(' ')); return parole.every((p) => t.includes(p)); };
  let l = tutte.filter((s) => (filtro.stato === 'tutti' || vis(s) === (filtro.stato === 'visitati')) && (!filtro.tag || tagDi(s).has(filtro.tag)));
  const base = l; l = l.filter(tr);
  let forse = false;
  if (!l.length && parole.length) { l = simili(filtro.testo, base); forse = l.length > 0; }
  const F = (k, t, a, on) => `<button type="button" class="tag" data-a="${a}" data-v="${esc(k)}" aria-pressed="${on}">${t}</button>`;
  app.querySelector('#stati').innerHTML = [['tutti', 'Tutti ' + S.size], ['da', 'Da visitare ' + (S.size - nv)], ['visitati', 'Visitati ' + nv]].map(([k, t]) => F(k, t, 'stato', filtro.stato === k)).join('');
  app.querySelector('#ftag').innerHTML = TAG.map(([e, t]) => F(t, em(e) + t, 'ftag', filtro.tag === t)).join('');
  app.querySelector('#svuota').hidden = !filtro.testo;
  const card = (s) => {
    const v = per.get(s.id) || [], f = v.filter((x) => x.foto).length, a = v.filter((x) => x.audio).length, n = v.filter((x) => x.tipo === 'nota').length;
    const q = [f && `${f} foto`, a && plur(a, 'vocale', 'vocali'), n && plur(n, 'nota', 'note')].filter(Boolean).join(', ');
    return `<button type="button" class="card st" data-a="vai" data-v="#/stand/${s.id}"><span class="r"><strong>${esc(s.nome)}</strong>${v.length ? statoStand(s) : '<span class="dv">Da visitare</span>'}</span><small>${esc([luogo(s), s.reparto, q].filter(Boolean).join(' • ')) || 'Posizione da scrivere'}</small>${mini([...tagDi(s)])}</button>`;
  };
  app.querySelector('#lista').innerHTML = (forse ? '<p class="meta">Nessun nome uguale. Forse cercavi:</p>' : '') + l.map(card).join('') + (l.length ? '' : !S.size
    ? `<div class="vuoto"><strong>Il taccuino è vuoto</strong><span>Carica l'elenco degli stand prima della fiera, oppure aggiungili uno alla volta.</span><button type="button" class="b v" data-a="vai" data-v="#/importa">Carica l'elenco</button>${installa ? '<button type="button" class="b" data-a="installa">Installa sul telefono</button>' : ''}</div>`
    : `<div class="vuoto"><strong>Nessuno stand trovato</strong><span>Prova con meno lettere o togli i filtri.</span><button type="button" class="b p" data-a="azzera">Mostra tutti</button></div>`);
}

function moduloStand(s) {
  const c = (id, l, v, x = '') => `<label class="c" for="${id}">${l}<input id="${id}" value="${esc(v)}" autocomplete="off" maxlength="120" ${x}></label>`;
  const b = s || bozza || { nome: '', pad: '', num: '', reparto: '' };
  app.innerHTML = `<header>${alto(s ? '#/stand/' + s.id : '#/')}<h1>${s ? 'Modifica Stand' : 'Nuovo Stand'}</h1><p class="meta">${s ? esc(s.nome) : 'Basta il nome, il resto dopo'}</p></header>
    <main>${c('nome', 'Nome espositore', b.nome)}<div id="doppi"></div><div class="due">${c('pad', 'Padiglione', b.pad)}${c('num', 'Stand', b.num)}</div>${c('reparto', 'Reparto', b.reparto, 'list="reparti"')}<datalist id="reparti">${[...new Set([...S.values()].map((x) => x.reparto).filter(Boolean))].map((r) => `<option value="${esc(r)}">`).join('')}</datalist>
    ${s ? `<button type="button" class="b p" data-a="eliminaStand" data-v="${s.id}">Elimina lo stand</button>` : ''}</main>
    <footer><button type="button" class="b v" data-a="salvaStand" data-v="${s?.id || ''}">${s ? 'Salva' : 'Salva stand'}</button></footer>`;
  const n = app.querySelector('#nome');
  const guarda = () => {
    const l = simili(n.value, [...S.values()], s?.id).slice(0, 3);
    app.querySelector('#doppi').innerHTML = l.length ? `<div class="avv"><p><strong>Forse c'è già.</strong></p>${l.map((x) => `<button type="button" class="b p" data-a="apriDoppio" data-v="${x.id}">Apri ${esc(x.nome)}${luogo(x) ? ', ' + esc(luogo(x)) : ''}</button>`).join('')}</div>` : '';
  };
  n.addEventListener('input', guarda); if (n.value) guarda();
  if (!s) { app.querySelector('main').addEventListener('input', () => { bozza = campiStand(); }); n.focus(); }
}
const campiStand = () => Object.fromEntries(['nome', 'pad', 'num', 'reparto'].map((k) => [k, app.querySelector('#' + k).value.replace(/\s+/g, ' ').trim()]));

function paginaVoce(id) {
  const v = V.get(id); if (!v) return cambia('#/');
  const s = S.get(v.stand), T = { foto: 'Foto articolo', nota: 'Nota', vocale: 'Vocale' }[v.tipo];
  app.innerHTML = `<header>${alto('#/stand/' + v.stand, `<span class="pil${v.agg > copia ? '' : ' ok'}" id="stato">${v.agg > copia ? 'Solo sul telefono' : 'Copiato'}</span><button type="button" class="ic" aria-label="Elimina" data-a="eliminaQui" data-v="${id}">${ic('cestino')}</button>`)}<h1>${T}</h1><p class="meta">${esc(s.nome)} • ${giorno(v.ts).slice(0, 5)}, ${ora(v.ts)}</p></header>
    <main>${v.foto ? `<button type="button" class="foto" data-a="zoom" data-f="${esc(v.foto)}" aria-label="Ingrandisci la foto"><img class="lampo" alt="Foto dell'articolo" data-f="${esc(v.foto)}"></button>` : ''}
    ${v.tipo === 'vocale' && v.audio ? player(v.audio) : ''}${tagHtml(v.tags)}
    <label class="c" for="testo">${v.tipo === 'nota' ? 'Testo' : 'Commento'}<textarea id="testo" rows="${v.tipo === 'nota' ? 6 : 2}" placeholder="${v.tipo === 'nota' ? 'Scrivi qui' : 'Prezzo, imballo, idea…'}">${esc(v.testo)}</textarea></label>
    ${v.tipo !== 'vocale' ? `<div id="suono">${v.audio ? `${player(v.audio)}<button type="button" class="b p" style="margin-top:10px" data-a="viaAudio" data-v="${id}">Elimina il vocale</button>` : `<button type="button" class="b n" data-a="rec">${em('🎙️')}Aggiungi un vocale</button>`}</div>` : ''}</main>
    <footer>${v.tipo === 'foto' ? `<div class="due"><button type="button" class="b" data-a="indietro" data-v="#/stand/${v.stand}">Fatto</button><button type="button" class="b v" data-a="altra" data-v="${v.stand}">${em('📷')}Altra foto</button></div>` : `<button type="button" class="b v" data-a="indietro" data-v="#/stand/${v.stand}">Fatto</button>`}</footer>`;
  app.dataset.id = id;
  const t = app.querySelector('#testo');
  t.addEventListener('input', () => { const x = t.value; differisci(() => (V.has(id) ? salvaVoce({ ...V.get(id), testo: x.trim() }) : null)); });
  if (v.tipo === 'nota' && !v.testo) t.focus();
}

async function camera(id) {
  const n = vista;
  app.innerHTML = `<div class="cam"><div class="su"><button type="button" data-a="indietro" data-v="#/stand/${id}">Chiudi</button><strong>${esc(S.get(id).nome)}</strong><button type="button" id="luce" hidden aria-pressed="false">Luce</button></div><video playsinline muted autoplay></video><div class="giu"><button type="button" id="galleria">Galleria</button><button type="button" class="scatta" id="scatta" aria-label="Scatta" disabled></button><span style="width:86px"></span></div><input type="file" id="file" accept="image/*" multiple hidden></div>`;
  const video = app.querySelector('video'), b = app.querySelector('#scatta'), f = app.querySelector('#file');
  const salva = async (src) => {
    const { foto, mini: m } = await preparaFoto(src), fid = nuovoId();
    return salvaVoce(nuovaVoce(id, 'foto', { foto: fid }), [['put', 'file', { id: fid, dati: foto }], ['put', 'file', { id: fid + '-m', dati: m }]]);
  };
  app.querySelector('#galleria').onclick = () => f.click();
  f.onchange = prova(async () => {
    const l = [...f.files]; if (!l.length) return;
    let u; for (const x of l) u = await salva(x);
    if (l.length === 1) cambia('#/voce/' + u.id); else { avviso(`${l.length} foto salvate.`); indietro('#/stand/' + id); }
  });
  b.onclick = async () => {
    b.disabled = true; video.pause();
    try { const v = await salva(video); navigator.vibrate?.(40); if (n === vista) cambia('#/voce/' + v.id); } catch (e) { guasto(e); video.play(); b.disabled = false; }
  };
  try {
    const fl = await apriCamera();
    const via = () => fl.getTracks().forEach((t) => t.stop());
    if (n !== vista) return via();
    pulisci.push(via);
    video.srcObject = fl; await video.play().catch(() => {});
    b.disabled = false;
    const tr = fl.getVideoTracks()[0];
    tr.onended = () => { if (n === vista) disegna(); };
    if (tr.getCapabilities?.().torch) { const l = app.querySelector('#luce'); l.hidden = false; l.onclick = () => { const on = l.getAttribute('aria-pressed') !== 'true'; tr.applyConstraints({ advanced: [{ torch: on }] }).then(() => l.setAttribute('aria-pressed', on)).catch(() => {}); }; }
  } catch (e) {
    if (n !== vista) return;
    video.outerHTML = `<div class="msg"><strong>${e?.name === 'NotAllowedError' ? 'La fotocamera non ha il permesso.' : 'La fotocamera non si apre.'}</strong><span>${e?.name === 'NotAllowedError' ? 'Consentila nelle impostazioni di Chrome per questo sito. Intanto puoi scattare con la fotocamera del telefono e prendere la foto da Galleria.' : 'Chiudi le altre app che la usano e riprova, oppure prendi la foto da Galleria.'}</span><button type="button" data-a="ridisegna">Riprova</button></div>`;
  }
}

const registra = prova(async (id) => {
  const inVoce = location.hash.startsWith('#/voce/') || location.hash.startsWith('#/nota/');
  const dove = inVoce ? { stand: V.get(id).stand, voce: id } : { stand: id };
  await scarica();
  const qui = vista;
  const r = await avviaRec(dove, { finito: async (x) => { const v = await salvaVocale(x); if (!v) avviso('Vocale vuoto: riprova.'); }, errore: guasto });
  if (qui !== vista) return r.ferma();
  const box = app.querySelector(inVoce ? '#suono' : '#piede');
  box.innerHTML = `<div class="recbar"><span>Sto registrando</span><span id="tempo">0:00</span></div><button type="button" class="b r" data-a="fermaRec">Tocca per fermare</button>`;
  const t = setInterval(() => { const e = app.querySelector('#tempo'); if (!recAttiva()) { clearInterval(t); if (qui === vista) disegna(); } else if (e) e.textContent = durataTesto(Date.now() - r.t0); }, 250);
  pulisci.push(() => clearInterval(t));
});

let suono = null;
const ascolta = prova(async (b) => {
  const era = suono?.b === b; suono?.stop(); if (era) return;
  const blob = await leggiFile(b.dataset.f); if (!blob) throw new Error('Vocale non trovato');
  const u = URL.createObjectURL(blob), a = new Audio(u), q = b.parentNode, dur = +b.dataset.d;
  const stop = () => { a.pause(); a.src = ''; URL.revokeObjectURL(u); q.querySelector('i').style.width = 0; q.querySelector('.ora').textContent = '0:00'; b.setAttribute('aria-label', 'Ascolta il vocale'); if (suono?.b === b) suono = null; };
  suono = { b, stop }; pulisci.push(stop);
  a.ontimeupdate = () => { if (suono?.b !== b) return; q.querySelector('i').style.width = Math.min(100, a.currentTime * 1e5 / (dur || 1)) + '%'; q.querySelector('.ora').textContent = durataTesto(a.currentTime * 1000); };
  a.onended = stop; b.setAttribute('aria-label', 'Ferma il vocale');
  await a.play();
});

async function paginaEsporta() {
  const n = vista, f = [...V.values()].filter((v) => v.foto).length, a = [...V.values()].filter((v) => v.audio).length, d = daCopiare().length;
  app.innerHTML = `<header>${alto('#/', d ? pil(`${d} da copiare`) : copia ? pil('Tutto copiato', 1) : '')}<h1>Esporta</h1><p class="meta">${copia ? `Ultima copia: ${giorno(copia)} alle ${ora(copia)}` : 'Nessuna copia fatta finora'}</p></header>
    <main><div class="card righe"><div><span><strong>Tabella Excel</strong><small>una riga per foto, nota o vocale</small></span><b>${V.size}</b></div><div><span><strong>Foto</strong><small>già rimpicciolite, col nome dello stand</small></span><b>${f}</b></div><div><span><strong>Vocali</strong><small>si ascoltano dal PC con Sfoglia.html</small></span><b>${a}</b></div></div>
    <p>Un file unico nella cartella Download del telefono. Si può rifare quando vuoi, anche a metà giornata.</p>
    <p class="bene"><strong>La sera:</strong> crea il file e copialo anche fuori dal telefono.</p>
    ${installa ? '<button type="button" class="b n" data-a="installa">Installa sul telefono</button>' : ''}
    <button type="button" class="b p" data-a="vai" data-v="#/importa">Carica l'elenco degli stand</button>
    <p class="pie" id="spazio"></p></main>
    <footer id="piede"><button type="button" class="b v" data-a="esporta">Crea il file</button><button type="button" class="b" data-a="ripristina">Ripristina da un file</button><input type="file" id="copia" accept=".zip,application/zip" hidden></footer>`;
  app.querySelector('#copia').onchange = prova(async (e) => {
    const x = e.target.files[0]; if (!x) return;
    app.querySelector('#piede').innerHTML = '<p>Ripristino in corso, lascia aperta l\'app.</p><progress max="1" value="0"></progress>';
    const p = app.querySelector('progress');
    try { const r = await ripristina(x, (i, t) => { p.max = t; p.value = i; }); await carica(); avviso(`Ripristino finito: ${plur(r.nuove, 'appunto aggiunto', 'appunti aggiunti')}.` + (r.saltate ? ` ${r.saltate} non leggibili.` : ''), { bottone: 'Bene', ms: 0 }); } finally { disegna(); }
  });
  const e = await navigator.storage?.estimate?.().catch(() => null);
  const s = n === vista && app.querySelector('#spazio');
  if (s) s.textContent = `Memoria protetta: ${protetta ? 'sì' : 'non ancora, fai copie più spesso'}. ${e ? `Usati ${Math.round(e.usage / 1e6)} MB. ` : ''}Versione ${VERSIONE}.`;
}
const faiCopia = prova(async () => {
  app.querySelector('#piede').innerHTML = '<p>Creo il file, lascia aperta l\'app.</p><progress max="1" value="0"></progress>';
  const p = app.querySelector('progress');
  let r;
  try { r = await esporta((i, t) => { p.max = t; p.value = i; }); } catch (e) { disegna(); throw e; }
  const u = URL.createObjectURL(r.zip), a = document.createElement('a');
  a.href = u; a.download = r.nome; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 600000);
  if (r.mancanti.length) avviso(`${r.mancanti.length} file non trovati: controlla la tabella.`, { bottone: 'Ho capito', ms: 0 });
  const ok = await chiedi('Il file è arrivato?', `Aspetta che finisca di scaricarsi, poi controlla in Download: ${r.nome} (${Math.max(1, Math.round(r.zip.size / 1e6))} MB). Solo dopo il tuo sì gli stand diventano "Copiato".`, 'Sì, c\'è', 'Non c\'è');
  if (ok) { await setMeta('copia', r.creato); copia = r.creato; avviso('Ora copialo anche fuori dal telefono.'); }
  disegna();
});

function paginaImporta() {
  app.innerHTML = `<header>${alto('#/esporta')}<h1>Carica elenco</h1><p class="meta">Prima della fiera, dal telefono</p></header>
    <main><button type="button" class="b n" data-a="scegliElenco">Scegli un file Excel o CSV</button><input type="file" id="elenco" accept=".xlsx,.csv,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
    <label class="c" for="incolla">Oppure incolla l'elenco<textarea id="incolla" rows="3" placeholder="Nome; padiglione; stand; reparto"></textarea></label><div id="anteprima" style="display:flex;flex-direction:column;gap:14px"></div>
    <p class="pie">Se lo ricarichi, foto e note già prese restano.</p></main><footer><button type="button" class="b v" data-a="caricaElenco" disabled>Carica</button></footer>`;
  importa = null;
  const f = app.querySelector('#elenco');
  f.onchange = prova(async () => { if (!f.files[0]) return; const r = await leggiFileElenco(f.files[0]); f.value = ''; anteprima(elencoDaRighe(r)); });
  app.querySelector('#incolla').addEventListener('input', (e) => anteprima(elencoDaRighe(leggiTesto(e.target.value))));
}
const kS = (s) => norm(s.nome) + '|' + norm(s.num);
function anteprima(l) {
  const visti = new Set(), pul = l.filter((x) => !visti.has(kS(x)) && visti.add(kS(x)));
  const miei = [...S.values()], nuovi = [], agg = [], coppie = [];
  for (const x of pul) {
    const c = miei.find((s) => kS(s) === kS(x)) || miei.find((s) => norm(s.nome) === norm(x.nome) && (!s.num || !x.num));
    c ? agg.push([c, x]) : nuovi.push(x);
  }
  const altri = [...miei.map((s) => ({ s, vecchio: 1 })), ...nuovi.map((s) => ({ s }))];
  nuovi.forEach((x) => { const y = altri.find((o) => o.s !== x && (o.vecchio || nuovi.indexOf(o.s) < nuovi.indexOf(x)) && somiglia(o.s.nome, x.nome)); if (y) coppie.push([x, y.s]); });
  importa = { nuovi, agg, scarta: new Set(), coppie };
  const e = app.querySelector('#anteprima');
  if (!pul.length) { e.innerHTML = '<p class="avv">Non trovo nomi di stand. Serve una colonna con il nome dell\'espositore.</p>'; }
  else e.innerHTML = `<section class="card" style="padding:12px 6px 6px"><h2 style="margin:0 8px 6px">${plur(pul.length, 'stand trovato', 'stand trovati')}</h2><p class="pie" style="margin:0 8px 6px">${nuovi.length} nuovi, ${agg.length} già presenti${l.length > pul.length ? `, ${l.length - pul.length} righe ripetute` : ''}.</p><div class="tab"><table><thead><tr><th>Nome</th><th>Pad.</th><th>Stand</th><th>Reparto</th></tr></thead><tbody>${pul.slice(0, 6).map((x) => `<tr><td>${esc(x.nome)}</td><td>${esc(x.pad)}</td><td>${esc(x.num)}</td><td>${esc(x.reparto)}</td></tr>`).join('')}</tbody></table></div></section>
    ${coppie.length ? `<section class="avv"><p><strong>${plur(coppie.length, 'nome quasi uguale', 'nomi quasi uguali')}.</strong> Togli la spunta a quelli da non caricare.</p>${coppie.map(([x, y], i) => `<label style="display:flex;gap:10px;align-items:center;min-height:44px"><input type="checkbox" checked data-doppio="${i}" style="width:22px;height:22px;flex:none"><span>${esc(x.nome)}${x.num ? ' (' + esc(x.num) + ')' : ''}, simile a ${esc(y.nome)}${y.num ? ' (' + esc(y.num) + ')' : ''}</span></label>`).join('')}</section>` : ''}`;
  bottoneElenco();
}
function bottoneElenco() { const b = app.querySelector('[data-a=caricaElenco]'), n = importa.nuovi.length - importa.scarta.size + importa.agg.length; b.disabled = !n; b.textContent = n ? `Carica ${n} stand` : 'Carica'; }
app.addEventListener('change', (e) => { const i = e.target.dataset?.doppio; if (i === undefined) return; const x = importa.coppie[i][0]; e.target.checked ? importa.scarta.delete(x) : importa.scarta.add(x); bottoneElenco(); });

const AZIONI = {
  vai: (v) => vai(v), indietro: (v) => indietro(v), ridisegna: () => disegna(),
  stato: (v) => { filtro.stato = v; elenco(); }, ftag: (v) => { filtro.tag = filtro.tag === v ? '' : v; elenco(); },
  svuota: () => { filtro.testo = ''; const c = app.querySelector('#cerca'); c.value = ''; elenco(); c.focus(); },
  azzera: () => { Object.assign(filtro, { testo: '', stato: 'tutti', tag: '' }); disegna(); },
  nuovo: () => { bozza = { nome: S.size && filtro.testo && !/^\d/.test(filtro.testo) ? filtro.testo.trim() : '', pad: '', num: '', reparto: '' }; vai('#/nuovo'); },
  apriDoppio: (v) => { bozza = null; cambia('#/stand/' + v); },
  async salvaStand(id) {
    const c = campiStand(); if (!c.nome) { app.querySelector('#nome').focus(); throw new Error('Scrivi almeno il nome'); }
    const s = await salvaStand(id ? { ...S.get(id), ...c } : { id: nuovoId(), tags: [], creato: Date.now(), ...c });
    bozza = null; filtro.testo = ''; id ? indietro('#/stand/' + id) : cambia('#/stand/' + s.id);
  },
  async eliminaStand(id) {
    const s = S.get(id), l = vociDi(id);
    if (!(await chiedi('Eliminare lo stand?', `${s.nome}: si cancellano anche ${plur(l.length, 'appunto', 'appunti')}. Non si può annullare.`, 'Elimina', 'Tieni', true))) return;
    await scrivi([['del', 'stand', id], ...l.flatMap((v) => [['del', 'voci', v.id], ...fileDi(v).map((f) => ['del', 'file', f])])]);
    l.forEach((v) => V.delete(v.id)); S.delete(id);
    prof() > 1 ? history.go(-2) : cambia('#/');
  },
  async tag(t, b) {
    await scarica();
    const id = app.dataset.id, inS = location.hash.startsWith('#/stand/'), x = inS ? S.get(id) : V.get(id);
    const tags = x.tags.includes(t) ? x.tags.filter((y) => y !== t) : [...x.tags, t];
    await (inS ? salvaStand : salvaVoce)({ ...x, tags });
    b.setAttribute('aria-pressed', tags.includes(t));
    const p = app.querySelector('.cima .pil'); if (p) { p.className = 'pil'; p.textContent = inS ? 'Sul telefono' : 'Solo sul telefono'; }
  },
  scatta: () => vai('#/scatta/' + app.dataset.id), altra: (v) => cambia('#/scatta/' + v),
  async nota() { const v = await salvaVoce(nuovaVoce(app.dataset.id, 'nota')); vai('#/nota/' + v.id); },
  rec: () => registra(app.dataset.id), fermaRec: async () => { await recAttiva()?.ferma(); disegna(); },
  ascolta: (_, b) => ascolta(b),
  elimina: (id) => { eliminaVoce(V.get(id)); disegna(); },
  async eliminaQui(id) { await scarica(); const v = V.get(id); eliminaVoce(v); indietro('#/stand/' + v.stand); },
  async viaAudio(id) {
    if (!(await chiedi('Eliminare il vocale?', 'La foto e il commento restano.', 'Elimina', 'Tieni', true))) return;
    const v = V.get(id); await salvaVoce({ ...v, audio: null }, [['del', 'file', v.audio.file]]); disegna();
  },
  async zoom(_, b) {
    const u = URL.createObjectURL(await leggiFile(b.dataset.f)), d = document.createElement('div'); d.className = 'zoom';
    d.innerHTML = '<img alt="Foto ingrandita"><button type="button">Chiudi</button>'; d.firstChild.src = u; urls.push(u);
    d.lastChild.onclick = () => d.remove(); app.append(d); d.lastChild.focus();
  },
  esporta: () => faiCopia(), ripristina: () => app.querySelector('#copia').click(), scegliElenco: () => app.querySelector('#elenco').click(),
  async caricaElenco() {
    const t = Date.now(), nuovi = importa.nuovi.filter((x) => !importa.scarta.has(x)).map((x) => ({ id: nuovoId(), tags: [], creato: t, agg: 0, ...x }));
    const agg = importa.agg.map(([c, x]) => ({ ...c, pad: x.pad || c.pad, num: x.num || c.num, reparto: x.reparto || c.reparto }));
    await scrivi([...nuovi, ...agg].map((s) => ['put', 'stand', s]));
    [...nuovi, ...agg].forEach((s) => S.set(s.id, s)); importa = null;
    avviso(`${nuovi.length} stand caricati.`); history.replaceState({ d: 0 }, '', '#/'); disegna();
  },
  async installa() { const i = installa; installa = null; await i?.prompt(); disegna(); },
};
app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  prova(async () => AZIONI[b.dataset.a](b.dataset.v, b))();
});

async function carica() {
  S.clear(); V.clear();
  for (const s of await tutti('stand')) S.set(s.id, s);
  for (const v of await tutti('voci')) V.set(v.id, v);
  copia = (await meta('copia')) || 0;
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installa = e; if (/^(#\/|#\/esporta)?$/.test(location.hash)) disegna(); });
addEventListener('appinstalled', () => { installa = null; chiediProtezione(); });
async function chiediProtezione() { try { protetta = (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false; } catch { protetta = false; } }

async function parti() {
  await apri(); await carica();
  for (const r of await vocaliInterrotti()) if (await salvaVocale(r, true)) avviso('Ho recuperato un vocale interrotto.', { bottone: 'Bene', ms: 0 });
  if (!history.state) history.replaceState({ d: 0 }, '', location.hash || '#/');
  await disegna();
  chiediProtezione();
  if ('serviceWorker' in navigator) {
    const r = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    let mio = false;
    const pronto = (w) => { if (navigator.serviceWorker.controller) avviso('C\'è una versione nuova dell\'app.', { bottone: 'Aggiorna', ms: 0, fai: () => { mio = true; w.postMessage('aggiorna'); } }); };
    if (r.waiting) pronto(r.waiting);
    r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') pronto(w); }); });
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (mio) location.reload(); });
  }
}
parti().catch((e) => { guasto(e); app.innerHTML = '<div class="vuoto" style="margin:auto"><strong>Il taccuino non si apre</strong><span>Chiudi l\'app e riaprila. Non cancellare i dati di Chrome: gli appunti sono lì.</span></div>'; });
