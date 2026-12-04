// ============================================================
// tests/rc-asignacion-filtro-agente.test.mjs
// Radar · Asignación de clientes (/modules/rc/asignacion.html):
// filtrar por agente para seccionar su cartera y reasignarla.
//
// Regla §16.4: escrita antes del código y mostrada FALLANDO
// (contra la versión de main: ASIGNACION_JS=<archivo viejo> node ...).
//
// §16.5 — CASO REAL: consulta de Sergio en prod, 04-dic-2026 (DBeaver):
//   ADGM   · 13 Isela Rodriguez Perez   activo      39 clientes
//   ADGM   ·  4 ANA KAREN RAMIREZ       activo      36 clientes
//   ADGM   ·  1 AGENTE SUPERVISOR       suspendido   1 cliente
//   (Copack · 1 AGENTE SUPERVISOR baja con 11 clientes: mismo caso)
// Hoy la pantalla carga solo agentes activos: el cliente del agente 1 se
// ve como "— Sin agente —" y sin borde rojo (en BD sí tiene agente), y no
// hay forma de filtrar esa cartera para pasarla a otro vendedor.
// El nombre del cliente es construido; los agentes son los reales.
// ============================================================
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const verde = [];
const rojo = [];
const check = async (n, f) => {
  try { await f(); verde.push(n); }
  catch (e) { rojo.push([n, String(e.message).split('\n')[0]]); }
};

const ARCHIVO = process.env.ASIGNACION_JS || new URL('../modules/rc/asignacion.js', import.meta.url).pathname;
const AG13 = 'aaaaaaaa-0000-0000-0000-000000000013';
const AG04 = 'aaaaaaaa-0000-0000-0000-000000000004';
const AG01 = 'aaaaaaaa-0000-0000-0000-000000000001';
const AGENTES = [
  { agente_id: AG13, cve_agente: '13', nombre: 'Isela Rodriguez Perez', status: 'activo', activo: true },
  { agente_id: AG04, cve_agente: '4', nombre: 'ANA KAREN RAMIREZ GERENTE DE CTA', status: 'activo', activo: true },
  { agente_id: AG01, cve_agente: '1', nombre: 'AGENTE SUPERVISOR', status: 'suspendido', activo: false },
];
const CLIENTES = [
  { cliente_id: 'c-1', cve_cte: '25', nombre: 'CLIENTE DE ISELA', agente_venta_1_id: AG13, venta_imp: 1000, venta_qty: 10 },
  { cliente_id: 'c-2', cve_cte: '31', nombre: 'CLIENTE DEL SUPERVISOR', agente_venta_1_id: AG01, venta_imp: 500, venta_qty: 5 },
  { cliente_id: 'c-3', cve_cte: '349', nombre: 'CLIENTE SIN AGENTE', agente_venta_1_id: null, venta_imp: 0, venta_qty: 0 },
];
const espera = (ms = 80) => new Promise((r) => setTimeout(r, ms));

async function arranca() {
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>', {
    url: 'https://kogu.test/modules/rc/asignacion.html', runScripts: 'outside-only',
  });
  const { window } = dom;
  const pedidosClientes = [];
  const pedidosAgentes = [];
  window.KoguShell = {
    initShell: async () => {
      const d = window.document.createElement('div');
      d.id = 'pageContent';
      window.document.getElementById('app').appendChild(d);
      return { permisos: ['screen.ventas.agentes', 'rc.agentes.manage'] };
    },
    subscribeEmpresaActivaChange: () => {},
  };
  window.KoguApi = {
    apiFetch: async (url) => {
      const u = new URL(url, 'https://x');
      if (/\/rc\/agentes/.test(u.pathname)) {
        pedidosAgentes.push(url);
        // igual que el backend: ?activo=true deja solo los activos
        const rows = u.searchParams.get('activo') === 'true' ? AGENTES.filter((a) => a.activo) : AGENTES;
        return { ok: true, data: { rows } };
      }
      if (/\/asignacion\/clientes/.test(u.pathname)) {
        pedidosClientes.push(u.searchParams);
        const ag = u.searchParams.get('agente_id');
        const sin = u.searchParams.get('sin_agente') === 'true';
        const rows = CLIENTES.filter((c) => (ag ? c.agente_venta_1_id === ag : sin ? !c.agente_venta_1_id : true));
        return { ok: true, data: {
          rows,
          resumen: { total: 3, con_agente: 2, sin_agente: 1 },
          resumen_agente: ag === AG13 ? { clientes: 39, venta_imp: 1000, venta_qty: 10 }
            : ag === AG01 ? { clientes: 1, venta_imp: 500, venta_qty: 5 } : null,
        } };
      }
      return { ok: true, data: {} };
    },
    unwrapRows: (r) => r?.data?.rows ?? [],
    toast: () => {},
  };
  window.KoguUi = {
    escapeHtml: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    money: (v) => '$' + Number(v || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 }),
    withLoading: async (el, fn) => fn(),
  };
  window.eval(fs.readFileSync(ARCHIVO, 'utf8'));
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await espera(300);
  const $ = (id) => window.document.getElementById(id);
  const ultima = () => pedidosClientes[pedidosClientes.length - 1];
  const filtro = () => $('agenteFil');
  const elige = async (valor) => {
    filtro().value = valor;
    filtro().dispatchEvent(new window.Event('change'));
    await espera();
  };
  const selectDe = (clienteId) => window.document.querySelector(`.rowAgente[data-id="${clienteId}"]`);
  return { window, $, pedidosClientes, pedidosAgentes, ultima, filtro, elige, selectDe };
}

console.log('\n── Filtro por agente ─────────────────────────────────────────');

await check('control: la pantalla pide clientes al arrancar', async () => {
  const { pedidosClientes } = await arranca();
  assert.ok(pedidosClientes.length >= 1);
});

await check('hay un select de agente con Todos, Sin agente, activos e inactivos', async () => {
  const { filtro } = await arranca();
  assert.ok(filtro(), 'no existe #agenteFil');
  const vals = [...filtro().options].map((o) => o.value);
  assert.equal(vals[0], '', 'la primera opción debe ser "Todos"');
  for (const id of [AG13, AG04, AG01]) assert.ok(vals.includes(id), `falta el agente ${id}`);
  assert.ok(vals.length >= 5, `opciones: ${vals.join(', ')}`);
});

await check('el agente suspendido aparece marcado como tal en el filtro', async () => {
  const { filtro } = await arranca();
  const op = [...filtro().options].find((o) => o.value === AG01);
  assert.ok(op, 'el agente 1 (suspendido) no está en el filtro');
  assert.match(op.textContent, /suspendido/i);
});

await check('elegir a Isela (13) pide agente_id y no sin_agente', async () => {
  const { elige, ultima } = await arranca();
  await elige(AG13);
  assert.equal(ultima().get('agente_id'), AG13);
  assert.equal(ultima().get('sin_agente'), null);
});

await check('elegir "Sin agente" pide sin_agente=true y no agente_id', async () => {
  const { filtro, elige, ultima } = await arranca();
  const sinOpt = [...filtro().options].find((o) => /sin agente/i.test(o.textContent));
  assert.ok(sinOpt, 'no hay opción "Sin agente"');
  await elige(sinOpt.value);
  assert.equal(ultima().get('sin_agente'), 'true');
  assert.equal(ultima().get('agente_id'), null);
});

await check('con un agente elegido aparece la tarjeta "Clientes de Isela…" con 39', async () => {
  const { $, elige } = await arranca();
  await elige(AG13);
  const txt = $('resumen').textContent.replace(/\s+/g, ' ');
  assert.match(txt, /Clientes de Isela Rodriguez Perez/i, txt);
  assert.match(txt, /39/);
  assert.match(txt, /Clientes 3/, 'las tarjetas globales deben seguir');
});

await check('sin agente elegido no hay tarjeta "Clientes de…"', async () => {
  const { $ } = await arranca();
  assert.doesNotMatch($('resumen').textContent, /Clientes de /);
});

console.log('\n── Agente inactivo: el select ya no miente ──────────────────');

await check('el cliente del agente suspendido muestra a ese agente, no "Sin agente"', async () => {
  const { selectDe } = await arranca();
  const s = selectDe('c-2');
  const op = s.options[s.selectedIndex];
  assert.equal(op.value, AG01, `muestra: "${op.textContent}"`);
  assert.match(op.textContent, /AGENTE SUPERVISOR/);
  assert.ok(op.disabled, 'el agente inactivo no debe poder elegirse para asignar');
});

await check('ese renglón se marca para reasignar (borde distinto al de sin agente)', async () => {
  const { selectDe } = await arranca();
  const sup = selectDe('c-2').style.borderColor;
  const sin = selectDe('c-3').style.borderColor;
  assert.ok(sup, 'el renglón del agente suspendido no tiene borde de aviso');
  assert.notEqual(sup, sin, 'debe distinguirse de "sin agente"');
});

await check('asignación masiva solo ofrece agentes activos', async () => {
  const { $ } = await arranca();
  const vals = [...$('bulkAgente').options].map((o) => o.value);
  assert.ok(vals.includes(AG13) && vals.includes(AG04));
  assert.ok(!vals.includes(AG01), 'no se debe poder asignar al agente suspendido');
});

console.log(`\n${verde.length} pasan · ${rojo.length} fallan`);
for (const v of verde) console.log(`  ✓ ${v}`);
for (const [n, m] of rojo) console.log(`  ✗ ${n}\n      ${m}`);
process.exit(rojo.length ? 1 : 0);
