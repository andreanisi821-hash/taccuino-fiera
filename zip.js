// Zip minimo: scrive senza comprimere (foto e vocali sono già compressi), legge anche i file compressi.
const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export function crc32(u, c = 0) { c = ~c >>> 0; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
const enc = new TextEncoder(), dec = new TextDecoder();

// file: [{nome, dati: Blob|string|Uint8Array}] oppure un generatore asincrono
export async function creaZip(file, avanti = () => {}) {
  const parti = [], centro = [];
  let pos = 0, n = 0;
  const ora = new Date();
  const dt = ((ora.getHours() << 11) | (ora.getMinutes() << 5) | (ora.getSeconds() >> 1)) >>> 0;
  const dd = (((ora.getFullYear() - 1980) << 9) | ((ora.getMonth() + 1) << 5) | ora.getDate()) >>> 0;
  for await (const f of file) {
    const blob = f.dati instanceof Blob ? f.dati : new Blob([f.dati]);
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const nome = enc.encode(f.nome);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true);
    h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true);
    h.setUint32(18, blob.size, true); h.setUint32(22, blob.size, true); h.setUint16(26, nome.length, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true);
    c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true);
    c.setUint32(20, blob.size, true); c.setUint32(24, blob.size, true); c.setUint16(28, nome.length, true); c.setUint32(42, pos, true);
    parti.push(h.buffer, nome, blob); centro.push(c.buffer, nome);
    pos += 30 + nome.length + blob.size;
    if (pos > 3.9e9) throw new Error('File troppo grande');
    avanti(++n);
  }
  const lung = centro.reduce((a, x) => a + x.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, n, true); e.setUint16(10, n, true); e.setUint32(12, lung, true); e.setUint32(16, pos, true);
  return new Blob([...parti, ...centro, e.buffer], { type: 'application/zip' });
}

export async function apriZip(blob) {
  const da = Math.max(0, blob.size - 65557);
  const coda = new DataView(await blob.slice(da).arrayBuffer());
  let i = coda.byteLength - 22;
  while (i >= 0 && coda.getUint32(i, true) !== 0x06054b50) i--;
  if (i < 0) throw new Error('Il file non è uno zip completo');
  const n = coda.getUint16(i + 10, true), lung = coda.getUint32(i + 12, true), inizio = coda.getUint32(i + 16, true);
  const c = new DataView(await blob.slice(inizio, inizio + lung).arrayBuffer());
  const m = new Map();
  for (let p = 0, k = 0; k < n; k++) {
    if (c.getUint32(p, true) !== 0x02014b50) throw new Error('Zip rovinato');
    const ln = c.getUint16(p + 28, true);
    m.set(dec.decode(new Uint8Array(c.buffer, p + 46, ln)), { met: c.getUint16(p + 10, true), crc: c.getUint32(p + 16, true), dim: c.getUint32(p + 20, true), pos: c.getUint32(p + 42, true) });
    p += 46 + ln + c.getUint16(p + 30, true) + c.getUint16(p + 32, true);
  }
  const leggi = async (nome) => {
    const f = m.get(nome);
    if (!f) return null;
    const h = new DataView(await blob.slice(f.pos, f.pos + 30).arrayBuffer());
    const s = f.pos + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    const grezzo = blob.slice(s, s + f.dim);
    let u;
    if (f.met === 0) u = new Uint8Array(await grezzo.arrayBuffer());
    else if (f.met === 8) u = new Uint8Array(await new Response(grezzo.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else throw new Error('Compressione non gestita');
    if (crc32(u) !== f.crc) throw new Error('File rovinato: ' + nome);
    return u;
  };
  return { nomi: [...m.keys()], leggi, testo: async (x) => { const u = await leggi(x); return u && dec.decode(u); } };
}
