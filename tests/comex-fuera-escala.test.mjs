// ============================================================
// tests/comex-fuera-escala.test.mjs
// Comercio Exterior · "FueraDeEscala" es un MOTIVO (sin comparar), no un estado.
//
// Regla §16.4: escrita antes del codigo y mostrada fallando.
// CASO REAL: Tres Montes 47035736008478 (nov-2026, 500 kg contra 20/26 de
// 6,000 kg). El back (qa/comex-fuera-escala.test.mjs) ya la marca FueraDeEscala
// sin desviacion; el front debe leerla como motivo y contarla en "sin comparar".
// Uso: node --test tests/comex-fuera-escala.test.mjs
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../modules/comex/comex-control.js');

const TM_NOV = { resultado: 'FueraDeEscala', desv_total_pct: null, real_total_kg_usd: 6.6814, teo_total_kg_usd: null };

test('reconciliacion: FueraDeEscala conserva su motivo (hoy cae a SinDatos)', () => {
  assert.equal(C.estadoRecon(TM_NOV), 'FueraDeEscala');
});

test('detalle de gastos: FueraDeEscala conserva su motivo', () => {
  assert.equal(C.estadoGastos({ resultado: 'FueraDeEscala', real: 6.6814, teo: null }), 'FueraDeEscala');
});

test('tarjetas del Resumen: "sin comparar" incluye FueraDeEscala', () => {
  assert.equal(C.contarSinComparar({ DentroBanda: 3, SinTeorico: 2, SinProveedor: 1, SinDatos: 0, FueraDeEscala: 1 }), 4);
});

test('no cuenta en ningun estado (dentro/fuera/revisar)', () => {
  const c = C.contarEstados([TM_NOV]);
  assert.equal(c.dentro.n + c.fuera.n + c.revisar.n, 0);
});
