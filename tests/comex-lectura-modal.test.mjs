// ============================================================
// tests/comex-lectura-modal.test.mjs
// Comercio Exterior · R-3: Lectura de cada operacion en el modal de las
// tarjetas del Resumen, con contexto de TODAS las comparables del alcance.
//
// Regla §16.4: escrita antes del codigo y mostrada fallando.
// CASOS REALES (prod, 15-dic-2026, fixture comex-resumen-2026-12-15):
//   oct · Cramer 47035736007449 −34.7 % (revisar) y 47035736007805 −4.4 % (dentro),
//         mismo teorico 11.7222 (3/26) → la 7449 es probable gasto sin capturar.
//         Caen en MODALES DISTINTOS: el contexto no puede ser solo el del modal.
//   oct · IDF 24035736030380 −61.0 % (13/26, teo 0.7124); su "dentro" de oct
//         24035736028314 tiene OTRO teorico (14/26, 0.3721) → lectura general.
//   nov · IDF 24035736031403 −34.3 % y 24035736033255 −5.7 %, mismo 14/26 → sin capturar.
// Uso: node --test tests/comex-lectura-modal.test.mjs
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { OCT_COMPARABLES, NOV_COMPARABLES } from './fixtures/comex-resumen-2026-12-15.mjs';
const require = createRequire(import.meta.url);
const C = require('../modules/comex/comex-control.js');

const SIN_CAPTURAR = 'Otra operación con el mismo teórico sí cuadra: probable gasto sin capturar en SAI';
const GENERAL_ABAJO = 'Muy abajo: gastos sin capturar en SAI o teórico sobreestimado';
const lec = (rows, ped) => C.lecturasRecon(rows)[rows.findIndex((r) => r.pedimento === ped)];

test('oct · Cramer 7449 (revisar) con su hermana 7805 (dentro) → probable gasto sin capturar', () => {
  assert.equal(lec(OCT_COMPARABLES, '47035736007449'), SIN_CAPTURAR);
  assert.equal(lec(OCT_COMPARABLES, '47035736007805'), 'Diferencia normal; dentro de la tolerancia');
});

test('oct · IDF 0380 −61 %: su "dentro" tiene otro teorico → lectura general', () => {
  assert.equal(lec(OCT_COMPARABLES, '24035736030380'), GENERAL_ABAJO);
});

test('nov · IDF 31403 −34.3 % con 33255 −5.7 % (mismo 14/26) → probable gasto sin capturar', () => {
  assert.equal(lec(NOV_COMPARABLES, '24035736031403'), SIN_CAPTURAR);
});

test('nov · Pardes +11.3 % → fuera, arriba', () => {
  assert.equal(lec(NOV_COMPARABLES, '43031496001830'), 'Real arriba del teórico; revisar la diferencia');
});

test('una lectura por fila, en el mismo orden', () => {
  assert.equal(C.lecturasRecon(OCT_COMPARABLES).length, OCT_COMPARABLES.length);
});
