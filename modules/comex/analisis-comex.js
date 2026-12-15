// ============================================================
// analisis-comex.js — Comercio Exterior: Análisis y exportación.
// Cortes por proveedor / producto / escala sobre la reconciliación del periodo,
// enriquecidos con COSTEOC. Exporta a Excel (3 hojas).
// ============================================================

document.addEventListener('DOMContentLoaded', async () => {
  const PAGE = '/modules/comex/analisis-comex.html';
  const PERM = 'screen.comex.analisis';
  const BASE = '/protected/comex';

  const b = await KoguShell.initShell({
    currentPage: PAGE,
    title: 'Análisis y exportación · Comercio Exterior',
    description: 'Cortes por proveedor, producto y escala del periodo reconciliado. Exporta a Excel.',
    requiredPermission: PERM,
  });
  if (!b) return;

  const $ = (id) => document.getElementById(id);
  const c = $('pageContent');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const n0 = (v) => (Number(v) || 0).toLocaleString('es-MX', { maximumFractionDigits: 0 });
  const kg = (v) => (Number(v) || 0).toLocaleString('es-MX', { maximumFractionDigits: 0 });
  const usd4 = (v) => (v == null ? '—' : Number(v).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 4 }));
  const pct = (v) => (v == null ? '—' : (Number(v) * 100).toFixed(1) + '%');

  let data = null, corte = 'proveedores', periodo = null;
  // Vista por defecto = 'gastos' (control simple: gastos real vs teórico, etapa 1).
  // 'composicion' y 'control' (DDP) quedan como detalle.
  let vista = 'gastos', verDetalle = false;
  const sortIni = () => (vista === 'gastos' ? 'estado' : 'costo_usd');
  let filtro = '', sortKey = sortIni(), sortDir = 'desc';
  // Estado por desviación: dentro (≤10%) · fuera (≤30%) · revisar (>30%).
  const ESTA = (d) => { if (d == null) return { bg: '#f8fafc', bd: '#e2e8f0', co: '#64748b', t: 's/d' }; const a = Math.abs(d); if (a <= 0.10) return { bg: '#f0fdf4', bd: '#bbf7d0', co: '#166534', t: 'dentro' }; if (a <= 0.30) return { bg: '#fef9c3', bd: '#fde68a', co: '#854d0e', t: 'fuera' }; return { bg: '#fef2f2', bd: '#fecaca', co: '#991b1b', t: 'revisar' }; };
  const pfA = (d) => { if (d == null) return '—'; const p = d * 100; if (Math.abs(p) < 0.05) return '0.0%'; return (p > 0 ? '+' : '') + p.toFixed(1) + '%'; };
  const estChipA = (d) => { const e = ESTA(d); return `<span style="background:${e.bg};color:${e.co};border:1px solid ${e.bd};font-size:11px;font-weight:700;padding:1px 8px;border-radius:999px">${e.t}</span>`; };
  const perLbl = (r) => { const n = Number(r.n_periodos) || 0; if (n <= 1) return r.periodo_min || '—'; return `${r.periodo_min}–${r.periodo_max}`; };
  // DDP/kg = MP/kg (solo líneas del producto del costeo, base kg_mp_cmp)
  //        + gastos/kg (flete + nacionales, toda op con teórico, base kg_cmp).
  // Sin líneas propias → null ("MP sin teórico"): no se compara contra otro producto.
  // Regla única de control (modules/comex/comex-control.js, probada en tests/):
  // DDP con estado solo si la MP comparable cubre ≥50 % de los kg; MP se evalúa aparte.
  const CC = window.KoguComexControl;
  const ctl = (r) => CC.control({ kg: r.kg_cmp, kgMp: r.kg_mp_cmp, mpReal: r.mp_real_mp_cmp, mpTeo: r.teo_mp,
    gastosReal: r.gastos_real_cmp, gastosTeo: Number(r.teo_flete) + Number(r.teo_otros) });
  const realDdpKg = (r) => ctl(r).ddp.real;
  const teoDdpKg = (r) => ctl(r).ddp.teo;

  c.innerHTML = `
<div class="card">
  <div class="row">
    <div><div class="eyebrow">Comercio Exterior · Análisis</div><h2 style="margin:0">Análisis y exportación de importaciones</h2>
      <div class="muted" style="font-size:12px">Cortes del <strong>periodo reconciliado</strong> por proveedor, producto y escala de kg.</div></div>
    <div style="display:flex;gap:10px;align-items:flex-end">
      <div><label class="muted" style="font-size:12px;display:block">Periodo</label>
        <select id="periodo" class="input" style="min-width:200px"></select></div>
      <button class="btn primary" id="expBtn" style="background:#0891b2">⬇ Exportar Excel</button>
    </div>
  </div>
  <div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap;align-items:center">
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn" data-c="proveedores">Por proveedor</button>
      <button class="btn" data-c="productos">Por producto</button>
      <button class="btn" data-c="escalas">Por escala</button>
      <button class="btn" data-c="partidas">Partidas (detalle)</button>
      <button class="btn" data-c="consolidacion">Consolidación</button>
    </div>
    <div id="vistaTog" style="display:inline-flex;align-items:center;gap:6px">
      <div style="display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden">
        <button class="btn ghost" id="vGas" style="border:0;border-radius:0;padding:4px 12px" title="Gastos (flete internacional + nacionales) real vs costeo teórico">Control de gastos</button>
        <span id="vDet" style="display:none">
          <button class="btn ghost" id="vComp" style="border:0;border-radius:0;padding:4px 12px;border-left:1px solid var(--line)">Composición</button>
          <button class="btn ghost" id="vCtrl" style="border:0;border-radius:0;padding:4px 12px;border-left:1px solid var(--line)" title="Costo total (DDP = mercancía + gastos) vs teórico">DDP vs teórico</button>
        </span>
      </div>
      <button class="btn ghost" id="vMas" style="padding:4px 8px;font-size:12px">Ver detalle ▸</button>
    </div>
    <input id="anQ" class="input" placeholder="🔍 Buscar…" style="max-width:300px"/>
    <span id="ventanaWrap" style="display:none;align-items:center;gap:6px">
      <label class="muted" style="font-size:12px">Ventana</label>
      <input id="ventanaDias" class="input" type="number" min="1" max="60" value="14" style="width:70px"/>
      <span class="muted" style="font-size:12px">días</span>
    </span>
  </div>
  <div id="legend" style="margin-top:10px;padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:11px;color:#475569;line-height:1.7">
    <div id="legGmp" style="display:none">
    <div style="display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center">
      <span style="font-weight:700;color:#334155">Cómo leer:</span>
      <span><span style="font-weight:700;background:#faf5ff;color:#7e22ce;padding:1px 6px;border-radius:5px">Gastos/MP</span> = gastos (flete+otros) ÷ mercancía</span>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;margin-top:5px">
      <span>Semáforo:
        <span style="font-weight:700;background:#dcfce7;color:#166534;padding:1px 8px;border-radius:999px">bajo</span>
        <span style="font-weight:700;background:#fef9c3;color:#854d0e;padding:1px 8px;border-radius:999px">medio</span>
        <span style="font-weight:700;background:#fee2e2;color:#991b1b;padding:1px 8px;border-radius:999px">alto</span>
        <span style="color:#64748b">— rojo = el gasto pesa más vs la mercancía; típico en <b>aéreo / lotes chicos</b>, no siempre es un problema.</span>
      </span>
    </div>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;margin-top:5px">
      <span>Estado (gastos real vs costeo teórico, por desviación sin importar el signo):
        ${CC.chip('dentro')} ≤ 10 %
        · ${CC.chip('fuera')} ≤ 30 %
        · ${CC.chip('revisar')} &gt; 30 % — <b>arriba o abajo</b>: un teórico muy por encima del real también se revisa (está mal calibrado)
      </span>
    </div>
    <div style="margin-top:5px;color:#64748b">↑ real sobre el teórico · ↓ real bajo el teórico. Un ↓ grande no es ahorro: suele ser teórico sobreestimado o gastos no capturados en SAI.</div>
  </div>
  <div class="muted" id="cInfo" style="font-size:12px;margin-top:8px"></div>
  <div style="overflow-x:auto;margin-top:8px"><table class="table" id="tAn" style="width:100%;font-size:12.5px;font-variant-numeric:tabular-nums"></table></div>
</div>`;

  const G = 'background:#f8fafc;color:#334155';
  const M = 'background:#faf5ff;color:#7e22ce';
  function gmpPill(v) {
    if (v == null) return '—';
    const bg = v < 0.30 ? '#dcfce7' : v <= 0.60 ? '#fef9c3' : '#fee2e2';
    const co = v < 0.30 ? '#166534' : v <= 0.60 ? '#854d0e' : '#991b1b';
    return `<span style="font-weight:700;background:${bg};color:${co};padding:1px 8px;border-radius:999px">${pct(v)}</span>`;
  }
  function utiPill(v) {
    if (v == null) return '—';
    const bg = v < 0.08 ? '#dcfce7' : v <= 0.15 ? '#fef9c3' : '#fee2e2';
    const co = v < 0.08 ? '#166534' : v <= 0.15 ? '#854d0e' : '#991b1b';
    return `<span style="font-weight:700;background:${bg};color:${co};padding:1px 8px;border-radius:999px">${pct(v)}</span>`;
  }

  const CORTES = {
    proveedores: { lab: 'Proveedor', nombre: false, prov: false },
    productos: { lab: 'Producto', nombre: true, prov: true },
    escalas: { lab: 'Escala (kg)', nombre: false, prov: false },
    partidas: { lab: 'Partida', nombre: false, prov: false },
    consolidacion: { lab: 'Oportunidad', nombre: false, prov: false },
  };

  // ── Corte "Consolidación": embarques que pudieron venir juntos ──
  let consol = null;
  const fmtF = (f) => { if (!f) return '—'; const d = new Date(f); return isNaN(d) ? String(f).slice(0, 10) : d.toLocaleDateString('es-MX', { year: '2-digit', month: 'short', day: '2-digit' }); };

  function renderConsolidacion() {
    const d = consol;
    if (!d) { $('cInfo').textContent = 'Cargando…'; return; }
    const q = filtro.trim().toLowerCase();
    let rows = d.oportunidades || [];
    if (q) rows = rows.filter(r => String(r.proveedor || '').toLowerCase().includes(q) ||
      r.ops.some(o => String(o.pedimento || '').toLowerCase().includes(q)));
    const k = d.kpis || {};
    $('cInfo').innerHTML = `<strong>${n0(k.grupos_con_ahorro)}</strong> oportunidad(es) con ahorro de <strong>${n0(k.grupos)}</strong> grupo(s) detectados · ` +
      `${n0(k.ops_agrupables)} operaciones agrupables · ahorro potencial <strong style="color:#047857">US$ ${n0(k.ahorro_total_usd)}</strong> · ` +
      `ventana ${d.ventana_dias} días (si entre una llegada y la siguiente hay ≤ ventana, pudieron venir juntas en la última fecha)`;
    const head = `<thead><tr style="border-bottom:2px solid #e2e8f0;text-align:right">
      <th style="width:24px"></th>
      <th style="text-align:left;padding:6px">Proveedor</th>
      <th style="text-align:left;padding:6px">Fechas operación</th>
      <th style="text-align:left;padding:6px">Fecha propuesta</th>
      <th style="padding:6px">Ops</th><th style="padding:6px">Kg combinado</th>
      <th style="padding:6px">Escala alcanzada</th>
      <th style="padding:6px">Gasto pagado USD</th><th style="padding:6px">Consolidado est. USD</th>
      <th style="padding:6px">Ahorro USD</th><th style="padding:6px">%</th>
      <th style="text-align:left;padding:6px">Base</th></tr></thead>`;
    if (!rows.length) {
      $('tAn').innerHTML = head + `<tbody><tr><td colspan="12" style="text-align:center;padding:16px;color:var(--muted)">${(d.oportunidades || []).length ? 'Sin coincidencias.' : 'Sin grupos en la ventana: cada embarque llegó aislado. Prueba una ventana mayor.'}</td></tr></tbody>`;
      return;
    }
    $('tAn').innerHTML = head + '<tbody>' + rows.map((r, idx) => {
      const ah = r.ahorro_usd, co = ah == null ? '#94a3b8' : ah > 0 ? '#047857' : '#991b1b';
      const det = `<tr class="cs-det" data-det="${idx}" style="display:none"><td colspan="12" style="padding:0 6px 10px 34px;background:#fafcff">
        <table class="table" style="width:100%;font-size:12px;font-variant-numeric:tabular-nums;margin-top:4px">
          <thead><tr style="border-bottom:1px solid #e2e8f0;color:#64748b;text-align:right">
            <th style="text-align:left;padding:4px 6px">Pedimento</th><th style="text-align:left;padding:4px 6px">Fecha pedimento</th>
            <th style="padding:4px 6px">Kg</th><th style="padding:4px 6px">Escala</th>
            <th style="padding:4px 6px">Gasto USD/kg</th><th style="padding:4px 6px">Gasto USD</th></tr></thead>
          <tbody>${r.ops.map(o => `<tr style="border-bottom:1px solid #f1f5f9;text-align:right">
            <td style="text-align:left;padding:4px 6px;font-weight:700">${esc(o.pedimento || o.no_costeo)}</td>
            <td style="text-align:left;padding:4px 6px">${fmtF(o.fecha)}${o.fecha_es_pedimento ? '' : ' <span title="pedimento sin matriz SAT: se usa la fecha del costeo SAI" style="color:#b45309">≈</span>'}${o.fecha_costeo && String(o.fecha_costeo).slice(0, 10) !== String(o.fecha).slice(0, 10) ? ` <span class="muted" style="font-size:10.5px">(costeo ${fmtF(o.fecha_costeo)})</span>` : ''}</td>
            <td style="padding:4px 6px">${kg(o.kg)}</td>
            <td style="padding:4px 6px">${o.escala_kg != null ? kg(o.escala_kg) + ' kg' : '—'}</td>
            <td style="padding:4px 6px">${usd4(o.gasto_kg_usd)}</td>
            <td style="padding:4px 6px;font-weight:700">$${n0(o.gasto_usd)}</td></tr>`).join('')}</tbody>
        </table></td></tr>`;
      return `<tr style="border-bottom:1px solid #f1f5f9;text-align:right${ah != null && ah > 0 ? ';background:#f0fdf9' : ''}">
        <td style="text-align:center;padding:6px"><button class="btn ghost" data-cs="${idx}" style="padding:0 6px;font-size:12px;line-height:1.4">▸</button></td>
        <td style="text-align:left;padding:6px;font-weight:700;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r.proveedor)}">${esc(r.proveedor)}</td>
        <td style="text-align:left;padding:6px;color:#475569">${r.dias_span > 0 ? `${fmtF(r.fecha_inicio)} → ${fmtF(r.fecha_fin)} <span class="muted">(${r.dias_span} d)</span>` : `${fmtF(r.fecha_inicio)} <span class="muted">(mismo día)</span>`}</td>
        <td style="text-align:left;padding:6px;font-weight:700;color:#047857">${fmtF(r.fecha_propuesta)}</td>
        <td style="padding:6px;font-weight:700">${r.ops.length}</td>
        <td style="padding:6px;font-weight:700">${kg(r.kg_combinado)}</td>
        <td style="padding:6px;color:#475569">${r.escala_sugerida_kg != null ? kg(r.escala_sugerida_kg) + ' kg' : '—'}</td>
        <td style="padding:6px">$${n0(r.gasto_real_usd)}</td>
        <td style="padding:6px">${r.gasto_estimado_usd == null ? '—' : '$' + n0(r.gasto_estimado_usd)}</td>
        <td style="padding:6px;font-weight:800;color:${co}">${ah == null ? '—' : '$' + n0(ah)}</td>
        <td style="padding:6px;font-weight:700;color:${co}">${r.ahorro_pct == null ? '—' : pct(r.ahorro_pct)}</td>
        <td style="text-align:left;padding:6px;font-size:11px;color:#64748b">${r.base_estimacion === 'teorico' ? '📐 tabulador' : '📊 mejor tarifa del grupo'}</td></tr>${det}`;
    }).join('') + '</tbody>';
    $('tAn').querySelectorAll('button[data-cs]').forEach(bn => bn.addEventListener('click', () => {
      const det = $('tAn').querySelector(`tr.cs-det[data-det="${bn.dataset.cs}"]`);
      if (!det) return;
      const on = det.style.display === 'none';
      det.style.display = on ? '' : 'none'; bn.textContent = on ? '▾' : '▸';
    }));
  }

  async function cargarConsolidacion() {
    if (!periodo) return;
    $('cInfo').textContent = 'Analizando embarques…';
    try {
      const v = $('ventanaDias') ? ($('ventanaDias').value || 14) : 14;
      consol = KoguApi.unwrapData(await KoguApi.apiFetch(BASE + '/analisis/consolidacion?periodo=' + encodeURIComponent(periodo) + '&ventana=' + encodeURIComponent(v))) || null;
      renderConsolidacion();
    } catch (e) { KoguApi.toast(e.message, 'error'); $('cInfo').textContent = esc(e.message); }
  }

  // ── Corte "Partidas": vista plana estilo DataStage + lado venta ──
  let partidas = null, pSortKey = 'periodo', pSortDir = 'asc';
  const usd2 = (v) => (v == null ? '—' : Number(v).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

  function pSortVal(r, k) {
    switch (k) {
      case 'periodo': return String(r.periodo || '') + String(r.no_costeo || '');
      case 'pedimento': return String(r.pedimento || '');
      case 'proveedor': return String(r.proveedor || '').toLowerCase();
      case 'producto': return String(r.cve_prod || '');
      case 'lote': return String(r.lote || '');
      case 'kg': return Number(r.kg) || 0;
      case 'mp_usd': return r.mp_usd == null ? -1 : Number(r.mp_usd);
      case 'cts_real': return r.cts_ind_real_usd == null ? -1 : Number(r.cts_ind_real_usd);
      case 'costot': return r.costot_usd == null ? -1 : Number(r.costot_usd);
      case 'dif': return r.cts_ind_dif_usd == null ? -1e9 : Number(r.cts_ind_dif_usd);
      case 'pct_vend': return r.pct_vendido == null ? -1 : Number(r.pct_vendido);
      case 'margen': return r.margen_real_pct == null ? -1e9 : Number(r.margen_real_pct);
      default: return 0;
    }
  }
  function pClickSort(k) {
    if (pSortKey === k) pSortDir = pSortDir === 'asc' ? 'desc' : 'asc';
    else { pSortKey = k; pSortDir = ['periodo', 'pedimento', 'proveedor', 'producto', 'lote'].includes(k) ? 'asc' : 'desc'; }
    renderPartidas();
  }

  function renderPartidas() {
    const base = partidas || [];
    const q = filtro.trim().toLowerCase();
    let rows = q ? base.filter(r =>
      String(r.proveedor || '').toLowerCase().includes(q) || String(r.cve_prod || '').toLowerCase().includes(q) ||
      String(r.nombre || '').toLowerCase().includes(q) || String(r.lote || '').toLowerCase().includes(q) ||
      String(r.pedimento || '').toLowerCase().includes(q) || String(r.no_facc || '').includes(q) ||
      String(r.periodo || '').includes(q)) : base.slice();
    const dir = pSortDir === 'asc' ? 1 : -1;
    rows.sort((a, b2) => { const va = pSortVal(a, pSortKey), vb = pSortVal(b2, pSortKey); return va < vb ? -dir : va > vb ? dir : 0; });

    const tkg = rows.reduce((s, r) => s + (Number(r.kg) || 0), 0);
    $('cInfo').textContent = `${n0(rows.length)} partida(s) · ${kg(tkg)} kg · USD/kg al TC del pedimento · busca por periodo, pedimento, proveedor, producto, lote o factura`;
    const sarr = (k) => pSortKey === k ? (pSortDir === 'asc' ? ' ▲' : ' ▼') : '';
    const th = (k, lab, extra = '') => `<th data-psk="${k}" style="cursor:pointer;user-select:none;padding:6px;${extra}">${lab}${sarr(k)}</th>`;
    const head = `<thead><tr style="border-bottom:2px solid #e2e8f0;text-align:right">
      ${th('periodo', 'Periodo', 'text-align:left')}${th('pedimento', 'Pedimento', 'text-align:left')}
      ${th('proveedor', 'Proveedor', 'text-align:left')}<th style="text-align:left;padding:6px">Escala</th>
      <th style="text-align:left;padding:6px">Factura</th>${th('lote', 'Lote', 'text-align:left')}
      ${th('producto', 'Producto', 'text-align:left')}${th('kg', 'Kg')}
      ${th('mp_usd', 'MP<br/>USD/kg', M)}<th style="padding:6px">Flete</th><th style="padding:6px">Otros</th>
      ${th('cts_real', 'Gastos<br/>real')}<th style="padding:6px">Gastos<br/>teó.</th>${th('dif', 'Dif')}
      ${th('costot', 'CostoT<br/>USD/kg')}<th style="text-align:center;padding:6px" title="Gastos real vs teórico: dentro ≤10 % · fuera ≤30 % · revisar >30 % (arriba o abajo)">Estado</th>
      ${th('pct_vend', '% vend.')}${th('margen', 'Margen<br/>real')}</tr></thead>`;
    if (!rows.length) {
      $('tAn').innerHTML = head + `<tbody><tr><td colspan="18" style="text-align:center;padding:16px;color:var(--muted)">${base.length ? 'Sin coincidencias.' : 'Sin partidas. Reconcilia el periodo primero.'}</td></tr></tbody>`;
      $('tAn').querySelectorAll('th[data-psk]').forEach(h => h.addEventListener('click', () => pClickSort(h.dataset.psk)));
      return;
    }
    $('tAn').innerHTML = head + '<tbody>' + rows.map((r) => {
      const dif = r.cts_ind_dif_usd == null ? null : Number(r.cts_ind_dif_usd);
      const marg = r.margen_real_pct == null ? null : Number(r.margen_real_pct);
      const margCo = marg == null ? '#94a3b8' : marg < 0 ? '#991b1b' : '#166534';
      const est = CC.estadoGastos({ resultado: r.resultado, real: r.cts_ind_real_usd, teo: r.cts_ind_teorico_usd });
      return `<tr style="border-bottom:1px solid #f1f5f9;text-align:right${marg != null && marg < 0 ? ';background:#fdf2f4' : ''}">
        <td style="text-align:left;padding:5px 6px;color:#64748b">${esc(r.periodo)}</td>
        <td style="text-align:left;padding:5px 6px;font-weight:700">${esc(r.pedimento || r.no_costeo)}</td>
        <td style="text-align:left;padding:5px 6px;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r.proveedor)}">${esc(r.proveedor)}</td>
        <td style="text-align:left;padding:5px 6px;font-size:11px;color:#475569">${r.escala_kg != null ? kg(r.escala_kg) + ' kg' : '—'}</td>
        <td style="text-align:left;padding:5px 6px;color:#475569">${esc(r.no_facc ?? '—')}</td>
        <td style="text-align:left;padding:5px 6px;color:#64748b">${esc(r.lote || '—')}</td>
        <td style="text-align:left;padding:5px 6px"><strong>${esc(r.cve_prod)}</strong><div class="muted" style="font-size:10px;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r.nombre)}">${esc(r.nombre)}</div></td>
        <td style="padding:5px 6px;font-weight:700">${kg(r.kg)}</td>
        <td style="padding:5px 6px;${M}">${usd2(r.mp_usd)}</td>
        <td style="padding:5px 6px;color:#475569">${usd2(r.flete_usd)}</td>
        <td style="padding:5px 6px;color:#475569">${usd2(r.otros_usd)}</td>
        <td style="padding:5px 6px;font-weight:700">${usd2(r.cts_ind_real_usd)}</td>
        <td style="padding:5px 6px;color:#b45309">${usd2(r.cts_ind_teorico_usd)}</td>
        <td style="padding:5px 6px;font-weight:700;color:${dif == null ? '#94a3b8' : CC.color(est).co}">${usd2(dif)}</td>
        <td style="padding:5px 6px;font-weight:800">${usd2(r.costot_usd)}</td>
        <td style="text-align:center;padding:5px 6px">${estChip(est)}</td>
        <td style="padding:5px 6px;color:#475569">${r.pct_vendido == null ? '—' : pct(r.pct_vendido)}</td>
        <td style="padding:5px 6px;font-weight:700;color:${margCo}">${marg == null ? '—' : pct(marg)}</td></tr>`;
    }).join('') + '</tbody>';
    $('tAn').querySelectorAll('th[data-psk]').forEach(h => h.addEventListener('click', () => pClickSort(h.dataset.psk)));
  }

  async function cargarPartidas() {
    if (!periodo) return;
    $('cInfo').textContent = 'Cargando partidas…';
    try {
      partidas = KoguApi.unwrapData(await KoguApi.apiFetch(BASE + '/analisis/partidas?periodo=' + encodeURIComponent(periodo))) || [];
      renderPartidas();
    } catch (e) { KoguApi.toast(e.message, 'error'); $('cInfo').textContent = esc(e.message); }
  }

  function render() {
    if ($('ventanaWrap')) $('ventanaWrap').style.display = corte === 'consolidacion' ? 'inline-flex' : 'none';
    // El toggle Composición/Control solo aplica a los cortes agregados con teórico.
    const aggCorte = !(corte === 'partidas' || corte === 'consolidacion');
    if ($('vistaTog')) $('vistaTog').style.display = aggCorte ? 'inline-flex' : 'none';
    if (aggCorte && $('vComp')) {
      const on = (id, act) => { const el = $(id); if (!el) return; el.style.background = act ? '#0891b2' : ''; el.style.color = act ? '#fff' : ''; el.style.fontWeight = act ? '700' : ''; };
      on('vGas', vista === 'gastos'); on('vComp', vista === 'composicion'); on('vCtrl', vista === 'control');
      const det = vista !== 'gastos' || verDetalle;
      $('vDet').style.display = det ? 'inline' : 'none';
      $('vMas').textContent = det ? 'Ocultar detalle ◂' : 'Ver detalle ▸';
    }
    if ($('legGmp')) $('legGmp').style.display = (aggCorte && vista === 'composicion') ? '' : 'none';
    if (corte === 'partidas' || corte === 'consolidacion') {
      document.querySelectorAll('button[data-c]').forEach(bn => {
        const on = bn.dataset.c === corte;
        bn.className = 'btn ' + (on ? 'primary' : 'ghost');
        bn.style.background = on ? '#0891b2' : '';
      });
      if (corte === 'consolidacion') {
        if ($('anQ')) $('anQ').placeholder = '🔍 Proveedor o pedimento…';
        if (consol === null) { cargarConsolidacion(); } else { renderConsolidacion(); }
      } else {
        if ($('anQ')) $('anQ').placeholder = '🔍 Pedimento, proveedor, producto, lote, factura…';
        if (partidas === null) { cargarPartidas(); } else { renderPartidas(); }
      }
      return;
    }
    document.querySelectorAll('button[data-c]').forEach(bn => {
      const on = bn.dataset.c === corte;
      bn.className = 'btn ' + (on ? 'primary' : 'ghost');
      bn.style.background = on ? '#0891b2' : '';
    });
    const meta = CORTES[corte];
    const expand = true;
    const perCol = periodo === 'ACUM'; // con un solo mes, Periodos repetiría el mismo valor
    if ($('anQ')) $('anQ').placeholder = `🔍 Buscar ${meta.lab.toLowerCase()}…`;
    const base = (data && data[corte]) || [];
    const q = filtro.trim().toLowerCase();
    let rows = q ? base.filter(r => String(r.grupo || '').toLowerCase().includes(q) || String(r.nombre || '').toLowerCase().includes(q) || String(r.proveedor || '').toLowerCase().includes(q)) : base.slice();
    const dir = sortDir === 'asc' ? 1 : -1;
    if (sortKey === 'estado') rows = CC.ordenarControl(rows);
    else rows.sort((a, b) => { const va = sortVal(a, sortKey), vb = sortVal(b, sortKey); return va < vb ? -dir : va > vb ? dir : 0; });
    const hint = corte === 'productos' ? ' · expande un producto → operaciones por escala'
      : corte === 'escalas' ? ' · expande una escala → operaciones por proveedor'
        : ' · expande un proveedor → sus operaciones';
    const esCtrl = vista === 'control';
    const esGas = vista === 'gastos';
    const leyendaVista = esGas
      ? ' · Control de gastos: flete internacional + gastos nacionales, real/kg vs teórico/kg, sobre los kg con teórico. Ordenado por estado (revisar primero) y kg.'
      : esCtrl
      ? ' · DDP vs teórico (detalle): la mercancía casi siempre empata y pesa más que los gastos, así que diluye su desviación — un "dentro" aquí NO significa gastos en control (eso es Control de gastos). DDP real/kg vs teórico/kg. La mercancía (MP) se compara solo en líneas del producto de su costeo (misma raíz de clave); si cubre menos del 50 % de los kg, el DDP queda "MP parcial" y la señal se lee en la columna MP vs teó. Desv >±30% = revisar (posible teórico desactualizado o costo no capturado).'
      : ' · costo total = mercancía + gastos + arancel (DDP puesto en almacén)';
    $('cInfo').textContent = `${n0(rows.length)} de ${n0(base.length)} ${meta.lab.toLowerCase()}(s)${leyendaVista}${hint}`;
    const sarr = (k) => sortKey === k ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';
    const th = (k, lab, extra = '') => `<th data-sk="${k}" style="cursor:pointer;user-select:none;padding:6px;${extra}">${lab}${sarr(k)}</th>`;
    const metricHead = esGas
      ? `${th('g_real', 'Gastos real/kg')}${th('g_teo', 'Gastos teó/kg')}${th('g_desv', 'Desv vs teó')}${th('estado', 'Estado', 'text-align:center')}${th('sin_teo', '<span title="Kg del grupo sin costeo teórico comparable">Sin teórico</span>')}<th style="text-align:left;padding:6px">Lectura</th>`
      : esCtrl
      ? `${th('real_ddp', 'DDP real/kg')}${th('teo_ddp', 'DDP teó/kg')}${th('desv', 'Desv vs teó')}<th style="padding:6px">Estado</th>${th('mp_desv', 'MP vs teó', M)}`
      : `${th('mp_kg', 'Mercancía/kg', M)}${th('gastos_kg', 'Gastos/kg')}${th('ddp_kg', '<span title="Costo total puesto en almacén (DDP) = mercancía + gastos + arancel. Viene del costo total de SAI al TC del pedimento.">Costo total/kg</span>')}${th('gmp', 'Gastos/MP', M)}`;
    const nMetric = esGas ? 6 : esCtrl ? 5 : 4;
    const head = `<thead><tr style="border-bottom:2px solid #e2e8f0;text-align:right">
      ${expand ? '<th style="width:24px"></th>' : ''}
      ${th('grupo', esc(meta.lab), 'text-align:left')}${meta.nombre ? th('nombre', 'Nombre', 'text-align:left') : ''}${meta.prov ? th('proveedor', 'Proveedor', 'text-align:left') : ''}
      ${perCol ? th('periodo', 'Periodos', 'text-align:left') : ''}${th('ops', 'Ops')}${th('kg', 'Kg')}${esGas ? '' : th('costo_usd', '<span title="Costo total puesto en almacén (DDP) = mercancía + gastos + arancel. Viene del costo total de SAI al TC del pedimento.">Costo total USD</span>')}
      ${metricHead}</tr></thead>`;
    const ncol = (esGas ? 4 : 5) - (perCol ? 0 : 1) + nMetric + (meta.nombre ? 1 : 0) + (meta.prov ? 1 : 0) + (expand ? 1 : 0);
    if (!rows.length) { $('tAn').innerHTML = head + `<tbody><tr><td colspan="${ncol}" style="text-align:center;padding:16px;color:var(--muted)">${base.length ? 'Sin coincidencias.' : 'Sin datos. Reconcilia el periodo primero.'}</td></tr></tbody>`; $('tAn').querySelectorAll('th[data-sk]').forEach(h => h.addEventListener('click', () => clickSort(h.dataset.sk))); return; }
    $('tAn').innerHTML = head + '<tbody>' + rows.map((r, idx) => {
      const kgv = Number(r.kg) || 0;
      const det = expand ? `<tr class="op-det" data-det="${idx}" style="display:none"><td colspan="${ncol}" style="padding:0 6px 10px 30px;background:#fafcff"></td></tr>` : '';
      let metricCells;
      if (esGas) {
        const g = CC.filaGastos(r);
        const st = g.sinTeoKg > 0
          ? `<td style="padding:6px;color:#64748b">${kg(g.sinTeoKg)} kg<div class="muted" style="font-size:10px">${pct(g.sinTeoPct)}</div></td>`
          : `<td style="padding:6px;color:#94a3b8">—</td>`;
        if (g.motivo === 'sin_teorico') {
          metricCells = `<td style="padding:6px;color:#94a3b8" colspan="3">— sin teórico comparable —</td><td style="padding:6px;text-align:center">${CC.chip('sin_teorico')}</td>${st}<td style="padding:6px;text-align:left;font-size:11px;color:#475569;max-width:240px;white-space:normal">${esc(CC.lectura(g))}</td>`;
        } else {
          const fl = g.signo === 'sobre' ? '↑' : g.signo === 'bajo' ? '↓' : '';
          metricCells = `<td style="padding:6px">$${usd4(g.real)}</td>
        <td style="padding:6px;color:#64748b">$${usd4(g.teo)}</td>
        <td style="padding:6px;font-weight:700;color:#334155" title="El color del estado lo lleva el chip; ↑/↓ = real sobre/bajo el teórico">${fl} ${CC.pct(g.desv)}</td>
        <td style="padding:6px;text-align:center">${CC.chip(g.estado)}</td>${st}<td style="padding:6px;text-align:left;font-size:11px;color:#475569;max-width:240px;white-space:normal">${esc(CC.lectura(g))}</td>`;
        }
      } else if (esCtrl) {
        const kgc = Number(r.kg_cmp) || 0;
        const c = ctl(r), d = c.ddp;
        const cob = Math.round(c.cobMp * 100);
        const mpCell = c.mp
          ? `<td style="padding:6px;${M}" title="MP real $${usd4(c.mp.real)}/kg vs EXW $${usd4(c.mp.teo)}/kg · sobre ${kg(c.mp.kg)} de ${kg(kgc)} kg (${cob}%)"><span style="font-weight:700;color:${CC.color(c.mp.estado).co}">${CC.pct(c.mp.desv)}</span> ${CC.chip(c.mp.estado)}<div class="muted" style="font-size:10px">sobre ${cob}% kg</div></td>`
          : `<td style="padding:6px;color:#94a3b8;${M}">${kgc > 0 ? 'sin teórico' : '—'}</td>`;
        if (d.motivo === 'sin_teorico') {
          metricCells = `<td style="padding:6px;color:#94a3b8" colspan="3">— sin teórico comparable —</td><td style="padding:6px;text-align:center">${CC.chip(null)}</td>${mpCell}`;
        } else if (d.motivo === 'mp_sin_teorico') {
          metricCells = `<td style="padding:6px;color:#94a3b8" colspan="3" title="Ninguna línea real es del producto de su costeo: la mercancía no se compara contra otro producto.">— MP sin teórico —</td><td style="padding:6px;text-align:center">${CC.chip(null)}</td>${mpCell}`;
        } else {
          const e = CC.color(d.estado);
          const tip = d.estado === 'parcial'
            ? `La mercancía comparable cubre solo ${cob}% de los kg: el DDP no recibe estado. Lee la señal en MP vs teó.`
            : `Mercancía comparable sobre ${kg(r.kg_mp_cmp)} de ${kg(kgc)} kg (${cob}%)`;
          metricCells = `<td style="padding:6px" title="${tip}">$${usd4(d.real)}${cob < 100 ? `<div class="muted" style="font-size:10px">MP sobre ${cob}% kg</div>` : ''}</td>
        <td style="padding:6px;color:#64748b">$${usd4(d.teo)}</td>
        <td style="padding:6px;font-weight:700;color:${e.co}">${CC.pct(d.desv)}</td>
        <td style="padding:6px;text-align:center">${CC.chip(d.estado, tip)}</td>${mpCell}`;
        }
      } else {
        const mpKg = kgv > 0 ? Number(r.mp_usd) / kgv : null;
        const gKg = kgv > 0 ? Number(r.gastos_usd) / kgv : null;
        const ddpKg = kgv > 0 ? Number(r.costo_usd) / kgv : null;
        metricCells = `<td style="padding:6px;${M}">$${usd4(mpKg)}</td>
        <td style="padding:6px">$${usd4(gKg)}</td>
        <td style="padding:6px">$${usd4(ddpKg)}</td>
        <td style="padding:6px">${gmpPill(r.gmp == null ? null : Number(r.gmp))}</td>`;
      }
      return `<tr style="border-bottom:1px solid #f1f5f9;text-align:right">
        ${expand ? `<td style="text-align:center;padding:6px"><button class="btn ghost" data-op="${idx}" title="Ver operaciones" style="padding:0 6px;font-size:12px;line-height:1.4">▸</button></td>` : ''}
        <td style="text-align:left;padding:6px;font-weight:700">${esc(r.grupo)}</td>
        ${meta.nombre ? `<td style="text-align:left;padding:6px">${esc(r.nombre || '')}</td>` : ''}
        ${meta.prov ? `<td style="text-align:left;padding:6px">${esc(r.proveedor || '—')}</td>` : ''}
        ${perCol ? `<td style="text-align:left;padding:6px;color:#475569;white-space:nowrap">${esc(perLbl(r))}</td>` : ''}
        <td style="padding:6px">${n0(r.ops)}</td>
        <td style="padding:6px">${kg(r.kg)}</td>
        ${esGas ? '' : `<td style="padding:6px;font-weight:700">$${n0(r.costo_usd)}</td>`}
        ${metricCells}</tr>${det}`;
    }).join('') + '</tbody>';
    if (expand) $('tAn').querySelectorAll('button[data-op]').forEach(bn => bn.addEventListener('click', () => toggleOps(bn, rows[+bn.dataset.op])));
    $('tAn').querySelectorAll('th[data-sk]').forEach(h => h.addEventListener('click', () => clickSort(h.dataset.sk)));
  }

  function sortVal(r, key) {
    const kgv = Number(r.kg) || 0;
    switch (key) {
      case 'grupo': return String(r.grupo || '').toLowerCase();
      case 'nombre': return String(r.nombre || '').toLowerCase();
      case 'proveedor': return String(r.proveedor || '').toLowerCase();
      case 'ops': return Number(r.ops) || 0;
      case 'kg': return kgv;
      case 'costo_usd': return Number(r.costo_usd) || 0;
      case 'mp_kg': return kgv > 0 ? Number(r.mp_usd) / kgv : 0;
      case 'gastos_kg': return kgv > 0 ? Number(r.gastos_usd) / kgv : 0;
      case 'ddp_kg': return kgv > 0 ? Number(r.costo_usd) / kgv : 0;
      case 'gmp': return r.gmp == null ? -1 : Number(r.gmp);
      case 'uti': return r.uti == null ? -1 : Number(r.uti);
      case 'periodo': return String(r.periodo_min || '');
      case 'real_ddp': { const v = realDdpKg(r); return v == null ? -1 : v; }
      case 'teo_ddp': { const v = teoDdpKg(r); return v == null ? -1 : v; }
      case 'desv': { const v = ctl(r).ddp.desv; return v == null ? -1e9 : v; }
      case 'mp_desv': { const m = ctl(r).mp; return m && m.desv != null ? m.desv : -1e9; }
      case 'g_real': { const v = CC.filaGastos(r).real; return v == null ? -1 : v; }
      case 'g_teo': { const v = CC.filaGastos(r).teo; return v == null ? -1 : v; }
      case 'g_desv': { const v = CC.filaGastos(r).desv; return v == null ? -1e9 : v; }
      case 'sin_teo': return CC.filaGastos(r).sinTeoPct;
      default: return 0;
    }
  }
  function clickSort(k) {
    if (k === 'estado') { sortKey = 'estado'; sortDir = 'desc'; render(); return; }
    if (sortKey === k) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
    else { sortKey = k; sortDir = (k === 'grupo' || k === 'nombre') ? 'asc' : 'desc'; }
    render();
  }

  const opsCache = {};
  const resChip = (r) => {
    const map = { DentroBanda: ['#dcfce7', '#166534', 'Dentro'], SobreTabulador: ['#fee2e2', '#991b1b', '↑ Sobre'], BajoTabulador: ['#dbeafe', '#1e40af', '↓ Bajo'], SinTeorico: ['#f1f5f9', '#475569', 'Sin teórico'], SinProveedor: ['#f3e8ff', '#6b21a8', 'Sin prov'], SinDatos: ['#fef9c3', '#854d0e', 'Sin datos'], FueraDeEscala: ['#dbeafe', '#1e40af', 'Fuera de escala'] };
    const m = map[r] || map.SinDatos;
    return `<span style="background:${m[0]};color:${m[1]};font-size:11px;font-weight:700;padding:1px 8px;border-radius:999px">${m[2]}</span>`;
  };
  // Estado por la regla única (comex-control.js); sin comparación, su motivo.
  const estChip = (k) => (['dentro', 'fuera', 'revisar'].includes(k) ? CC.chip(k) : resChip(k));

  const opFila = (o) => {
    const k = Number(o.kg) || 0;
    return `<tr style="border-bottom:1px solid #f1f5f9;text-align:right">
      <td style="text-align:left;padding:4px 6px;font-weight:700">${esc(o.pedimento || o.no_costeo)}</td>
      <td style="text-align:left;padding:4px 6px;color:#475569">${esc(o.periodo || '—')}</td>
      <td style="padding:4px 6px">${o.escala_kg != null ? kg(o.escala_kg) + ' kg' : '—'}</td>
      <td style="padding:4px 6px">${kg(o.kg)}</td>
      <td style="padding:4px 6px;font-weight:700">$${n0(o.costo_usd)}</td>
      <td style="padding:4px 6px;${M}">$${usd4(k > 0 ? Number(o.mp_usd) / k : null)}</td>
      <td style="padding:4px 6px">$${usd4(k > 0 ? Number(o.gastos_usd) / k : null)}</td>
      <td style="padding:4px 6px">$${usd4(k > 0 ? Number(o.costo_usd) / k : null)}</td>
      <td style="padding:4px 6px">${gmpPill(o.gmp == null ? null : Number(o.gmp))}</td>
      <td style="text-align:center;padding:4px 6px">${estChip(CC.estadoGastos({ resultado: o.resultado, real: o.gastos_real_cmp, teo: o.teo_flete == null && o.teo_otros == null ? null : (Number(o.teo_flete) || 0) + (Number(o.teo_otros) || 0) }))}</td></tr>`;
  };
  const opHead = `<thead><tr style="border-bottom:1px solid #e2e8f0;text-align:right;color:#64748b">
    <th style="text-align:left;padding:4px 6px">Pedimento</th><th style="text-align:left;padding:4px 6px">Periodo</th><th>Escala</th><th>Kg</th><th title="Costo total puesto en almacén (DDP) = mercancía + gastos + arancel. Viene del costo total de SAI al TC del pedimento.">Costo total USD</th>
    <th style="${M};padding:4px 6px">Mercancía/kg</th><th>Gastos/kg</th><th title="Costo total puesto en almacén (DDP) = mercancía + gastos + arancel. Viene del costo total de SAI al TC del pedimento.">Costo total/kg</th>
    <th style="${M};padding:4px 6px">Gastos/MP</th><th style="text-align:center;padding:4px 6px" title="Gastos real vs teórico: dentro ≤10 % · fuera ≤30 % · revisar >30 % (arriba o abajo)">Estado</th></tr></thead>`;

  // Detalle por operación en la vista CONTROL: cada pedimento contra su teórico,
  // con la misma regla que la fila agregada (comex-control.js). Gastos =
  // flete int'l + nacionales; MP solo en líneas del producto de su costeo.
  const ctlOp = (o) => CC.control({ kg: o.kg_cmp, kgMp: o.kg_mp_cmp, mpReal: o.mp_real_mp_cmp, mpTeo: o.teo_mp,
    gastosReal: o.gastos_real_cmp, gastosTeo: Number(o.teo_flete) + Number(o.teo_otros) });
  // El número va en tono neutro; el color del estado lo lleva el chip.
  const flecha = (d) => (d > 0 ? '↑ ' : d < 0 ? '↓ ' : '');
  const celEst = (d, est, extra = '') => `<td style="padding:4px 6px;white-space:nowrap"><span style="font-weight:700;color:#334155">${flecha(d)}${CC.pct(d)}</span> ${CC.chip(est)}${extra}</td>`;
  // Escalón de gasto por operación (flete / nacionales / total): desv + chip y real vs teórico.
  const celEsc = (x) => (!x ? `<td style="padding:4px 6px;color:#94a3b8">—</td>` : x.real == null
    ? `<td style="padding:4px 6px;color:#94a3b8" title="El detalle no trae este bloque real">— <div class="muted" style="font-size:10px">teó $${usd4(x.teo)}</div></td>`
    : celEst(x.desv, x.estado, `<div class="muted" style="font-size:10px">$${usd4(x.real)} vs $${usd4(x.teo)}</div>`));
  const celLec = (txt) => `<td style="padding:4px 6px;text-align:left;font-size:11px;color:#475569;max-width:240px;white-space:normal">${esc(txt)}</td>`;
  // arr = operaciones del mismo grupo del drill-down (contexto para la Lectura).
  const opFilaCtl = (o, _i, arr) => {
    const kgc = Number(o.kg_cmp) || 0;
    const ini = `<tr style="border-bottom:1px solid #f1f5f9;text-align:right">
      <td style="text-align:left;padding:4px 6px;font-weight:700">${esc(o.pedimento || o.no_costeo)}</td>
      <td style="text-align:left;padding:4px 6px;color:#475569">${esc(o.periodo || '—')}</td>
      <td style="padding:4px 6px">${o.escala_kg != null ? kg(o.escala_kg) + ' kg' : '—'}</td>
      <td style="padding:4px 6px">${kg(o.kg)}</td>
      <td style="padding:4px 6px;font-weight:700">$${n0(o.costo_usd)}</td>`;
    const g = CC.filaGastos(o);
    if (!(kgc > 0)) return ini + `<td colspan="5" style="padding:4px 6px;color:#94a3b8;text-align:center">— sin teórico comparable (${esc(o.resultado || 's/d')}) —</td>${celLec(CC.lectura(g))}</tr>`;
    const gOp = CC.gastosOp(o);
    const lec = CC.lectura(g, { hermanos: (arr || []).map(CC.filaGastos) });
    const c = ctlOp(o), cob = Math.round(c.cobMp * 100);
    const mpCel = c.mp
      ? celEst(c.mp.desv, c.mp.estado, `<div class="muted" style="font-size:10px" title="MP real $${usd4(c.mp.real)}/kg vs EXW $${usd4(c.mp.teo)}/kg">$${usd4(c.mp.real)} vs $${usd4(c.mp.teo)}${cob < 100 ? ` · sobre ${cob}% kg` : ''}</div>`)
      : `<td style="padding:4px 6px;color:#94a3b8" title="Ninguna línea de esta operación es del producto de su costeo">sin línea propia</td>`;
    const ddpCel = c.ddp.real == null ? `<td style="padding:4px 6px;color:#94a3b8">—</td>` : celEst(c.ddp.desv, c.ddp.estado);
    return ini + `${celEsc(gOp && gOp.flete)}${celEsc(gOp && gOp.nacionales)}${celEsc(gOp && gOp.total)}${mpCel}${ddpCel}${celLec(lec)}</tr>`;
  };
  const opHeadCtl = `<thead><tr style="border-bottom:1px solid #e2e8f0;text-align:right;color:#64748b">
    <th style="text-align:left;padding:4px 6px">Pedimento</th><th style="text-align:left;padding:4px 6px">Periodo</th><th>Escala</th><th>Kg</th><th title="Costo total puesto en almacén (DDP) = mercancía + gastos + arancel. Viene del costo total de SAI al TC del pedimento.">Costo total USD</th>
    <th title="Flete internacional (prorrateo por cantidad en SAI): real vs teórico">Flete int'l</th><th title="Gastos nacionales (prorrateo por peso en SAI): real vs teórico">Gastos nacionales</th><th>Gastos vs teó</th><th style="${M};padding:4px 6px">MP vs teó</th><th>DDP vs teó</th><th style="text-align:left;padding:4px 6px">Lectura</th></tr></thead>`;

  // Desglose por modo de transporte (aéreo / marítimo) del proveedor. Solo se
  // muestra si hay más de un modo — separa promedios que mezclan aéreo y marítimo.
  const MODO_INFO = { maritimo: ['🚢', 'Marítimo'], aereo: ['✈️', 'Aéreo'], terrestre: ['🚚', 'Terrestre'], general: ['📦', 'Sin modo'] };
  function modoSummary(ops) {
    const g = {};
    ops.forEach(o => {
      const m = o.transporte || 'general';
      const x = (g[m] = g[m] || { n: 0, kg: 0, costo: 0, mp: 0, gastos: 0, otros: 0 });
      x.n++; x.kg += Number(o.kg) || 0; x.costo += Number(o.costo_usd) || 0;
      x.mp += Number(o.mp_usd) || 0; x.gastos += Number(o.gastos_usd) || 0; x.otros += Number(o.otros_usd) || 0;
    });
    const order = ['maritimo', 'aereo', 'terrestre', 'general'];
    const modos = Object.keys(g).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    if (modos.length < 2) return ''; // con un solo modo no aporta
    const filas = modos.map(m => {
      const x = g[m]; const [ic, lab] = MODO_INFO[m] || ['📦', m];
      const mpKg = x.kg > 0 ? x.mp / x.kg : null, gKg = x.kg > 0 ? x.gastos / x.kg : null, ddpKg = x.kg > 0 ? x.costo / x.kg : null;
      const gmp = x.mp > 0 ? x.gastos / x.mp : null;
      const flete = x.gastos - x.otros;
      const uti = (x.mp + flete) > 0 ? x.otros / (x.mp + flete) : null;
      return `<tr style="border-bottom:1px solid #eef2f7;text-align:right;background:#fbfdff">
        <td style="text-align:left;padding:5px 6px;font-weight:700">${ic} ${lab} <span style="color:#94a3b8;font-weight:400">· ${x.n} op(s)</span></td>
        <td style="padding:5px 6px">${kg(x.kg)}</td>
        <td style="padding:5px 6px;font-weight:700">$${n0(x.costo)}</td>
        <td style="padding:5px 6px;${M}">$${usd4(mpKg)}</td>
        <td style="padding:5px 6px">$${usd4(gKg)}</td>
        <td style="padding:5px 6px">$${usd4(ddpKg)}</td>
        <td style="padding:5px 6px">${gmpPill(gmp)}</td></tr>`;
    }).join('');
    const head = `<thead><tr style="border-bottom:1px solid #e2e8f0;text-align:right;color:#64748b">
      <th style="text-align:left;padding:4px 6px">Modo</th><th>Kg</th><th title="Costo total puesto en almacén (DDP) = mercancía + gastos + arancel. Viene del costo total de SAI al TC del pedimento.">Costo total USD</th>
      <th style="${M};padding:4px 6px">Mercancía/kg</th><th>Gastos/kg</th><th title="Costo total puesto en almacén (DDP) = mercancía + gastos + arancel. Viene del costo total de SAI al TC del pedimento.">Costo total/kg</th>
      <th style="${M};padding:4px 6px">Gastos/MP</th></tr></thead>`;
    return `<div style="margin-bottom:10px">
      <div style="font-weight:700;color:#334155;font-size:11.5px;margin-bottom:3px">Desglose por modo de transporte</div>
      <table class="table" style="width:100%;font-size:12px;font-variant-numeric:tabular-nums">${head}<tbody>${filas}</tbody></table></div>`;
  }

  async function toggleOps(bn, row) {
    const idx = bn.dataset.op;
    const det = $('tAn').querySelector(`tr.op-det[data-det="${idx}"]`);
    if (!det) return;
    if (det.style.display !== 'none') { det.style.display = 'none'; bn.textContent = '▸'; return; }
    det.style.display = ''; bn.textContent = '▾';
    const cell = det.firstElementChild;
    const esCtrlOp = vista !== 'composicion';
    const key = vista + '|' + corte + '|' + periodo + '|' + row.grupo;
    const OH = esCtrlOp ? opHeadCtl : opHead, OF = esCtrlOp ? opFilaCtl : opFila;
    if (opsCache[key]) { cell.innerHTML = opsCache[key]; return; }
    cell.innerHTML = '<div style="padding:8px;color:var(--muted);font-size:12px">Cargando operaciones…</div>';
    try {
      let url, groupBy = null;
      if (corte === 'productos') { url = BASE + '/analisis/operaciones-producto?periodo=' + encodeURIComponent(periodo) + '&producto=' + encodeURIComponent(row.grupo); groupBy = 'escala'; }
      else if (corte === 'escalas') { url = BASE + '/analisis/operaciones-escala?periodo=' + encodeURIComponent(periodo) + '&escala=' + encodeURIComponent(row.grupo); groupBy = 'proveedor'; }
      else { url = BASE + '/analisis/operaciones?periodo=' + encodeURIComponent(periodo) + '&proveedor=' + encodeURIComponent(row.grupo); }
      const ops = KoguApi.unwrapData(await KoguApi.apiFetch(url)) || [];
      if (!ops.length) { cell.innerHTML = '<div style="padding:8px;color:var(--muted);font-size:12px">Sin operaciones.</div>'; return; }
      let html;
      if (groupBy) {
        const grupos = {};
        ops.forEach(o => {
          const g = groupBy === 'escala' ? (o.escala_kg != null ? String(o.escala_kg) : '— sin escala') : (o.proveedor || '—');
          (grupos[g] = grupos[g] || []).push(o);
        });
        const claves = groupBy === 'escala'
          ? Object.keys(grupos).sort((a, b) => (parseFloat(a) || 1e9) - (parseFloat(b) || 1e9))
          : Object.keys(grupos).sort((a, b) => grupos[b].reduce((s, o) => s + (Number(o.costo_usd) || 0), 0) - grupos[a].reduce((s, o) => s + (Number(o.costo_usd) || 0), 0));
        html = claves.map(g => {
          const lista = grupos[g];
          const sk = lista.reduce((a, o) => a + (Number(o.kg) || 0), 0);
          const su = lista.reduce((a, o) => a + (Number(o.costo_usd) || 0), 0);
          const etq = groupBy === 'escala' ? (g === '— sin escala' ? g : 'Escala ' + kg(g) + ' kg') : g;
          return `<div style="margin-top:8px">
            <div style="display:flex;justify-content:space-between;gap:8px;background:#eef6ff;color:#1e3a8a;font-weight:700;font-size:12px;padding:4px 8px;border-radius:6px">
              <span>${esc(etq)} · ${lista.length} op(s)</span><span style="white-space:nowrap">${kg(sk)} kg · $${n0(su)} USD</span></div>
            <table class="table" style="width:100%;font-size:12px;font-variant-numeric:tabular-nums">${OH}<tbody>${lista.map(OF).join('')}</tbody></table>
          </div>`;
        }).join('');
      } else {
        html = (esCtrlOp ? '' : modoSummary(ops)) + `<table class="table" style="width:100%;font-size:12px;font-variant-numeric:tabular-nums;margin-top:4px">${OH}<tbody>${ops.map(OF).join('')}</tbody></table>`;
      }
      opsCache[key] = html; cell.innerHTML = html;
    } catch (e) { cell.innerHTML = `<div style="padding:8px;color:#991b1b;font-size:12px">${esc(e.message)}</div>`; }
  }

  async function cargarPeriodos() {
    try {
      const rows = KoguApi.unwrapData(await KoguApi.apiFetch(BASE + '/reconciliacion/periodos')) || [];
      const sel = $('periodo');
      if (!rows.length) { sel.innerHTML = '<option value="">— sin periodos reconciliados —</option>'; $('expBtn').disabled = true; return; }
      // Solo periodos con operaciones analizables; el resto, deshabilitado con su motivo (comex-control.js).
      const ops = CC.opcionesPeriodo(rows);
      sel.innerHTML = ops.map(o => `<option value="${esc(o.value)}"${o.disabled ? ' disabled' : ''}>${esc(o.label)}</option>`).join('');
      const ini = ops.find(o => !o.disabled);
      if (!ini) { sel.insertAdjacentHTML('afterbegin', '<option value="" selected>— sin periodos reconciliados —</option>'); $('expBtn').disabled = true; return; }
      $('expBtn').disabled = false;
      sel.value = ini.value;
      periodo = sel.value; cargar();
    } catch (e) { KoguApi.toast(e.message, 'error'); }
  }

  async function cargar() {
    if (!periodo) return;
    try {
      data = KoguApi.unwrapData(await KoguApi.apiFetch(BASE + '/analisis?periodo=' + encodeURIComponent(periodo))) || {};
      render();
    } catch (e) { KoguApi.toast(e.message, 'error'); }
  }

  async function exportar() {
    if (!periodo) return KoguApi.toast('Elige un periodo.', 'error');
    $('expBtn').disabled = true; const t = $('expBtn').textContent; $('expBtn').textContent = '⏳ Generando…';
    try {
      // En el corte Partidas exporta la vista plana (estilo DataStage); en los
      // demás cortes, el análisis de 3 hojas.
      const esPartidas = corte === 'partidas';
      const path = esPartidas ? '/analisis/partidas/export' : '/analisis/export';
      const res = await KoguApi.authFetchRaw(BASE + path + '?periodo=' + encodeURIComponent(periodo));
      if (!res.ok) throw new Error('No se pudo generar el Excel');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const suf = periodo === 'ACUM' ? 'acumulado' : periodo;
      a.href = url; a.download = esPartidas ? `Partidas_Comex_${suf}.xlsx` : `Analisis_Comex_${suf}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch (e) { KoguApi.toast(e.message, 'error'); }
    finally { $('expBtn').disabled = false; $('expBtn').textContent = t; }
  }

  $('periodo').addEventListener('change', () => {
    periodo = $('periodo').value; partidas = null; consol = null;
    if (corte === 'partidas') { cargarPartidas(); }
    else if (corte === 'consolidacion') { cargarConsolidacion(); }
    else { cargar(); }
  });
  $('ventanaDias').addEventListener('change', () => { consol = null; if (corte === 'consolidacion') cargarConsolidacion(); });
  document.querySelectorAll('button[data-c]').forEach(bn => bn.addEventListener('click', () => { corte = bn.dataset.c; filtro = ''; if ($('anQ')) $('anQ').value = ''; sortKey = sortIni(); sortDir = 'desc'; render(); }));
  // Al cambiar de vista vuelve al orden por omisión de esa vista (las claves de
  // orden son propias de cada vista).
  const setVista = (v) => { vista = v; sortKey = sortIni(); sortDir = 'desc'; render(); };
  if ($('vGas')) $('vGas').addEventListener('click', () => { verDetalle = false; setVista('gastos'); });
  if ($('vMas')) $('vMas').addEventListener('click', () => { if (vista !== 'gastos' || verDetalle) { verDetalle = false; setVista('gastos'); } else { verDetalle = true; render(); } });
  if ($('vComp')) $('vComp').addEventListener('click', () => setVista('composicion'));
  if ($('vCtrl')) $('vCtrl').addEventListener('click', () => setVista('control'));
  let anQTimer = null;
  $('anQ').addEventListener('input', (e) => { clearTimeout(anQTimer); anQTimer = setTimeout(() => { filtro = e.target.value; if (corte === 'partidas') renderPartidas(); else if (corte === 'consolidacion') renderConsolidacion(); else render(); }, 180); });
  $('expBtn').addEventListener('click', exportar);
  KoguShell.subscribeEmpresaActivaChange(() => { data = null; partidas = null; consol = null; $('periodo').innerHTML = ''; cargarPeriodos(); });
  cargarPeriodos();
});
