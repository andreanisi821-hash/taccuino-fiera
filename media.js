// Fotocamera, foto ridotte, registrazione dei vocali
import { scrivi, tutti, leggi } from './db.js';
export const nuovoId = () => Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');

const aBlob = (c, q) => new Promise((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('Foto non riuscita'))), 'image/jpeg', q));
function riduci(src, w, h, max) {
  const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
export async function preparaFoto(src) {
  let bmp = src;
  if (src instanceof Blob) { try { bmp = await createImageBitmap(src); } catch { throw new Error('Questa immagine non si apre'); } }
  const w = bmp.videoWidth || bmp.width, h = bmp.videoHeight || bmp.height;
  if (!w || !h) throw new Error('La fotocamera non è ancora pronta');
  const g = riduci(bmp, w, h, 1600), foto = await aBlob(g, 0.84), mini = await aBlob(riduci(g, g.width, g.height, 640), 0.75);
  if (bmp !== src) bmp.close?.();
  return { foto, mini };
}

export async function apriCamera() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Fotocamera non disponibile');
  return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } } });
}

let attiva = null;
export const recAttiva = () => attiva;
let blocco = null;
async function schermoAcceso(si) {
  try { if (si) blocco = await navigator.wakeLock?.request('screen'); else { await blocco?.release(); blocco = null; } } catch { /* non essenziale */ }
}

// Il vocale viene salvato a pezzi, uno al secondo: se l'app si chiude, resta quanto registrato.
export async function avviaRec(dove, { finito, errore }) {
  if (attiva) return attiva;
  const flusso = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, autoGainControl: true } });
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const mr = new MediaRecorder(flusso, { ...(mime && { mimeType: mime }), audioBitsPerSecond: 32000 });
  const id = nuovoId(), t0 = Date.now();
  const info = { ...dove, id, ts: t0, mime: mr.mimeType || mime || 'audio/webm' };
  let n = 0, coda = scrivi([['put', 'meta', { k: 'rec:' + id, v: info }]]), guasto = null, durata = 0, chiuso;
  const fine = new Promise((ok) => { chiuso = ok; });
  mr.ondataavailable = (e) => {
    if (!e.data.size) return;
    const p = { rec: id, n: n++, dati: e.data, t: Date.now() - t0 };
    coda = coda.then(() => scrivi([['put', 'pezzi', p]])).catch((x) => { guasto ??= x; if (mr.state !== 'inactive') mr.stop(); });
  };
  mr.onstop = async () => {
    durata = Date.now() - t0;
    flusso.getTracks().forEach((t) => t.stop()); schermoAcceso(false);
    await coda; attiva = null;
    try { await finito(await componi(info, durata)); } catch (x) { guasto ??= x; }
    if (guasto) errore(guasto);
    chiuso();
  };
  mr.onerror = (e) => { guasto ??= e.error; if (mr.state !== 'inactive') mr.stop(); };
  flusso.getAudioTracks()[0].onended = () => { if (mr.state !== 'inactive') mr.stop(); };
  mr.start(1000); schermoAcceso(true);
  attiva = { t0, dove, ferma: () => { if (mr.state !== 'inactive') mr.stop(); return fine; } };
  return attiva;
}
async function componi(info, durata) {
  const pezzi = await tutti('pezzi', IDBKeyRange.bound([info.id, 0], [info.id, Infinity]));
  if (!pezzi.length) { await scrivi([['del', 'meta', 'rec:' + info.id]]); return null; }
  return {
    info, blob: new Blob(pezzi.map((p) => p.dati), { type: info.mime }), dur: durata ?? pezzi.at(-1).t,
    pulizia: [['del', 'meta', 'rec:' + info.id], ...pezzi.map((p) => ['del', 'pezzi', [p.rec, p.n]])],
  };
}
export async function vocaliInterrotti() {
  const r = [];
  for (const m of await tutti('meta')) if (m.k.startsWith('rec:')) { const c = await componi(m.v); if (c) r.push(c); }
  return r;
}
export const durataTesto = (ms) => { const s = Math.max(0, Math.round((ms || 0) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
export const leggiFile = async (id) => (await leggi('file', id))?.dati;
