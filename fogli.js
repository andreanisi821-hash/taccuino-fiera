// Excel: scrittura della tabella e lettura dell'elenco stand
import { creaZip, apriZip } from './zip.js';
import { norm } from './testo.js';
export const esc = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = (i) => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PK = 'http://schemas.openxmlformats.org/package/2006/';

// fogli: [{nome, larghezze, righe}]; una cella è testo, numero o {t, link}
export async function creaExcel(fogli) {
  const f = [];
  fogli.forEach((s, k) => {
    const link = [];
    const righe = s.righe.map((r, i) => `<row r="${i + 1}">` + r.map((x, j) => {
      const c = x !== null && typeof x === 'object' ? x : { t: x }; // le stringhe hanno già un metodo .link
      const rif = col(j) + (i + 1), st = i === 0 ? 1 : c.link ? 2 : 3;
      if (typeof x === 'number') return `<c r="${rif}" s="3"><v>${x}</v></c>`;
      if (c.link) link.push([rif, c.link]);
      const t = String(c.t ?? '').slice(0, 32000);
      return t ? `<c r="${rif}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(t)}</t></is></c>` : '';
    }).join('') + '</row>').join('');
    f.push({ nome: `xl/worksheets/sheet${k + 1}.xml`, dati: `${X}<worksheet xmlns="${NS}" xmlns:r="${REL}"><sheetViews><sheetView workbookViewId="0"${k ? '' : ' tabSelected="1"'}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${s.larghezze.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${righe}</sheetData><autoFilter ref="A1:${col(s.larghezze.length - 1)}${Math.max(1, s.righe.length)}"/>${link.length ? `<hyperlinks>${link.map((l, i) => `<hyperlink ref="${l[0]}" r:id="rId${i + 1}"/>`).join('')}</hyperlinks>` : ''}</worksheet>` });
    if (link.length) f.push({ nome: `xl/worksheets/_rels/sheet${k + 1}.xml.rels`, dati: `${X}<Relationships xmlns="${PK}relationships">${link.map((l, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/hyperlink" Target="${esc(l[1])}" TargetMode="External"/>`).join('')}</Relationships>` });
  });
  const n = fogli.map((_, i) => i + 1);
  f.unshift(
    { nome: '[Content_Types].xml', dati: `${X}<Types xmlns="${PK}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${n.map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { nome: '_rels/.rels', dati: `${X}<Relationships xmlns="${PK}relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { nome: 'xl/workbook.xml', dati: `${X}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${fogli.map((s, i) => `<sheet name="${esc(s.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { nome: 'xl/_rels/workbook.xml.rels', dati: `${X}<Relationships xmlns="${PK}relationships">${n.map((i) => `<Relationship Id="rId${i}" Type="${REL}/worksheet" Target="worksheets/sheet${i}.xml"/>`).join('')}<Relationship Id="rId${n.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>` },
    { nome: 'xl/styles.xml', dati: `${X}<styleSheet xmlns="${NS}"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF047857"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF111827"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" fontId="2" applyFont="1" applyAlignment="1"><alignment vertical="top"/></xf><xf xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` });
  return creaZip(f);
}

export async function leggiExcel(blob) {
  const z = await apriZip(blob), xml = async (n) => { const t = await z.testo(n); return t && new DOMParser().parseFromString(t, 'text/xml'); };
  const tag = (d, n) => [...d.getElementsByTagNameNS('*', n)];
  const wb = await xml('xl/workbook.xml');
  if (!wb) throw new Error('Non è un file Excel .xlsx');
  const rel = await xml('xl/_rels/workbook.xml.rels');
  const bersagli = Object.fromEntries(tag(rel, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const ss = await xml('xl/sharedStrings.xml');
  const testi = ss ? tag(ss, 'si').map((s) => tag(s, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('')) : [];
  let migliore = [];
  for (const f of tag(wb, 'sheet')) {
    const b = bersagli[f.getAttributeNS(REL, 'id') || f.getAttribute('r:id')];
    if (!b) continue;
    const d = await xml(b.startsWith('/') ? b.slice(1) : 'xl/' + b);
    if (!d) continue;
    const righe = tag(d, 'row').map((r) => {
      const o = [];
      tag(r, 'c').forEach((c, i) => {
        const l = (c.getAttribute('r') || '').replace(/\d/g, '');
        const j = l ? [...l].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : i;
        const v = tag(c, 'v')[0]?.textContent ?? '', t = c.getAttribute('t');
        o[j] = t === 's' ? testi[+v] ?? '' : t === 'inlineStr' ? tag(c, 't').map((x) => x.textContent).join('') : v;
      });
      return Array.from(o, (x) => String(x ?? '').trim());
    }).filter((r) => r.some(Boolean));
    if (righe.length > migliore.length) migliore = righe;
  }
  return migliore;
}

export function leggiTesto(t) {
  t = t.replace(/^\ufeff/, '');
  // Vale come separatore solo se c'è in quasi tutte le righe: "Rossi, Bianchi & C." resta un nome
  const prime = t.split(/\r?\n/).filter((x) => x.trim()).slice(0, 15);
  const s = ['\t', ';', '|', ','].find((x) => prime.length && prime.filter((r) => r.includes(x)).length >= prime.length * 0.8) ?? '\u0000';
  const righe = [[]]; let c = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; }
    else if (x === '"' && !c.trim()) { q = true; c = ''; }
    else if (x === s) { righe.at(-1).push(c.trim()); c = ''; }
    else if (x === '\n') { righe.at(-1).push(c.trim()); c = ''; righe.push([]); }
    else if (x !== '\r') c += x;
  }
  righe.at(-1).push(c.trim());
  return righe.filter((r) => r.some(Boolean));
}
export async function leggiFileElenco(f) {
  const u = new Uint8Array(await f.slice(0, 4).arrayBuffer());
  if (u[0] === 0x50 && u[1] === 0x4b) return leggiExcel(f);
  if (u[0] === 0xd0 && u[1] === 0xcf) throw new Error('È un vecchio file .xls: salvalo come .xlsx');
  if (u[0] === 0x25 && u[1] === 0x50) throw new Error('È un PDF: serve Excel o CSV');
  const b = await f.arrayBuffer();
  let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { t = new TextDecoder('windows-1252').decode(b); }
  return leggiTesto(t);
}

const NOME = /^(nome|nominativ|espositor|aziend|ragione|ditta|fornitor|marchi|brand|exhibitor|company|name|societa)/;
const ALTRE = /^(pad|hall|area|stand|n |n$|num|nr|posteggio|booth|posizione|reparto|categor|settore|merceolog|sector|tipolog|citta|paese|provincia|nazione|country|sito|web|mail|email|telefono|note)/;
const SOLA = /^((nome|elenco|lista) )?(degli |dello |dei )?(stand|nome|nomi|espositor[ei]|aziend[ae]|fornitor[ei]|ditt[ae]|marchi[oe]?|brand|ragione sociale|exhibitors?|company|name)$/;
// Serve solo il nome dell'espositore: trova la sua colonna, con o senza intestazione
function colonnaNome(righe) {
  for (let i = 0; i < Math.min(10, righe.length); i++) {
    const r = righe[i].map(norm), piene = r.filter(Boolean);
    if (piene.length === 1 && SOLA.test(piene[0])) return { col: r.indexOf(piene[0]), da: i + 1 };
    const col = r.findIndex((n) => n.length < 35 && NOME.test(n));
    if (col >= 0 && piene.every((n) => !/\d/.test(n)) && r.some((n, j) => j !== col && n.length < 35 && ALTRE.test(n))) return { col, da: i + 1 };
  }
  // Senza intestazione: la prima colonna fatta di parole, non di numeri o sigle
  const n = Math.max(0, ...righe.map((r) => r.length));
  for (let j = 0; j < n; j++) {
    const v = righe.map((r) => String(r[j] ?? '').trim()).filter(Boolean);
    const parole = v.filter((x) => /[a-z]{2}/.test(norm(x).replace(/^(padiglione|pad|stand|hall|n)\b/, '')));
    if (v.length >= righe.length / 2 && parole.length >= v.length / 2) return { col: j, da: 0 };
  }
  return { col: 0, da: 0 };
}
export function elencoDaRighe(righe) {
  const r = righe.filter((x) => x.some(Boolean)), { col, da } = colonnaNome(r);
  return r.slice(da).map((x) => ({ nome: String(x[col] ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) })).filter((x) => x.nome);
}
