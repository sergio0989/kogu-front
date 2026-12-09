// ============================================================
// tests/rc-ficha-exportar.test.mjs
// Radar · ficha de cliente: botones para exportar la versión cliente en
// PDF y en Excel, en Mi panel y en la Bandeja de Riesgo.
//
// Regla §16.4: escrita antes del código y mostrada fallando.
//
// §16.5 — CASO REAL: ficha de GOOD FOODS SMA (captura de Sergio, 9-dic-2026;
// la respuesta del endpoint es la de tests/fixtures/mi-panel-ficha-goodfoods-
// 20261127.json, salida real del servicio). El backend ya expone
// GET /clientes/:ref/comparativo/export?formato=pdf|xlsx (rama
// feature/rc-ficha-export-tendencia, qa/rc-ficha-export-cliente.test.mjs).
//
// Lo que se exige:
//   · la ficha trae los dos botones en las dos pantallas;
//   · el export pide el MISMO cliente y las MISMAS ventanas que la ficha
//     abierta (si no, el archivo mide otra cosa que lo que se ve);
//   · descarga con el nombre que manda el servidor y sin toast de error.
// ============================================================
process.env.TZ = 'America/Monterrey';

import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const verde = [];
const rojo = [];
const check = async (n, f) => {
  try { await f(); verde.push(n); }
  catch (e) { rojo.push([n, String(e.message).split('\n')[0]]); }
};

const UI = new URL('../assets/ui.js', import.meta.url).pathname;
const MI_PANEL = new URL('../modules/rc/mi-panel.js', import.meta.url).pathname;
const BANDEJA = new URL('../modules/rc/bandeja.js', import.meta.url).pathname;
const FICHA = JSON.parse(fs.readFileSync(
  new URL('./fixtures/mi-panel-ficha-goodfoods-20261127.json', import.meta.url), 'utf8'));

const COMP = {
  agente: { agente_id: 'ag-1', agente_nombre: 'ALEJANDRA GONZALEZ GERENTE DE CTA.' },
  criterio: { materialidad_mxn: 75000,
    rolling: { r12_d: '2025-11-01', r12_h: '2026-10-31', p12_d: '2024-11-01', p12_h: '2025-10-31' } },
  periodos: { act_d: '2026-09-01', act_h: '2026-10-31', yoy_d: '2025-09-01', yoy_h: '2025-10-31',
    prev_d: '2026-07-01', prev_h: '2026-08-31',
    p1d: '2025-09-01', p1h: '2025-11-01', p2d: '2026-09-01', p2h: '2026-10-31' },
  clientes: [{ cliente_ref: '227', nombre: 'GOOD FOODS SMA', agente_nombre: 'ALEJANDRA GONZALEZ GERENTE DE CTA.',
    severidad: 'critica', base_comparacion: 'yoy', riesgo_kg: 9386.5, riesgo_mxn: 1062141.60,
    caida_kg: 9386.5, caida_mxn: 1062141.60,
    caida: { cant_p1: 9386.5, cant_p2: 0, venta_p1: 1062141.60, venta_p2: 0, delta_cantidad: -1, delta_importe: -1 },
    dormancia: { dias_sin_compra: 155, ultima_compra: '2026-05-28', venta_ventana: 2233253.85, kg_ventana: 20006 },
    deriva: null, productos: [], alertas: [], estado: null }],
};

async function montar(archivo, url) {
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>',
    { url, runScripts: 'outside-only' });
  const { window } = dom;
  const pedidos = [], crudos = [], errores = [], descargas = [];
  window.URL.createObjectURL = () => 'blob:kogu-test';
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function () { descargas.push(this.download); };
  window.KoguShell = {
    initShell: async () => {
      const d = window.document.createElement('div');
      d.id = 'pageContent';
      window.document.getElementById('app').appendChild(d);
      return { ok: true, permisos: ['rc.read', 'rc.run', 'rc.vendedor.read', 'rc.override'] };
    },
    hasPerm: () => true,
    subscribeEmpresaActivaChange: () => {},
  };
  window.KoguApi = {
    apiFetch: async (u) => {
      pedidos.push(u);
      if (u.includes('/clientes/227/comparativo')) return { ok: true, data: FICHA };
      if (u.includes('/mi-panel/comparativo') || u.includes('/rc/comparativo')) return { ok: true, data: COMP };
      if (u.includes('/mi-panel')) return { ok: true, data: { agente: COMP.agente, anio: 2026, meses_transcurridos: 11,
        cartera: [{ cliente_ref: '227', nombre: 'GOOD FOODS SMA', venta_imp: 0, venta_qty: 0 }] } };
      return { ok: true, data: { rows: [] } };
    },
    authFetchRaw: async (u) => {
      crudos.push(u);
      const fmt = /formato=pdf/.test(u) ? 'pdf' : 'xlsx';
      return { ok: true, blob: async () => ({}),
        headers: { get: (h) => (/disposition/i.test(h) ? `attachment; filename="Ficha_GOOD_FOODS_SMA_2026-10.${fmt}"` : '') } };
    },
    unwrapRows: (res) => res?.data?.rows || res?.data || res || [],
    toast: (m, t) => { if (t === 'error') errores.push(m); },
    withLoading: async (el, fn) => fn(),
  };
  window.eval(fs.readFileSync(UI, 'utf8'));
  window.eval(fs.readFileSync(archivo, 'utf8'));
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await new Promise((r) => setTimeout(r, 700));
  const det = window.document.querySelector('#alertas .btn[data-ficha-ref="227"]');
  if (det) { det.click(); await new Promise((r) => setTimeout(r, 300)); }
  const modal = window.document.getElementById('rcFichaModal');
  const boton = (fmt) => modal && modal.querySelector(`[data-ficha-export="${fmt}"]`);
  return { window, pedidos, crudos, errores, descargas, modal, boton };
}

for (const [nombre, archivo, url] of [
  ['Mi panel', MI_PANEL, 'https://kogu.test/modules/rc/mi-panel.html'],
  ['Bandeja', BANDEJA, 'https://kogu.test/modules/rc/bandeja.html'],
]) {
  console.log(`\n── ${nombre} ─────────────────────────────────────────────────`);
  const S = await montar(archivo, url);
  const pedidoFicha = () => S.pedidos.find((u) => u.includes('/clientes/227/comparativo')) || '';
  const ventanas = (u) => ['p1d', 'p1h', 'p2d', 'p2h'].map((k) => (u.match(new RegExp(`${k}=([0-9-]+)`)) || [])[1]);

  await check(`${nombre} · control: el botón Detalle abre la ficha de GOOD FOODS`, async () => {
    assert.ok(S.modal, 'no abrió la ficha');
    assert.ok(pedidoFicha(), 'no pidió la ficha');
  });

  await check(`${nombre} · la ficha trae los botones Exportar PDF y Exportar Excel`, async () => {
    assert.ok(S.boton('pdf'), 'falta el botón PDF');
    assert.ok(S.boton('xlsx'), 'falta el botón Excel');
    assert.match(S.boton('pdf').textContent, /PDF/);
    assert.match(S.boton('xlsx').textContent, /Excel/);
  });

  for (const fmt of ['pdf', 'xlsx']) {
    await check(`${nombre} · ${fmt}: pide el export del mismo cliente y las mismas ventanas de la ficha`, async () => {
      assert.ok(S.boton(fmt), `falta el botón ${fmt}`);
      S.crudos.length = 0;
      S.boton(fmt).click();
      await new Promise((r) => setTimeout(r, 100));
      const u = S.crudos[0] || '';
      assert.match(u, /\/protected\/rc\/clientes\/227\/comparativo\/export\?/, `no pidió el export: ${u}`);
      assert.match(u, new RegExp(`formato=${fmt}`), u);
      assert.deepEqual(ventanas(u), ventanas(pedidoFicha()), `ventanas distintas: ${u} vs ${pedidoFicha()}`);
      assert.ok(S.descargas.includes(`Ficha_GOOD_FOODS_SMA_2026-10.${fmt}`), `descargó: ${S.descargas.join(', ')}`);
      assert.deepEqual(S.errores, []);
    });
  }
}

console.log(`\n${'─'.repeat(64)}`);
console.log(`  verde: ${verde.length}   rojo: ${rojo.length}`);
if (rojo.length) {
  console.log('\n  EN ROJO:');
  for (const [n, m] of rojo) console.log(`   ✗ ${n}\n       ${m}`);
}
console.log('');
process.exit(rojo.length ? 1 : 0);
