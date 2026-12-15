// ============================================================
// tests/comex-resumen-modal-render.test.mjs
// Comercio Exterior · R-3 en pantalla: el modal "⚠ Revisar" del Resumen (oct-2026,
// prod 15-dic) muestra la columna Lectura con contexto de todas las comparables
// y la desviacion en tono neutro (el color del estado va solo en el chip).
// Regla §16.4: escrita antes del codigo y mostrada fallando.
// Uso: node --test tests/comex-resumen-modal-render.test.mjs   (requiere jsdom)
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import { OCT, OCT_COMPARABLES } from './fixtures/comex-resumen-2026-12-15.mjs';

const CTRL = fs.readFileSync(new URL('../modules/comex/comex-control.js', import.meta.url), 'utf8');
const JS = fs.readFileSync(new URL('../modules/comex/resumen-comex.js', import.meta.url), 'utf8');
const RESUMEN = { anio: '2026', anios: ['2026'], proveedores: [], mensual: [], porModo: [], tops: { proveedores: [], productos: [] },
  totales: { operaciones: 9, kg: OCT.kgTotal, costo_mxn: 0, costo_usd: 0 },
  resultados: { DentroBanda: 1, SobreTabulador: 1, BajoTabulador: 4, SinTeorico: 3, SinProveedor: 0, SinDatos: 0, FueraDeEscala: 0 },
  bloques: OCT.bloques };

async function abrirModal(grupo) {
  const { window } = new JSDOM('<!DOCTYPE html><div id="app"></div>', { url: 'https://kogu.test/modules/comex/resumen-comex.html', runScripts: 'outside-only' });
  window.KoguShell = {
    initShell: async () => { const d = window.document.createElement('div'); d.id = 'pageContent'; window.document.getElementById('app').appendChild(d); return {}; },
    subscribeEmpresaActivaChange: () => {},
  };
  window.KoguApi = {
    apiFetch: async (url) => (url.includes('/operaciones') ? { data: { rows: OCT_COMPARABLES } } : { data: RESUMEN }),
    unwrapData: (r) => r.data, toast: () => {},
  };
  window.eval(CTRL); window.eval(JS);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  window.document.querySelector(`.resk[data-grupo="${grupo}"]`).click();
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  return window;
}
const filaDe = (w, ped) => [...w.document.querySelectorAll('#opsBody tbody tr')].find((tr) => tr.textContent.includes(ped));

test('modal Revisar: columna Lectura; Cramer 7449 "probable gasto sin capturar" (su hermana esta en el modal Dentro)', async () => {
  const w = await abrirModal('revisar');
  assert.match(w.document.querySelector('#opsBody thead').textContent, /Lectura/);
  assert.match(filaDe(w, '47035736007449').textContent, /probable gasto sin capturar en SAI/);
});

test('modal Revisar: la desviacion va en tono neutro con flecha; el chip conserva el color', async () => {
  const w = await abrirModal('revisar');
  const tr = filaDe(w, '24035736030380');
  const celda = [...tr.children].find((td) => /-61\.0%/.test(td.textContent));
  assert.ok(celda, 'muestra −61.0 %');
  assert.match(celda.textContent, /↓/);
  assert.notEqual((celda.getAttribute('style').match(/color:([^;]+)/) || [])[1], '#991b1b');
});
