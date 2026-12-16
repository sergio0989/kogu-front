// ============================================================
// tests/rc-perfil-vendedor.test.mjs
// Radar · perfil del vendedor (idp_agente), decisiones de Sergio del
// 16-dic-2026 (claude/rc-perfil-vendedor-idp-agente.md):
//   · Bandeja de facturas, KPI Ventas Producto, KPI Ventas Cliente y Ventas
//     nuevas: «solo su agente». El backend ya recorta (rama
//     feature/rc-perfil-vendedor); aquí, menú y guarda aceptan vendedor o
//     Dirección, y al vendedor no se le ofrece el filtro de Agente (solo
//     tendría el suyo).
//   · Sin acceso: Tablero, Bandeja de Riesgo, Cumplimiento, Panel por agente,
//     Agentes, Asignar clientes, Presupuesto, Asignación PP, Consulta de ventas.
//
// El menú se lee del NAV REAL (assets/shell.js, KoguShell.getNav) y el
// permiso se evalúa con el hasPerm REAL de shell.js. Las pantallas corren con
// el ui.js real; solo initShell se reemplaza para no montar el layout.
// ============================================================
process.env.TZ = 'America/Monterrey';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const verde = [], rojo = [];
const check = async (n, f) => { try { await f(); verde.push(n); } catch (e) { rojo.push([n, String(e.message).split('\n')[0]]); } };
const leer = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const FX = JSON.parse(leer('./fixtures/rc-facturas-resumen-ale-oct2026.json'));

const VENDEDOR = ['screen.ventas.vendedor', 'crm.actividades.read', 'cob.portal_agentes.read', 'screen.idp.proyectos'];
const DIRECCION = ['screen.ventas.direccion', 'screen.ventas.tablero', 'screen.ventas.agentes', 'crm.actividades.read'];

// Monta una página con el shell.js y ui.js reales.
async function montar(pagina, permisos, datos = () => ({})) {
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>',
    { url: `https://kogu.test/modules/rc/${pagina}.html`, runScripts: 'outside-only' });
  const { window } = dom;
  window.KoguAuth = { requireAuth: () => true, logout: () => {} };
  window.KoguApi = {
    apiFetch: async (u) => ({ ok: true, data: datos(u) }),
    unwrapData: (r) => r?.data ?? r, unwrapRows: (r) => r?.data?.rows || r?.data || [],
    toast: () => {}, setBootstrap: () => {},
  };
  window.eval(leer('../assets/shell.js'));
  const shell = window.KoguShell;
  const pedido = {};
  shell.initShell = async (o) => {
    pedido.requiredPermission = o.requiredPermission;
    const b = { permisos: permisos };
    const req = o.requiredPermission;
    const ok = !req || (Array.isArray(req) ? req.some((p) => shell.hasPerm(b, p)) : shell.hasPerm(b, req));
    if (!ok) return null;
    const d = window.document.createElement('div'); d.id = 'pageContent';
    window.document.getElementById('app').appendChild(d);
    return b;
  };
  shell.subscribeEmpresaActivaChange = () => {};
  window.XLSX = { utils: {}, writeFile: () => {} };
  window.eval(leer('../assets/ui.js'));
  // Los scripts propios que la página carga en su HTML, en el mismo orden.
  const html = leer(`../modules/rc/${pagina}.html`);
  for (const [, src] of html.matchAll(/<script[^>]+src="([^"]+)"/g)) {
    if (!/^\/modules\/rc\/|^\.\/|^[\w-]+\.js/.test(src) || src.includes(`${pagina}.js`)) continue;
    window.eval(leer(`../modules/rc/${src.split('/').pop().split('?')[0]}`));
  }
  window.eval(leer(`../modules/rc/${pagina}.js`));
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await new Promise((r) => setTimeout(r, 400));
  return { window, pedido, shell, $: (id) => window.document.getElementById(id) };
}
const visible = (el) => {
  for (let x = el; x; x = x.parentElement) if (x.style && x.style.display === 'none') return false;
  return !!el;
};

console.log('\n── Menú (NAV real) ───────────────────────────────────────────');
const { shell } = await montar('facturas', DIRECCION, (u) => (u.includes('/facturas') ? FX.facturas : {}));
const NAV = shell.getNav();
const item = (label) => NAV.flatMap((s) => s.items).find((i) => i.label === label);
const ve = (permisos, label) => shell.hasPerm({ permisos }, item(label)?.perm);

await check('el vendedor ve en Radar: facturas, KPI Producto, KPI Cliente, Ventas nuevas, Mi panel y Revisión', async () => {
  for (const l of ['Bandeja de facturas', 'KPI Ventas Producto', 'KPI Ventas Cliente', 'Ventas nuevas',
    'Mi panel (Vendedor)', 'Revisión de cartera']) assert.ok(ve(VENDEDOR, l), `no ve ${l}`);
});

await check('el vendedor NO ve tablero, riesgo, cumplimiento, panel por agente, agentes, PP ni consulta', async () => {
  for (const l of ['Tablero (Dirección)', 'Bandeja de Riesgo', 'Cumplimiento de agentes', 'Panel por agente',
    'Agentes comerciales', 'Asignar clientes', 'Presupuesto (PP)', 'Asignación PP', 'Consulta de ventas'])
    assert.ok(!ve(VENDEDOR, l), `ve ${l}`);
});

await check('Dirección sigue viendo las cuatro pantallas', async () => {
  for (const l of ['Bandeja de facturas', 'KPI Ventas Producto', 'KPI Ventas Cliente', 'Ventas nuevas'])
    assert.ok(ve(DIRECCION, l), `no ve ${l}`);
});

console.log('\n── Guarda de cada pantalla ──────────────────────────────────');
for (const p of ['facturas', 'kpi-cliente', 'kpi-ficha-cliente', 'nuevas-ventas']) {
  await check(`${p}: la guarda acepta vendedor o Dirección`, async () => {
    const { pedido, $ } = await montar(p, VENDEDOR);
    const req = [].concat(pedido.requiredPermission || []).sort();
    assert.deepEqual(req, ['screen.ventas.direccion', 'screen.ventas.vendedor']);
    assert.ok($('pageContent'), 'el vendedor se quedó en «Acceso denegado»');
  });
}

console.log('\n── Filtro de Agente ─────────────────────────────────────────');
await check('Bandeja de facturas: al vendedor no se le ofrece el filtro de Agente; a Dirección sí', async () => {
  const v = await montar('facturas', VENDEDOR, (u) => (u.includes('/facturas') ? FX.facturas : {}));
  assert.ok(v.$('fAgente'), 'sin el select (los filtros se rompen sin él)');
  assert.ok(!visible(v.$('fAgente')), 'el vendedor ve el filtro de Agente');
  const d = await montar('facturas', DIRECCION, (u) => (u.includes('/facturas') ? FX.facturas : {}));
  assert.ok(visible(d.$('fAgente')), 'Dirección perdió el filtro de Agente');
});

await check('Ventas nuevas: al vendedor no se le ofrece el filtro de Agente; a Dirección sí', async () => {
  const v = await montar('nuevas-ventas', VENDEDOR);
  assert.ok(v.$('agenteBtn') && !visible(v.$('agenteBtn')), 'el vendedor ve el filtro de Agente');
  const d = await montar('nuevas-ventas', DIRECCION);
  assert.ok(visible(d.$('agenteBtn')), 'Dirección perdió el filtro de Agente');
});

console.log(`\n${'─'.repeat(64)}\n  verde: ${verde.length}   rojo: ${rojo.length}\n`);
for (const n of verde) console.log(`   ✓ ${n}`);
if (rojo.length) { console.log('\n  EN ROJO:'); for (const [n, m] of rojo) console.log(`   ✗ ${n}\n       ${m}`); }
process.exit(rojo.length ? 1 : 0);
