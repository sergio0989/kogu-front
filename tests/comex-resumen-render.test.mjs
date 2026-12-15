// ============================================================
// tests/comex-resumen-render.test.mjs
// Comercio Exterior · Resumen ejecutivo: el panel de arriba es la escalera de
// costo con titular de GASTOS (R-1). Caso real: oct-2026 de prod (15-dic).
// Regla §16.4: escrita antes del codigo y mostrada fallando.
// Uso: node --test tests/comex-resumen-render.test.mjs   (requiere jsdom)
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import { OCT, NOV } from './fixtures/comex-resumen-2026-12-15.mjs';

const CTRL = fs.readFileSync(new URL('../modules/comex/comex-control.js', import.meta.url), 'utf8');
const JS = fs.readFileSync(new URL('../modules/comex/resumen-comex.js', import.meta.url), 'utf8');
const RESUMEN = { anio: '2026', anios: ['2026'], proveedores: [], mensual: [], porModo: [], tops: { proveedores: [], productos: [] },
  totales: { operaciones: 9, kg: OCT.kgTotal, costo_mxn: 5458948.65, costo_usd: 297381.18 },
  resultados: { DentroBanda: 1, SobreTabulador: 1, BajoTabulador: 4, SinTeorico: 3, SinProveedor: 0, SinDatos: 0, FueraDeEscala: 0 },
  bloques: OCT.bloques };

async function abrir(datos = RESUMEN) {
  const { window } = new JSDOM('<!DOCTYPE html><div id="app"></div>', { url: 'https://kogu.test/modules/comex/resumen-comex.html', runScripts: 'outside-only' });
  window.KoguShell = {
    initShell: async () => { const d = window.document.createElement('div'); d.id = 'pageContent'; window.document.getElementById('app').appendChild(d); return {}; },
    subscribeEmpresaActivaChange: () => {},
  };
  window.KoguApi = {
    apiFetch: async (url) => (url.includes('/operaciones') ? { data: { rows: [] } } : { data: datos }),
    unwrapData: (r) => r.data, toast: () => {},
  };
  window.eval(CTRL); window.eval(JS);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  return window;
}
const txt = (w, id) => w.document.getElementById(id).textContent.replace(/\s+/g, ' ');

test('titular: gastos ↓ −38.9 % revisar con su Lectura y la base de kg', async () => {
  const t = txt(await abrir(), 'dinero');
  assert.match(t, /Gastos/);
  assert.match(t, /↓ -38\.9%/);
  assert.match(t, /revisar/);
  assert.match(t, /Muy abajo: gastos sin capturar en SAI o teórico sobreestimado/);
  assert.match(t, /62,866 de 63,933 kg \(98\.3/);
});

test('el DDP ya no es el titular: va como escalon informativo', async () => {
  const t = txt(await abrir(), 'dinero');
  assert.doesNotMatch(t, /DDP total ¿/);
  assert.doesNotMatch(t, /-6\.7% DDP total/);
  assert.match(t, /DDP.*informativo/);
});

test('escalera completa en orden: Mercancía, Flete internacional, Gastos nacionales, Gastos, DDP', async () => {
  const t = txt(await abrir(), 'dinero');
  const pos = ['Mercancía', 'Flete internacional', 'Gastos nacionales', '= Gastos', '= DDP'].map((s) => t.indexOf(s));
  assert.ok(pos.every((p) => p >= 0), `faltan escalones: ${pos}`);
  assert.deepEqual([...pos].sort((a, b) => a - b), pos);
});

test('nov: el titular "dentro" avisa el flete internacional en revisar', async () => {
  const nov = { ...RESUMEN, totales: { ...RESUMEN.totales, kg: NOV.kgTotal }, bloques: NOV.bloques };
  const t = txt(await abrir(nov), 'dinero');
  assert.match(t, /Lectura: Diferencia normal; dentro de la tolerancia\. Ojo: el flete internacional va ↑ \+30\.9% \(revisar\)/);
});
