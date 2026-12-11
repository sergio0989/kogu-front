// ============================================================
// utilidad-categoria.js — Costo · Dirección: Utilidad por categoría PP.
// Tabla dinámica de solo lectura sobre las ventas con costo (cto_), con la
// categoría PP de Radar cruzada al leer. Filtros en el servidor y TOTAL DEL
// FILTRO calculado en el servidor (desde sumas, no promediando promedios).
// Dos promedios con su etiqueta: simple por renglón (como la tabla dinámica
// de Excel) y ponderado. Los "%" son participación dentro del filtro.
// El periodo y los filtros activos se muestran SIEMPRE arriba de la tabla.
// ============================================================

document.addEventListener('DOMContentLoaded', async () => {
  const PAGE = '/modules/cto/utilidad-categoria.html';
  const PERM = 'screen.cto.utilidad_categoria';
  const BASE = '/protected/cto/utilidad-categoria';
  const SIN = '__SIN__';

  const b = await KoguShell.initShell({
    currentPage: PAGE,
    title: 'Utilidad por categoría PP',
    description: 'Tabla dinámica de utilidad por producto, cliente o categoría PP, con totales del filtro.',
    requiredPermission: PERM,
  });
  if (!b) return;

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const DIM_LBL = { producto: 'Producto', cliente: 'Cliente', categoria: 'Categoría PP', sublinea: 'Sublínea PP' };
  const now = new Date();

  const st = { clientes: [], clientesNombre: {}, categorias: [], data: null };

  const c = $('pageContent');
  c.innerHTML = `
<div class="card">
  <div class="eyebrow">Costo · Dirección</div>
  <h2 style="margin:2px 0 12px">Utilidad por categoría PP</h2>
  <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end">
    <div><label class="muted" style="font-size:12px;display:block">Año</label>
      <input type="number" id="anio" class="input" style="width:90px" value="${now.getFullYear()}"/></div>
    <div><label class="muted" style="font-size:12px;display:block">Mes</label>
      <select id="mes" class="input" style="width:140px"><option value="">Todo el año</option>
        ${MESES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select></div>
    <div><label class="muted" style="font-size:12px;display:block">Agrupar por</label>
      <select id="dim" class="input" style="width:150px">
        ${Object.entries(DIM_LBL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div><label class="muted" style="font-size:12px;display:block">Categoría PP</label>
      <select id="cat" class="input" style="width:190px"><option value="">Todas</option></select></div>
    <div><label class="muted" style="font-size:12px;display:block">Sublínea PP</label>
      <select id="sublinea" class="input" style="width:210px"><option value="">Todas</option></select></div>
    <div><label class="muted" style="font-size:12px;display:block">Producto</label>
      <input type="text" id="q" class="input" style="width:170px" placeholder="clave o descripción"/></div>
    <label style="display:flex;gap:6px;align-items:center;font-size:13px;padding-bottom:8px">
      <input type="checkbox" id="notas" checked/> Incluir notas de crédito</label>
  </div>
  <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px">
    <button class="btn ghost" id="cliBtn">＋ Clientes</button>
    <div id="cliChips" style="display:flex;flex-wrap:wrap;gap:6px"></div>
    <span style="flex:1"></span>
    <button class="btn ghost" id="limpiarBtn">Limpiar filtros</button>
    <button class="btn ghost" id="xlsBtn">⬇ Excel</button>
    <button class="btn primary" id="verBtn">Consultar</button>
  </div>
</div>

<div id="activos" class="card" style="margin-top:12px;padding:10px 14px;font-size:13px;background:#f8fafc"></div>
<div id="kpis" style="margin-top:12px;display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px"></div>
<div class="card" style="margin-top:12px">
  <div class="muted" style="font-size:12px;margin-bottom:6px">
    <b>%</b> = participación dentro del filtro · <b>Simple</b> = promedio por renglón (como la tabla dinámica de Excel) ·
    <b>Ponderado</b> = Σ importe ÷ Σ kg · <b>Margen</b> = Σ utilidad ÷ Σ ventas. Clic en una fila para abrir el detalle.</div>
  <div style="overflow-x:auto"><table id="tabla" style="width:100%;border-collapse:collapse;font-size:12.5px"></table></div>
</div>`;

  const mx = (v) => (v == null ? '—' : Number(v).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const mon = (v) => (v == null ? '—' : '$' + mx(v));
  const kg = (v) => (v == null ? '—' : Number(v).toLocaleString('es-MX', { maximumFractionDigits: 2 }));
  // Sin "-0.00%": un negativo diminuto se muestra como 0.00%.
  const pc = (v) => {
    if (v == null) return '—';
    const x = Number(v) * 100;
    return (Math.abs(x) < 0.005 ? 0 : x).toFixed(2) + '%';
  };

  // ── Filtros ───────────────────────────────────────────────
  function filtros() {
    return {
      anio: $('anio').value, mes: $('mes').value, dim: $('dim').value,
      cat: $('cat').value, sublinea: $('sublinea').value, q: $('q').value.trim(),
      clientes: st.clientes.join(','), notas: $('notas').checked ? '1' : '0',
    };
  }
  const qs = (f) => new URLSearchParams(Object.entries(f).filter(([, v]) => v !== '' && v != null)).toString();

  function pintarSublineas() {
    const cat = $('cat').value;
    const subs = cat && cat !== SIN
      ? (st.categorias.find((x) => String(x.cat) === cat)?.sublineas || [])
      : st.categorias.flatMap((x) => x.sublineas);
    const prev = $('sublinea').value;
    $('sublinea').innerHTML = `<option value="">Todas</option><option value="${SIN}">Sin categoría</option>` +
      subs.map((s) => `<option value="${esc(s.cve_sublinea)}">${esc(s.cve_sublinea)} · ${esc(s.sublinea_nombre)}</option>`).join('');
    if ([...$('sublinea').options].some((o) => o.value === prev)) $('sublinea').value = prev;
  }

  async function cargarOpciones() {
    try {
      const r = KoguApi.unwrapData(await KoguApi.apiFetch(`${BASE}/opciones?anio=${encodeURIComponent($('anio').value)}`));
      st.categorias = r?.categorias || [];
    } catch (_e) { st.categorias = []; }
    const prev = $('cat').value;
    $('cat').innerHTML = `<option value="">Todas</option><option value="${SIN}">Sin categoría</option>` +
      st.categorias.map((x) => `<option value="${x.cat}">${esc(x.cat_nombre || 'Cat ' + x.cat)}</option>`).join('');
    if ([...$('cat').options].some((o) => o.value === prev)) $('cat').value = prev;
    pintarSublineas();
  }

  function pintarChips() {
    $('cliChips').innerHTML = st.clientes.map((k) =>
      `<span class="chip" style="background:#e0f2fe;color:#075985;font-size:12px;padding:3px 8px;display:inline-flex;gap:6px;align-items:center">
        ${esc(st.clientesNombre[k] || k)} <a href="#" data-quitar="${esc(k)}" style="color:#075985;text-decoration:none;font-weight:700">×</a></span>`).join('');
    $('cliChips').querySelectorAll('[data-quitar]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      st.clientes = st.clientes.filter((x) => x !== a.dataset.quitar);
      pintarChips(); consultar();
    }));
  }

  // Clientes con venta en el periodo (de la misma pantalla, mismo permiso).
  async function elegirCliente() {
    try {
      const f = { ...filtros(), dim: 'cliente', clientes: '' };
      const r = KoguApi.unwrapData(await KoguApi.apiFetch(`${BASE}?${qs(f)}`));
      const items = (r?.grupos || []).filter((g) => !st.clientes.includes(g.clave))
        .map((g) => ({ cve_cte: g.clave, nombre: g.nombre || g.clave, venta: mon(g.ventas) }));
      KoguUi.openSearchPicker({
        title: 'Agregar cliente al filtro',
        items,
        columns: [{ key: 'nombre', label: 'Cliente', primary: true }, { key: 'cve_cte', label: 'Clave' }, { key: 'venta', label: 'Venta en el filtro' }],
        placeholder: 'Buscar cliente…',
        onSelect: (it) => { st.clientes.push(String(it.cve_cte)); st.clientesNombre[it.cve_cte] = it.nombre; pintarChips(); consultar(); },
      });
    } catch (e) { KoguApi.toast(e.message, 'error'); }
  }

  // ── Pintado ───────────────────────────────────────────────
  function pintarActivos(f) {
    const per = f.mes ? `${MESES[f.mes - 1]} ${f.anio}` : `Todo ${f.anio}`;
    const catTxt = !f.cat ? 'todas' : f.cat === SIN ? 'Sin categoría' : (st.categorias.find((x) => String(x.cat) === String(f.cat))?.cat_nombre || f.cat);
    const cli = f.clientes.length ? f.clientes.map((k) => st.clientesNombre[k] || k).join(', ') : 'todos';
    $('activos').innerHTML = `<b>Periodo:</b> ${esc(per)} · <b>Agrupado por:</b> ${DIM_LBL[f.dim]} · <b>Clientes:</b> ${esc(cli)} ·
      <b>Categoría:</b> ${esc(catTxt)} · <b>Sublínea:</b> ${esc(f.sublinea ? (f.sublinea === SIN ? 'Sin categoría' : f.sublinea) : 'todas')} ·
      <b>Producto:</b> ${esc(f.q || 'todos')} · <b>Notas:</b> ${f.incluirNotas ? 'incluidas' : 'excluidas'} · muestras excluidas`;
  }

  function kpi(label, val, sub) {
    // Tarjeta compacta: las 6 caben en una fila y la tabla gana espacio.
    return `<div class="card" style="padding:10px 12px;margin:0"><div class="muted" style="font-size:11px">${label}</div>
      <div style="font-size:17px;font-weight:700;margin-top:2px;white-space:nowrap">${val}</div>${sub ? `<div class="muted" style="font-size:11px;line-height:1.35">${sub}</div>` : ''}</div>`;
  }

  const COLS = [
    ['clave', 'Clave', 'l'], ['nombre', 'Nombre', 'l'], ['renglones', 'Reng.', 'n'], ['kg', 'Kg', 'kg'],
    ['costo_mp_prom_simple', 'Costo MP<br><span class="muted">simple</span>', 'mx'],
    ['costo_mp_prom_ponderado', 'Costo MP<br><span class="muted">ponderado</span>', 'mx'],
    ['costo_mp_imp', 'Costo MP<br>importe', 'mon'], ['ventas', 'Ventas', 'mon'], ['pct_ventas', '% Ventas', 'pc'],
    ['costo_int', 'Costo<br>integrado', 'mon'], ['pct_costo', '% Costo', 'pc'],
    ['utilidad', 'Utilidad', 'mon'], ['pct_utilidad', '% Utilidad', 'pc'],
    ['margen', 'Margen<br><span class="muted">ponderado</span>', 'pc'],
    ['util_prom_simple', 'Prom. util.<br>factura <span class="muted">simple</span>', 'pc'],
    ['precio_kg', 'Precio/kg<br>MXN', 'mx'], ['costo_mp_kg_usd', 'Costo MP/kg<br>USD', 'mx'], ['precio_kg_usd', 'Precio/kg<br>USD', 'mx'],
  ];
  const fmt = (t, v) => (t === 'mon' ? mon(v) : t === 'mx' ? mx(v) : t === 'pc' ? pc(v) : t === 'kg' ? kg(v) : t === 'n' ? (v ?? '—') : esc(v ?? ''));
  const td = (t, v, extra = '') => `<td style="padding:6px 8px;${t === 'l' ? '' : 'text-align:right;font-variant-numeric:tabular-nums;'}white-space:nowrap;${extra}">${fmt(t, v)}</td>`;

  function pintar(d) {
    const { filtros: f, grupos, total: t } = d;
    pintarActivos(f);
    $('kpis').innerHTML = [
      kpi('Ventas', mon(t.ventas), `${kg(t.kg)} kg · ${t.facturas} facturas · ${t.renglones} renglones`),
      kpi('Costo integrado', mon(t.costo_int), `Costo MP ${mon(t.costo_mp_imp)}`),
      kpi('Utilidad', mon(t.utilidad), `Margen ${pc(t.margen)} · prom. por factura ${pc(t.util_prom_simple)}`),
      kpi('Costo MP por kg', `$${mx(t.costo_mp_kg)}`, `simple ${mx(t.costo_mp_prom_simple)} · USD ${mx(t.costo_mp_kg_usd)}`),
      kpi('Precio por kg', `$${mx(t.precio_kg)}`, `USD ${mx(t.precio_kg_usd)}`),
      kpi('Grupos', String(grupos.length), DIM_LBL[f.dim]),
    ].join('');

    const head = `<thead><tr style="background:#f1f5f9">${COLS.map(([, l, t2]) =>
      `<th style="padding:6px 8px;font-size:11px;${t2 === 'l' ? 'text-align:left' : 'text-align:right'}">${l}</th>`).join('')}</tr></thead>`;
    const body = grupos.length ? grupos.map((g) => {
      const sin = g.clave === SIN;
      const neg = Number(g.utilidad) < 0;
      return `<tr data-clave="${esc(g.clave)}" style="border-bottom:1px solid #f1f5f9;cursor:pointer;${sin ? 'background:#fef9c3;' : ''}">
        ${COLS.map(([k, , t2]) => td(t2, k === 'clave' && sin ? '—' : g[k], k === 'utilidad' && neg ? 'color:#b91c1c;' : '')).join('')}</tr>`;
    }).join('') : `<tr><td colspan="${COLS.length}" style="padding:16px;text-align:center" class="muted">Sin ventas con estos filtros.</td></tr>`;
    const foot = `<tfoot><tr style="font-weight:700;background:#e2e8f0;border-top:2px solid #94a3b8">
      ${COLS.map(([k, , t2]) => td(t2, k === 'clave' ? 'Total del filtro' : k === 'nombre' ? '' : t[k])).join('')}</tr></tfoot>`;
    $('tabla').innerHTML = head + `<tbody>${body}</tbody>` + foot;

    // Drill-down: categoría → sublíneas · sublínea → productos · cliente → sus productos.
    $('tabla').querySelectorAll('tbody tr[data-clave]').forEach((tr) => tr.addEventListener('click', () => {
      const k = tr.dataset.clave, nom = tr.children[1]?.textContent;
      if (f.dim === 'categoria') { $('cat').value = k; pintarSublineas(); $('dim').value = 'sublinea'; }
      else if (f.dim === 'sublinea') { $('sublinea').value = k; $('dim').value = 'producto'; }
      else if (f.dim === 'cliente') { if (!st.clientes.includes(k)) { st.clientes.push(k); st.clientesNombre[k] = nom; pintarChips(); } $('dim').value = 'producto'; }
      else { $('q').value = k; return consultar(); }
      consultar();
    }));
  }

  async function consultar() {
    try {
      $('verBtn').disabled = true;
      const r = KoguApi.unwrapData(await KoguApi.apiFetch(`${BASE}?${qs(filtros())}`));
      st.data = r;
      pintar(r);
    } catch (e) {
      KoguApi.toast(e.message, 'error');
    } finally { $('verBtn').disabled = false; }
  }

  async function exportar() {
    try {
      KoguApi.toast('Generando Excel…', 'info');
      const res = await KoguApi.authFetchRaw(`${BASE}/export?${qs(filtros())}`);
      if (!res.ok) throw new Error('No se pudo generar el Excel.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const f = filtros();
      a.href = url; a.download = `Utilidad_${f.dim}_${f.anio}${f.mes ? '_' + String(f.mes).padStart(2, '0') : ''}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } catch (e) { KoguApi.toast(e.message, 'error'); }
  }

  function limpiar() {
    $('mes').value = ''; $('dim').value = 'producto'; $('cat').value = ''; $('q').value = '';
    $('notas').checked = true; st.clientes = []; pintarChips(); pintarSublineas(); consultar();
  }

  $('verBtn').addEventListener('click', consultar);
  $('xlsBtn').addEventListener('click', exportar);
  $('cliBtn').addEventListener('click', elegirCliente);
  $('limpiarBtn').addEventListener('click', limpiar);
  $('cat').addEventListener('change', () => { pintarSublineas(); consultar(); });
  ['mes', 'dim', 'sublinea', 'notas'].forEach((id) => $(id).addEventListener('change', consultar));
  $('anio').addEventListener('change', async () => { await cargarOpciones(); consultar(); });
  $('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') consultar(); });
  KoguShell.subscribeEmpresaActivaChange(async () => { st.clientes = []; pintarChips(); await cargarOpciones(); consultar(); });

  await cargarOpciones();
  consultar();
});
