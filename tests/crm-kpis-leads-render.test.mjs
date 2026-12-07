// ============================================================
// tests/crm-kpis-leads-render.test.mjs
// CRM · L3 · KPIs de leads en la misma pantalla de KPIs (Origen = Lead).
//
// Regla §16.4: escrita antes del código y mostrada FALLANDO.
//
// §16.5 — CASO REAL: captura de Sergio en dev.kogu.ink/modules/crm/kpis.html,
// 7-dic-2026 12:27, con Origen = lead: el chip decía "lead", el resultado
// "con_venta" crudo, y la pantalla mostraba Desenlace, Mes analizado,
// Motivo, Severidad, En riesgo y Volumen atendido, que no existen en un lead.
//
// Decisiones (7-dic): misma pantalla; fecha de recepción; sin meta de días;
// conversión = con venta ÷ cerrados, spot aparte.
//
// El payload de /leads/kpis es el que espera qa/crm-leads-kpis.test.mjs
// (backend) con los leads reales: archivo de Daurin proyectado + el lead de
// dev "Sergio juarez".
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
const ARCHIVO = new URL('../modules/crm/kpis.js', import.meta.url).pathname;

const LEADS = {
  periodo: { desde: '2026-09-08', hasta: '2026-12-07' },
  recibidos: { total: 13, estimadas: 2, por_canal: [
    { canal_id: 'can-cosmos', canal_nombre: 'Cosmos Online', total: 9 },
    { canal_id: 'can-web', canal_nombre: 'Página web', total: 2 },
    { canal_id: 'can-summit', canal_nombre: 'Summit 2026', total: 2 }] },
  contactados: { total: 11, pct: 85 },
  pendiente_crm: { total: 2 },
  registrados: { total: 6, pct_de_contactados: 55 },
  con_venta: { total: 1, proyecto: 1, spot: 0 },
  sin_venta: { total: 4, por_motivo: [
    { motivo: 'no_le_interesa', total: 2 }, { motivo: 'tiempo_respuesta', total: 1 }, { motivo: 'no_es_mercado', total: 1 }] },
  conversion: { pct: 20, cerrados: 5 },
  abiertos: 8, cancelados: 0,
  dias_primer_contacto: { mediana: 3, n: 1 },
  embudo: [{ etapa: 'recibido', total: 13 }, { etapa: 'contactado', total: 11 }, { etapa: 'pendiente_crm', total: 2 },
    { etapa: 'registrado_crm', total: 6 }, { etapa: 'con_venta', total: 1 }],
  por_mes: [{ mes: '2026-09', total: 1 }, { mes: '2026-10', total: 5 }, { mes: '2026-11', total: 5 }, { mes: '2026-12', total: 2 }],
  por_agente: [{ agente_id: 'ag-daurin', nombre: 'Daurin Paredes', recibidos: 13, contactados: 11, registrados: 6, con_venta: 1 }],
  por_linea: [{ linea_clave: 'sabores', total: 8, con_venta: 1 }, { linea_clave: null, total: 4, con_venta: 0 },
    { linea_clave: 'proteinas_caldos', total: 1, con_venta: 0 }],
  atencion: [
    { actividad_id: 'act-vithalis', cliente_nombre: 'VITHALIS', canal_nombre: 'Cosmos Online', agente_nombre: 'Daurin Paredes', fecha_recepcion: '2026-11-19', dias: 18 },
    { actividad_id: 'act-bubultea', cliente_nombre: 'BUBULTEA', canal_nombre: 'Cosmos Online', agente_nombre: 'Daurin Paredes', fecha_recepcion: '2026-11-20', dias: 17 }],
};

// Vista general (todos los orígenes) con un lead cerrado con venta en el
// detalle: así salió "con_venta" crudo en la captura del 7-dic.
const RADAR = {
  periodo: { desde: '2026-09-08', hasta: '2026-12-07', hoy: '2026-12-07' },
  creadas: { total: 1, por_origen: { lead: 1 } },
  pendiente: { abiertas: 0, en_proceso: 0, vencidas: 0 },
  cierre: { cerradas: 1, canceladas: 0, tasa_cierre: 1 },
  desenlace: { aumento: 0, estable: 0, disminucion: 0, baja_temporal: 0, baja_total: 0, nuevo_cliente: 0, spot: 0, seguimiento: 0, no_aplica: 0, completada: 0 },
  filtro: { periodo: null, solo_con_periodo: false, agente_id: null, origen: 'lead', severidad: null },
  detalle: [{ actividad_id: 'act-sj', cliente: 'Sergio juarez', cliente_ref: null, agente: 'BELEN ESCANDON GERENTE CTAS CLAVE',
    titulo: 'Lead · Sergio juarez', periodo_analizado: null, motivo: null, motivos: [], severidad: null, origen: 'lead',
    kg: 0, mxn: 0, estado: 'cerrada', resultado: 'con_venta', vencida: false, dias_abierta: null, dias_cierre: 0 }],
  vigencia: { cerradas_a_tiempo: 1, pct_a_tiempo: 1, dias_mediana_cierre: 0, dias_mediana_tomar: 0 },
  volumen: { caida: { kg: 0, mxn: 0, actividades: 0, en_cero: 0, multi_motivo: 0 }, sin_compra: { kg: 0, mxn: 0, actividades: 0, en_cero: 0, multi_motivo: 0 },
    deriva: { kg: 0, mxn: 0, actividades: 0, en_cero: 0, multi_motivo: 0 }, sin_motivo: { kg: 0, mxn: 0, actividades: 0, en_cero: 0, multi_motivo: 0 } },
};

async function arranca() {
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>',
    { url: 'https://kogu.test/modules/crm/kpis.html', runScripts: 'outside-only' });
  const { window } = dom;
  const pedidos = [];
  window.KoguShell = {
    initShell: async () => { const d = window.document.createElement('div'); d.id = 'pageContent'; window.document.getElementById('app').appendChild(d); return { ok: true, permisos: ['crm.actividades.read', 'crm.actividades.admin'] }; },
    hasPerm: () => true, subscribeEmpresaActivaChange: () => {},
  };
  window.KoguApi = {
    apiFetch: async (url) => {
      pedidos.push(url);
      if (url.includes('/agentes')) return { ok: true, data: { rows: [{ agente_id: 'ag-daurin', agente_nombre: 'Daurin Paredes' }] } };
      if (url.includes('/leads/canales')) return { ok: true, data: LEADS.recibidos.por_canal.map((c) => ({ canal_id: c.canal_id, nombre: c.canal_nombre })) };
      if (url.includes('/leads/lineas')) return { ok: true, data: [{ clave: 'sabores', nombre: 'Sabores' }, { clave: 'proteinas_caldos', nombre: 'Proteínas y caldos' }] };
      if (url.includes('/leads/kpis')) return { ok: true, data: LEADS };
      return { ok: true, data: RADAR };
    },
    toast: () => {}, withLoading: async (el, fn) => fn(),
  };
  window.KoguUi = {
    escapeHtml: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    money: (v) => '$' + Number(v || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 }),
    fmtDate: (v) => (v ? new Date(v).toLocaleString('es-MX') : '-'),
    fmtDateOnly: (v) => { const m = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : '-'; },
    withLoading: async (el, fn) => fn(),
  };
  window.eval(fs.readFileSync(ARCHIVO, 'utf8'));
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await new Promise((r) => setTimeout(r, 300));
  const $ = (id) => window.document.getElementById(id);
  const cuerpo = () => ($('kpiCuerpo')?.textContent || '').replace(/\s+/g, ' ');
  const pon = async (id, v) => { $(id).value = v; $(id).dispatchEvent(new window.Event('change', { bubbles: true })); await new Promise((r) => setTimeout(r, 200)); };
  return { window, $, pedidos, cuerpo, pon };
}
const conLead = async () => { const a = await arranca(); await a.pon('kpiOrigen', 'lead'); return a; };

console.log('\n── Vista de leads ──────────────────────────────────────────────');

await check('control: la vista general pide /actividades/kpis', async () => {
  const { pedidos } = await arranca();
  assert.ok(pedidos.some((u) => /\/actividades\/kpis\?/.test(u)));
});

await check('Origen = Lead de ventas pide /leads/kpis con el periodo', async () => {
  const { pedidos } = await conLead();
  const u = pedidos.filter((x) => /\/leads\/kpis/.test(x)).pop();
  assert.ok(u, 'no pidió /protected/crm/leads/kpis');
  assert.match(u, /\/protected\/crm\/leads\/kpis\?.*desde=\d{4}-\d{2}-\d{2}.*hasta=\d{4}-\d{2}-\d{2}/);
});

await check('tarjetas: Recibidos 13, Contactados 11 (85 %), Días a primer contacto 3, Registrados 6, Con venta 1, Conversión 20 %', async () => {
  const { cuerpo } = await conLead();
  const t = cuerpo();
  for (const re of [/Recibidos\s*13/, /Contactados\s*11/, /85\s*%/, /Días a primer contacto\s*3/, /Registrados en CRM\s*6/, /Con venta\s*1/, /Conversión\s*20\s*%/, /de 5 cerrados/])
    assert.match(t, re);
});

await check('sin meta de días: no habla de meta ni de "dentro de"', async () => {
  const { cuerpo } = await conLead();
  assert.ok(!/meta/i.test(cuerpo()), 'aparece una meta');
});

await check('no muestra lo del Radar (desenlace, volumen atendido, en riesgo, severidad, mes analizado)', async () => {
  const { cuerpo } = await conLead();
  const t = cuerpo();
  for (const w of ['Desenlace', 'Volumen atendido', 'En riesgo', 'Severidad', 'Mes analizado', 'Caída reciente'])
    assert.ok(!t.toLowerCase().includes(w.toLowerCase()), `sigue "${w}"`);
});

await check('embudo con las etapas del lead', async () => {
  const { cuerpo } = await conLead();
  assert.match(cuerpo(), /Recibido.*13.*Contactado.*11.*Pendiente de CRM.*2.*Registrado en CRM.*6.*Con venta.*1/);
});

await check('con venta: proyecto 1 · spot 0; sin venta por motivo en texto ("No le interesa 2")', async () => {
  const { cuerpo } = await conLead();
  const t = cuerpo();
  assert.match(t, /proyecto\s*1/i);
  assert.match(t, /spot\s*0/i);
  assert.match(t, /No le interesa\s*2/);
  assert.match(t, /Tiempo de respuesta\s*1/);
  assert.ok(!/no_le_interesa|tiempo_respuesta|no_es_mercado/.test(t), 'sale la clave interna del motivo');
});

await check('por canal, por agente y por línea (nombre del catálogo; "Sin línea")', async () => {
  const { cuerpo } = await conLead();
  const t = cuerpo();
  assert.match(t, /Cosmos Online\s*9/);
  assert.match(t, /Daurin Paredes/);
  assert.match(t, /Sabores\s*8/);
  assert.match(t, /Sin línea\s*4/);
  assert.match(t, /Proteínas y caldos\s*1/);
});

await check('piden atención: VITHALIS 18 días primero, y abre su detalle', async () => {
  const { $, cuerpo } = await conLead();
  assert.match(cuerpo(), /VITHALIS.*18.*BUBULTEA.*17/);
  assert.ok($('kpiCuerpo').querySelector('[data-act="act-vithalis"]'), 'la fila no liga al detalle');
});

await check('el chip del filtro dice "Lead de ventas", no "lead"', async () => {
  const { $ } = await conLead();
  const t = $('kpiChips').textContent;
  assert.match(t, /Lead de ventas/);
  assert.ok(!/:\s*lead\b/.test(t), 'sigue "lead"');
});

console.log('\n── Filtros propios de leads ────────────────────────────────────');

await check('canal y línea aparecen solo con Origen = Lead de ventas', async () => {
  const a = await arranca();
  const visible = (id) => a.$(id) && a.$(id).closest('[data-solo-lead]') && a.$(id).closest('[data-solo-lead]').style.display !== 'none';
  assert.ok(!visible('kpiCanal') && !visible('kpiLinea'), 'se ven sin elegir leads');
  await a.pon('kpiOrigen', 'lead');
  assert.ok(visible('kpiCanal') && visible('kpiLinea'), 'no aparecen con leads');
});

await check('elegir canal manda canal_id; elegir línea manda linea', async () => {
  const a = await conLead();
  await a.pon('kpiCanal', 'can-web');
  await a.pon('kpiLinea', 'sabores');
  const u = a.pedidos.filter((x) => /\/leads\/kpis/.test(x)).pop();
  assert.match(u, /canal_id=can-web/);
  assert.match(u, /linea=sabores/);
});

await check('regresar a "Todos los orígenes" vuelve a la vista general', async () => {
  const a = await conLead();
  await a.pon('kpiOrigen', '');
  assert.ok(/\/actividades\/kpis/.test(a.pedidos[a.pedidos.length - 1]));
});

console.log('\n── Vista general ───────────────────────────────────────────────');

await check('vista general: un lead cerrado con venta dice "Con venta", no "con_venta"', async () => {
  const { cuerpo } = await arranca();
  assert.ok(!/con_venta/.test(cuerpo()), 'sigue "con_venta"');
  assert.match(cuerpo(), /Con venta/);
});

console.log(`\n${verde.length} verdes, ${rojo.length} rojas`);
for (const n of verde) console.log(`  ✓ ${n}`);
for (const [n, m] of rojo) console.log(`  ✗ ${n}\n      ${m}`);
process.exit(rojo.length ? 1 : 0);
