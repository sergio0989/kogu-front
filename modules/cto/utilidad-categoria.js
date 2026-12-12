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

  // Estado de los filtros elegidos con selector (no viven en un <select>).
  const st = {
    clientes: [], clientesNombre: {}, productos: [], productosNombre: {},
    cat: '', catNombre: '', sublinea: '', sublineaNombre: '', data: null,
  };

  const c = $('pageContent');
  // Barra de filtros compacta: una franja (se acomoda en dos líneas solo si
  // no cabe). Categoría, sublínea, productos y clientes usan el mismo
  // selector con búsqueda, con la venta de cada opción en el filtro actual.
  const L = (t) => `<label class="muted" style="font-size:11px;display:block;margin-bottom:2px">${t}</label>`;
  const IN = 'padding:5px 8px;height:32px;font-size:13px';
  const BT = 'padding:5px 12px;font-size:13px;height:32px';
  const SEL = `${IN};text-align:left;cursor:pointer;background:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis`;
  c.innerHTML = `
<div class="card" style="padding:10px 14px">
  <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end">
    <div>${L('Año')}<input type="number" id="anio" class="input" style="width:78px;${IN}" value="${now.getFullYear()}"/></div>
    <div>${L('Mes')}<select id="mes" class="input" style="width:125px;${IN}"><option value="">Todo el año</option>
        ${MESES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('')}</select></div>
    <div>${L('Agrupar por')}<select id="dim" class="input" style="width:130px;${IN}">
        ${Object.entries(DIM_LBL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div>${L('Categoría PP')}<button type="button" id="catBtn" class="input" style="width:170px;${SEL}"></button></div>
    <div>${L('Sublínea PP')}<button type="button" id="subBtn" class="input" style="width:190px;${SEL}"></button></div>
    <label style="display:flex;gap:5px;align-items:center;font-size:12px;height:32px">
      <input type="checkbox" id="notas" checked/> Notas</label>
    <button class="btn ghost" id="prodBtn" style="${BT}">＋ Productos</button>
    <button class="btn ghost" id="cliBtn" style="${BT}">＋ Clientes</button>
    <span style="flex:1"></span>
    <button class="btn ghost" id="limpiarBtn" style="${BT}">Limpiar</button>
    <button class="btn ghost" id="xlsBtn" style="${BT}">⬇ Excel</button>
    <button class="btn primary" id="verBtn" style="${BT}">Consultar</button>
  </div>
  <div id="chips" style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px"></div>
</div>

<div id="activos" class="card" style="margin-top:8px;padding:6px 14px;font-size:12px;background:#f8fafc"></div>
<div id="kpis" style="margin-top:8px;display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px"></div>
<div class="card" style="margin-top:8px;padding:10px 14px">
  <div class="muted" style="font-size:11px;margin-bottom:6px">
    <b>%</b> = participación dentro del filtro · <b>Simple</b> = promedio por renglón (como la tabla dinámica de Excel) ·
    <b>Ponderado</b> = Σ importe ÷ Σ kg · <b>Margen</b> = Σ utilidad ÷ Σ ventas.
    Clic en una fila: categoría → sublíneas → productos · producto → sus clientes · cliente → sus productos.</div>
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
  const nomSin = (clave, nombre) => (clave === SIN ? 'Sin categoría' : (nombre || clave));

  // ── Filtros ───────────────────────────────────────────────
  function filtros() {
    return {
      anio: $('anio').value, mes: $('mes').value, dim: $('dim').value,
      cat: st.cat, sublinea: st.sublinea,
      productos: st.productos.join(','), clientes: st.clientes.join(','),
      notas: $('notas').checked ? '1' : '0',
    };
  }
  const qs = (f) => new URLSearchParams(Object.entries(f).filter(([, v]) => v !== '' && v != null)).toString();

  function pintarSelectores() {
    $('catBtn').textContent = (st.cat ? st.catNombre : 'Todas') + '  ▾';
    $('subBtn').textContent = (st.sublinea ? st.sublineaNombre : 'Todas') + '  ▾';
    $('catBtn').title = $('catBtn').textContent;
    $('subBtn').title = $('subBtn').textContent;
  }

  function pintarChips() {
    const chip = (tipo, k, nom, bg, co) =>
      `<span class="chip" style="background:${bg};color:${co};font-size:11px;padding:2px 7px;display:inline-flex;gap:6px;align-items:center">
        ${tipo === 'p' ? '📦' : '👤'} ${esc(nom)} <a href="#" data-tipo="${tipo}" data-quitar="${esc(k)}" style="color:${co};text-decoration:none;font-weight:700">×</a></span>`;
    $('chips').innerHTML =
      st.productos.map((k) => chip('p', k, k + (st.productosNombre[k] ? ' · ' + st.productosNombre[k] : ''), '#dcfce7', '#166534')).join('') +
      st.clientes.map((k) => chip('c', k, st.clientesNombre[k] || k, '#e0f2fe', '#075985')).join('');
    $('chips').style.display = st.productos.length || st.clientes.length ? 'flex' : 'none';
    $('chips').querySelectorAll('[data-quitar]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      const k = a.dataset.quitar;
      if (a.dataset.tipo === 'p') st.productos = st.productos.filter((x) => x !== k);
      else st.clientes = st.clientes.filter((x) => x !== k);
      pintarChips(); consultar();
    }));
  }

  // Selector genérico: opciones = los grupos de la propia pantalla con los
  // filtros actuales (sin el filtro que se está eligiendo), así cada opción
  // trae su venta en el filtro y solo aparece lo que tiene venta.
  async function elegir({ titulo, dim, quitar, fijas = [], excluir = [], etiqueta, onSelect }) {
    try {
      const f = { ...filtros(), dim, ...quitar };
      const r = KoguApi.unwrapData(await KoguApi.apiFetch(`${BASE}?${qs(f)}`));
      const items = fijas.concat((r?.grupos || [])
        .filter((g) => !excluir.includes(g.clave))
        .map((g) => ({ clave: g.clave, nombre: etiqueta(g), venta: mon(g.ventas) })));
      KoguUi.openSearchPicker({
        title: titulo, items,
        columns: [{ key: 'nombre', label: 'Nombre', primary: true }, { key: 'clave', label: 'Clave' }, { key: 'venta', label: 'Venta en el filtro' }],
        placeholder: 'Buscar…',
        onSelect,
      });
    } catch (e) { KoguApi.toast(e.message, 'error'); }
  }

  const TODAS = { clave: '', nombre: 'Todas', venta: '' };

  function elegirCategoria() {
    elegir({
      titulo: 'Categoría PP', dim: 'categoria', quitar: { cat: '', sublinea: '' }, fijas: [TODAS],
      etiqueta: (g) => nomSin(g.clave, g.nombre),
      onSelect: (it) => {
        st.cat = it.clave; st.catNombre = it.nombre;
        st.sublinea = ''; st.sublineaNombre = '';   // la sublínea depende de la categoría
        pintarSelectores(); consultar();
      },
    });
  }

  function elegirSublinea() {
    elegir({
      titulo: st.cat ? `Sublínea PP · ${st.catNombre}` : 'Sublínea PP', dim: 'sublinea', quitar: { sublinea: '' }, fijas: [TODAS],
      etiqueta: (g) => (g.clave === SIN ? 'Sin categoría' : `${g.clave} · ${g.nombre || ''}`),
      onSelect: (it) => { st.sublinea = it.clave; st.sublineaNombre = it.nombre; pintarSelectores(); consultar(); },
    });
  }

  function elegirProducto() {
    elegir({
      titulo: 'Agregar producto al filtro', dim: 'producto', quitar: { productos: '' }, excluir: st.productos,
      etiqueta: (g) => `${g.clave} · ${g.nombre || ''}`,
      onSelect: (it) => {
        st.productos.push(String(it.clave));
        st.productosNombre[it.clave] = String(it.nombre).replace(`${it.clave} · `, '');
        pintarChips(); consultar();
      },
    });
  }

  function elegirCliente() {
    elegir({
      titulo: 'Agregar cliente al filtro', dim: 'cliente', quitar: { clientes: '' }, excluir: st.clientes,
      etiqueta: (g) => g.nombre || g.clave,
      onSelect: (it) => { st.clientes.push(String(it.clave)); st.clientesNombre[it.clave] = it.nombre; pintarChips(); consultar(); },
    });
  }

  // ── Pintado ───────────────────────────────────────────────
  function pintarActivos(f) {
    const per = f.mes ? `${MESES[f.mes - 1]} ${f.anio}` : `Todo ${f.anio}`;
    const cli = f.clientes.length ? f.clientes.map((k) => st.clientesNombre[k] || k).join(', ') : 'todos';
    const prod = f.productos.length ? f.productos.join(', ') : 'todos';
    $('activos').innerHTML = `<b>Periodo:</b> ${esc(per)} · <b>Agrupado por:</b> ${DIM_LBL[f.dim]} · <b>Clientes:</b> ${esc(cli)} ·
      <b>Categoría:</b> ${esc(f.cat ? st.catNombre || f.cat : 'todas')} · <b>Sublínea:</b> ${esc(f.sublinea ? st.sublineaNombre || f.sublinea : 'todas')} ·
      <b>Productos:</b> ${esc(prod)} · <b>Notas:</b> ${f.incluirNotas ? 'incluidas' : 'excluidas'} · muestras excluidas`;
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
      return `<tr data-clave="${esc(g.clave)}" data-nombre="${esc(nomSin(g.clave, g.nombre))}" style="border-bottom:1px solid #f1f5f9;cursor:pointer;${sin ? 'background:#fef9c3;' : ''}">
        ${COLS.map(([k, , t2]) => td(t2, k === 'clave' && sin ? '—' : (k === 'nombre' ? nomSin(g.clave, g.nombre) : g[k]), k === 'utilidad' && neg ? 'color:#b91c1c;' : '')).join('')}</tr>`;
    }).join('') : `<tr><td colspan="${COLS.length}" style="padding:16px;text-align:center" class="muted">Sin ventas con estos filtros.</td></tr>`;
    const foot = `<tfoot><tr style="font-weight:700;background:#e2e8f0;border-top:2px solid #94a3b8">
      ${COLS.map(([k, , t2]) => td(t2, k === 'clave' ? 'Total del filtro' : k === 'nombre' ? '' : t[k])).join('')}</tr></tfoot>`;
    $('tabla').innerHTML = head + `<tbody>${body}</tbody>` + foot;

    // Drill-down: categoría → sublíneas → productos · producto → sus clientes · cliente → sus productos.
    $('tabla').querySelectorAll('tbody tr[data-clave]').forEach((tr) => tr.addEventListener('click', () => {
      const k = tr.dataset.clave, nom = tr.dataset.nombre;
      if (f.dim === 'categoria') { st.cat = k; st.catNombre = nom; st.sublinea = ''; st.sublineaNombre = ''; $('dim').value = 'sublinea'; }
      else if (f.dim === 'sublinea') { st.sublinea = k; st.sublineaNombre = k === SIN ? nom : `${k} · ${nom}`; $('dim').value = 'producto'; }
      else if (f.dim === 'producto') { if (!st.productos.includes(k)) { st.productos.push(k); st.productosNombre[k] = nom; } $('dim').value = 'cliente'; }
      else { if (!st.clientes.includes(k)) { st.clientes.push(k); st.clientesNombre[k] = nom; } $('dim').value = 'producto'; }
      pintarSelectores(); pintarChips(); consultar();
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

  function reiniciar() {
    st.clientes = []; st.productos = [];
    st.cat = ''; st.catNombre = ''; st.sublinea = ''; st.sublineaNombre = '';
    pintarSelectores(); pintarChips();
  }

  function limpiar() {
    $('mes').value = ''; $('dim').value = 'producto'; $('notas').checked = true;
    reiniciar(); consultar();
  }

  $('verBtn').addEventListener('click', consultar);
  $('xlsBtn').addEventListener('click', exportar);
  $('catBtn').addEventListener('click', elegirCategoria);
  $('subBtn').addEventListener('click', elegirSublinea);
  $('prodBtn').addEventListener('click', elegirProducto);
  $('cliBtn').addEventListener('click', elegirCliente);
  $('limpiarBtn').addEventListener('click', limpiar);
  ['anio', 'mes', 'dim', 'notas'].forEach((id) => $(id).addEventListener('change', consultar));
  KoguShell.subscribeEmpresaActivaChange(() => { reiniciar(); consultar(); });

  reiniciar();
  consultar();
});
