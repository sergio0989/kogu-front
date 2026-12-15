// ============================================================
// tests/comex-drill-flete.test.mjs
// Comercio Exterior · R-6: en el detalle por operacion de Analisis, flete
// internacional y gastos nacionales por separado (real vs teorico, desv, estado).
//
// Regla §16.4: escrita antes del codigo y mostrada fallando.
// CASOS REALES (prod 15-dic, fixture comex-drill-2026-12-15):
//   nov · IDF 24035736031403: total −34.3 % pero flete +35.2 % y nacionales
//         −75.8 %. Su hermana 33255 (mismo 14/26): flete +2.5 %, nacionales −10.6 %.
//         Separar dice CUAL bloque falta: los nacionales (1,013 vs 3,738 USD).
//   oct · Cramer 47035736007449: flete −32.0 %, nacionales −38.6 % (total −34.7 %).
//   nov · IDF 24035736031395 FueraDeEscala: sin teorico → null.
// Uso: node --test tests/comex-drill-flete.test.mjs
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { CRAMER_OCT, IDF_NOV } from './fixtures/comex-drill-2026-12-15.mjs';
const require = createRequire(import.meta.url);
const C = require('../modules/comex/comex-control.js');
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const p1 = (v) => Math.round(v * 1000) / 10;
const op = (rows, ped) => rows.find((r) => r.pedimento === ped);

test('IDF 31403: flete +35.2 % revisar ↑ y nacionales −75.8 % revisar ↓ (total −34.3 %)', () => {
  const g = C.gastosOp(op(IDF_NOV, '24035736031403'));
  assert.equal(r4(g.flete.real), 0.1882); assert.equal(r4(g.flete.teo), 0.1392);
  assert.equal(p1(g.flete.desv), 35.2); assert.equal(g.flete.estado, 'revisar'); assert.equal(g.flete.signo, 'sobre');
  assert.equal(r4(g.nacionales.real), 0.0564); assert.equal(r4(g.nacionales.teo), 0.2329);
  assert.equal(p1(g.nacionales.desv), -75.8); assert.equal(g.nacionales.estado, 'revisar');
  assert.equal(p1(g.total.desv), -34.3); assert.equal(g.total.estado, 'revisar');
});

test('IDF 33255 (hermana): flete +2.5 % dentro, nacionales −10.6 % fuera, total −5.7 % dentro', () => {
  const g = C.gastosOp(op(IDF_NOV, '24035736033255'));
  assert.equal(p1(g.flete.desv), 2.5); assert.equal(g.flete.estado, 'dentro');
  assert.equal(p1(g.nacionales.desv), -10.6); assert.equal(g.nacionales.estado, 'fuera');
  assert.equal(p1(g.total.desv), -5.7); assert.equal(g.total.estado, 'dentro');
});

test('Cramer 7449 oct: flete 4.7589 vs 7.0000 (−32.0 %), nacionales 2.9006 vs 4.7222 (−38.6 %)', () => {
  const g = C.gastosOp(op(CRAMER_OCT, '47035736007449'));
  assert.equal(r4(g.flete.real), 4.7589); assert.equal(r4(g.flete.teo), 7);
  assert.equal(p1(g.flete.desv), -32.0);
  assert.equal(r4(g.nacionales.real), 2.9006); assert.equal(p1(g.nacionales.desv), -38.6);
  assert.equal(p1(g.total.desv), -34.7);
});

test('fuera de escala (IDF 31395): sin teorico comparable → null', () => {
  assert.equal(C.gastosOp(op(IDF_NOV, '24035736031395')), null);
});
