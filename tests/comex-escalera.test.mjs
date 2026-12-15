// ============================================================
// tests/comex-escalera.test.mjs
// Comercio Exterior · escalera de costo del Resumen (R-1): el titular es GASTOS
// (flete int'l + nacionales) vs teorico; el DDP queda informativo.
//
// Regla §16.4: escrita antes del codigo y mostrada fallando.
// CASO REAL: prod ADGM, 15-dic-2026, despues de re-reconciliar oct y nov con el
// motor nuevo. Datos = lo que GET /protected/comex/resumen devuelve hoy
// (backend/.q_comex_resumen_casos.mjs): totales.kg y bloques por alcance.
//   oct: DDP −6.7 % (hoy el titular dice "dentro") pero gastos −38.9 % (revisar).
//   nov: gastos −7.9 % (dentro) pero flete int'l +30.9 % (revisar) — el total
//        esconde un flete fuera; por eso cada escalon lleva su propio estado.
// Uso: node --test tests/comex-escalera.test.mjs
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../modules/comex/comex-control.js');

import { OCT, NOV, ANIO } from './fixtures/comex-resumen-2026-12-15.mjs';

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const p1 = (v) => Math.round(v * 1000) / 10;
const fila = (e, clave) => e.filas.find((f) => f.clave === clave);

test('oct: titular = gastos 0.5018 vs 0.8216 USD/kg → −38.9 % revisar ↓, −20,108 USD', () => {
  const e = C.escalera(OCT.bloques, OCT.kgTotal);
  assert.equal(r4(e.gastos.real), 0.5018);
  assert.equal(r4(e.gastos.teo), 0.8216);
  assert.equal(p1(e.gastos.desv), -38.9);
  assert.equal(e.gastos.estado, 'revisar');
  assert.equal(e.gastos.signo, 'bajo');
  assert.equal(Math.round(e.gastos.difUsd), -20108);
  assert.equal(e.gastos.lectura, 'Muy abajo: gastos sin capturar en SAI o teórico sobreestimado');
});

test('oct: el DDP (−6.7 %) queda informativo, sin estado', () => {
  const d = fila(C.escalera(OCT.bloques, OCT.kgTotal), 'ddp');
  assert.equal(p1(d.desv), -6.7);
  assert.equal(d.estado, null);
});

test('oct: base de la comparacion = 62,866 de 63,933 kg (98.3 %)', () => {
  const e = C.escalera(OCT.bloques, OCT.kgTotal);
  assert.equal(Math.round(e.kgCmp), 62866);
  assert.equal(Math.round(e.kgTotal), 63933);
  assert.equal(p1(e.cobKg), 98.3);
});

test('nov: gastos −7.9 % dentro, pero el flete int\'l +30.9 % revisar y nacionales −19.0 % fuera', () => {
  const e = C.escalera(NOV.bloques, NOV.kgTotal);
  assert.equal(e.gastos.estado, 'dentro');
  assert.equal(p1(e.gastos.desv), -7.9);
  const fl = fila(e, 'flete'), na = fila(e, 'nacionales');
  assert.equal(r4(fl.real), 0.205); assert.equal(r4(fl.teo), 0.1566);
  assert.equal(p1(fl.desv), 30.9); assert.equal(fl.estado, 'revisar');
  assert.equal(p1(na.desv), -19.0); assert.equal(na.estado, 'fuera');
});

test('mercancia sobre su propia base (kg_mp), informativa: nov 3.2334 vs 3.4011 (−4.9 %)', () => {
  const m = fila(C.escalera(NOV.bloques, NOV.kgTotal), 'mp');
  assert.equal(r4(m.real), 3.2334); assert.equal(r4(m.teo), 3.4011);
  assert.equal(p1(m.desv), -4.9); assert.equal(m.estado, null);
});

test('escalones en orden: mercancia → flete → nacionales → gastos → DDP', () => {
  assert.deepEqual(C.escalera(ANIO.bloques, ANIO.kgTotal).filas.map((f) => f.clave), ['mp', 'flete', 'nacionales', 'gastos', 'ddp']);
});

test('año 2026: gastos −20.0 % fuera; DDP −5.9 % informativo', () => {
  const e = C.escalera(ANIO.bloques, ANIO.kgTotal);
  assert.equal(p1(e.gastos.desv), -20.0); assert.equal(e.gastos.estado, 'fuera');
  assert.equal(p1(fila(e, 'ddp').desv), -5.9);
});

test('sin operaciones comparables → sin titular (null)', () => {
  assert.equal(C.escalera({ ops: 0, kg: 0 }, 1000), null);
});

// ── (a) 15-dic: el total puede esconder un escalon en revisar ─────────────
// Captura de dev (Resumen nov-2026): titular "−7.9 % dentro · Diferencia normal"
// mientras el flete internacional va +30.9 % (revisar). La Lectura del titular
// debe avisarlo cuando el total NO esta en revisar.
test('nov: la Lectura del titular avisa el flete en revisar que el total esconde', () => {
  const e = C.escalera(NOV.bloques, NOV.kgTotal);
  assert.equal(e.lectura, 'Diferencia normal; dentro de la tolerancia. Ojo: el flete internacional va ↑ +30.9% (revisar)');
});

test('oct: el total ya esta en revisar → la Lectura no agrega aviso', () => {
  const e = C.escalera(OCT.bloques, OCT.kgTotal);
  assert.equal(e.lectura, e.gastos.lectura);
});

test('año 2026: ningun escalon en revisar → Lectura general', () => {
  const e = C.escalera(ANIO.bloques, ANIO.kgTotal);
  assert.equal(e.lectura, 'Real abajo del teórico; revisar la diferencia');
});
