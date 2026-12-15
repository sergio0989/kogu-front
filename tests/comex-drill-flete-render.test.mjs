// ============================================================
// tests/comex-drill-flete-render.test.mjs
// R-6 en pantalla: Analisis · Por proveedor · nov-2026 · abrir IDF → el detalle
// muestra Flete int'l y Gastos nacionales por separado con su estado.
// Regla §16.4: escrita antes del codigo y mostrada fallando. (requiere jsdom)
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import { IDF_NOV } from './fixtures/comex-drill-2026-12-15.mjs';

const CTRL = fs.readFileSync(new URL('../modules/comex/comex-control.js', import.meta.url), 'utf8');
const JS = fs.readFileSync(new URL('../modules/comex/analisis-comex.js', import.meta.url), 'utf8');
const IDF = 'INTERNATIONAL DEHYDRATED FOODS INC';
const ANALISIS = { proveedores: [{ grupo: IDF, ops: 3, kg: 38079.72, kg_cmp: 35925.12, gastos_real_cmp: 10694.78, teo_flete: 5000.16, teo_otros: 8366.22,
  kg_mp_cmp: 35925.12, mp_real_mp_cmp: 194835.44, teo_mp: 194832.7, costo_usd: 244662.77, mp_usd: 231135.69, gastos_usd: 13527.08, gmp: null,
  periodo_min: '2026-11', periodo_max: '2026-11', n_periodos: 1 }], productos: [], escalas: [] };

async function abrirIdf() {
  const { window } = new JSDOM('<!DOCTYPE html><div id="app"></div>', { url: 'https://kogu.test/modules/comex/analisis-comex.html', runScripts: 'outside-only' });
  window.KoguShell = {
    initShell: async () => { const d = window.document.createElement('div'); d.id = 'pageContent'; window.document.getElementById('app').appendChild(d); return {}; },
    subscribeEmpresaActivaChange: () => {},
  };
  window.KoguApi = {
    apiFetch: async (url) => {
      if (url.includes('/reconciliacion/periodos')) return { data: [{ periodo: '2026-11', n_pedimentos: 25 }] };
      if (url.includes('/analisis?')) return { data: ANALISIS };
      if (url.includes('/analisis/operaciones?')) return { data: IDF_NOV };
      return { data: [] };
    },
    unwrapData: (r) => r.data, toast: () => {},
  };
  window.eval(CTRL); window.eval(JS);
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  window.document.querySelector('#tAn button[data-op]').click();
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  return window.document.querySelector('#tAn tr.op-det');
}

test('detalle IDF nov: columnas Flete int\'l y Gastos nacionales', async () => {
  const det = await abrirIdf();
  const h = det.querySelector('thead').textContent;
  assert.match(h, /Flete int'l/);
  assert.match(h, /Gastos nacionales/);
});

test('detalle IDF 31403: flete ↑ +35.2% revisar y nacionales ↓ -75.8% revisar', async () => {
  const det = await abrirIdf();
  const tr = [...det.querySelector('table > tbody').children].find((t) => t.textContent.includes('24035736031403'));
  const t = tr.textContent.replace(/\s+/g, ' ');
  assert.match(t, /↑ \+35\.2%/);
  assert.match(t, /↓ -75\.8%/);
});
