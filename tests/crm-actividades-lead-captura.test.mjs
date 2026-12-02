// ============================================================
// tests/crm-actividades-lead-captura.test.mjs
// CRM · L1 front · captura de un Lead de ventas desde "+ Nueva actividad".
//
// Regla §16.4: escrita antes del código y mostrada FALLANDO.
//
// §16.5 — CASO REAL: archivo LEADS_DAURIN_PAREDES.xlsx (Sergio, 27-nov-2026),
// hoja PÁGINA WEB: LA SONORENSE, Ecatepec, contacto Jaime Luis Ayala Fragoso,
// 3314242815, jaimeayala96@gmail.com, producto SABORES/SAZONADORES, "PVH para
// notas carne de res...". Sin fecha en el archivo (como los 9 de la web).
// Hoja SUMMIT 2026: el canal es un evento y la fecha es la del evento.
// Los canales son los 3 de ADGM que ya están en kogu_qa (migración L1).
//
// Contrato con el backend (crm-leads, rama feature/crm-leads-v1):
//   GET  /protected/crm/leads/canales
//   GET  /protected/crm/leads/clientes?q=   ← NUEVO: clientes y prospectos con cliente_id
//   GET  /protected/crm/leads/lineas         ← NUEVO: catálogo `linea` de I+D
//   POST /protected/crm/leads
//
// Reloj fijo: 30-nov-2026 23:30 en México (= 1-dic 05:30 UTC). "Hoy" debe
// salir 2026-11-30; si la pantalla usa toISOString saldría 2026-12-01 (R1).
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

const ARCHIVO = new URL('../modules/crm/actividades.js', import.meta.url).pathname;
const AHORA = Date.parse('2026-12-01T05:30:00Z');

const CANALES = [
  { canal_id: 'can-cosmos', clave: 'cosmos', nombre: 'Cosmos Online', tipo: 'entrante', es_evento: false, fecha_evento: null },
  { canal_id: 'can-web', clave: 'pagina_web', nombre: 'Página web', tipo: 'entrante', es_evento: false, fecha_evento: null },
  { canal_id: 'can-summit', clave: 'summit_2026', nombre: 'Summit 2026', tipo: 'saliente', es_evento: true, fecha_evento: '2026-09-30' },
];
const LINEAS = [
  { clave: 'sabores', nombre: 'Sabores' },
  { clave: 'levaduras', nombre: 'Levaduras' },
];
// Prospecto que ya existe (Cosmos: Estanques Praderas y Flores).
const CLIENTES = [
  { cliente_id: 'cli-praderas', nombre: 'Estanques Praderas Y Flores', cve_cte: null,
    estatus_comercial: 'prospecto', agente_nombre: 'Daurin Paredes', lead_vivo_id: null },
  // Mismo prospecto pero ya con lead abierto (el backend manda lead_vivo_id).
  { cliente_id: 'cli-praderas-vivo', nombre: 'Estanques Praderas Y Flores (con lead)', cve_cte: null,
    estatus_comercial: 'prospecto', agente_nombre: 'Daurin Paredes', lead_vivo_id: 'act-praderas' },
];

async function arranca({ permisos = ['crm.actividades.read', 'crm.actividades.create'], falloPost = null } = {}) {
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>', {
    url: 'https://kogu.test/modules/crm/actividades.html',
    runScripts: 'outside-only',
  });
  const { window } = dom;
  // Reloj fijo dentro de la página.
  const RealDate = window.Date;
  class FakeDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(AHORA); }
    static now() { return AHORA; }
  }
  window.Date = FakeDate;

  const posts = [];
  const gets = [];
  const avisos = [];
  window.KoguShell = {
    initShell: async () => {
      const d = window.document.createElement('div');
      d.id = 'pageContent';
      window.document.getElementById('app').appendChild(d);
      return { permisos };
    },
    hasPerm: (_b, p) => permisos.includes(p),
    subscribeEmpresaActivaChange: () => {},
  };
  window.KoguApi = {
    apiFetch: async (url, opts) => {
      if (opts && opts.method === 'POST') {
        posts.push({ url, body: JSON.parse(opts.body || '{}') });
        if (falloPost) { const e = new Error(falloPost.message); e.status = falloPost.status; e.code = falloPost.code; e.details = falloPost.details || null; throw e; }
        return { ok: true, data: { actividad_id: 'act-nuevo', origen: 'lead', lead: { etapa: 'recibido' } } };
      }
      gets.push(url);
      if (/\/leads\/canales/.test(url)) return { ok: true, data: CANALES };
      if (/\/leads\/lineas/.test(url)) return { ok: true, data: LINEAS };
      if (/\/leads\/clientes/.test(url)) return { ok: true, data: CLIENTES };
      if (/\/actividades\/resumen/.test(url)) return { ok: true, data: {} };
      if (/\/etiquetas$/.test(url)) return { ok: true, data: [] };
      return { ok: true, data: { rows: [] } };
    },
    authFetchRaw: async () => ({ ok: true, blob: async () => ({}), headers: { get: () => '' } }),
    toast: (m, t) => avisos.push(`${t}: ${m}`),
  };
  window.KoguUi = {
    escapeHtml: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    money: (v) => '$' + Number(v || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 }),
    fmtDate: (v) => (v ? new RealDate(v).toLocaleString('es-MX') : '-'),
    fmtDateOnly: (v) => {
      const m = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? `${m[3]}/${m[2]}/${m[1]}` : '-';
    },
    withLoading: async (el, fn) => fn(),
  };
  window.eval(fs.readFileSync(ARCHIVO, 'utf8'));
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await new Promise((r) => setTimeout(r, 300));
  const $ = (id) => window.document.getElementById(id);
  const espera = (ms = 350) => new Promise((r) => setTimeout(r, ms));
  const escribe = (id, v) => { const el = $(id); el.value = v; el.dispatchEvent(new window.Event('input', { bubbles: true })); el.dispatchEvent(new window.Event('change', { bubbles: true })); };
  const abreLead = async () => {
    $('crmNuevaActBtn').click();
    await espera(50);
    $('crmNuevaTipoLead').click();
    await espera(100);
  };
  return { window, $, posts, gets, avisos, espera, escribe, abreLead };
}

console.log('\n── Directa sigue igual ─────────────────────────────────────────');

await check('control: "+ Nueva actividad" abre el modal', async () => {
  const { $ } = await arranca();
  $('crmNuevaActBtn').click();
  assert.ok($('crmNuevaModal'), 'no abrió el modal');
});

await check('el modal ofrece elegir Directa o Lead de ventas', async () => {
  const { $ } = await arranca();
  $('crmNuevaActBtn').click();
  assert.ok($('crmNuevaTipoDirecta'), 'no hay opción Directa');
  assert.ok($('crmNuevaTipoLead'), 'no hay opción Lead de ventas');
  assert.match($('crmNuevaTipoLead').textContent, /Lead/i);
});

await check('Directa (por omisión) sigue creando por /actividades con origen manual', async () => {
  const { $, posts, escribe } = await arranca();
  $('crmNuevaActBtn').click();
  escribe('crmNuevaTitulo', 'Seguimiento LA SONORENSE');
  escribe('crmNuevaNota', 'Llamar el lunes');
  $('crmNuevaGuardar').click();
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(posts.length, 1, 'no hubo POST');
  assert.match(posts[0].url, /\/protected\/crm\/actividades$/);
  assert.equal(posts[0].body.origen, 'manual');
});

// §16.5 — captura de Sergio en dev.kogu.ink, 30-nov 15:30: con "Lead de
// ventas" elegido el encabezado seguía diciendo "Crear actividad · Solo
// título, nota y vigencia son obligatorios".
await check('el encabezado cambia a "Crear lead" y vuelve al regresar a Directa', async () => {
  const { $, abreLead } = await arranca();
  await abreLead();
  const m = $('crmNuevaModal');
  const h2 = m.querySelector('h2').textContent;
  assert.match(h2, /Crear lead/, `dice "${h2}"`);
  assert.ok(!/título, nota y vigencia/.test(m.textContent), 'sigue la explicación de la actividad directa');
  assert.match(m.textContent, /Canal y prospecto son obligatorios/);
  $('crmNuevaTipoDirecta').click();
  assert.match(m.querySelector('h2').textContent, /Crear actividad/);
  assert.match(m.textContent, /título, nota y vigencia son obligatorios/);
});

console.log('\n── Formulario del lead ─────────────────────────────────────────');

await check('Lead: el canal sale del catálogo (Cosmos, Página web, Summit 2026)', async () => {
  const { $, abreLead } = await arranca();
  await abreLead();
  const s = $('crmLeadCanal');
  assert.ok(s, 'no hay selector de canal');
  const txt = [...s.options].map((o) => o.textContent).join(' | ');
  for (const n of ['Cosmos Online', 'Página web', 'Summit 2026']) assert.match(txt, new RegExp(n), `falta ${n}`);
});

await check('Lead: la línea sale del catálogo de I+D', async () => {
  const { $, abreLead, gets } = await arranca();
  await abreLead();
  assert.ok(gets.some((u) => /\/protected\/crm\/leads\/lineas/.test(u)), 'no pidió las líneas');
  const s = $('crmLeadLinea');
  assert.ok(s, 'no hay selector de línea');
  assert.ok([...s.options].some((o) => o.value === 'sabores'), 'no trae Sabores');
});

await check('Lead: fecha de recepción por omisión = hoy en México (30-nov, no 1-dic UTC)', async () => {
  const { $, abreLead } = await arranca();
  await abreLead();
  assert.ok($('crmLeadFecha'), 'no hay fecha de recepción');
  assert.equal($('crmLeadFecha').value, '2026-11-30');
});

await check('Lead: canal evento (Summit 2026) pone la fecha del evento', async () => {
  const { $, abreLead, escribe } = await arranca();
  await abreLead();
  escribe('crmLeadCanal', 'can-summit');
  assert.equal($('crmLeadFecha').value, '2026-09-30');
});

console.log('\n── Guardar ─────────────────────────────────────────────────────');

await check('LA SONORENSE (Página web, prospecto nuevo): POST /leads con prospecto, contacto y línea', async () => {
  const { $, abreLead, escribe, posts, espera } = await arranca();
  await abreLead();
  escribe('crmLeadCanal', 'can-web');
  $('crmLeadNuevoProsp').click();
  escribe('crmLeadProspNombre', 'LA SONORENSE');
  escribe('crmLeadContNombre', 'Jaime Luis Ayala Fragoso');
  escribe('crmLeadContTel', '3314242815');
  escribe('crmLeadContEmail', 'jaimeayala96@gmail.com');
  escribe('crmLeadLinea', 'sabores');
  escribe('crmLeadProducto', 'PVH para notas carne de res. Sabor res. Ajo y cebolla');
  $('crmNuevaGuardar').click();
  await espera(100);
  assert.equal(posts.length, 1, 'no hubo POST');
  const p = posts[0];
  assert.match(p.url, /\/protected\/crm\/leads$/);
  assert.equal(p.body.canal_id, 'can-web');
  assert.equal(p.body.fecha_recepcion, '2026-11-30');
  assert.equal(p.body.prospecto?.nombre, 'LA SONORENSE');
  assert.ok(!p.body.cliente_id, 'no debe mandar cliente_id en alta');
  assert.equal(p.body.contacto?.nombre, 'Jaime Luis Ayala Fragoso');
  assert.equal(p.body.contacto?.email, 'jaimeayala96@gmail.com');
  assert.equal(p.body.contacto?.telefono, '3314242815');
  assert.equal(p.body.linea_clave, 'sabores');
  assert.match(p.body.producto_interes, /PVH/);
  assert.ok(!p.body.origen || p.body.origen === 'lead');
});

await check('Prospecto existente: busca en /leads/clientes y manda cliente_id', async () => {
  const { window, $, abreLead, escribe, posts, gets, espera } = await arranca();
  await abreLead();
  escribe('crmLeadCanal', 'can-cosmos');
  escribe('crmLeadCli', 'praderas');
  await espera(400);
  assert.ok(gets.some((u) => /\/protected\/crm\/leads\/clientes\?q=praderas/.test(u)), 'no buscó en /leads/clientes');
  const it = $('crmLeadCliBox')?.querySelector('[data-cid="cli-praderas"]');
  assert.ok(it, 'no aparece el prospecto en la lista');
  it.dispatchEvent(new window.Event('mousedown'));
  $('crmNuevaGuardar').click();
  await espera(100);
  assert.equal(posts.length, 1, 'no hubo POST');
  assert.equal(posts[0].body.cliente_id, 'cli-praderas');
  assert.ok(!posts[0].body.prospecto, 'no debe mandar prospecto si eligió uno existente');
});

await check('Prospecto con lead abierto: la lista lo marca y al elegirlo avisa y no deja guardar', async () => {
  const { window, $, abreLead, escribe, posts, avisos, espera } = await arranca();
  await abreLead();
  escribe('crmLeadCanal', 'can-cosmos');
  escribe('crmLeadCli', 'praderas');
  await espera(400);
  const it = $('crmLeadCliBox')?.querySelector('[data-cid="cli-praderas-vivo"]');
  assert.ok(it, 'no aparece en la lista');
  assert.match(it.textContent, /lead abierto/i, 'la lista no marca que ya tiene lead abierto');
  it.dispatchEvent(new window.Event('mousedown'));
  assert.match($('crmLeadCliSel').textContent, /lead abierto/i, 'no avisa junto al nombre');
  $('crmNuevaGuardar').click();
  await espera(100);
  assert.equal(posts.length, 0, 'mandó un lead duplicado');
  assert.ok(avisos.some((a) => /^error: .*lead abierto/i.test(a)), `sin aviso: ${avisos.join(' / ')}`);
});

await check('Sin canal: avisa y no manda nada', async () => {
  const { $, abreLead, escribe, posts, avisos, espera } = await arranca();
  await abreLead();
  $('crmLeadNuevoProsp').click();
  escribe('crmLeadProspNombre', 'LA SONORENSE');
  $('crmNuevaGuardar').click();
  await espera(50);
  assert.equal(posts.length, 0, 'mandó el lead sin canal');
  assert.ok(avisos.some((a) => /^error: .*canal/i.test(a)), `aviso esperado sobre canal, hubo: ${avisos.join(' / ')}`);
});

await check('Sin cliente ni prospecto: avisa y no manda nada', async () => {
  const { $, abreLead, escribe, posts, avisos, espera } = await arranca();
  await abreLead();
  escribe('crmLeadCanal', 'can-web');
  $('crmNuevaGuardar').click();
  await espera(50);
  assert.equal(posts.length, 0, 'mandó el lead sin prospecto');
  assert.ok(avisos.some((a) => /^error: .*(prospecto|cliente)/i.test(a)), `aviso esperado, hubo: ${avisos.join(' / ')}`);
});

await check('409 LEAD_DUPLICADO: avisa y el modal sigue abierto con la captura', async () => {
  const { $, abreLead, escribe, posts, avisos, espera } = await arranca({
    falloPost: { status: 409, code: 'LEAD_DUPLICADO', message: 'Este prospecto ya tiene un lead abierto.', details: { actividad_id: 'act-vivo' } },
  });
  await abreLead();
  escribe('crmLeadCanal', 'can-web');
  $('crmLeadNuevoProsp').click();
  escribe('crmLeadProspNombre', 'LA SONORENSE');
  $('crmNuevaGuardar').click();
  await espera(100);
  assert.equal(posts.length, 1);
  assert.ok(avisos.some((a) => /ya tiene un lead abierto/.test(a)), `sin aviso: ${avisos.join(' / ')}`);
  assert.ok($('crmNuevaModal'), 'cerró el modal y se perdió la captura');
  assert.equal($('crmLeadProspNombre').value, 'LA SONORENSE');
});

console.log('\n── Lista ───────────────────────────────────────────────────────');

await check('El filtro Origen ofrece "Lead de ventas"', async () => {
  const { $ } = await arranca();
  const o = [...$('filOrigen').options].find((x) => x.value === 'lead');
  assert.ok(o, 'no está la opción lead');
  assert.match(o.textContent, /Lead de ventas/);
});

console.log(`\n${verde.length} verdes, ${rojo.length} rojas`);
for (const n of verde) console.log(`  ✓ ${n}`);
for (const [n, m] of rojo) console.log(`  ✗ ${n}\n      ${m}`);
process.exit(rojo.length ? 1 : 0);
