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
// hasPerm es el REAL de assets/shell.js; el usuario de esta prueba es de
// Dirección (ve todos los agentes y el filtro de Agente).
window.KoguAuth = { requireAuth: () => true, logout: () => {} };
window.KoguApi = { setBootstrap: () => {} };
window.eval(fs.readFileSync(new URL('../assets/shell.js', import.meta.url), 'utf8'));
const hasPermReal = window.KoguShell.hasPerm;
window.KoguShell = {
  initShell: async () => { const d = window.document.createElement('div'); d.id = 'pageContent'; window.document.getElementById('app').appendChild(d); return { ok: true, permisos: ['screen.ventas.direccion'] }; },
  hasPerm: hasPermReal,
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
  for (const c of ['Mes', 'Cliente', 'Producto', 'Facturas', 'Cantidad (kg)', 'Subtotal $', 'Precio prom.']) {
    assert.ok(ths.some((t) => t.startsWith(c)), `falta la columna ${c}: ${ths.join(' | ')}`);
  }
  // cant_surt ya viene en kg (Sergio, 10-dic-2026): la unidad del ERP no es
  // la de la cantidad y no va como columna.
  assert.ok(!ths.includes('Unidad'), `sigue la columna Unidad: ${ths.join(' | ')}`);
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
  assert.match(t, /26,051\.793\s*kg/);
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
  for (const c of ['Mes', 'Cliente', 'Producto', 'Cantidad (kg)', 'Subtotal $']) assert.ok(ws.header.includes(c), `falta ${c}`);
  assert.ok(!ws.header.includes('Unidad'), 'sigue la columna Unidad');
  const fila = ws.filas.find((f) => f.Producto === 'ADE0081-S');
  assert.equal(fila['Cantidad (kg)'], 100);
  assert.equal(fila['Subtotal $'], 6378.636);
});

// §16.5 — CASO REAL (dev, 10-dic-2026, captura de Sergio): noviembre 2026,
// todos los agentes. Regla de Sergio el mismo día: cant_surt YA está en kg
// («es como el importe: la moneda es dólares pero el importe ya está en
// pesos»). El subtotal del mes y la tarjeta suman todo como kg: 531,261.668.
const NOV = { ...FX.resumen,
  totales: { ...FX.resumen.totales, cantidad: 531261.668 },
  meses: [{ anio: 2026, mes: 11, cantidad: 531261.668, subtotal_mxn: 35921926.54, subtotal_usd: 1294433.12 }],
  items: FX.resumen.items.map((i) => ({ ...i, mes: 11 })) };
window.KoguApi.apiFetch = async (u) => (u.includes('/facturas/resumen') ? { ok: true, data: NOV } : { ok: true, data: FX.facturas });
$('fMes').value = '11'; $('fMes').onchange?.(); await new Promise((r) => setTimeout(r, 300));

await check('subtotal de noviembre: 531,261.668 kg en la celda de cantidad y el $ aparte', async () => {
  const fila = window.document.querySelector('#tabla tbody tr');
  assert.match(fila.textContent, /Nov 2026/);
  const i = [...fila.cells].findIndex((c) => /subtotal del mes/.test(c.textContent));
  const celdaCant = fila.cells[i + 1];
  assert.equal(celdaCant.textContent.replace(/\s+/g, ' ').trim(), '531,261.668 kg');
  assert.match(celdaCant.nextElementSibling.textContent, /35,921,926\.54/);
});

await check('tarjeta Cantidad: 531,262 kg, sin partir por unidad', async () => {
  const t = txt('cards');
  assert.match(t, /531,262 kg/, t);
  assert.ok(!/PIEZA|BOL/.test(t), t);
});

// §16.5 — CASO REAL (captura de Sergio, 10-dic-2026): factura A 27354,
// unidad SACO, Peso total del ERP 2,000.0000; la tarjeta decía «0 kg».
// Respuesta tal como la daba el backend ese día (con por_unidad): el front
// debe leer la cantidad como kg y no filtrar por unidad.
const F27354 = { ...FX.facturas,
  totales: { ...FX.facturas.totales, lineas: 4, facturas: 1, clientes: 1, cantidad: 2000,
    subtotal_mxn: 327500, total_mxn: 327500, iva_mxn: 0, subtotal_usd: 0,
    por_unidad: [{ unidad: 'SACO', cantidad: 2000 }] } };
window.KoguApi.apiFetch = async (u) => (u.includes('/facturas/resumen') ? { ok: true, data: NOV } : { ok: true, data: F27354 });
$('fVista').value = 'renglones'; $('fVista').onchange?.(); await new Promise((r) => setTimeout(r, 300));

await check('factura 27354 (SACO): la tarjeta dice 2,000 kg, no 0 kg', async () => {
  const t = txt('cards');
  assert.match(t, /2,000 kg/, t);
  assert.ok(!/\b0 kg/.test(t), t);
});

// Filtro por cliente (Sergio, 10-dic-2026: «no tenemos filtro por cliente»,
// «que sea un modal con búsqueda»). El catálogo viene del backend en
// /facturas (fixture: salida real del backend). Va a las dos vistas.
window.KoguApi.apiFetch = async (u) => {
  pedidos.push(u);
  if (u.includes('/facturas/resumen')) return { ok: true, data: FX.resumen };
  return { ok: true, data: FX.facturas };
};
$('fMes').value = '10'; $('fMes').onchange?.(); await new Promise((r) => setTimeout(r, 300));
const picker = () => window.document.querySelector('.kogu-picker-dialog');

await check('cliente: botón «Todos los clientes» que abre un modal con búsqueda', async () => {
  const b = $('fClienteBtn');
  assert.ok(b, 'no hay filtro de cliente');
  assert.match(b.textContent, /Todos los clientes/);
  b.click();
  assert.ok(picker(), 'no abrió el modal');
  assert.match(picker().textContent, /Filtrar por cliente/);
  const inp = picker().querySelector('[data-picker-search]');
  inp.value = 'agropar'; inp.dispatchEvent(new window.Event('input'));
  const filas = [...picker().querySelectorAll('[data-picker-idx]')];
  assert.equal(filas.length, 1, `filas: ${filas.map((f) => f.textContent.trim()).join(' | ')}`);
  assert.match(filas[0].textContent, /AGROPARQUE SAN MIGUEL VIA VERDE/);
});

await check('cliente: al escoger AGROPARQUE pide cliente=377 y el botón lo dice', async () => {
  pedidos.length = 0;
  picker().querySelector('[data-picker-idx]').click();
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(!picker(), 'el modal sigue abierto');
  const f = pedidos.find((u) => /\/facturas\?/.test(u));
  assert.ok(f && new URL(f, 'http://x').searchParams.get('cliente') === '377', `pedido: ${f}`);
  assert.match($('fClienteBtn').textContent, /AGROPARQUE/);
});

await check('cliente: también filtra el resumen', async () => {
  pedidos.length = 0;
  $('fVista').value = 'resumen'; $('fVista').onchange?.(); await new Promise((r) => setTimeout(r, 300));
  const r = pedidos.find((u) => u.includes('/facturas/resumen'));
  assert.ok(r && new URL(r, 'http://x').searchParams.get('cliente') === '377', `pedido: ${r}`);
});

await check('cliente: «Todos los clientes» en el modal quita el filtro', async () => {
  pedidos.length = 0;
  $('fClienteBtn').click();
  const filas = [...picker().querySelectorAll('[data-picker-idx]')];
  const todos = filas.find((f) => /Todos los clientes/.test(f.textContent));
  assert.ok(todos, 'no hay opción para quitar el filtro');
  todos.click(); await new Promise((r) => setTimeout(r, 300));
  const r = pedidos.find((u) => u.includes('/facturas'));
  assert.ok(r && !new URL(r, 'http://x').searchParams.get('cliente'), `pedido: ${r}`);
  assert.match($('fClienteBtn').textContent, /Todos los clientes/);
});

console.log(`\n${'─'.repeat(64)}\n  verde: ${verde.length}   rojo: ${rojo.length}`);
if (rojo.length) { console.log('\n  EN ROJO:'); for (const [n, m] of rojo) console.log(`   ✗ ${n}\n       ${m}`); }
process.exit(rojo.length ? 1 : 0);
