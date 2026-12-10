// ============================================================
// tests/rc-facturas-resumen.test.mjs
// Radar · Bandeja de facturas: vista RESUMEN (mes × cliente × producto con
// la suma de cantidad y subtotal), junto a la vista de renglones.
//
// Regla §16.4: escrita antes del código y mostrada fallando.
//
// §16.5 — CASO REAL: octubre 2026 de ALEJANDRA GONZALEZ (Reporte_Agente
// generado en prod el 2-dic): 27 combinaciones, 26,051.793 kg,
// $3,253,736.2244. La respuesta de los dos endpoints NO es un stub escrito a
// mano: es la salida del backend real (qa/rc-facturas-resumen.test.mjs,
// contra Postgres) volcada a tests/fixtures/rc-facturas-resumen-ale-oct2026.json.
//
// Lo que se exige:
//   · un selector de vista Renglones | Resumen;
//   · el resumen pide /facturas/resumen con los MISMOS filtros que la
//     vista de renglones (si no, las dos vistas medirían cosas distintas);
//   · la tabla: mes, cliente, producto, unidad, facturas, cantidad,
//     subtotal y precio promedio, con el subtotal del mes (cantidad por
//     unidad y $);
//   · el pie dice de cuántas combinaciones es la página;
//   · el Excel del resumen sale con esas columnas y su propio nombre.
// ============================================================
process.env.TZ = 'America/Monterrey';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const verde = [], rojo = [];
const check = async (n, f) => { try { await f(); verde.push(n); } catch (e) { rojo.push([n, String(e.message).split('\n')[0]]); } };

const UI = new URL('../assets/ui.js', import.meta.url).pathname;
const FACT = new URL('../modules/rc/facturas.js', import.meta.url).pathname;
const FX = JSON.parse(fs.readFileSync(new URL('./fixtures/rc-facturas-resumen-ale-oct2026.json', import.meta.url), 'utf8'));

const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>',
  { url: 'https://kogu.test/modules/rc/facturas.html', runScripts: 'outside-only' });
const { window } = dom;
const pedidos = [], errores = [], libros = [];
window.KoguShell = {
  initShell: async () => { const d = window.document.createElement('div'); d.id = 'pageContent'; window.document.getElementById('app').appendChild(d); return { ok: true }; },
  subscribeEmpresaActivaChange: () => {},
};
window.KoguApi = {
  apiFetch: async (u) => {
    pedidos.push(u);
    if (u.includes('/facturas/resumen')) return { ok: true, data: FX.resumen };
    if (u.includes('/facturas')) return { ok: true, data: FX.facturas };
    return { ok: true, data: {} };
  },
  unwrapData: (res) => res?.data ?? res,
  unwrapRows: (res) => res?.data?.rows || res?.data || [],
  toast: (m, t) => { if (t === 'error') errores.push(m); },
};
window.XLSX = {
  utils: {
    book_new: () => ({ hojas: [] }),
    json_to_sheet: (filas, o) => ({ filas, header: o?.header, '!ref': 'A1:A1' }),
    decode_range: () => ({ e: { c: 0, r: 0 } }),
    encode_cell: () => 'A1',
    book_append_sheet: (wb, ws, nombre) => wb.hojas.push({ ws, nombre }),
  },
  writeFile: (wb, nombre) => libros.push({ wb, nombre }),
};
window.eval(fs.readFileSync(UI, 'utf8'));
window.eval(fs.readFileSync(FACT, 'utf8'));
window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
await new Promise((r) => setTimeout(r, 500));
const $ = (id) => window.document.getElementById(id);
const txt = (id) => ($(id) ? $(id).textContent.replace(/\s+/g, ' ').trim() : '');
const filtros = (u) => { const q = new URLSearchParams(u.split('?')[1] || ''); q.delete('limit'); q.delete('offset'); q.sort(); return q.toString(); };

await check('control: abre en la vista de renglones', async () => {
  assert.ok(pedidos.some((u) => /\/facturas\?/.test(u)), 'no pidió /facturas');
  assert.ok(!pedidos.some((u) => u.includes('/facturas/resumen')), 'pidió el resumen sin que se lo pidieran');
  assert.match(txt('tabla'), /Folio/);
});

await check('hay un selector de vista Renglones | Resumen', async () => {
  const s = $('fVista');
  assert.ok(s, 'falta #fVista');
  assert.deepEqual([...s.options].map((o) => o.value), ['renglones', 'resumen']);
});

// Filtro real antes de cambiar de vista: octubre 2026 + agente de Ale. Sin
// esto la comparación de filtros pasaría en vacío (la mutación "el resumen
// ignora el agente" no fallaba con los selects vacíos).
const ALE = (FX.facturas.agentes || []).find((a) => /ALEJANDRA/.test(a.nombre))?.agente_id;
$('fAnio').value = '2026'; $('fMes').value = '10'; $('fAgente').value = ALE;
$('fAgente').onchange?.(); await new Promise((r) => setTimeout(r, 300));

await check('control: el filtro de agente quedó puesto en la vista de renglones', async () => {
  const f = [...pedidos].reverse().find((u) => /\/facturas\?/.test(u));
  assert.match(f, new RegExp(`agente=${ALE}`), f);
});

const sVista = $('fVista');
if (sVista) { sVista.value = 'resumen'; sVista.onchange?.(); sVista.dispatchEvent(new window.Event('change')); await new Promise((r) => setTimeout(r, 300)); }

await check('el resumen pide /facturas/resumen con los mismos filtros que los renglones', async () => {
  const r = [...pedidos].reverse().find((u) => u.includes('/facturas/resumen'));
  const f = [...pedidos].reverse().find((u) => /\/facturas\?/.test(u));
  assert.ok(r, 'no pidió el resumen');
  assert.equal(filtros(r), filtros(f), `${r} vs ${f}`);
});

await check('la tabla del resumen trae sus columnas', async () => {
  const ths = [...window.document.querySelectorAll('#tabla th')].map((t) => t.textContent.trim());
  for (const c of ['Mes', 'Cliente', 'Producto', 'Unidad', 'Facturas', 'Cantidad', 'Subtotal $', 'Precio prom.']) {
    assert.ok(ths.some((t) => t.startsWith(c)), `falta la columna ${c}: ${ths.join(' | ')}`);
  }
});

await check('primer renglón real: AGROPARQUE ADE0081-S, 100 kg, $6,378.64', async () => {
  // En la vista de renglones esa línea también existe: se exige que sea la tabla del resumen.
  assert.ok([...window.document.querySelectorAll('#tabla th')].some((t) => t.textContent.trim() === 'Mes'), 'no es la tabla del resumen');
  const tr = [...window.document.querySelectorAll('#tabla tbody tr')].find((t) => /ADE0081-S/.test(t.textContent));
  assert.ok(tr, 'no está ADE0081-S');
  const t = tr.textContent.replace(/\s+/g, ' ');
  assert.match(t, /AGROPARQUE/); assert.match(t, /\b100\b/); assert.match(t, /6,378\.64/);
});

await check('subtotal de octubre: 26,051.793 KG y $3,253,736.22', async () => {
  const t = txt('tabla');
  assert.match(t, /Oct 2026/);
  assert.match(t, /26,051\.793\s*KG/);
  assert.match(t, /3,253,736\.22/);
});

await check('el pie dice 1–6 de 27 combinaciones', async () => {
  assert.match(txt('info'), /1–6 de 27 combinaciones/);
});

await check('las tarjetas siguen siendo las del filtro (26,052 kg)', async () => {
  assert.match(txt('cards'), /26,052 kg/);
});

await check('Excel del resumen: columnas del resumen y nombre propio', async () => {
  libros.length = 0;
  await new Promise((r) => { $('exportBtn').click(); setTimeout(r, 400); });
  const l = libros[0];
  assert.ok(l, `no generó libro (${errores.join(' | ')})`);
  assert.match(l.nombre, /resumen/i);
  const ws = l.wb.hojas[0].ws;
  for (const c of ['Mes', 'Cliente', 'Producto', 'Unidad', 'Cantidad', 'Subtotal $']) assert.ok(ws.header.includes(c), `falta ${c}`);
  const fila = ws.filas.find((f) => f.Producto === 'ADE0081-S');
  assert.equal(fila.Cantidad, 100);
  assert.equal(fila['Subtotal $'], 6378.636);
});

// §16.5 — CASO REAL (dev, 10-dic-2026, captura de Sergio): noviembre 2026,
// todos los agentes, 186 combinaciones. El subtotal del mes trae SEIS
// unidades y en una sola línea se encimaba con la columna Subtotal $:
//   «3 99 · 0 BIDON · 1,750 BOL · 526,012.668 KG · 2 NA · 3,493 PIEZA».
// Regla: una unidad por renglón dentro de la celda Cantidad, de mayor a
// menor, y el $ en su propia celda.
await check('subtotal con varias unidades: una por renglón, de mayor a menor, sin encimarse con el $', async () => {
  const nov = { ...FX.resumen,
    meses: [{ anio: 2026, mes: 11, subtotal_mxn: 35921926.54, subtotal_usd: 1294433.12,
      por_unidad: [{ unidad: '99', cantidad: 3 }, { unidad: 'BIDON', cantidad: 0 }, { unidad: 'BOL', cantidad: 1750 },
        { unidad: 'KG', cantidad: 526012.668 }, { unidad: 'NA', cantidad: 2 }, { unidad: 'PIEZA', cantidad: 3493 }] }],
    items: FX.resumen.items.map((i) => ({ ...i, mes: 11 })) };
  window.KoguApi.apiFetch = async (u) => (u.includes('/facturas/resumen') ? { ok: true, data: nov } : { ok: true, data: FX.facturas });
  $('fMes').value = '11'; $('fMes').onchange?.(); await new Promise((r) => setTimeout(r, 300));
  const fila = window.document.querySelector('#tabla tbody tr');
  assert.match(fila.textContent, /Nov 2026/);
  const celdaCant = fila.cells[1 + [...fila.cells].findIndex((c) => /subtotal del mes/.test(c.textContent))];
  const lineas = [...celdaCant.querySelectorAll('div')].map((d) => d.textContent.replace(/\s+/g, ' ').trim());
  assert.deepEqual(lineas, ['526,012.668 KG', '3,493 PIEZA', '1,750 BOL', '3 99', '2 NA', '0 BIDON'], `cantidad: ${lineas.join(' | ')}`);
  assert.ok(!/\$/.test(celdaCant.textContent), 'el $ está en la celda de cantidad');
  assert.match(celdaCant.nextElementSibling.textContent, /35,921,926\.54/);
});

// §16.5 — CASO REAL (dev, 10-dic-2026): la tarjeta decía «531,261 kg» en
// noviembre; kilos eran 526,012.668 y lo demás otras unidades.
await check('tarjeta Cantidad: sólo kilos (526,013 kg) y las otras unidades aparte', async () => {
  const tot = { ...FX.resumen.totales, cantidad: 531261.668,
    por_unidad: [{ unidad: 'KG', cantidad: 526012.668 }, { unidad: 'PIEZA', cantidad: 3493 }, { unidad: 'BOL', cantidad: 1750 },
      { unidad: '99', cantidad: 3 }, { unidad: 'NA', cantidad: 2 }, { unidad: 'BIDON', cantidad: 0 }] };
  window.KoguApi.apiFetch = async (u) => (u.includes('/facturas/resumen')
    ? { ok: true, data: { ...FX.resumen, totales: tot } } : { ok: true, data: FX.facturas });
  $('fMes').value = '11'; $('fMes').onchange?.(); await new Promise((r) => setTimeout(r, 300));
  const t = txt('cards');
  assert.match(t, /526,013 kg/, t);
  assert.ok(!/531,26\d kg/.test(t), 'sigue sumando todas las unidades como kg');
  assert.match(t, /3,493 PIEZA/, t);
  assert.match(t, /1,750 BOL/, t);
});

console.log(`\n${'─'.repeat(64)}\n  verde: ${verde.length}   rojo: ${rojo.length}`);
if (rojo.length) { console.log('\n  EN ROJO:'); for (const [n, m] of rojo) console.log(`   ✗ ${n}\n       ${m}`); }
process.exit(rojo.length ? 1 : 0);
