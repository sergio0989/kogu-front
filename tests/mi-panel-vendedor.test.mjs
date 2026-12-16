// ============================================================
// tests/mi-panel-vendedor.test.mjs
// Radar · Mi panel abierto por un vendedor (perfil idp_agente).
//
// §16.5 — CASO REAL (dev, 16-dic-2026, captura de Sergio): Valeria Silva,
// agente cve 37 de ADGM, ligada a su usuario y SOLO con screen.ventas.vendedor.
// Al abrir Mi panel sale el aviso rojo «Sin acceso. Tu usuario no tiene
// permiso para esta operación.» La causa: mi-panel.js pide /protected/rc/agentes
// para llenar el selector «Mi cartera (mi usuario)», esa ruta es de Dirección y
// Agentes, el backend responde 403 y el apiFetch real pinta el aviso antes de
// que el catch de la pantalla lo calle.
//
// Lo que se exige: sin screen.ventas.direccion, la pantalla NO pide /agentes,
// no sale el aviso y no se ofrece el selector de agente (solo hay «su» cartera).
// Con Dirección, el selector sigue igual.
//
// El apiFetch y el toast son los REALES de assets/api.js; lo único simulado es
// la red (fetch), que responde lo que respondería el backend de la rama
// feature/rc-perfil-vendedor: 403 a /agentes para el vendedor.
// ============================================================
process.env.TZ = 'America/Monterrey';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const verde = [], rojo = [];
const check = async (n, f) => { try { await f(); verde.push(n); } catch (e) { rojo.push([n, String(e.message).split('\n')[0]]); } };
const leer = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

const VALERIA = { agente_id: 'a37', cve_agente: '37', agente_nombre: 'Valeria Silva', tipo_agente: 'INTERNO' };
const VENDEDOR = ['screen.ventas.vendedor', 'crm.actividades.read', 'cob.portal_agentes.read'];
const DIRECCION = ['screen.ventas.direccion', 'screen.ventas.agentes', 'screen.ventas.vendedor'];

async function montar(permisos) {
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>',
    { url: 'https://dev.kogu.ink/modules/rc/mi-panel.html', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  const pedidos = [];
  window.KOGU_ENVIRONMENTS = { local: { baseUrl: 'https://api.test' } };
  window.KOGU_DEFAULT_ENV = 'local';
  const json = (status, body) => ({
    status, ok: status < 400, headers: { get: () => 'application/json' }, json: async () => body, text: async () => JSON.stringify(body),
  });
  window.fetch = async (url) => {
    const u = String(url).replace('https://api.test', '');
    pedidos.push(u);
    if (u.startsWith('/protected/rc/agentes')) {
      return permisos.includes('screen.ventas.direccion') || permisos.includes('screen.ventas.agentes')
        ? json(200, { ok: true, data: { rows: [{ agente_id: 'a37', cve_agente: '37', nombre: 'Valeria Silva' },
            { agente_id: 'a3', cve_agente: '3', nombre: 'ALEJANDRA GONZALEZ GERENTE DE CTA.' }] } })
        : json(403, { ok: false, error: { code: 'FORBIDDEN', message: 'Sin permiso' } });
    }
    if (u.startsWith('/protected/rc/mi-panel/comparativo')) return json(200, { ok: true, data: { agente: VALERIA, clientes: [], resumen: {} } });
    if (u.startsWith('/protected/rc/mi-panel')) return json(200, { ok: true, data: { agente: VALERIA, cumplimiento: null, alertas: [], cartera: [], puede_override: false, anio: 2026, meses_transcurridos: 11 } });
    return json(200, { ok: true, data: {} });
  };
  window.eval(leer('../assets/api.js'));
  window.KoguAuth = { requireAuth: () => true, logout: () => {} };
  window.eval(leer('../assets/shell.js'));
  const shell = window.KoguShell;
  shell.initShell = async () => {
    const d = window.document.createElement('div'); d.id = 'pageContent';
    window.document.getElementById('app').appendChild(d);
    return { permisos };
  };
  shell.subscribeEmpresaActivaChange = () => {};
  window.eval(leer('../assets/ui.js'));
  // El aviso se lee del DOM (.toast), que es lo que ve el usuario: apiFetch
  // llama a su toast interno, no al de window.KoguApi.
  const avisos = [];
  new window.MutationObserver(() => {
    for (const el of window.document.querySelectorAll('.toast')) avisos.push([el.className, el.textContent]);
  }).observe(window.document.body, { childList: true, subtree: true });
  window.addEventListener('error', () => {});
  window.eval(leer('../modules/rc/mi-panel.js'));
  window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await new Promise((r) => setTimeout(r, 600));
  const $ = (id) => window.document.getElementById(id);
  return { window, pedidos, avisos, $ };
}
const visible = (el) => { for (let x = el; x; x = x.parentElement) if (x.style && x.style.display === 'none') return false; return !!el; };

console.log('\n── Vendedor (Valeria, cve 37) ────────────────────────────────');
const v = await montar(VENDEDOR);

await check('no pide la lista de agentes (/protected/rc/agentes)', async () => {
  assert.ok(!v.pedidos.some((u) => u.startsWith('/protected/rc/agentes')), v.pedidos.join(' | '));
});

await check('no sale el aviso «Sin acceso»', async () => {
  assert.ok(!v.avisos.some(([, m]) => /Sin acceso/.test(m)), JSON.stringify(v.avisos));
});

await check('no se le ofrece el selector de agente', async () => {
  assert.ok(v.$('agenteSel'), 'falta el select (qsAgenteAnio lo lee)');
  assert.ok(!visible(v.$('agenteSel')), 'el vendedor ve el selector de agente');
});

await check('su panel sí se pide (sin agente_id: el backend resuelve su cartera)', async () => {
  const p = v.pedidos.find((u) => u.startsWith('/protected/rc/mi-panel?') || u === '/protected/rc/mi-panel');
  assert.ok(p, v.pedidos.join(' | '));
  assert.ok(!/agente_id=/.test(p), p);
});

console.log('\n── Dirección: igual que hoy ─────────────────────────────────');
const d = await montar(DIRECCION);

await check('Dirección pide la lista y ve el selector con los agentes', async () => {
  assert.ok(d.pedidos.some((u) => u.startsWith('/protected/rc/agentes')));
  assert.ok(visible(d.$('agenteSel')));
  assert.equal(d.$('agenteSel').options.length, 3);
});

console.log(`\n${'─'.repeat(64)}\n  verde: ${verde.length}   rojo: ${rojo.length}\n`);
for (const n of verde) console.log(`   ✓ ${n}`);
if (rojo.length) { console.log('\n  EN ROJO:'); for (const [n, m] of rojo) console.log(`   ✗ ${n}\n       ${m}`); }
process.exit(rojo.length ? 1 : 0);
