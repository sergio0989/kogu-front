document.addEventListener('DOMContentLoaded', async () => {
  const PAGE = '/modules/rc/asignacion.html';
  const BASE = '/protected/rc';
  const PERM = 'screen.ventas.agentes';

  const b = await KoguShell.initShell({
    currentPage: PAGE,
    title: 'Asignación de clientes',
    description: 'Relaciona cada cliente con su agente comercial. Es la fuente de verdad del Radar (no el ERP).',
    requiredPermission: PERM,
  });
  if (!b) return;

  const c = document.getElementById('pageContent');
  c.innerHTML = `
<div class="stack" style="gap:16px">
  <div class="card">
    <div class="row">
      <div><div class="eyebrow">Radar · Configuración</div><h2>Asignar agente a clientes</h2></div>
    </div>

    <div id="resumen" style="margin-top:14px"></div>

    <div class="grid-2" style="gap:12px;margin-top:14px">
      <input class="input" id="q" placeholder="Buscar por nombre o clave de cliente" />
      <select class="select" id="agenteFil" title="Ver solo la cartera de un agente para reasignarla">
        <option value="">Todos los clientes</option>
      </select>
    </div>

    <!-- Barra de asignación masiva -->
    <div style="display:flex;gap:10px;align-items:end;margin-top:12px;padding:12px;background:var(--panel2,#f1f5f9);border-radius:10px;flex-wrap:wrap">
      <div style="flex:1;min-width:200px">
        <div class="label-text">Asignar seleccionados a</div>
        <select class="select" id="bulkAgente"><option value="">— Elegir agente —</option></select>
      </div>
      <button class="btn primary" id="bulkBtn">Asignar (<span id="selCount">0</span>)</button>
      <button class="btn" id="bulkClear">Quitar agente a seleccionados</button>
    </div>

    <div class="table-wrap" style="margin-top:14px">
      <table><thead><tr>
        <th style="width:34px"><input type="checkbox" id="selAll" /></th>
        <th>Cve</th><th>Cliente</th><th style="text-align:right">Venta año</th><th style="min-width:220px">Agente</th>
      </tr></thead><tbody id="rows"></tbody></table>
    </div>
    <div class="hint" style="margin-top:8px;color:var(--muted);font-size:12px">Muestra hasta 500 clientes, ordenados por venta del año (mayor primero). Usa el buscador para acotar.</div>
  </div>
</div>`;

  const val = id => document.getElementById(id)?.value?.trim() ?? '';
  const sel = id => document.getElementById(id)?.value ?? '';
  const money = v => KoguUi.money(Number(v || 0));
  const nf0 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
  // Tarjeta KPI compacta homologada con todas las pantallas del Radar.
  const miniCard = (lbl, valv, hint = '', color = '') => `
    <div style="border:1px solid var(--line);border-radius:10px;padding:9px 12px">
      <div style="font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.03em">${KoguUi.escapeHtml(lbl)}</div>
      <div style="font-size:17px;font-weight:800;line-height:1.15;margin-top:1px;${color ? `color:${color}` : ''}">${KoguUi.escapeHtml(valv)}</div>
      ${hint ? `<div style="font-size:10px;color:var(--muted)">${KoguUi.escapeHtml(hint)}</div>` : ''}
    </div>`;

  let clientes = [];
  let agentes = [];      // solo activos: los únicos a los que se puede asignar
  let agentesTodos = []; // activos + baja/suspendido: para filtrar y para mostrar el agente actual
  const SIN = '__SIN__';
  const WARN = 'var(--warn,#d97706)';

  const esActivo = a => a.activo === true || a.activo === 'true';
  const etiqueta = a => `${a.cve_agente} · ${a.nombre}${esActivo(a) ? '' : ` · ${a.status || 'inactivo'}`}`;
  const agentePorId = id => agentesTodos.find(a => a.agente_id === id) || null;

  // Opciones del select de cada renglón. Si el agente actual está dado de baja
  // se muestra (deshabilitado) en vez de caer en un "— Sin agente —" falso.
  function agenteOptions(selected) {
    let extra = '';
    if (selected && !agentes.some(a => a.agente_id === selected)) {
      const a = agentePorId(selected);
      extra = `<option value="${KoguUi.escapeHtml(selected)}" selected disabled>${KoguUi.escapeHtml(a ? etiqueta(a) : 'Agente no encontrado')}</option>`;
    }
    return extra + '<option value="">— Sin agente —</option>' + agentes
      .map(a => `<option value="${a.agente_id}" ${a.agente_id === selected ? 'selected' : ''}>${KoguUi.escapeHtml(etiqueta(a))}</option>`)
      .join('');
  }

  function filtroOptions(actual) {
    const opt = a => `<option value="${a.agente_id}" ${a.agente_id === actual ? 'selected' : ''}>${KoguUi.escapeHtml(etiqueta(a))}</option>`;
    const inactivos = agentesTodos.filter(a => !esActivo(a));
    return `<option value="">Todos los clientes</option>`
      + `<option value="${SIN}" ${actual === SIN ? 'selected' : ''}>Solo sin agente</option>`
      + (agentes.length ? `<optgroup label="Agentes activos">${agentes.map(opt).join('')}</optgroup>` : '')
      + (inactivos.length ? `<optgroup label="Dados de baja / suspendidos">${inactivos.map(opt).join('')}</optgroup>` : '');
  }

  async function loadAgentes() {
    const actual = sel('agenteFil');
    const res = await KoguApi.apiFetch(`${BASE}/agentes`);
    agentesTodos = KoguApi.unwrapRows(res);
    agentes = agentesTodos.filter(esActivo);
    document.getElementById('bulkAgente').innerHTML =
      '<option value="">— Elegir agente —</option>' + agentes.map(a => `<option value="${a.agente_id}">${KoguUi.escapeHtml(etiqueta(a))}</option>`).join('');
    const sigue = actual === SIN || agentesTodos.some(a => a.agente_id === actual);
    document.getElementById('agenteFil').innerHTML = filtroOptions(sigue ? actual : '');
  }

  async function loadClientes() {
    const qs = new URLSearchParams();
    if (val('q')) qs.set('q', val('q'));
    const f = sel('agenteFil');
    if (f === SIN) qs.set('sin_agente', 'true');
    else if (f) qs.set('agente_id', f);
    let data;
    try {
      const res = await KoguApi.apiFetch(`${BASE}/asignacion/clientes?${qs.toString()}`);
      data = res?.data || res;
    } catch (err) { KoguApi.toast(err.message, 'error'); return; }
    clientes = (data.rows || []);
    const r = data.resumen || {};
    const total = Number(r.total ?? 0), con = Number(r.con_agente ?? 0), sin = Number(r.sin_agente ?? 0);
    const ra = data.resumen_agente;
    const ag = ra && f && f !== SIN ? agentePorId(f) : null;
    const cardAgente = ra ? miniCard(
      `Clientes de ${ag ? ag.nombre : 'agente'}`,
      `${nf0.format(Number(ra.clientes || 0))} · ${money(ra.venta_imp)}`,
      `${nf0.format(Number(ra.venta_qty || 0))} kg en el año${ag && !esActivo(ag) ? ` · agente ${ag.status || 'inactivo'}` : ''}`,
      ag && !esActivo(ag) ? WARN : ''
    ) : '';
    document.getElementById('resumen').innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px">
        ${miniCard('Clientes', String(total), 'en el catálogo')}
        ${miniCard('Con agente', String(con), `${total ? Math.round(100 * con / total) : 0}% asignado`, 'var(--ok,#16a34a)')}
        ${miniCard('Sin agente', String(sin), 'por asignar', sin ? 'var(--danger,#dc2626)' : '')}
        ${miniCard('Mostrando', String(clientes.length), 'tope 500 por venta')}
        ${cardAgente}
      </div>`;
    renderRows();
  }

  // Rojo = sin agente · ámbar = su agente está dado de baja/suspendido (hay que reasignar).
  function rowEstilo(agenteId) {
    if (!agenteId) return 'style="border-color:var(--danger,#dc2626)"';
    if (agentes.some(a => a.agente_id === agenteId)) return '';
    return `style="border-color:${WARN}" title="El agente asignado está dado de baja o suspendido: reasigna este cliente"`;
  }

  function renderRows() {
    document.getElementById('rows').innerHTML = clientes.length ? clientes.map(c => `
      <tr>
        <td><input type="checkbox" class="selRow" data-id="${c.cliente_id}" /></td>
        <td><span class="chip-compact">${KoguUi.escapeHtml(c.cve_cte || '—')}</span></td>
        <td>${KoguUi.escapeHtml(c.nombre || '')}</td>
        <td style="text-align:right;font-size:12px">${money(c.venta_imp)}<br><span style="color:var(--muted)">${nf0.format(Number(c.venta_qty || 0))} kg</span></td>
        <td>
          <select class="select rowAgente" data-id="${c.cliente_id}" ${rowEstilo(c.agente_venta_1_id)}>
            ${agenteOptions(c.agente_venta_1_id)}
          </select>
        </td>
      </tr>`).join('') : '<tr><td colspan="5" class="empty">Sin clientes para el filtro</td></tr>';

    document.querySelectorAll('.rowAgente').forEach(s => s.onchange = async () => {
      await asignar(s.value || null, [s.dataset.id]);
    });
    document.querySelectorAll('.selRow').forEach(x => x.onchange = updateSelCount);
    updateSelCount();
  }

  function checkedIds() {
    return [...document.querySelectorAll('.selRow:checked')].map(x => x.dataset.id);
  }
  function updateSelCount() {
    document.getElementById('selCount').textContent = String(checkedIds().length);
  }

  async function asignar(agenteId, clienteIds) {
    if (!clienteIds.length) { KoguApi.toast('Selecciona al menos un cliente.', 'error'); return; }
    try {
      const res = await KoguApi.apiFetch(`${BASE}/asignacion/agente`, {
        method: 'POST', body: JSON.stringify({ agente_id: agenteId, cliente_ids: clienteIds }),
      });
      const d = res?.data || res;
      KoguApi.toast(`${d.asignados} cliente(s) actualizado(s)`, 'success');
      await loadClientes();
    } catch (err) { KoguApi.toast(err.message, 'error'); }
  }

  document.getElementById('bulkBtn').onclick = (e) => KoguUi.withLoading(e.target, async () => {
    const ag = sel('bulkAgente');
    if (!ag) { KoguApi.toast('Elige un agente.', 'error'); return; }
    await asignar(ag, checkedIds());
  }, 'Asignando...');

  document.getElementById('bulkClear').onclick = (e) => KoguUi.withLoading(e.target, async () => {
    await asignar(null, checkedIds());
  }, 'Quitando...');

  document.getElementById('selAll').onchange = (e) => {
    document.querySelectorAll('.selRow').forEach(x => { x.checked = e.target.checked; });
    updateSelCount();
  };
  let qTimer = null;
  document.getElementById('q').oninput = () => { clearTimeout(qTimer); qTimer = setTimeout(loadClientes, 350); };
  document.getElementById('agenteFil').onchange = loadClientes;

  // Al cambiar de empresa el filtro de agente no aplica: se limpia.
  KoguShell.subscribeEmpresaActivaChange(async () => {
    document.getElementById('agenteFil').value = '';
    await loadAgentes(); await loadClientes();
  });

  await loadAgentes();
  await loadClientes();
});
