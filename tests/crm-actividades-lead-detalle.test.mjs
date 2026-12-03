// ============================================================
// tests/crm-actividades-lead-detalle.test.mjs
// CRM · L1 front · detalle de un Lead de ventas: etapas, folio y cierre.
//
// Regla §16.4: escrita antes del código y mostrada FALLANDO.
//
// §16.5 — CASOS REALES: LEADS_DAURIN_PAREDES.xlsx (Sergio, 27-nov-2026)
//   · LA SONORENSE (Página web): primer contacto por correo; "CRM 2551".
//   · Café Society (Página web): "en espera de información para subir al CRM".
//   · Estanques Praderas Y Flores (Cosmos): folio 2514, "Venta 300 kg de levadura".
//   · Ringo Pet Labs (Página web): pedía fragancia para perros → sin venta,
//     no es nuestro mercado, sin folio.
// Flujo (claude/crm-leads-carga-y-flujo.md §2):
//   Recibido → Contactado → Pendiente de CRM → Registrado en CRM → Cierre
//
// Contrato (backend feature/crm-leads-v1):
//   GET  /protected/crm/actividades/:id   (lo de siempre: bitácora, etc.)
//   GET  /protected/crm/leads/:id         → { ..., lead: { etapa, canal_nombre, folio_crm, ... } }
//   POST /protected/crm/leads/:id/etapa   { etapa, medio | nota | folio, fecha }
//   POST /protected/crm/leads/:id/cerrar  { cierre_tipo, motivo, venta_nota }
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

const actividad = (id, nombre, extra = {}) => ({
  actividad_id: id, cliente_ref: null, cliente_id: `cli-${id}`, cliente_nombre: nombre,
  titulo: `Lead · ${nombre}`, descripcion: null, severidad: null, origen: 'lead',
  agente_id: 'ag-daurin', agente_nombre: 'Daurin Paredes', created_by: 'u-daurin',
  created_at: '2026-11-30T18:00:00Z', fecha_limite: '2026-12-15', estado: 'abierta', resultado: null,
  snapshot: {}, comentarios: [], recordatorios: [], etiquetas: [], seguidores: [], ...extra,
});
const lead = (extra = {}) => ({
  canal_id: 'can-web', canal_nombre: 'Página web', canal_tipo: 'entrante',
  fecha_recepcion: '2026-11-30', fecha_estimada: false, linea_clave: 'sabores',
  producto_interes: 'PVH para notas carne de res', mensaje_cliente: null,
  volumen_estimado: null, volumen_periodo: null, contacto_id: null,
  etapa: 'recibido', contacto_medio: null, contactado_at: null,
  pendiente_crm_nota: null, pendiente_crm_at: null,
  folio_crm: null, folio_crm_fecha: null, folio_crm_nota: null,
  cierre_tipo: null, motivo_sin_venta: null, venta_nota: null,
  estatus_comercial: 'prospecto', cve_cte: null,
  contacto_nombre: null, contacto_puesto: null, contacto_email: null, contacto_telefono: null, ...extra,
});

const CASOS = {
  'act-son': [actividad('act-son', 'LA SONORENSE'), lead({ contacto_id: 'ct-jaime', contacto_nombre: 'Jaime Luis Ayala Fragoso',
    contacto_email: 'jaimeayala96@gmail.com', contacto_telefono: '3314242815' })],
  'act-sin-agente': [actividad('act-sin-agente', 'Sergio juarez', { agente_id: null, agente_nombre: null }), lead()],
  'act-son-c': [actividad('act-son-c', 'LA SONORENSE', { estado: 'en_proceso' }), lead({ etapa: 'contactado', contacto_medio: 'correo' })],
  'act-cafe': [actividad('act-cafe', 'Café Society', { estado: 'en_proceso' }), lead({ etapa: 'contactado', contacto_medio: 'correo' })],
  'act-est': [actividad('act-est', 'Estanques Praderas Y Flores', { estado: 'en_proceso' }),
    lead({ canal_id: 'can-cosmos', canal_nombre: 'Cosmos Online', linea_clave: 'levaduras', etapa: 'registrado_crm',
      contacto_medio: 'llamada', folio_crm: 2514, folio_crm_fecha: '2026-11-30' })],
  'act-ringo': [actividad('act-ringo', 'Ringo Pet Labs', { estado: 'en_proceso' }), lead({ etapa: 'contactado', contacto_medio: 'correo' })],
  'act-est-cerrado': [actividad('act-est-cerrado', 'Estanques Praderas Y Flores', { estado: 'cerrada', resultado: 'con_venta', fecha_cierre: '2026-11-30T20:00:00Z' }),
    lead({ canal_id: 'can-cosmos', canal_nombre: 'Cosmos Online', etapa: 'registrado_crm', folio_crm: 2514,
      cierre_tipo: 'con_venta_proyecto', venta_nota: 'Venta 300 kg de levadura' })],
};

async function arranca(id, { permisos = ['crm.actividades.read', 'crm.actividades.update', 'crm.actividades.close'], respuestaPost = null, lista = [] } = {}) {
  const [act, ld] = CASOS[id];
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>', {
    url: `https://kogu.test/modules/crm/actividades.html?act=${id}`,
    runScripts: 'outside-only',
  });
  const { window } = dom;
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
        return { ok: true, data: respuestaPost || { actividad_id: id, origen: 'lead', estado: act.estado, lead: ld } };
      }
      gets.push(url);
      if (new RegExp(`/leads/${id}$`).test(url)) {
        return { ok: true, data: { actividad_id: id, cliente_id: act.cliente_id, cliente_nombre: act.cliente_nombre,
          estado: act.estado, resultado: act.resultado, origen: 'lead', fecha_limite: act.fecha_limite, lead: ld } };
      }
      if (new RegExp(`/actividades/${id}$`).test(url)) return { ok: true, data: act };
      if (/\/actividades\/resumen/.test(url)) return { ok: true, data: {} };
      if (/\/etiquetas$/.test(url)) return { ok: true, data: [] };
      if (/\/agentes$/.test(url)) return { ok: true, data: [
        { agente_id: 'ag-daurin', agente_nombre: 'Daurin Paredes' }, { agente_id: 'ag-marcela', agente_nombre: 'Marcela Garza' }] };
      if (/\/actividades(\?|$)/.test(url)) return { ok: true, data: { items: lista } };
      return { ok: true, data: { rows: [] } };
    },
    authFetchRaw: async () => ({ ok: true, blob: async () => ({}), headers: { get: () => '' } }),
    toast: (m, t) => avisos.push(`${t}: ${m}`),
  };
  window.KoguUi = {
    escapeHtml: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    money: (v) => '$' + Number(v || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 }),
    fmtDate: (v) => (v ? new Date(v).toLocaleString('es-MX') : '-'),
    fmtDateOnly: (v) => {
      const m = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
      return m ? `${m[3]}/${m[2]}/${m[1]}` : '-';
    },
    withLoading: async (el, fn) => fn(),
  };
  window.eval(fs.readFileSync(ARCHIVO, 'utf8'));
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await new Promise((r) => setTimeout(r, 400));
  const $ = (x) => window.document.getElementById(x);
  const espera = (ms = 100) => new Promise((r) => setTimeout(r, ms));
  const pon = (x, v) => { const el = $(x); assert.ok(el, `no existe #${x}`); el.value = v; el.dispatchEvent(new window.Event('input', { bubbles: true })); el.dispatchEvent(new window.Event('change', { bubbles: true })); };
  const clic = (x) => { const el = $(x); assert.ok(el, `no existe #${x}`); el.click(); };
  return { window, $, posts, gets, avisos, espera, pon, clic };
}

console.log('\n── Vista del lead ──────────────────────────────────────────────');

await check('control: abre el detalle de LA SONORENSE', async () => {
  const { $ } = await arranca('act-son');
  assert.ok($('crmActModal'), 'no abrió el detalle');
  assert.match($('crmActModal').textContent, /LA SONORENSE/);
});

await check('un lead pide sus datos a /leads/:id', async () => {
  const { gets } = await arranca('act-son');
  assert.ok(gets.some((u) => /\/protected\/crm\/leads\/act-son$/.test(u)), 'no pidió /leads/act-son');
});

await check('el avance son las etapas del lead, con la actual marcada', async () => {
  const { $ } = await arranca('act-est');
  const st = $('crmLeadStepper');
  assert.ok(st, 'no hay avance de etapas del lead');
  for (const e of ['Recibido', 'Contactado', 'Pendiente de CRM', 'Registrado en CRM', 'Cierre']) assert.match(st.textContent, new RegExp(e), `falta ${e}`);
  const actual = st.querySelector('.current');
  assert.ok(actual && /Registrado en CRM/.test(actual.textContent), 'la etapa actual no es Registrado en CRM');
});

await check('muestra canal, recepción, línea, producto y folio', async () => {
  const { $ } = await arranca('act-est');
  const info = $('crmLeadInfo');
  assert.ok(info, 'no hay datos del lead');
  for (const t of ['Cosmos Online', '30/11/2026', 'levaduras', 'PVH para notas', '2514']) assert.ok(info.textContent.includes(t), `falta ${t}`);
});

await check('un lead no ofrece el cierre genérico de actividad', async () => {
  const { $ } = await arranca('act-son');
  assert.ok(!$('crmResultado'), 'aparece "Resultado al cerrar" genérico');
  assert.ok(!$('crmCerrar'), 'aparece "Cerrar actividad" genérico');
});

// §16.5 — capturas de Sergio en dev.kogu.ink, 2-dic-2026 10:05: el lead
// "Sergio juarez" (prospecto, Página web, Sabores, "Prueba 1") salía como
// "General" en la lista, en el chip y en Cliente; mostraba "En riesgo —",
// "Nota / plan de acción —" y "Resultado —"; y no se veía el contacto.
console.log('\n── Ajustes de la prueba en dev (2-dic) ─────────────────────────');

await check('el prospecto no sale como "General" en el detalle', async () => {
  const { $ } = await arranca('act-son');
  const m = $('crmActModal');
  assert.ok(!/\bGeneral\b/.test(m.textContent), 'dice "General"');
  assert.match(m.textContent, /Prospecto/);
});

await check('las métricas del lead: Recepción y Días sin contacto, no "En riesgo"', async () => {
  const { $ } = await arranca('act-son');
  const t = $('crmActModal').querySelector('.crm-metrics').textContent;
  assert.ok(!/En riesgo/.test(t), 'sigue "En riesgo"');
  assert.match(t, /Recepción/);
  assert.match(t, /Días sin contacto/);
});

await check('ya contactado: no cuenta días sin contacto', async () => {
  const { $ } = await arranca('act-son-c');
  const t = $('crmActModal').querySelector('.crm-metrics').textContent;
  assert.ok(!/Días sin contacto/.test(t), 'cuenta días sin contacto de un lead ya contactado');
  assert.match(t, /Primer contacto/);
});

await check('sin "Nota / plan de acción" ni "Resultado" genéricos', async () => {
  const { $ } = await arranca('act-son');
  const t = $('crmActModal').textContent;
  assert.ok(!/Nota \/ plan de acción/.test(t), 'sigue "Nota / plan de acción"');
  assert.ok(!/Resultado/.test(t), 'sigue "Resultado"');
});

await check('LA SONORENSE: se ve el contacto (nombre, teléfono y correo)', async () => {
  const { $ } = await arranca('act-son');
  const t = $('crmLeadInfo').textContent;
  for (const x of ['Jaime Luis Ayala Fragoso', '3314242815', 'jaimeayala96@gmail.com']) assert.ok(t.includes(x), `falta ${x}`);
});

await check('en la lista el lead no dice "general" ni "En riesgo"', async () => {
  const fila = { actividad_id: 'act-son', origen: 'lead', cliente_ref: null, cliente_nombre: 'Sergio juarez',
    titulo: 'Lead · Sergio juarez', estado: 'abierta', fecha_limite: '2026-12-15', created_by_nombre: 'Sergio Abraham Juárez Nolasco' };
  const { $ } = await arranca('act-son', { lista: [fila] });
  const t = $('lista').textContent;
  assert.match(t, /Sergio juarez/);
  assert.ok(!/general/i.test(t), 'dice "general"');
  assert.ok(!/En riesgo/.test(t), 'dice "En riesgo"');
  assert.match(t, /Lead de ventas/);
});

// §16.5 — dev.kogu.ink, 2-dic-2026 11:01: "¿cómo puedo asignar Agente
// responsable?" El lead "Sergio juarez" se creó sin agente y el detalle no
// ofrecía cambiarlo. Decisión: admin o quien asigna; solo cambia el
// responsable de la actividad.
console.log('\n── Reasignar agente (2-dic) ────────────────────────────────────');
const P_ADMIN = ['crm.actividades.read', 'crm.actividades.update', 'crm.actividades.close', 'crm.actividades.admin'];

await check('admin: reasigna el lead a Marcela Garza', async () => {
  const { $, posts, espera, pon, clic } = await arranca('act-son', { permisos: P_ADMIN });
  await espera(100);
  const sel = $('crmReasignarAgente');
  assert.ok(sel, 'no hay selector para reasignar agente');
  assert.ok([...sel.options].some((o) => o.value === 'ag-marcela'), 'no lista a Marcela Garza');
  pon('crmReasignarAgente', 'ag-marcela');
  clic('crmReasignarBtn');
  await espera();
  assert.equal(posts.length, 1, 'no hubo POST');
  assert.match(posts[0].url, /\/protected\/crm\/actividades\/act-son\/agente$/);
  assert.deepEqual(posts[0].body, { agente_id: 'ag-marcela' });
});

await check('quien asigna (director de ventas) también puede', async () => {
  const { $ } = await arranca('act-son', { permisos: ['crm.actividades.read', 'crm.actividades.update', 'crm.actividades.assign'] });
  assert.ok($('crmReasignarAgente'), 'no aparece para crm.actividades.assign');
});

await check('sin elegir agente: avisa y no manda', async () => {
  const { posts, avisos, espera, clic } = await arranca('act-son', { permisos: P_ADMIN });
  clic('crmReasignarBtn');
  await espera();
  assert.equal(posts.length, 0);
  assert.ok(avisos.some((a) => /^error: .*agente/i.test(a)), avisos.join(' / '));
});

// §16.5 — dev.kogu.ink, 3-dic-2026 09:33: el lead ya era de Daurin, pero
// Acciones mostraba "— elige agente —" y "Reasignar", y se leía como si no
// estuviera asignado. Debe decir quién es el agente actual.
await check('con agente: Acciones dice quién es el actual y el botón es "Cambiar"', async () => {
  const { $ } = await arranca('act-son', { permisos: P_ADMIN });
  const blk = $('crmAgenteBlk');
  assert.ok(blk, 'no hay bloque de agente responsable');
  assert.match(blk.textContent, /Daurin Paredes/, 'no dice quién es el agente actual');
  assert.ok(!/elige agente/i.test(blk.textContent), 'sigue "elige agente" como si no tuviera');
  assert.match($('crmReasignarBtn').textContent, /^\s*Cambiar\s*$/);
});

await check('sin agente: dice "Sin agente" y el botón es "Asignar"', async () => {
  const { $ } = await arranca('act-sin-agente', { permisos: P_ADMIN });
  const blk = $('crmAgenteBlk');
  assert.ok(blk, 'no hay bloque de agente responsable');
  assert.match(blk.textContent, /Sin agente/);
  assert.match($('crmReasignarBtn').textContent, /^\s*Asignar\s*$/);
});

await check('vendedor sin admin ni asignar: no se ofrece', async () => {
  const { $ } = await arranca('act-son');
  assert.ok(!$('crmReasignarAgente'), 'se ofrece reasignar a un vendedor');
});

await check('lead cerrado: no se ofrece', async () => {
  const { $ } = await arranca('act-est-cerrado', { permisos: P_ADMIN });
  assert.ok(!$('crmReasignarAgente'), 'se ofrece reasignar un lead cerrado');
});

console.log('\n── Etapas ──────────────────────────────────────────────────────');

await check('LA SONORENSE: primer contacto por correo', async () => {
  const { posts, espera, pon, clic } = await arranca('act-son');
  pon('crmLeadMedio', 'correo');
  clic('crmLeadContactado');
  await espera();
  assert.equal(posts.length, 1, 'no hubo POST');
  assert.match(posts[0].url, /\/protected\/crm\/leads\/act-son\/etapa$/);
  assert.deepEqual(posts[0].body, { etapa: 'contactado', medio: 'correo' });
});

await check('contactado sin medio: avisa y no manda', async () => {
  const { posts, avisos, espera, clic } = await arranca('act-son');
  clic('crmLeadContactado');
  await espera();
  assert.equal(posts.length, 0);
  assert.ok(avisos.some((a) => /^error: .*medio/i.test(a)), avisos.join(' / '));
});

await check('Café Society: pendiente de CRM con su nota', async () => {
  const { posts, espera, pon, clic } = await arranca('act-cafe');
  pon('crmLeadPendNota', 'En espera de información para subir al CRM');
  clic('crmLeadPendiente');
  await espera();
  assert.equal(posts.length, 1, 'no hubo POST');
  assert.match(posts[0].url, /\/leads\/act-cafe\/etapa$/);
  assert.equal(posts[0].body.etapa, 'pendiente_crm');
  assert.equal(posts[0].body.nota, 'En espera de información para subir al CRM');
});

await check('LA SONORENSE: registrada en CRM con folio 2551', async () => {
  const { posts, espera, pon, clic } = await arranca('act-son-c');
  pon('crmLeadFolio', '2551');
  pon('crmLeadFolioNota', 'Núcleo de sabor y sabor');
  clic('crmLeadRegistrar');
  await espera();
  assert.equal(posts.length, 1, 'no hubo POST');
  assert.match(posts[0].url, /\/leads\/act-son-c\/etapa$/);
  assert.equal(posts[0].body.etapa, 'registrado_crm');
  assert.equal(String(posts[0].body.folio), '2551');
  assert.equal(posts[0].body.nota, 'Núcleo de sabor y sabor');
});

await check('folio con texto ("CRM 2551"): avisa y no manda', async () => {
  const { posts, avisos, espera, pon, clic } = await arranca('act-son-c');
  pon('crmLeadFolio', 'CRM 2551');
  clic('crmLeadRegistrar');
  await espera();
  assert.equal(posts.length, 0);
  assert.ok(avisos.some((a) => /^error: .*folio/i.test(a)), avisos.join(' / '));
});

await check('folio ya usado en otro lead: se guarda y lo avisa', async () => {
  const [act, ld] = CASOS['act-son-c'];
  const { avisos, espera, pon, clic, posts } = await arranca('act-son-c', {
    respuestaPost: { actividad_id: 'act-son-c', estado: act.estado, origen: 'lead', lead: { ...ld, etapa: 'registrado_crm', folio_crm: 2514 },
      aviso: { code: 'FOLIO_EN_OTRO_LEAD', message: 'El folio 2514 ya está en otro lead.', actividad_id: 'act-est' } },
  });
  pon('crmLeadFolio', '2514');
  clic('crmLeadRegistrar');
  await espera();
  assert.equal(posts.length, 1);
  assert.ok(avisos.some((a) => /ya está en otro lead/.test(a)), avisos.join(' / '));
});

console.log('\n── Cierre ──────────────────────────────────────────────────────');

await check('Estanques: cerrado con venta (proyecto 2514)', async () => {
  const { posts, espera, pon, clic } = await arranca('act-est');
  pon('crmLeadCierreTipo', 'con_venta_proyecto');
  pon('crmLeadVentaNota', 'Venta 300 kg de levadura');
  clic('crmLeadCerrar');
  await espera();
  assert.equal(posts.length, 1, 'no hubo POST');
  assert.match(posts[0].url, /\/protected\/crm\/leads\/act-est\/cerrar$/);
  assert.equal(posts[0].body.cierre_tipo, 'con_venta_proyecto');
  assert.equal(posts[0].body.venta_nota, 'Venta 300 kg de levadura');
});

await check('Ringo Pet Labs: sin venta, no es nuestro mercado', async () => {
  const { posts, espera, pon, clic } = await arranca('act-ringo');
  pon('crmLeadCierreTipo', 'sin_venta');
  pon('crmLeadMotivo', 'no_es_mercado');
  clic('crmLeadCerrar');
  await espera();
  assert.equal(posts.length, 1, 'no hubo POST');
  assert.equal(posts[0].body.cierre_tipo, 'sin_venta');
  assert.equal(posts[0].body.motivo, 'no_es_mercado');
});

await check('sin venta sin motivo: avisa y no manda', async () => {
  const { posts, avisos, espera, pon, clic } = await arranca('act-ringo');
  pon('crmLeadCierreTipo', 'sin_venta');
  clic('crmLeadCerrar');
  await espera();
  assert.equal(posts.length, 0);
  assert.ok(avisos.some((a) => /^error: .*motivo/i.test(a)), avisos.join(' / '));
});

await check('con venta por proyecto sin folio: avisa (usa venta spot) y no manda', async () => {
  const { posts, avisos, espera, pon, clic } = await arranca('act-ringo');
  pon('crmLeadCierreTipo', 'con_venta_proyecto');
  clic('crmLeadCerrar');
  await espera();
  assert.equal(posts.length, 0);
  assert.ok(avisos.some((a) => /^error: .*(folio|spot)/i.test(a)), avisos.join(' / '));
});

await check('venta spot sin nota: avisa y no manda', async () => {
  const { posts, avisos, espera, pon, clic } = await arranca('act-ringo');
  pon('crmLeadCierreTipo', 'con_venta_spot');
  clic('crmLeadCerrar');
  await espera();
  assert.equal(posts.length, 0);
  assert.ok(avisos.some((a) => /^error: .*(vendi|nota)/i.test(a)), avisos.join(' / '));
});

await check('sin permiso de cierre: no hay botón de cierre del lead', async () => {
  const { $ } = await arranca('act-est', { permisos: ['crm.actividades.read', 'crm.actividades.update'] });
  assert.ok($('crmLeadMedio') || $('crmLeadFolio'), 'control: debe poder avanzar etapas');
  assert.ok(!$('crmLeadCerrar'), 'ofrece cerrar a quien no puede');
});

await check('lead cerrado con venta: lo dice con su folio y nota', async () => {
  const { $ } = await arranca('act-est-cerrado');
  const t = $('crmActModal').textContent;
  assert.match(t, /Con venta/);
  assert.ok($('crmLeadInfo')?.textContent.includes('Venta 300 kg de levadura'), 'no muestra la nota de venta');
  assert.ok(!$('crmLeadCerrar'), 'un lead cerrado no se vuelve a cerrar');
});

console.log(`\n${verde.length} verdes, ${rojo.length} rojas`);
for (const n of verde) console.log(`  ✓ ${n}`);
for (const [n, m] of rojo) console.log(`  ✗ ${n}\n      ${m}`);
process.exit(rojo.length ? 1 : 0);
