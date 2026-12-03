document.addEventListener('DOMContentLoaded', async () => {
  const PAGE = '/modules/crm/actividades.html';
  const BASE = '/protected/crm';

  const b = await KoguShell.initShell({
    currentPage: PAGE,
    title: 'Actividades de seguimiento',
    description: 'Acciones comerciales nacidas del Radar: vigencias, recordatorios y bitácora por cliente.',
    requiredPermission: 'crm.actividades.read',
  });
  if (!b) return;

  const c = document.getElementById('pageContent');
  c.innerHTML = `
<div class="stack" style="gap:16px">
  <div class="card">
    <div class="row">
      <div style="display:flex;align-items:center;gap:14px">
        <div><div class="eyebrow">CRM · Seguimiento</div><h2 style="margin:2px 0 0">Actividades</h2></div>
        <button class="btn primary" id="crmNuevaActBtn" style="display:none">+ Nueva actividad</button>
      </div>
      <button class="btn" id="gestEtqBtn" title="Gestionar etiquetas" style="display:none">Etiquetas</button>
    </div>
    <!-- Filtros con etiqueta, los mismos de KPIs más los de la lista (27-nov,
         opción B): un número de KPIs se puede ver aquí con el mismo recorte. -->
    <div id="actFiltros" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;align-items:end;margin-top:14px">
      <div><div class="label-text">Desde</div><input class="input" id="filDesde" type="date" style="width:100%"/></div>
      <div><div class="label-text">Hasta</div><input class="input" id="filHasta" type="date" style="width:100%"/></div>
      <div><div class="label-text">Origen</div>
        <select class="select" id="filOrigen" style="width:100%">
          <option value="">Todos los orígenes</option>
          <option value="mi-panel">Radar · Mi panel</option>
          <option value="manual">Manual</option>
          <option value="comex-recon">Comex</option>
          <option value="lead">Lead de ventas</option>
        </select>
      </div>
      <div><div class="label-text">Agente</div>
        <select class="select" id="filAgente" style="width:100%"><option value="">Todos los agentes</option></select>
      </div>
      <div><div class="label-text">Mes analizado</div><input class="input" id="filPeriodo" type="month" style="width:100%"/></div>
      <div><div class="label-text">Severidad</div>
        <select class="select" id="filSev" style="width:100%">
          <option value="">Toda severidad</option>
          <option value="critica">Crítica</option>
          <option value="alerta">Alerta</option>
          <option value="info">Info</option>
        </select>
      </div>
      <div><div class="label-text">Vigencia</div>
        <select class="select" id="vigFil" style="width:100%">
          <option value="">Todas las vigencias</option>
          <option value="abiertas">Solo abiertas</option>
          <option value="vencidas">Vencidas</option>
          <option value="por_vencer">Por vencer (7 días)</option>
        </select>
      </div>
      <div><div class="label-text">Estado</div>
        <select class="select" id="estFil" style="width:100%">
          <option value="">Todo estado</option>
          <option value="abierta">Abierta</option>
          <option value="en_proceso">En proceso</option>
          <option value="cerrada">Cerrada</option>
          <option value="cancelada">Cancelada</option>
        </select>
      </div>
      <div><div class="label-text">Cliente</div>
        <button class="select" id="filCliente" type="button" style="width:100%;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer" title="Elegir cliente">Todos los clientes</button>
      </div>
      <div><div class="label-text">Etiqueta</div>
        <select class="select" id="etqFil" style="width:100%"><option value="">Toda etiqueta</option></select>
      </div>
    </div>
    <div id="kpis" style="margin-top:14px"></div>
  </div>
  <div class="card">
    <div id="lista"></div>
  </div>
</div>`;

  const money = v => KoguUi.money(Number(v || 0));
  const nf0 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
  const esc = s => KoguUi.escapeHtml(String(s ?? ''));
  const fmtKg = v => `${nf0.format(Number(v || 0))} kg`;
  // Riesgo combinado: kg · $; muestra solo lo que exista (actividades viejas no traen kg).
  const fmtRiesgo = (monto, kg) => {
    const parts = [];
    if (kg != null) parts.push(fmtKg(kg));
    if (monto != null) parts.push(money(monto));
    return parts.length ? parts.join(' · ') : '—';
  };
  // Resalta @menciones dentro de un texto YA escapado (HTML-safe).
  const resaltarMenciones = html => String(html).replace(
    /@([\p{L}\p{N}._-]+)/gu,
    '<span style="color:var(--brand,#2563eb);font-weight:600;background:rgba(37,99,235,.10);border-radius:4px;padding:0 3px">@$1</span>'
  );
  const sel = id => document.getElementById(id)?.value ?? '';
  const MESES = ['', 'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const mesIso = iso => iso ? `${MESES[new Date(iso).getUTCMonth() + 1]} ${String(new Date(iso).getUTCFullYear()).slice(2)}` : '';
  const fechaCorta = iso => iso ? KoguUi.fmtDate(iso).split(',')[0] : '—';

  const SEV = { critica: 'var(--danger,#dc2626)', alerta: 'var(--warning,#d97706)', info: 'var(--muted,#64748b)' };
  const SEV_TXT = { critica: 'Crítica', alerta: 'Alerta', info: 'Info' };
  const EST = { abierta: 'var(--brand,#2563eb)', en_proceso: 'var(--warning,#d97706)', cerrada: 'var(--ok,#16a34a)', cancelada: 'var(--muted,#64748b)' };
  // Valor para un <input type="date">: sólo acepta AAAA-MM-DD. La columna
  // date llega en JSON como "2026-12-12T00:00:00.000Z" y el campo quedaba en
  // blanco (captura del 27-nov, CHILES Y CONDIMENTOS). Se leen los diez
  // primeros caracteres, igual que fmtDateOnly: sin toISOString ni zona.
  const diaInput = (v) => { const m = String(v ?? '').match(/^(\d{4}-\d{2}-\d{2})/); return m ? m[1] : ''; };
  const EST_TXT = { abierta: 'Abierta', en_proceso: 'En proceso', cerrada: 'Cerrada', cancelada: 'Cancelada' };
  // Vocabulario de cierre consolidado el 20-oct. Describe QUÉ PASÓ CON EL
  // CLIENTE, que es la pregunta de la revisión comercial. Los retirados
  // —recuperado, parcial, perdido— quedaron cubiertos por aumento,
  // disminución y baja total; tenerlos juntos partía la misma realidad
  // en dos etiquetas.
  const RES_TXT = {
    aumento: 'Aumento', estable: 'Estable', disminucion: 'Disminución',
    baja_temporal: 'Baja temporal', baja_total: 'Baja total',
    nuevo_cliente: 'Nuevo cliente', spot: 'Spot',
    seguimiento: 'Seguimiento (queda en observación)',
    no_aplica: 'No aplica', completada: 'Completada',
    con_venta: 'Con venta', sin_venta: 'Sin venta',
  };

  // Mes de ventas analizado. No es la fecha de captura: una actividad
  // creada en octubre puede estar analizando septiembre.
  const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun',
    'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fmtPeriodo = (v) => {
    const m = String(v || '').match(/^(\d{4})-(\d{2})/);
    return m ? `${MESES_CORTOS[Number(m[2]) - 1]} ${m[1]}` : '—';
  };
  const ORIGEN_TXT = { 'mi-panel': 'Radar · Mi panel', 'bandeja-riesgo': 'Radar · Bandeja', 'manual': 'Manual', 'lead': 'Lead de ventas' };

  const miniCard = (lbl, val, hint = '', color = '') => `
    <div style="border:1px solid var(--line);border-radius:10px;padding:9px 12px">
      <div style="font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.03em">${esc(lbl)}</div>
      <div style="font-size:17px;font-weight:800;line-height:1.15;margin-top:1px;${color ? `color:${color}` : ''}">${esc(val)}</div>
      ${hint ? `<div style="font-size:10px;color:var(--muted)">${esc(hint)}</div>` : ''}
    </div>`;

  let items = [];
  let catalogo = [];
  const puedeCrearEtq = KoguShell.hasPerm(b, 'crm.etiquetas.create');
  const puedeGestEtq = KoguShell.hasPerm(b, 'crm.etiquetas.manage');
  const puedeCrearAct = KoguShell.hasPerm(b, 'crm.actividades.create');
  const puedeAdmin = KoguShell.hasPerm(b, 'crm.actividades.admin');
  // Quien puede asignar (top-down) sin ser admin: ej. Director de Ventas.
  // Sin cartera propia, debe elegir el agente responsable al crear.
  const puedeAsignar = KoguShell.hasPerm(b, 'crm.actividades.assign');
  // Re abrir pide el mismo permiso que cerrar (el servidor lo vuelve a validar).
  const puedeCerrar = KoguShell.hasPerm(b, 'crm.actividades.close');
  const puedeElegirAgente = puedeAdmin || puedeAsignar;
  // "Hoy" en hora de México: a las 23:30 de aquí, UTC ya es mañana (R1).
  const hoyMx = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const hoyMas = n => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  // Texto blanco/negro según luminancia del color de fondo.
  const txtOn = hex => {
    const h = String(hex || '').replace('#', '');
    if (h.length < 6) return '#fff';
    const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), bl = parseInt(h.slice(4, 6), 16);
    return ((0.299 * r + 0.587 * g + 0.114 * bl) / 255) > 0.62 ? '#0f172a' : '#fff';
  };
  const chipEtq = (e, removable = false) => {
    const col = e.color || '#64748b';
    return `<span style="display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:600;color:${txtOn(col)};background:${col}">
      ${esc(e.nombre)}${removable ? `<span style="cursor:pointer;font-weight:700" data-rm-etq="${esc(e.etiqueta_id)}" title="Quitar">✕</span>` : ''}</span>`;
  };

  // ── Patrón de detalle (KOGU_core_PatronPantallaDetalle_v1) ───────────────
  // Fecha-pura (DATE) y timestamps con el helper centralizado; '—' si vacío.
  const fmtDay = iso => iso ? (KoguUi.fmtDateOnly ? KoguUi.fmtDateOnly(iso) : fechaCorta(iso)) : '—';
  // Fila etiqueta/valor (.kv-row); long = etiqueta arriba, valor abajo.
  const field = (label, val, long = false) => {
    const v = (val == null || val === '') ? '<span style="color:var(--muted)">—</span>' : esc(String(val));
    return `<div class="kv-row${long ? ' kv-long' : ''}"><span class="kv-k">${esc(label)}</span><span class="kv-v">${v}</span></div>`;
  };
  // Chip coloreado del patrón: fondo c1a, texto c, borde c55.
  const chipColor = (c, txt, small = false) =>
    `<span style="display:inline-flex;align-items:center;padding:${small ? '3px 9px' : '3px 11px'};border-radius:999px;font-size:${small ? '10px' : '11px'};font-weight:700;color:${c};background:${c}1a;border:1px solid ${c}55">${esc(txt)}</span>`;
  const chipEstado = estado => chipColor(EST[estado] || EST.abierta, EST_TXT[estado] || estado);
  const chipSev = sev => sev ? chipColor(SEV[sev] || SEV.info, SEV_TXT[sev] || sev, true) : '';
  const metric = (k, v, color = '') =>
    `<div class="ot-metric"><div class="m-k">${esc(k)}</div><div class="m-v"${color ? ` style="color:${color}"` : ''}>${esc(v)}</div></div>`;
  // Stepper del ciclo: Abierta → En proceso → Cerrada; Cancelada = ruta roja.
  const stepperAct = estado => {
    const step = (cls, mark, lbl) => `<div class="ot-step ${cls}"><div class="ot-dot">${mark}</div><div class="ot-lbl">${lbl}</div></div>`;
    const line = done => `<div class="ot-line${done ? ' done' : ''}"></div>`;
    if (estado === 'cancelada')
      return `<div class="ot-stepper" style="margin-top:14px">${step('done', '✓', 'Abierta')}${line(true)}${step('cancel', '✕', 'Cancelada')}</div>`;
    const cur = estado === 'cerrada' ? 2 : (estado === 'en_proceso' ? 1 : 0);
    const cls = i => i < cur ? 'done' : (i === cur ? 'current' : '');
    const mark = i => i < cur ? '✓' : (i + 1);
    return `<div class="ot-stepper" style="margin-top:14px">
      ${step(cls(0), mark(0), 'Abierta')}${line(cur >= 1)}
      ${step(cls(1), mark(1), 'En proceso')}${line(cur >= 2)}
      ${step(cls(2), estado === 'cerrada' ? '✓' : 3, 'Cerrada')}</div>`;
  };

  async function loadEtiquetas() {
    try { const res = await KoguApi.apiFetch(`${BASE}/etiquetas`); catalogo = res?.data || res || []; }
    catch (_) { catalogo = []; }
    const f = document.getElementById('etqFil');
    if (f) {
      const cur = f.value;
      f.innerHTML = '<option value="">Toda etiqueta</option>' + catalogo.map(e => `<option value="${esc(e.etiqueta_id)}">${esc(e.nombre)}</option>`).join('');
      f.value = cur;
    }
  }

  async function loadKpis() {
    try {
      const res = await KoguApi.apiFetch(`${BASE}/actividades/resumen`);
      const k = res?.data || res || {};
      document.getElementById('kpis').innerHTML = `
        <div class="grid-4" style="gap:10px">
          ${miniCard('Abiertas', String(k.abiertas || 0), 'en seguimiento')}
          ${miniCard('Vencidas', String(k.vencidas || 0), 'fuera de vigencia', (k.vencidas > 0) ? 'var(--danger,#dc2626)' : '')}
          ${miniCard('Por vencer', String(k.por_vencer || 0), 'próximos 7 días', (k.por_vencer > 0) ? 'var(--warning,#d97706)' : '')}
          ${miniCard('En seguimiento', fmtKg(k.kg_en_seguimiento), `${money(k.monto_en_seguimiento)} · ${k.recuperadas || 0} recuperadas`)}
        </div>`;
    } catch (_) { document.getElementById('kpis').innerHTML = ''; }
  }

  // Cliente elegido en el modal: { ref, nombre } o null (todos).
  let cliSel = null;
  function pintaCliente() {
    const bt = document.getElementById('filCliente');
    if (bt) bt.textContent = cliSel ? `${cliSel.nombre} · ${cliSel.ref}` : 'Todos los clientes';
  }
  function closeCliModal() { document.getElementById('actCliModal')?.remove(); }
  // Modal con búsqueda: sólo los clientes que tienen actividades en tu
  // alcance, con su conteo (27-nov). Antes había que saberse la clave.
  async function openCliModal() {
    closeCliModal();
    document.body.insertAdjacentHTML('beforeend', `
      <div id="actCliModal" style="position:fixed;inset:0;z-index:10000;background:rgba(15,23,42,.55);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:40px 16px">
        <div style="background:var(--panel,#fff);border-radius:16px;max-width:560px;width:100%;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.3)">
          <div class="row" style="align-items:center;margin-bottom:10px">
            <h3 style="margin:0">Cliente</h3>
            <button class="btn" id="actCliCerrar">✕</button>
          </div>
          <input class="input" id="actCliBuscar" placeholder="Buscar por nombre o clave…" style="width:100%"/>
          <div class="hint" style="color:var(--muted);font-size:12px;margin:6px 0 10px">Sólo aparecen los clientes que tienen actividades en tu alcance.</div>
          <div id="actCliLista" style="max-height:55vh;overflow:auto"><div class="empty">Cargando…</div></div>
        </div>
      </div>`);
    document.getElementById('actCliCerrar').onclick = closeCliModal;
    document.getElementById('actCliModal').onclick = (e) => { if (e.target.id === 'actCliModal') closeCliModal(); };
    const elegir = (c) => { cliSel = c; pintaCliente(); closeCliModal(); load(); };
    const pinta = async (q) => {
      let rows = [];
      try {
        const res = await KoguApi.apiFetch(`${BASE}/actividades/clientes${q ? `?q=${encodeURIComponent(q)}` : ''}`);
        rows = res?.data || res || [];
      } catch (err) { document.getElementById('actCliLista').innerHTML = `<div class="empty">${esc(err.message)}</div>`; return; }
      const fila = (ref, nombre, extra, activo) => `
        <button type="button" class="btn" data-cli="${esc(ref)}" style="display:flex;justify-content:space-between;gap:10px;width:100%;margin-bottom:6px;text-align:left;${activo ? 'border-color:var(--brand,#2563eb)' : ''}">
          <span>${esc(nombre)}${ref ? ` <span style="color:var(--muted)">· ${esc(ref)}</span>` : ''}</span>
          <span style="color:var(--muted);font-size:12px;white-space:nowrap">${extra}</span>
        </button>`;
      const lista = document.getElementById('actCliLista');
      if (!lista) return;
      lista.innerHTML = fila('', 'Todos los clientes', '', !cliSel)
        + (rows.length ? rows.map((r) => fila(r.cliente_ref, r.cliente_nombre || r.cliente_ref,
            `${r.actividades} ${Number(r.actividades) === 1 ? 'actividad' : 'actividades'}${r.abiertas ? ` · ${r.abiertas} abierta${Number(r.abiertas) === 1 ? '' : 's'}` : ''}`,
            cliSel && cliSel.ref === r.cliente_ref)).join('')
          : '<div class="empty">Sin clientes con ese texto.</div>');
      lista.querySelectorAll('[data-cli]').forEach((b) => b.onclick = () => {
        const ref = b.dataset.cli;
        if (!ref) return elegir(null);
        const r = rows.find((x) => x.cliente_ref === ref);
        elegir({ ref, nombre: (r && r.cliente_nombre) || ref });
      });
    };
    let t;
    document.getElementById('actCliBuscar').oninput = (e) => { clearTimeout(t); t = setTimeout(() => pinta(e.target.value.trim()), 300); };
    await pinta('');
    document.getElementById('actCliBuscar').focus();
  }

  function qs() {
    const p = new URLSearchParams();
    if (sel('estFil')) p.set('estado', sel('estFil'));
    if (sel('vigFil')) p.set('vigencia', sel('vigFil'));
    if (cliSel) p.set('cliente_ref', cliSel.ref);
    if (sel('filDesde')) p.set('desde', sel('filDesde'));
    if (sel('filHasta')) p.set('hasta', sel('filHasta'));
    if (sel('filOrigen')) p.set('origen', sel('filOrigen'));
    if (sel('filAgente')) p.set('agente_id', sel('filAgente'));
    if (sel('filPeriodo')) p.set('periodo', sel('filPeriodo'));
    if (sel('filSev')) p.set('severidad', sel('filSev'));
    if (sel('etqFil')) p.set('etiqueta_id', sel('etqFil'));
    const s = p.toString();
    return s ? `?${s}` : '';
  }

  async function load() {
    document.getElementById('lista').innerHTML = '<div class="empty">Cargando…</div>';
    try {
      const res = await KoguApi.apiFetch(`${BASE}/actividades${qs()}`);
      const d = res?.data || res;
      items = d.items || [];
    } catch (err) { document.getElementById('lista').innerHTML = `<div class="empty">${esc(err.message)}</div>`; return; }
    render();
  }

  function vigBadge(a) {
    if (a.estado === 'cerrada' || a.estado === 'cancelada') return '';
    if (a.vencida) return chipColor('var(--danger,#dc2626)', 'Vencida', true);
    // fecha_limite es DATE: fmtDay (fmtDateOnly), igual que el detalle.
    // Con fechaCorta -> fmtDate la tarjeta decia "vence 25/11" y el
    // detalle "26/11" (captura de prod del 26-nov).
    if (a.fecha_limite) return `<span style="font-size:11px;color:var(--muted)">vence ${fmtDay(a.fecha_limite)}</span>`;
    return '';
  }

  function render() {
    if (!items.length) { document.getElementById('lista').innerHTML = '<div class="empty">Sin actividades para el filtro.</div>'; return; }
    document.getElementById('lista').innerHTML = items.map(a => {
      const estC = EST[a.estado] || EST.abierta;
      return `<div style="border:1px solid var(--line);border-left:4px solid ${a.vencida ? 'var(--danger,#dc2626)' : estC};border-radius:12px;padding:13px 15px;margin-bottom:9px;cursor:pointer" data-act="${esc(a.actividad_id)}">
        <div class="row" style="align-items:center">
          <div style="flex:1">
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              ${chipEstado(a.estado)}
              ${chipSev(a.severidad)}
              <span style="font-weight:700">${esc(a.cliente_nombre || a.cliente_ref || a.titulo)}</span>
              ${a.cliente_ref ? `<span style="font-size:11px;color:var(--muted)">· ${esc(a.cliente_ref)}</span>` : `<span style="font-size:11px;color:var(--muted)">· ${a.origen === 'lead' ? 'Lead de ventas' : 'general'}</span>`}
              ${vigBadge(a)}
            </div>
            ${(a.cliente_ref || a.resultado) ? `<div style="font-size:12px;color:var(--muted);margin-top:3px">${a.cliente_ref ? esc(a.titulo) : ''}${a.resultado ? `${a.cliente_ref ? ' · ' : ''}<b>${RES_TXT[a.resultado] || a.resultado}</b>` : ''}</div>` : ''}
            ${(a.etiquetas && a.etiquetas.length) ? `<div style="margin-top:6px;display:flex;gap:4px;flex-wrap:wrap">${a.etiquetas.map(e => chipEtq(e, false)).join('')}</div>` : ''}
            ${(a.created_by_nombre || a.tomada_por_nombre || (a.seguidores && a.seguidores.length)) ? `<div style="font-size:11px;color:var(--muted);margin-top:5px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
              ${a.created_by_nombre ? `<span>Creada por <b>${esc(a.created_by_nombre)}</b></span>` : ''}
              ${a.agente_nombre ? `<span>Agente <b>${esc(a.agente_nombre)}</b></span>` : ''}
              ${a.tomada_por_nombre ? `<span>· Tomada por <b>${esc(a.tomada_por_nombre)}</b></span>` : ''}
              ${(a.seguidores && a.seguidores.length) ? `<span>· 👥 ${a.seguidores.map(s => esc(s.nombre)).join(', ')}</span>` : ''}
            </div>` : ''}
          </div>
          ${a.origen === 'lead' ? '' : `<div style="text-align:right;min-width:130px">
            <div style="font-size:11px;color:var(--muted);text-transform:uppercase">En riesgo</div>
            <div style="font-size:15px;font-weight:800;color:var(--danger,#dc2626)">${(a.monto_riesgo != null || a.kg_riesgo != null) ? fmtRiesgo(a.monto_riesgo, a.kg_riesgo) : '—'}</div>
          </div>`}
        </div>
      </div>`;
    }).join('');
    document.querySelectorAll('#lista [data-act]').forEach(x => x.onclick = () => openDetalle(x.dataset.act));
  }

  // ── Detalle (modal) ───────────────────────────────────────────
  async function openDetalle(id) {
    let d;
    try {
      const res = await KoguApi.apiFetch(`${BASE}/actividades/${encodeURIComponent(id)}`);
      d = res?.data || res;
      // Lead de ventas: etapas, folio y cierre viven en crm_actividad_lead.
      if (d && d.origen === 'lead') {
        const rl = await KoguApi.apiFetch(`${BASE}/leads/${encodeURIComponent(id)}`);
        d.lead = (rl?.data || rl)?.lead || null;
        await cargaLineasLead();
      }
    } catch (err) { KoguApi.toast(err.message, 'error'); quitarActDeUrl(); return; }
    renderDetalle(d);
  }
  // La liga ?act=<id> sirve para LLEGAR, no para quedarse: si sigue en la
  // URL, un refresh reabre lo que el usuario cerro (o repite el aviso de
  // un id que no existe). replaceState, no pushState: Atras no debe
  // regresar a la actividad cerrada.
  function quitarActDeUrl() {
    const u = new URL(location.href);
    if (!u.searchParams.has('act')) return;
    u.searchParams.delete('act');
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
  }
  function closeDetalle() { document.getElementById('crmActModal')?.remove(); quitarActDeUrl(); }

  // Filas del snapshot según la métrica: 'importe' ($) o 'kg' (cantidad).
  function snapshotRows(prods, metric) {
    const kgM = metric === 'kg';
    return (prods || []).slice(0, 60).map(pr => {
      const v1 = kgM ? (pr.cant_p1 ?? null) : (pr.importe_p1 ?? pr.p1);
      const v2 = kgM ? (pr.cant_p2 ?? null) : (pr.importe_p2 ?? pr.p2);
      const fmt = v => v == null ? '—' : (kgM ? `${nf0.format(Number(v))} kg` : money(v));
      return `<tr><td>${pr.cve_prod ? `<span class="chip-compact">${esc(pr.cve_prod)}</span>` : ''}</td>
        <td>${esc(pr.desc_prod || '')}${pr.abandonado ? ' <span style="color:var(--danger,#dc2626);font-weight:600">abandonado</span>' : ''}</td>
        <td style="text-align:right">${fmt(v1)}</td>
        <td style="text-align:right">${fmt(v2)}</td></tr>`;
    }).join('');
  }

  function snapshotHtml(snap) {
    if (!snap || typeof snap !== 'object') return '';
    const p = snap.periodos || {};
    const prods = Array.isArray(snap.productos) ? snap.productos : [];
    if (!prods.length) return '';   // sin productos (p.ej. actividad general) → ocultar sección
    const rango = (p.p1d && p.p2d) ? `${mesIso(p.p1d)} vs ${mesIso(p.p2d)}` : '';
    // Métrica inicial: la que tenía el panel al crear (snapshot.metrica); por defecto importe.
    const metricaIni = snap.metrica === 'cantidad' ? 'kg' : 'importe';
    const hayKg = prods.some(pr => pr.cant_p1 != null || pr.cant_p2 != null);
    const filas = snapshotRows(prods, metricaIni);
    return `
      <details class="crm-snap" open>
        <summary style="cursor:pointer;margin-bottom:6px;display:flex;align-items:center;justify-content:space-between;gap:10px">
          <span class="eyebrow">Snapshot al crear ${rango ? `· ${rango}` : ''} · ${prods.length} partida${prods.length === 1 ? '' : 's'}</span>
          ${hayKg ? `<select class="select" id="crmSnapMetric" onclick="event.preventDefault()" style="font-size:11px;padding:2px 6px;width:auto">
            <option value="importe"${metricaIni === 'importe' ? ' selected' : ''}>$ Importe</option>
            <option value="kg"${metricaIni === 'kg' ? ' selected' : ''}>⚖ Cantidad (kg)</option>
          </select>` : ''}
        </summary>
        <div class="table-wrap" style="max-height:230px;overflow:auto;margin-top:6px"><table><thead style="position:sticky;top:0;z-index:1"><tr><th>Cve</th><th>Producto</th><th style="text-align:right">P1</th><th style="text-align:right">P2</th></tr></thead><tbody id="crmSnapBody">${filas}</tbody></table></div>
      </details>`;
  }

  // ── Lead de ventas en el detalle ─────────────────────────────
  // Flujo: Recibido → Contactado → (Pendiente de CRM) → Registrado en CRM → Cierre.
  const ETAPAS_LEAD = [['recibido', 'Recibido'], ['contactado', 'Contactado'],
    ['pendiente_crm', 'Pendiente de CRM'], ['registrado_crm', 'Registrado en CRM']];
  const MEDIO_TXT = { correo: 'Correo', whatsapp: 'WhatsApp', linkedin: 'LinkedIn', llamada: 'Llamada', visita: 'Visita' };
  const CIERRE_TXT = { con_venta_proyecto: 'Con venta · proyecto', con_venta_spot: 'Con venta · spot (sin proyecto)', sin_venta: 'Sin venta' };
  const MOTIVO_TXT = { sin_respuesta: 'Sin respuesta', no_le_interesa: 'No le interesa', no_es_mercado: 'No es nuestro mercado',
    muestra_no_cumplio: 'La muestra no cumplió', tiempo_respuesta: 'Tiempo de respuesta', precio: 'Precio', otro: 'Otro' };
  const PERIODO_TXT = { mes: 'al mes', pedido: 'por pedido', anio: 'al año' };
  let lineasLead = null;
  async function cargaLineasLead() {
    if (lineasLead) return;
    try {
      const r = await KoguApi.apiFetch(`${BASE}/leads/lineas`);
      const arr = r?.data || r;
      lineasLead = Array.isArray(arr) ? arr : [];
    } catch (_) { lineasLead = []; }
  }
  const lineaTxt = clave => (lineasLead || []).find(x => x.clave === clave)?.nombre || clave;
  const stepperLead = (d) => {
    const l = d.lead || {};
    const cerrado = d.estado === 'cerrada' || d.estado === 'cancelada';
    const cur = cerrado ? ETAPAS_LEAD.length : Math.max(0, ETAPAS_LEAD.findIndex(([k]) => k === l.etapa));
    const step = (i, lbl) => {
      const cls = i < cur ? 'done' : (i === cur ? 'current' : '');
      return `<div class="ot-step ${cls}"><div class="ot-dot">${i < cur ? '✓' : i + 1}</div><div class="ot-lbl">${esc(lbl)}</div></div>`;
    };
    const line = i => `<div class="ot-line${i < cur ? ' done' : ''}"></div>`;
    const cierreLbl = d.estado === 'cancelada' ? 'Cancelado' : (l.cierre_tipo ? (l.cierre_tipo === 'sin_venta' ? 'Sin venta' : 'Con venta') : 'Cierre');
    const cierre = cerrado
      ? `<div class="ot-step ${d.estado === 'cancelada' || l.cierre_tipo === 'sin_venta' ? 'cancel' : 'done'}"><div class="ot-dot">${d.estado === 'cancelada' ? '✕' : '✓'}</div><div class="ot-lbl">Cierre · ${esc(cierreLbl)}</div></div>`
      : `<div class="ot-step"><div class="ot-dot">${ETAPAS_LEAD.length + 1}</div><div class="ot-lbl">Cierre</div></div>`;
    return `<div class="ot-stepper" id="crmLeadStepper" style="margin-top:14px">
      ${ETAPAS_LEAD.map(([, lbl], i) => step(i, lbl) + line(i)).join('')}${cierre}</div>`;
  };
  // Prospecto o cliente (con su clave del ERP cuando ya la tiene).
  const clienteLeadTxt = (d) => {
    const l = d.lead || {};
    if (l.estatus_comercial === 'prospecto' || !l.cve_cte) return 'Prospecto';
    return `Cliente ${l.cve_cte}`;
  };
  // Días enteros entre dos AAAA-MM-DD (sin horas: no se mueve con la zona).
  const diasEntre = (a, b) => {
    const p = x => { const m = String(x || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; };
    const n = Math.round((p(b) - p(a)) / 86400000);
    return Number.isFinite(n) ? n : null;
  };
  const metricasLead = (d) => {
    const l = d.lead || {};
    const cerrado = d.estado === 'cerrada' || d.estado === 'cancelada';
    let tercera;
    if (l.contacto_medio) {
      tercera = metric('Primer contacto', `${MEDIO_TXT[l.contacto_medio] || l.contacto_medio}${l.contactado_at ? ' · ' + fmtDay(l.contactado_at) : ''}`);
    } else if (!cerrado) {
      const n = diasEntre(l.fecha_recepcion, hoyMx());
      tercera = metric('Días sin contacto', n == null ? '—' : String(Math.max(0, n)), n != null && n > 2 ? 'var(--danger,#dc2626)' : '');
    } else {
      tercera = metric('Primer contacto', '—');
    }
    return `${metric('Recepción', fmtDay(l.fecha_recepcion))}
      ${tercera}
      ${metric('Vence', fmtDay(d.fecha_limite), d.vencida ? 'var(--danger,#dc2626)' : '')}
      ${d.estado === 'cerrada' ? metric('Cierre', fmtDay(d.fecha_cierre), 'var(--ok,#16a34a)') : metric('Cierre', '—')}`;
  };
  const leadInfoHtml = (d) => {
    const l = d.lead || {};
    const vol = l.volumen_estimado != null && l.volumen_estimado !== ''
      ? `${Number(l.volumen_estimado).toLocaleString('es-MX')} kg${l.volumen_periodo ? ' ' + (PERIODO_TXT[l.volumen_periodo] || l.volumen_periodo) : ''}` : null;
    const folio = l.folio_crm ? `${l.folio_crm}${l.folio_crm_fecha ? ' · ' + fmtDay(l.folio_crm_fecha) : ''}${l.folio_crm_nota ? ' · ' + l.folio_crm_nota : ''}` : null;
    const cierre = l.cierre_tipo
      ? `${CIERRE_TXT[l.cierre_tipo] || l.cierre_tipo}${l.cierre_tipo === 'con_venta_proyecto' && l.folio_crm ? ' ' + l.folio_crm : ''}${l.motivo_sin_venta ? ' · ' + (MOTIVO_TXT[l.motivo_sin_venta] || l.motivo_sin_venta) : ''}${l.venta_nota ? ' · ' + l.venta_nota : ''}`
      : null;
    return `<div class="card" id="crmLeadInfo">
      <div class="crm-sech">Lead de ventas</div>
      <div class="kv kv-2">
        ${field('Canal', l.canal_nombre)}
        ${field('Recepción', l.fecha_recepcion ? `${fmtDay(l.fecha_recepcion)}${l.fecha_estimada ? ' (estimada)' : ''}` : null)}
        ${field('Línea', l.linea_clave ? lineaTxt(l.linea_clave) : null)}
        ${field('Volumen estimado', vol)}
        ${field('Primer contacto', l.contacto_medio ? `${MEDIO_TXT[l.contacto_medio] || l.contacto_medio}${l.contactado_at ? ' · ' + fmtDay(l.contactado_at) : ''}` : null)}
        ${field('Folio CRM', folio)}
        ${field('Contacto', [l.contacto_nombre, l.contacto_puesto].filter(Boolean).join(' · ') || null)}
        ${field('Teléfono', l.contacto_telefono)}
        ${field('Correo', l.contacto_email)}
      </div>
      ${field('Producto de interés', l.producto_interes, true)}
      ${l.mensaje_cliente ? field('Qué pidió el cliente', l.mensaje_cliente, true) : ''}
      ${l.pendiente_crm_nota ? field('Pendiente de CRM', l.pendiente_crm_nota, true) : ''}
      ${cierre ? field('Cierre', cierre, true) : ''}
    </div>`;
  };
  const leadAccionesHtml = (d) => {
    const l = d.lead || {};
    const opt = (o, txt) => Object.entries(o).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
    const partes = [];
    if (l.etapa === 'recibido') {
      partes.push(`<div><div class="label-text">Primer contacto</div>
        <div style="display:flex;gap:8px;margin-top:4px"><select class="select" id="crmLeadMedio"><option value="">— medio —</option>${opt(MEDIO_TXT)}</select>
        <button class="btn" id="crmLeadContactado" style="white-space:nowrap">Marcar contactado</button></div></div>`);
    }
    if (l.etapa === 'contactado') {
      partes.push(`<div><div class="label-text">Pendiente de CRM <span style="color:var(--muted);font-weight:400">(opcional)</span></div>
        <textarea class="input" id="crmLeadPendNota" rows="2" style="margin-top:4px" placeholder="¿Qué información falta para dar de alta el proyecto?"></textarea>
        <button class="btn" id="crmLeadPendiente" style="width:100%;margin-top:6px">Marcar pendiente de CRM</button></div>`);
    }
    if (['contactado', 'pendiente_crm', 'registrado_crm'].includes(l.etapa)) {
      const corrige = l.etapa === 'registrado_crm';
      partes.push(`<div><div class="label-text">${corrige ? 'Corregir folio del proyecto' : 'Registrado en CRM'}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px">
          <input class="input" id="crmLeadFolio" inputmode="numeric" placeholder="Folio (ej. 2573)" value="${esc(l.folio_crm ?? '')}"/>
          <input class="input" id="crmLeadFolioFecha" type="date" value="${esc(l.folio_crm_fecha || hoyMx())}"/></div>
        <input class="input" id="crmLeadFolioNota" placeholder="¿Qué se registró?" style="margin-top:6px"/>
        <button class="btn" id="crmLeadRegistrar" style="width:100%;margin-top:6px">${corrige ? 'Corregir folio' : 'Registrar folio'}</button></div>`);
    }
    if (puedeCerrar) {
      partes.push(`<div><div class="label-text">Cierre del lead</div>
        <select class="select" id="crmLeadCierreTipo" style="margin-top:4px"><option value="">—</option>${opt(CIERRE_TXT)}</select>
        <select class="select" id="crmLeadMotivo" style="margin-top:6px;display:none"><option value="">— motivo —</option>${opt(MOTIVO_TXT)}</select>
        <textarea class="input" id="crmLeadVentaNota" rows="2" style="margin-top:6px" placeholder="Qué se vendió / comentario del cierre"></textarea>
        <button class="btn primary" id="crmLeadCerrar" style="width:100%;margin-top:8px">Cerrar lead</button></div>`);
    }
    return partes.join('');
  };

  function bindLead(d, refresh) {
    const $l = id => document.getElementById(id);
    const enviar = (btn, ruta, body, msg) => KoguUi.withLoading(btn, async () => {
      try {
        const r = await KoguApi.apiFetch(`${BASE}/leads/${encodeURIComponent(d.actividad_id)}/${ruta}`, { method: 'POST', body: JSON.stringify(body) });
        // toast muestra uno a la vez: el aviso (folio en otro lead) va en el mismo mensaje.
        const aviso = (r?.data || r)?.aviso;
        if (aviso) KoguApi.toast(`${msg}. Ojo: ${aviso.message}`, 'info');
        else KoguApi.toast(msg, 'success');
        await refresh();
      } catch (err) { KoguApi.toast(err.message, 'error'); }
    }, 'Guardando…');
    const bContact = $l('crmLeadContactado');
    if (bContact) bContact.onclick = (e) => {
      const medio = $l('crmLeadMedio').value;
      if (!medio) { KoguApi.toast('Indica el medio del primer contacto', 'error'); return; }
      return enviar(e.target, 'etapa', { etapa: 'contactado', medio }, 'Lead contactado');
    };
    const bPend = $l('crmLeadPendiente');
    if (bPend) bPend.onclick = (e) => {
      const nota = $l('crmLeadPendNota').value.trim();
      if (!nota) { KoguApi.toast('Escribe qué información falta para dar de alta el proyecto', 'error'); return; }
      return enviar(e.target, 'etapa', { etapa: 'pendiente_crm', nota }, 'Lead pendiente de CRM');
    };
    const bReg = $l('crmLeadRegistrar');
    if (bReg) bReg.onclick = (e) => {
      const folio = $l('crmLeadFolio').value.trim();
      if (!/^\d{1,9}$/.test(folio) || Number(folio) <= 0) { KoguApi.toast('El folio del proyecto es un número (ej. 2573)', 'error'); return; }
      const body = { etapa: 'registrado_crm', folio };
      const fecha = $l('crmLeadFolioFecha').value;
      const nota = $l('crmLeadFolioNota').value.trim();
      if (fecha) body.fecha = fecha;
      if (nota) body.nota = nota;
      return enviar(e.target, 'etapa', body, 'Folio registrado');
    };
    const tipoSel = $l('crmLeadCierreTipo');
    if (tipoSel) tipoSel.addEventListener('change', () => {
      $l('crmLeadMotivo').style.display = tipoSel.value === 'sin_venta' ? '' : 'none';
    });
    const bCerrar = $l('crmLeadCerrar');
    if (bCerrar) bCerrar.onclick = (e) => {
      const tipo = tipoSel.value;
      const nota = $l('crmLeadVentaNota').value.trim();
      const motivo = $l('crmLeadMotivo').value;
      if (!tipo) { KoguApi.toast('Indica si el lead cerró con venta o sin venta', 'error'); return; }
      if (tipo === 'con_venta_proyecto' && !(d.lead && d.lead.folio_crm)) {
        KoguApi.toast('Una venta con proyecto necesita el folio del CRM; si fue una venta única, ciérrala como venta spot', 'error'); return;
      }
      if (tipo === 'con_venta_spot' && !nota) { KoguApi.toast('Escribe qué se vendió en la venta spot', 'error'); return; }
      if (tipo === 'sin_venta' && !motivo) { KoguApi.toast('Elige el motivo por el que no hubo venta', 'error'); return; }
      const body = { cierre_tipo: tipo };
      if (nota) body.venta_nota = nota;
      if (tipo === 'sin_venta') body.motivo = motivo;
      return enviar(e.target, 'cerrar', body, 'Lead cerrado');
    };
  }

  function renderDetalle(d) {
    const esLead = d.origen === 'lead' && !!d.lead;
    const kb = n => n ? `${(Number(n) / 1024).toFixed(0)} KB` : '';
    const coments = (d.comentarios || []).length ? `<div class="ot-timeline">${(d.comentarios || []).map(x => `
      <div class="ot-ev ev-nota">
        <div class="ot-evdot"></div>
        <div class="ot-evhead"><span style="font-weight:600;font-size:13px">${esc(x.autor_nombre || 'Usuario')}</span><span class="muted" style="font-size:12px">${fmtDay(x.created_at)}</span></div>
        ${x.comentario ? `<div class="ot-evtext" style="white-space:pre-wrap">${resaltarMenciones(esc(x.comentario))}</div>` : ''}
        ${x.tiene_adjunto ? `<div style="margin-top:5px"><a href="#" data-dl-adj="${esc(x.comentario_id)}" style="font-size:12px;display:inline-flex;align-items:center;gap:5px;color:var(--brand,#2563eb);text-decoration:none">📎 ${esc(x.adjunto_nombre || 'archivo')} <span class="muted">${kb(x.adjunto_size)}</span></a></div>` : ''}
      </div>`).join('')}</div>` : '<div class="empty">Sin comentarios aún.</div>';
    const recs = (d.recordatorios || []).map(r => `
      <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;padding:3px 0">
        <span>${fechaCorta(r.fecha_programada)} · ${esc(r.canal)}</span>
        <span style="color:var(--muted)">${esc(r.estado)}</span>
      </div>`).join('') || '<div class="hint" style="color:var(--muted);font-size:12px">Sin recordatorios.</div>';
    const activa = d.estado === 'abierta' || d.estado === 'en_proceso';

    const html = `
      <div id="crmActModal" style="position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.55);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:18px 16px">
        <style>
          #crmActModal .crm-card{background:var(--panel,#fff);border-radius:16px;max-width:1340px;width:100%;box-shadow:0 24px 70px rgba(0,0,0,.3);overflow:hidden}
          #crmActModal .crm-head{padding:16px 24px 12px;border-bottom:1px solid var(--line)}
          #crmActModal .crm-metrics{padding:10px 24px 0}
          #crmActModal .ot-metrics{gap:8px}
          #crmActModal .ot-metric{padding:7px 11px}
          #crmActModal .ot-metric .m-k{font-size:10px;margin-bottom:1px}
          #crmActModal .ot-metric .m-v{font-size:15px}
          #crmActModal .crm-body{display:grid;grid-template-columns:1fr 360px;margin-top:10px}
          #crmActModal .crm-main{padding:14px 22px;min-width:0;display:flex;flex-direction:column;gap:12px}
          #crmActModal .crm-main-top{display:grid;gap:12px;align-items:start}
          #crmActModal .crm-side{padding:14px 20px;background:var(--panel2,#f8fafc);border-left:1px solid var(--line)}
          #crmActModal .crm-sech{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:var(--muted);font-weight:700;margin:0 0 8px}
          #crmActModal .crm-block{margin-bottom:16px}
          #crmActModal .crm-block:last-child{margin-bottom:0}
          #crmActModal .crm-card .card{box-shadow:none;padding:11px 13px}
          #crmActModal .crm-card .kv-row{padding:6px 2px}
          #crmActModal .crm-card .kv-k{font-size:12px}
          #crmActModal .crm-card .kv-v{font-size:13px}
          #crmActModal .crm-card .kv-row.kv-long{padding:4px 2px 7px}
          #crmActModal .crm-card table th,#crmActModal .crm-card table td{padding:5px 8px;font-size:12px}
          #crmActModal .crm-card .table-wrap{margin-top:6px}
          #crmActModal .crm-tabs{display:flex;gap:4px;margin:-2px 0 14px;border-bottom:1px solid var(--line)}
          #crmActModal .crm-tab{flex:1;appearance:none;background:none;border:1px solid transparent;border-bottom:0;border-radius:12px 12px 0 0;padding:8px 6px;margin-bottom:-1px;font-size:11.5px;font-weight:700;color:var(--muted);cursor:pointer;letter-spacing:.01em}
          #crmActModal .crm-tab.active{color:var(--ink,#0f172a);background:var(--panel,#fff);border-color:var(--line);border-bottom-color:var(--panel,#fff)}
          #crmActModal .crm-side .input,#crmActModal .crm-side .select{width:100%}
          @media(max-width:980px){#crmActModal .crm-body{grid-template-columns:1fr}#crmActModal .crm-main-top{grid-template-columns:1fr!important}#crmActModal .crm-side{border-left:0;border-top:1px solid var(--line)}}
        </style>
        <div class="crm-card">

          <div class="crm-head">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:28px;flex-wrap:wrap">
              <div style="flex:1 1 360px;min-width:240px">
                <div class="eyebrow">CRM · Seguimiento</div>
                <h2 style="margin:4px 0 0;font-size:22px;line-height:1.2">${esc(d.cliente_nombre || d.cliente_ref || d.titulo)}</h2>
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px">
                  ${chipEstado(d.estado)}
                  ${chipSev(d.severidad)}
                  ${d.vencida ? chipColor('var(--danger,#dc2626)', 'Vencida', true) : ''}
                  <span class="chip">${esc(ORIGEN_TXT[d.origen] || d.origen || '—')}</span>
                  ${esLead ? `<span class="muted" style="font-size:12px">${esc(clienteLeadTxt(d))}</span>`
                    : (d.cliente_ref ? `<span class="muted" style="font-size:12px">${esc(d.titulo)}</span>` : '<span class="muted" style="font-size:12px">General</span>')}
                </div>
              </div>
              <div style="flex:1 1 440px;min-width:300px;display:flex;flex-direction:column;align-items:flex-end;gap:6px">
                <button class="btn" id="crmActClose">Cerrar ✕</button>
                <div style="width:100%">${esLead ? stepperLead(d) : stepperAct(d.estado)}</div>
              </div>
            </div>
          </div>

          <div class="crm-metrics">
            <div class="ot-metrics">
              ${esLead ? metricasLead(d) : `${metric('En riesgo', (d.monto_riesgo != null || d.kg_riesgo != null) ? fmtRiesgo(d.monto_riesgo, d.kg_riesgo) : '—', (d.monto_riesgo != null || d.kg_riesgo != null) ? 'var(--danger,#dc2626)' : '')}
              ${d.periodo_analizado ? metric('Periodo analizado', fmtPeriodo(d.periodo_analizado)) : ''}
              ${metric('Apertura', fmtDay(d.created_at))}
              ${metric('Vence', fmtDay(d.fecha_limite), d.vencida ? 'var(--danger,#dc2626)' : '')}
              ${d.estado === 'cerrada'
                ? metric('Cierre', fmtDay(d.fecha_cierre), 'var(--ok,#16a34a)')
                : (d.tomada_at ? metric('Tomada', fmtDay(d.tomada_at)) : metric('Cierre', '—'))}`}
            </div>
          </div>

          <div class="crm-body">
            <div class="crm-main">
              ${esLead ? leadInfoHtml(d) : ''}
              <div class="crm-main-top" style="grid-template-columns:${snapshotHtml(d.snapshot) ? '1fr 1fr' : '1fr'}">
                <div class="card">
                  ${esLead ? '' : field('Nota / plan de acción', d.descripcion, true)}
                  <div class="kv kv-2" style="margin-top:2px">
                    ${field('Cliente', esLead ? `${d.cliente_nombre || '—'} · ${clienteLeadTxt(d)}` : (d.cliente_ref ? `${d.cliente_nombre || d.cliente_ref} · ${d.cliente_ref}` : 'General'))}
                    ${field('Creada por', d.created_by_nombre)}
                    ${field('Agente responsable', d.agente_nombre || null)}
                    ${field('Tomada por', d.tomada_por_nombre ? `${d.tomada_por_nombre}${d.tomada_at ? ' · ' + fmtDay(d.tomada_at) : ''}` : null)}
                    ${esLead ? '' : field('Resultado', d.resultado ? (RES_TXT[d.resultado] || d.resultado) : null)}
                  </div>
                </div>

                ${snapshotHtml(d.snapshot) ? `<div class="card">${snapshotHtml(d.snapshot)}</div>` : ''}
              </div>

              <div class="card">
                <div class="crm-sech">Bitácora</div>
                <div id="crmComents">${coments}</div>
                <div style="display:flex;gap:8px;margin-top:10px;align-items:center;flex-wrap:wrap">
                  <div style="position:relative;flex:1;min-width:200px">
                    <input class="input" id="crmNuevoComent" placeholder="Agregar comentario…  (@ para mencionar)" autocomplete="off" style="width:100%"/>
                    <div id="crmMentionBox" style="display:none;position:absolute;left:0;right:0;bottom:100%;z-index:50;background:var(--panel,#fff);border:1px solid var(--line);border-radius:8px;box-shadow:0 -8px 24px rgba(0,0,0,.18);max-height:220px;overflow:auto;margin-bottom:4px"></div>
                  </div>
                  <input type="file" id="crmComentFile" style="max-width:170px;font-size:12px"/>
                  <button class="btn primary" id="crmAddComent">Comentar</button>
                </div>
                <div class="hint" style="color:var(--muted);font-size:11px;margin-top:4px">Adjunta un archivo (máx. 25 MB) y menciona con <b>@</b> para sumar seguidores.</div>
              </div>
            </div>

            <div class="crm-side">
              <div class="crm-tabs">
                <button type="button" class="crm-tab active" data-tab="t1">Acciones · Etiquetas</button>
                <button type="button" class="crm-tab" data-tab="t2">Recordatorios · Avisos</button>
              </div>
              <div class="crm-tabp" data-tabp="t1">
              ${activa ? `
              <div class="crm-block">
                <div class="crm-sech">Acciones</div>
                <div style="display:flex;flex-direction:column;gap:12px">
                  <div style="display:flex;gap:8px;flex-wrap:wrap">
                    ${d.estado === 'abierta' && !esLead ? '<button class="btn" id="crmTomar">Tomar (en proceso)</button>' : ''}
                    <button class="btn" id="crmCancelar">Cancelar</button>
                  </div>
                  ${puedeElegirAgente ? `<div id="crmAgenteBlk"><div class="label-text">Agente responsable</div>
                    <div style="font-size:13px;font-weight:700;margin-top:4px;${d.agente_id ? '' : 'color:var(--muted)'}">${d.agente_id ? esc(d.agente_nombre || 'Agente asignado') : 'Sin agente'}</div>
                    <div style="display:flex;gap:8px;margin-top:6px"><select class="select" id="crmReasignarAgente"><option value="">${d.agente_id ? '— cambiar a —' : '— elige agente —'}</option></select><button class="btn" id="crmReasignarBtn" style="white-space:nowrap">${d.agente_id ? 'Cambiar' : 'Asignar'}</button></div>
                  </div>` : ''}
                  <div><div class="label-text">Nueva vigencia</div>
                    <div style="display:flex;gap:8px;margin-top:4px"><input class="input" id="crmFechaLim" type="date" value="${esc(diaInput(d.fecha_limite))}"/><button class="btn" id="crmGuardarVig" style="white-space:nowrap">Actualizar</button></div>
                  </div>
                  ${esLead ? leadAccionesHtml(d) : `<div><div class="label-text">Resultado al cerrar</div>
                    <select class="select" id="crmResultado" style="margin-top:4px">
                      <option value="">—</option>
                      <optgroup label="Comportamiento del cliente">
                        <option value="aumento">Aumento</option>
                        <option value="estable">Estable</option>
                        <option value="disminucion">Disminución</option>
                        <option value="baja_temporal">Baja temporal</option>
                        <option value="baja_total">Baja total</option>
                        <option value="nuevo_cliente">Nuevo cliente</option>
                        <option value="spot">Spot</option>
                        <option value="seguimiento">Seguimiento (queda en observación)</option>
                      </optgroup>
                      <optgroup label="Administrativos">
                        <option value="no_aplica">No aplica</option>
                        <option value="completada">Completada</option>
                      </optgroup>
                    </select>
                    <button class="btn primary" id="crmCerrar" style="width:100%;margin-top:8px">Cerrar actividad</button>
                  </div>`}
                </div>
              </div>` : (puedeCerrar ? `
              <div class="crm-block">
                <div class="crm-sech">Acciones</div>
                <div class="hint" style="color:var(--muted);font-size:12px;margin-bottom:8px">Esta actividad está ${d.estado === 'cancelada' ? 'cancelada' : 'cerrada'}. Si hay que volver a trabajarla, se reabre en proceso y la bitácora guarda qué tenía.</div>
                <button class="btn" id="crmReabrir">↺ Re abrir</button>
                <div id="crmReabrirForm" style="display:none;margin-top:10px">
                  <div class="label-text">Motivo (obligatorio)</div>
                  <textarea class="input" id="crmReabrirMotivo" rows="2" style="margin-top:4px" placeholder="¿Por qué se vuelve a abrir?"></textarea>
                  <div class="label-text" style="margin-top:8px">Nueva vigencia</div>
                  <input class="input" id="crmReabrirFecha" type="date" style="margin-top:4px;max-width:200px"/>
                  <div style="display:flex;gap:8px;margin-top:10px">
                    <button class="btn primary" id="crmReabrirOk">Re abrir en proceso</button>
                    <button class="btn" id="crmReabrirCancel">Cancelar</button>
                  </div>
                </div>
              </div>` : '')}

              <div class="crm-block">
                <div class="crm-sech">Etiquetas</div>
                <div id="crmEtqWrap" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                  ${(d.etiquetas || []).map(e => chipEtq(e, true)).join('') || '<span class="hint" style="color:var(--muted);font-size:12px">Sin etiquetas</span>'}
                  <button class="btn" id="crmEtqAdd" style="font-size:12px;padding:2px 10px">+ etiqueta</button>
                </div>
                <div id="crmEtqPicker" style="display:none;margin-top:8px;border:1px solid var(--line);border-radius:10px;padding:10px"></div>
              </div>

              ${(d.seguidores && d.seguidores.length) ? `<div class="crm-block">
                <div class="crm-sech">Seguidores</div>
                <div id="crmSeguidores" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                  ${d.seguidores.map(s => `<span style="display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:600;background:var(--panel,#fff);border:1px solid var(--line);color:var(--ink,#0f172a)" title="${esc(s.email || '')}">@${esc(s.nombre)}<span style="cursor:pointer;color:var(--muted)" data-rm-seg="${esc(s.user_id)}" title="Quitar">✕</span></span>`).join('')}
                </div>
              </div>` : ''}
              </div>

              <div class="crm-tabp" data-tabp="t2" style="display:none">
              <div class="crm-block">
                <div class="crm-sech">Recordatorios</div>
                <div>${recs}</div>
                <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
                  <div><div class="label-text">Fecha</div><input class="input" id="crmRecFecha" type="date" style="margin-top:4px"/></div>
                  <div><div class="label-text">Canal</div><select class="select" id="crmRecCanal" style="margin-top:4px"><option value="in_app">In-app</option><option value="email">Correo</option><option value="whatsapp">WhatsApp</option></select></div>
                  <button class="btn" id="crmAddRec">Programar</button>
                </div>
              </div>

              <details class="crm-block" id="crmEnviosDet">
                <summary style="cursor:pointer;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)">
                  Notificaciones enviadas
                  <span id="crmEnviosResumen" style="font-weight:600;text-transform:none;letter-spacing:0;margin-left:6px;color:var(--muted)">· Cargando…</span>
                </summary>
                <div id="crmEnvios" style="max-height:220px;overflow:auto;margin-top:10px">Cargando…</div>
              </details>
              </div>
            </div>
          </div>
        </div>
      </div>`;
    closeDetalle();
    document.body.insertAdjacentHTML('beforeend', html);
    document.getElementById('crmActClose').onclick = closeDetalle;
    document.getElementById('crmActModal').onclick = e => { if (e.target.id === 'crmActModal') closeDetalle(); };

    // Switch Importe / Cantidad (kg) del snapshot.
    const snapSel = document.getElementById('crmSnapMetric');
    if (snapSel) snapSel.onchange = (e) => {
      const body = document.getElementById('crmSnapBody');
      if (body) body.innerHTML = snapshotRows((d.snapshot && d.snapshot.productos) || [], e.target.value);
    };

    // Pestañas del panel derecho (folder): t1 Acciones·Etiquetas / t2 Recordatorios·Avisos.
    document.querySelectorAll('#crmActModal .crm-tab').forEach(t => t.onclick = () => {
      const id = t.dataset.tab;
      document.querySelectorAll('#crmActModal .crm-tab').forEach(x => x.classList.toggle('active', x === t));
      document.querySelectorAll('#crmActModal .crm-tabp').forEach(p => { p.style.display = p.dataset.tabp === id ? '' : 'none'; });
    });

    // Bitácora de envíos (respuesta del proveedor) — carga diferida.
    (async () => {
      try {
        const res = await KoguApi.apiFetch(`${BASE}/actividades/${d.actividad_id}/envios`);
        const list = res?.data || res || [];
        const el = document.getElementById('crmEnvios');
        const resumen = document.getElementById('crmEnviosResumen');
        if (!el) return;
        el.innerHTML = list.length ? list.map(e => {
          const col = e.estado === 'enviado' ? 'var(--ok,#16a34a)' : (e.estado === 'fallido' ? 'var(--danger,#dc2626)' : 'var(--muted)');
          const err = e.respuesta && (e.respuesta.error || e.respuesta.reason);
          return `<div style="padding:5px 0;border-bottom:1px solid var(--line);font-size:12px">
            <span style="color:${col};font-weight:600">${esc(e.canal)} · ${esc(e.estado)}</span><span style="color:var(--muted)"> · ${fechaCorta(e.created_at)}</span>
            <div style="color:var(--muted)">${esc(e.destinatario || '')}${e.proveedor_ref ? ' · ' + esc(e.proveedor_ref) : ''}${err ? ' · ' + esc(String(err)) : ''}</div>
          </div>`;
        }).join('') : '<span style="color:var(--muted);font-size:12px">Sin envíos registrados.</span>';
        // Resumen plegado: contador + último envío.
        if (resumen) {
          if (!list.length) { resumen.textContent = '· Sin envíos'; }
          else {
            const u = list[0];
            const okN = list.filter(e => e.estado === 'enviado').length;
            resumen.textContent = `· ${list.length} · último ${u.canal} ${u.estado}`;
            resumen.title = `${okN}/${list.length} enviados`;
          }
        }
      } catch (_) {
        const el = document.getElementById('crmEnvios'); if (el) el.textContent = '—';
        const r = document.getElementById('crmEnviosResumen'); if (r) r.textContent = '—';
      }
    })();

    const refresh = async () => { await openDetalle(d.actividad_id); await loadKpis(); await load(); };

    // Etiquetas: quitar / asignar / crear-y-asignar
    document.querySelectorAll('#crmEtqWrap [data-rm-etq]').forEach(x => x.onclick = async () => {
      try { await KoguApi.apiFetch(`${BASE}/actividades/${d.actividad_id}/etiquetas/${x.dataset.rmEtq}`, { method: 'DELETE' }); await refresh(); }
      catch (err) { KoguApi.toast(err.message, 'error'); }
    });
    const picker = document.getElementById('crmEtqPicker');
    const renderPicker = () => {
      const yaTiene = new Set((d.etiquetas || []).map(e => e.etiqueta_id));
      const disp = catalogo.filter(e => !yaTiene.has(e.etiqueta_id));
      picker.innerHTML = `
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${disp.length ? disp.map(e => `<span style="cursor:pointer" data-add-etq="${esc(e.etiqueta_id)}">${chipEtq(e, false)}</span>`).join('')
                        : '<span class="hint" style="color:var(--muted);font-size:12px">No hay más etiquetas disponibles.</span>'}
        </div>
        ${puedeCrearEtq ? `
        <div style="display:flex;gap:8px;align-items:center;margin-top:10px">
          <input class="input" id="crmEtqNombre" placeholder="Nueva etiqueta" style="max-width:180px"/>
          <input type="color" id="crmEtqColor" value="#2563eb" style="width:42px;height:34px;border:1px solid var(--line);border-radius:8px;background:none;padding:2px"/>
          <button class="btn primary" id="crmEtqCrear" style="font-size:12px">Crear y asignar</button>
        </div>` : ''}`;
      picker.querySelectorAll('[data-add-etq]').forEach(x => x.onclick = async () => {
        try { await KoguApi.apiFetch(`${BASE}/actividades/${d.actividad_id}/etiquetas`, { method: 'POST', body: JSON.stringify({ etiqueta_id: x.dataset.addEtq }) }); await refresh(); }
        catch (err) { KoguApi.toast(err.message, 'error'); }
      });
      const crear = document.getElementById('crmEtqCrear');
      if (crear) crear.onclick = (e) => KoguUi.withLoading(e.target, async () => {
        const nombre = document.getElementById('crmEtqNombre').value.trim();
        if (!nombre) { KoguApi.toast('Escribe un nombre', 'error'); return; }
        const res = await KoguApi.apiFetch(`${BASE}/etiquetas`, { method: 'POST', body: JSON.stringify({ nombre, color: document.getElementById('crmEtqColor').value }) });
        const nueva = res?.data || res;
        await loadEtiquetas();
        await KoguApi.apiFetch(`${BASE}/actividades/${d.actividad_id}/etiquetas`, { method: 'POST', body: JSON.stringify({ etiqueta_id: nueva.etiqueta_id }) });
        await refresh();
      }, 'Creando…').catch(err => KoguApi.toast(err.message, 'error'));
    };
    document.getElementById('crmEtqAdd').onclick = () => {
      const show = picker.style.display === 'none';
      picker.style.display = show ? 'block' : 'none';
      if (show) renderPicker();
    };

    // Seguidores: quitar
    document.querySelectorAll('#crmSeguidores [data-rm-seg]').forEach(x => x.onclick = async () => {
      try { await KoguApi.apiFetch(`${BASE}/actividades/${d.actividad_id}/seguidores/${x.dataset.rmSeg}`, { method: 'DELETE' }); await refresh(); }
      catch (err) { KoguApi.toast(err.message, 'error'); }
    });

    // @menciones — autocompletar usuarios de la empresa
    const mentions = new Map();
    const cInput = document.getElementById('crmNuevoComent');
    const mBox = document.getElementById('crmMentionBox');
    let mTimer;
    const hideM = () => { mBox.style.display = 'none'; mBox.innerHTML = ''; };
    const tokenAt = () => {
      const pos = cInput.selectionStart ?? cInput.value.length;
      const m = cInput.value.slice(0, pos).match(/@([\p{L}\p{N}._-]*)$/u);
      return m ? m[1] : null;
    };
    cInput.addEventListener('input', () => {
      const tok = tokenAt();
      if (tok === null) { hideM(); return; }
      clearTimeout(mTimer);
      mTimer = setTimeout(async () => {
        try {
          const res = await KoguApi.apiFetch(`${BASE}/usuarios${tok ? `?q=${encodeURIComponent(tok)}` : ''}`);
          const users = res?.data || res || [];
          if (!users.length) { hideM(); return; }
          mBox.innerHTML = users.map(u => `<div data-uid="${esc(u.user_id)}" data-nom="${esc(u.nombre)}" style="padding:7px 10px;cursor:pointer;font-size:13px;border-bottom:1px solid var(--line)">${esc(u.nombre)} <span style="color:var(--muted);font-size:11px">${esc(u.email)}</span></div>`).join('');
          mBox.style.display = 'block';
          mBox.querySelectorAll('[data-uid]').forEach(el => el.onmousedown = (ev) => {
            ev.preventDefault();
            const pos = cInput.selectionStart ?? cInput.value.length;
            const before = cInput.value.slice(0, pos).replace(/@([\p{L}\p{N}._-]*)$/u, `@${el.dataset.nom} `);
            cInput.value = before + cInput.value.slice(pos);
            mentions.set(el.dataset.uid, el.dataset.nom);
            hideM(); cInput.focus();
          });
        } catch (_) { hideM(); }
      }, 200);
    });
    cInput.addEventListener('blur', () => setTimeout(hideM, 150));

    document.getElementById('crmAddComent').onclick = (e) => KoguUi.withLoading(e.target, async () => {
      const txt = cInput.value.trim();
      const file = document.getElementById('crmComentFile')?.files?.[0] || null;
      if (!txt && !file) { KoguApi.toast('Escribe un comentario o adjunta un archivo', 'error'); return; }
      const ids = [...mentions.keys()];
      let opts;
      if (file) {
        const fd = new FormData();
        fd.append('comentario', txt);
        fd.append('archivo', file);
        if (ids.length) fd.append('menciones', ids.join(','));
        opts = { method: 'POST', body: fd };
      } else {
        opts = { method: 'POST', body: JSON.stringify({ comentario: txt, menciones: ids }) };
      }
      await KoguApi.apiFetch(`${BASE}/actividades/${d.actividad_id}/comentarios`, opts);
      await refresh();
    }, 'Guardando…').catch(err => KoguApi.toast(err.message, 'error'));

    // Descarga de adjuntos de la bitácora.
    document.querySelectorAll('#crmComents [data-dl-adj]').forEach(a => a.onclick = async (ev) => {
      ev.preventDefault();
      try {
        const res = await KoguApi.authFetchRaw(`${BASE}/actividades/${d.actividad_id}/comentarios/${a.dataset.dlAdj}/archivo`);
        if (!res.ok) { KoguApi.toast('No se pudo descargar el adjunto.', 'error'); return; }
        const blob = await res.blob();
        const cd = res.headers.get('Content-Disposition') || '';
        const m = cd.match(/filename="?([^"]+)"?/);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url; link.download = m ? m[1] : 'adjunto';
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      } catch (err) { KoguApi.toast(err.message, 'error'); }
    });

    document.getElementById('crmAddRec').onclick = (e) => KoguUi.withLoading(e.target, async () => {
      const f = document.getElementById('crmRecFecha').value;
      if (!f) { KoguApi.toast('Elige una fecha', 'error'); return; }
      await KoguApi.apiFetch(`${BASE}/actividades/${d.actividad_id}/recordatorios`, { method: 'POST', body: JSON.stringify({ fecha_programada: f, canal: document.getElementById('crmRecCanal').value }) });
      await refresh();
    }, 'Programando…').catch(err => KoguApi.toast(err.message, 'error'));

    if (activa) {
      const patch = async (body, msg) => {
        await KoguApi.apiFetch(`${BASE}/actividades/${d.actividad_id}`, { method: 'PATCH', body: JSON.stringify(body) });
        KoguApi.toast(msg, 'success');
        await refresh();
      };
      const tomar = document.getElementById('crmTomar');
      if (tomar) tomar.onclick = (e) => KoguUi.withLoading(e.target, () => patch({ estado: 'en_proceso' }, 'Actividad en proceso'), 'Guardando…').catch(err => KoguApi.toast(err.message, 'error'));
      // Vacío no es "sin vigencia": mandar null la borraba (captura del 27-nov).
      document.getElementById('crmGuardarVig').onclick = (e) => {
        const f = document.getElementById('crmFechaLim').value;
        if (!f) { KoguApi.toast('Elige una fecha para la nueva vigencia', 'error'); return Promise.resolve(); }
        return KoguUi.withLoading(e.target, () => patch({ fecha_limite: f }, 'Vigencia actualizada'), 'Guardando…').catch(err => KoguApi.toast(err.message, 'error'));
      };
      if (esLead) bindLead(d, refresh);
      // Reasignar agente (admin o quien asigna): solo el responsable de la actividad.
      const selAg = document.getElementById('crmReasignarAgente');
      if (selAg) {
        KoguApi.apiFetch(`${BASE}/agentes`).then((res) => {
          const filas = (res && res.data && res.data.rows) || (res && res.data) || [];
          if (!Array.isArray(filas)) return;
          selAg.innerHTML = `<option value="">${d.agente_id ? '— cambiar a —' : '— elige agente —'}</option>` + filas
            .filter((a) => a.agente_id !== d.agente_id)
            .map((a) => `<option value="${esc(a.agente_id)}">${esc(a.agente_nombre || a.nombre || a.agente_id)}</option>`).join('');
        }).catch(() => {});
        document.getElementById('crmReasignarBtn').onclick = (e) => {
          const agente_id = selAg.value;
          if (!agente_id) { KoguApi.toast('Elige el agente responsable', 'error'); return; }
          return KoguUi.withLoading(e.target, async () => {
            try {
              await KoguApi.apiFetch(`${BASE}/actividades/${encodeURIComponent(d.actividad_id)}/agente`, { method: 'POST', body: JSON.stringify({ agente_id }) });
              KoguApi.toast('Agente reasignado', 'success');
              await refresh();
            } catch (err) { KoguApi.toast(err.message, 'error'); }
          }, 'Guardando…');
        };
      }
      const btnCerrar = document.getElementById('crmCerrar');
      if (btnCerrar) btnCerrar.onclick = (e) => {
        const r = document.getElementById('crmResultado').value;
        if (!r) { KoguApi.toast('Elige un resultado para cerrar', 'error'); return; }
        KoguUi.withLoading(e.target, () => patch({ estado: 'cerrada', resultado: r }, 'Actividad cerrada'), 'Cerrando…').catch(err => KoguApi.toast(err.message, 'error'));
      };
      document.getElementById('crmCancelar').onclick = (e) => KoguUi.withLoading(e.target, () => patch({ estado: 'cancelada' }, 'Actividad cancelada'), 'Cancelando…').catch(err => KoguApi.toast(err.message, 'error'));
    }

    // Re abrir: pide motivo y vigencia nueva (por omisión hoy + 15, por
    // componentes locales: toISOString daría mañana después de las 18:00).
    const btnReabrir = document.getElementById('crmReabrir');
    if (btnReabrir) {
      const hoyMas15 = () => {
        const f = new Date(); f.setDate(f.getDate() + 15);
        return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
      };
      btnReabrir.onclick = () => {
        document.getElementById('crmReabrirForm').style.display = '';
        btnReabrir.style.display = 'none';
        document.getElementById('crmReabrirFecha').value = hoyMas15();
        document.getElementById('crmReabrirMotivo').focus();
      };
      document.getElementById('crmReabrirCancel').onclick = () => {
        document.getElementById('crmReabrirForm').style.display = 'none';
        btnReabrir.style.display = '';
      };
      document.getElementById('crmReabrirOk').onclick = (e) => {
        const motivo = document.getElementById('crmReabrirMotivo').value.trim();
        if (!motivo) { KoguApi.toast('Escribe el motivo para reabrir', 'error'); return Promise.resolve(); }
        const fecha_limite = document.getElementById('crmReabrirFecha').value || null;
        return KoguUi.withLoading(e.target, async () => {
          await KoguApi.apiFetch(`${BASE}/actividades/${d.actividad_id}/reabrir`, { method: 'POST', body: JSON.stringify({ motivo, fecha_limite }) });
          KoguApi.toast('Actividad reabierta en proceso', 'success');
          await refresh();
        }, 'Reabriendo…').catch(err => KoguApi.toast(err.message, 'error'));
      };
    }
  }

  // ── Gestor de etiquetas (solo admin: renombrar / recolorear / eliminar) ──────
  function closeGestor() { document.getElementById('crmGestModal')?.remove(); }
  function openGestor() {
    const rows = catalogo.map(e => `
      <div data-row="${esc(e.etiqueta_id)}" style="display:flex;gap:8px;align-items:center;padding:7px 0;border-bottom:1px solid var(--line)">
        <input type="color" value="${esc(e.color || '#64748b')}" data-col style="width:38px;height:32px;border:1px solid var(--line);border-radius:8px;background:none;padding:2px"/>
        <input class="input" value="${esc(e.nombre)}" data-nom style="flex:1"/>
        <button class="btn" data-save style="font-size:12px">Guardar</button>
        <button class="btn" data-del style="font-size:12px;color:var(--danger,#dc2626)">Eliminar</button>
      </div>`).join('') || '<div class="empty">Aún no hay etiquetas. Créalas desde una actividad.</div>';
    const html = `
      <div id="crmGestModal" style="position:fixed;inset:0;z-index:10001;background:rgba(15,23,42,.55);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:32px 16px">
        <div style="background:var(--panel,#fff);border-radius:16px;max-width:560px;width:100%;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,.3)">
          <div class="row" style="align-items:flex-start;margin-bottom:8px">
            <div><div class="eyebrow">CRM · Etiquetas</div><h2 style="margin:4px 0 0">Gestionar etiquetas</h2>
              <div class="hint" style="color:var(--muted);font-size:12px">Renombrar, recolorear o eliminar. Afecta a todas las actividades.</div></div>
            <button class="btn" id="crmGestClose">Cerrar ✕</button>
          </div>
          <div style="margin-top:10px">${rows}</div>
        </div>
      </div>`;
    closeGestor();
    document.body.insertAdjacentHTML('beforeend', html);
    document.getElementById('crmGestClose').onclick = closeGestor;
    document.getElementById('crmGestModal').onclick = e => { if (e.target.id === 'crmGestModal') closeGestor(); };
    document.querySelectorAll('#crmGestModal [data-row]').forEach(row => {
      const id = row.dataset.row;
      row.querySelector('[data-save]').onclick = (e) => KoguUi.withLoading(e.target, async () => {
        await KoguApi.apiFetch(`${BASE}/etiquetas/${id}`, { method: 'PATCH', body: JSON.stringify({ nombre: row.querySelector('[data-nom]').value.trim(), color: row.querySelector('[data-col]').value }) });
        KoguApi.toast('Etiqueta actualizada', 'success');
        await loadEtiquetas(); await load();
      }, 'Guardando…').catch(err => KoguApi.toast(err.message, 'error'));
      row.querySelector('[data-del]').onclick = async () => {
        if (!confirm('¿Eliminar esta etiqueta? Se quitará de todas las actividades.')) return;
        try {
          await KoguApi.apiFetch(`${BASE}/etiquetas/${id}`, { method: 'DELETE' });
          KoguApi.toast('Etiqueta eliminada', 'success');
          await loadEtiquetas(); await load(); openGestor();
        } catch (err) { KoguApi.toast(err.message, 'error'); }
      };
    });
  }

  // ── Nueva actividad (manual, sin snapshot del Radar) ─────────
  function closeNueva() { document.getElementById('crmNuevaModal')?.remove(); }
  function openNuevaActividad() {
    let selCli = null;
    const hintDirecta = `Seguimiento manual${puedeElegirAgente ? '' : ' de tu cartera'}. Solo título, nota y vigencia son obligatorios.`;
    const html = `
      <div id="crmNuevaModal" style="position:fixed;inset:0;z-index:10001;background:rgba(15,23,42,.55);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:28px 16px">
        <div style="background:var(--panel,#fff);border-radius:16px;max-width:580px;width:100%;box-shadow:0 24px 70px rgba(0,0,0,.3);overflow:hidden">
          <div style="padding:20px 24px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:flex-start;gap:16px">
            <div><div class="eyebrow">CRM · Nueva actividad</div><h2 id="crmNuevaH2" style="margin:4px 0 0;font-size:21px">Crear actividad</h2>
              <div id="crmNuevaHint" class="hint" style="color:var(--muted);font-size:12px;margin-top:2px">${hintDirecta}</div></div>
            <button class="btn" id="crmNuevaClose">✕</button>
          </div>
          <div style="padding:20px 24px;display:flex;flex-direction:column;gap:15px">
            <div style="display:flex;gap:6px;padding:4px;border:1px solid var(--line);border-radius:10px;background:var(--bg,#f8fafc)">
              <button type="button" class="btn primary" id="crmNuevaTipoDirecta" style="flex:1">Directa</button>
              <button type="button" class="btn" id="crmNuevaTipoLead" style="flex:1">Lead de ventas</button>
            </div>
            ${puedeElegirAgente ? `<div><div class="label-text">Agente responsable <span style="color:var(--muted);font-weight:400">(${puedeAdmin ? 'opcional' : 'requerido'})</span></div>
              <select class="select" id="crmNuevaAgente" style="width:100%;margin-top:4px"><option value="">${puedeAdmin ? '— sin agente (general) —' : '— selecciona agente —'}</option></select></div>` : ''}
            <div id="crmNuevaDirecta" style="display:flex;flex-direction:column;gap:15px">
            <div>
              <div class="label-text">Cliente <span style="color:var(--muted);font-weight:400">(opcional)</span></div>
              <div style="position:relative;margin-top:4px">
                <input class="input" id="crmNuevaCli" placeholder="Busca por nombre o clave… (vacío = actividad general)" autocomplete="off" style="width:100%"/>
                <div id="crmNuevaCliBox" style="display:none;position:absolute;left:0;right:0;top:100%;z-index:5;background:var(--panel,#fff);border:1px solid var(--line);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.18);max-height:200px;overflow:auto;margin-top:2px"></div>
              </div>
              <div id="crmNuevaCliSel" class="hint" style="color:var(--muted);font-size:12px;margin-top:4px"></div>
            </div>
            <div><div class="label-text">Título</div><input class="input" id="crmNuevaTitulo" placeholder="Título de la actividad" style="width:100%;margin-top:4px"/></div>
            <div><div class="label-text">Nota / plan de acción</div><textarea class="input" id="crmNuevaNota" rows="3" placeholder="¿Qué se va a hacer?" style="width:100%;margin-top:4px"></textarea></div>
            <div><div class="label-text">Vigencia (fecha límite)</div><input class="input" id="crmNuevaFecha" type="date" value="${hoyMas(15)}" style="width:100%;margin-top:4px"/></div>
            </div>
            <div id="crmLeadForm" style="display:none;flex-direction:column;gap:15px">
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
                <div><div class="label-text">Canal</div>
                  <select class="select" id="crmLeadCanal" style="width:100%;margin-top:4px"><option value="">— ¿por dónde llegó? —</option></select></div>
                <div><div class="label-text">Fecha de recepción</div>
                  <input class="input" id="crmLeadFecha" type="date" value="${hoyMx()}" style="width:100%;margin-top:4px"/>
                  <div id="crmLeadFechaHint" class="hint" style="color:var(--muted);font-size:11px;margin-top:3px">La del correo con la solicitud.</div></div>
              </div>
              <div>
                <div class="label-text">Prospecto o cliente</div>
                <div style="position:relative;margin-top:4px">
                  <input class="input" id="crmLeadCli" placeholder="Busca por nombre, RFC o clave…" autocomplete="off" style="width:100%"/>
                  <div id="crmLeadCliBox" style="display:none;position:absolute;left:0;right:0;top:100%;z-index:5;background:var(--panel,#fff);border:1px solid var(--line);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.18);max-height:200px;overflow:auto;margin-top:2px"></div>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;gap:8px">
                  <div id="crmLeadCliSel" class="hint" style="color:var(--muted);font-size:12px"></div>
                  <button type="button" class="btn" id="crmLeadNuevoProsp" style="font-size:12px;padding:3px 10px">+ Prospecto nuevo</button>
                </div>
                <div id="crmLeadProspBox" style="display:none;grid-template-columns:2fr 1fr;gap:10px;margin-top:8px;padding:10px;border:1px dashed var(--line);border-radius:8px">
                  <div><div class="label-text">Empresa (prospecto nuevo)</div><input class="input" id="crmLeadProspNombre" style="width:100%;margin-top:4px"/></div>
                  <div><div class="label-text">RFC <span style="color:var(--muted);font-weight:400">(opcional)</span></div><input class="input" id="crmLeadProspRfc" maxlength="13" style="width:100%;margin-top:4px;text-transform:uppercase"/></div>
                </div>
              </div>
              <div>
                <div class="label-text">Contacto <span style="color:var(--muted);font-weight:400">(opcional)</span></div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:4px">
                  <input class="input" id="crmLeadContNombre" placeholder="Nombre"/>
                  <input class="input" id="crmLeadContPuesto" placeholder="Puesto"/>
                  <input class="input" id="crmLeadContTel" placeholder="Teléfono"/>
                  <input class="input" id="crmLeadContEmail" type="email" placeholder="Correo"/>
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 2fr;gap:12px">
                <div><div class="label-text">Línea</div>
                  <select class="select" id="crmLeadLinea" style="width:100%;margin-top:4px"><option value="">— sin línea —</option></select></div>
                <div><div class="label-text">Producto de interés</div><input class="input" id="crmLeadProducto" style="width:100%;margin-top:4px"/></div>
              </div>
              <div><div class="label-text">Qué pidió el cliente</div><textarea class="input" id="crmLeadMensaje" rows="3" placeholder="Uso del producto, especificaciones, lo que dice el correo…" style="width:100%;margin-top:4px"></textarea></div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
                <div><div class="label-text">Volumen estimado (kg) <span style="color:var(--muted);font-weight:400">(opcional)</span></div><input class="input" id="crmLeadVolumen" type="number" min="0" step="any" style="width:100%;margin-top:4px"/></div>
                <div><div class="label-text">Por</div><select class="select" id="crmLeadPeriodo" style="width:100%;margin-top:4px">
                  <option value="">—</option><option value="mes">Mes</option><option value="pedido">Pedido</option><option value="anio">Año</option></select></div>
              </div>
            </div>
          </div>
          <div style="padding:16px 24px;border-top:1px solid var(--line);display:flex;gap:8px;justify-content:flex-end">
            <button class="btn" id="crmNuevaCancel">Cancelar</button>
            <button class="btn primary" id="crmNuevaGuardar">Crear actividad</button>
          </div>
        </div>
      </div>`;
    closeNueva();
    document.body.insertAdjacentHTML('beforeend', html);
    const close = () => closeNueva();
    document.getElementById('crmNuevaClose').onclick = close;
    document.getElementById('crmNuevaCancel').onclick = close;
    document.getElementById('crmNuevaModal').onclick = e => { if (e.target.id === 'crmNuevaModal') close(); };

    if (puedeElegirAgente) {
      KoguApi.apiFetch(`${BASE}/agentes`).then(res => {
        const ags = res?.data || res || [];
        const s = document.getElementById('crmNuevaAgente');
        const ph = puedeAdmin ? '— sin agente (general) —' : '— selecciona agente —';
        if (s) s.innerHTML = `<option value="">${ph}</option>` + ags.map(a => `<option value="${esc(a.agente_id)}">${esc(a.agente_nombre)}</option>`).join('');
      }).catch(() => {});
    }

    const cli = document.getElementById('crmNuevaCli');
    const box = document.getElementById('crmNuevaCliBox');
    let t;
    const hide = () => { box.style.display = 'none'; box.innerHTML = ''; };
    cli.addEventListener('input', () => {
      selCli = null; document.getElementById('crmNuevaCliSel').textContent = '';
      clearTimeout(t);
      t = setTimeout(async () => {
        try {
          const res = await KoguApi.apiFetch(`${BASE}/clientes?q=${encodeURIComponent(cli.value.trim())}`);
          const arr = res?.data || res || [];
          if (!arr.length) { hide(); return; }
          box.innerHTML = arr.map(x => `<div data-cref="${esc(x.cliente_ref)}" data-nom="${esc(x.nombre)}" data-ag="${esc(x.agente_id || '')}" style="padding:7px 10px;cursor:pointer;font-size:13px;border-bottom:1px solid var(--line)">${esc(x.nombre)} <span style="color:var(--muted);font-size:11px">· ${esc(x.cliente_ref)}${x.agente_nombre ? ' · ' + esc(x.agente_nombre) : ''}</span></div>`).join('');
          box.style.display = 'block';
          box.querySelectorAll('[data-cref]').forEach(el => el.onmousedown = (ev) => {
            ev.preventDefault();
            selCli = { cliente_ref: el.dataset.cref, nombre: el.dataset.nom, agente_id: el.dataset.ag || null };
            cli.value = el.dataset.nom;
            document.getElementById('crmNuevaCliSel').textContent = `Cliente ${el.dataset.cref}`;
            const tit = document.getElementById('crmNuevaTitulo');
            if (!tit.value.trim()) tit.value = `Seguimiento ${el.dataset.nom}`;
            if (puedeElegirAgente && selCli.agente_id) { const s = document.getElementById('crmNuevaAgente'); if (s) s.value = selCli.agente_id; }
            hide();
          });
        } catch (_) { hide(); }
      }, 250);
    });
    cli.addEventListener('blur', () => setTimeout(hide, 150));

    // ── Lead de ventas ──────────────────────────────────────────
    let tipo = 'directa';
    let canales = [];
    let leadCargado = false;
    let leadCli = null;       // prospecto/cliente existente elegido
    let leadNuevo = false;    // alta de prospecto nuevo
    const $n = id => document.getElementById(id);
    const ponTipo = (t) => {
      tipo = t;
      const esLead = t === 'lead';
      $n('crmNuevaDirecta').style.display = esLead ? 'none' : 'flex';
      $n('crmLeadForm').style.display = esLead ? 'flex' : 'none';
      $n('crmNuevaTipoDirecta').className = esLead ? 'btn' : 'btn primary';
      $n('crmNuevaTipoLead').className = esLead ? 'btn primary' : 'btn';
      $n('crmNuevaGuardar').textContent = esLead ? 'Crear lead' : 'Crear actividad';
      $n('crmNuevaH2').textContent = esLead ? 'Crear lead' : 'Crear actividad';
      $n('crmNuevaHint').textContent = esLead
        ? 'Lead de ventas. Canal y prospecto son obligatorios; la etapa inicia en Recibido.'
        : hintDirecta;
      if (esLead && !leadCargado) { leadCargado = true; cargaCatalogosLead(); }
    };
    const cargaCatalogosLead = () => {
      KoguApi.apiFetch(`${BASE}/leads/canales`).then(res => {
        canales = res?.data || res || [];
        const s = $n('crmLeadCanal');
        if (s) s.innerHTML = '<option value="">— ¿por dónde llegó? —</option>'
          + canales.map(x => `<option value="${esc(x.canal_id)}">${esc(x.nombre)}${x.es_evento ? ' · evento' : ''}</option>`).join('');
      }).catch(() => {});
      KoguApi.apiFetch(`${BASE}/leads/lineas`).then(res => {
        const ls = res?.data || res || [];
        const s = $n('crmLeadLinea');
        if (s) s.innerHTML = '<option value="">— sin línea —</option>'
          + ls.map(x => `<option value="${esc(x.clave)}">${esc(x.nombre)}</option>`).join('');
      }).catch(() => {});
    };
    $n('crmNuevaTipoDirecta').onclick = () => ponTipo('directa');
    $n('crmNuevaTipoLead').onclick = () => ponTipo('lead');

    // Canal evento → la fecha es la del evento; portal/web → la del correo.
    $n('crmLeadCanal').addEventListener('change', () => {
      const cn = canales.find(x => x.canal_id === $n('crmLeadCanal').value);
      const f = $n('crmLeadFecha');
      const h = $n('crmLeadFechaHint');
      if (cn && cn.es_evento && cn.fecha_evento) {
        f.value = String(cn.fecha_evento).slice(0, 10);
        h.textContent = 'Día del evento.';
      } else {
        h.textContent = 'La del correo con la solicitud.';
      }
    });

    const lcli = $n('crmLeadCli');
    const lbox = $n('crmLeadCliBox');
    let lt;
    const lhide = () => { lbox.style.display = 'none'; lbox.innerHTML = ''; };
    lcli.addEventListener('input', () => {
      leadCli = null; $n('crmLeadCliSel').textContent = ''; $n('crmLeadCliSel').style.color = '';
      clearTimeout(lt);
      const q = lcli.value.trim();
      if (!q) { lhide(); return; }
      lt = setTimeout(async () => {
        try {
          const res = await KoguApi.apiFetch(`${BASE}/leads/clientes?q=${encodeURIComponent(q)}`);
          const arr = res?.data || res || [];
          if (!arr.length) {
            lbox.innerHTML = `<div style="padding:7px 10px;font-size:12px;color:var(--muted)">Sin coincidencias. Usa “+ Prospecto nuevo”.</div>`;
            lbox.style.display = 'block'; return;
          }
          lbox.innerHTML = arr.map(x => `<div data-cid="${esc(x.cliente_id)}" data-nom="${esc(x.nombre)}" data-vivo="${esc(x.lead_vivo_id || '')}" style="padding:7px 10px;cursor:pointer;font-size:13px;border-bottom:1px solid var(--line)">${esc(x.nombre)}
            <span style="color:var(--muted);font-size:11px">· ${esc(x.estatus_comercial === 'prospecto' ? 'Prospecto' : (x.cve_cte || 'Cliente'))}${x.agente_nombre ? ' · ' + esc(x.agente_nombre) : ''}</span>${x.lead_vivo_id ? ' <span style="color:#b45309;font-size:11px;font-weight:700">· lead abierto</span>' : ''}</div>`).join('');
          lbox.style.display = 'block';
          lbox.querySelectorAll('[data-cid]').forEach(el => el.onmousedown = (ev) => {
            ev.preventDefault();
            leadCli = { cliente_id: el.dataset.cid, nombre: el.dataset.nom, lead_vivo_id: el.dataset.vivo || null };
            leadNuevo = false; $n('crmLeadProspBox').style.display = 'none';
            lcli.value = el.dataset.nom;
            const sel = $n('crmLeadCliSel');
            sel.textContent = leadCli.lead_vivo_id ? 'Ya tiene un lead abierto: síguelo desde la lista de actividades.' : 'Seleccionado';
            sel.style.color = leadCli.lead_vivo_id ? '#b45309' : '';
            lhide();
          });
        } catch (_) { lhide(); }
      }, 250);
    });
    lcli.addEventListener('blur', () => setTimeout(lhide, 150));
    $n('crmLeadNuevoProsp').onclick = () => {
      leadNuevo = !leadNuevo;
      $n('crmLeadProspBox').style.display = leadNuevo ? 'grid' : 'none';
      if (leadNuevo) {
        leadCli = null; $n('crmLeadCliSel').textContent = '';
        if (!$n('crmLeadProspNombre').value) $n('crmLeadProspNombre').value = lcli.value.trim();
        $n('crmLeadProspNombre').focus();
      }
    };

    const guardarLead = async () => {
      const canalId = $n('crmLeadCanal').value;
      if (!canalId) { KoguApi.toast('Elige el canal por el que llegó el lead', 'error'); return; }
      const nomNuevo = $n('crmLeadProspNombre').value.trim();
      if (!leadCli && !(leadNuevo && nomNuevo)) { KoguApi.toast('Elige un prospecto o cliente, o da de alta un prospecto nuevo', 'error'); return; }
      if (leadCli && leadCli.lead_vivo_id) { KoguApi.toast(`${leadCli.nombre} ya tiene un lead abierto`, 'error'); return; }
      const val = id => $n(id).value.trim();
      const body = { canal_id: canalId };
      if (val('crmLeadFecha')) body.fecha_recepcion = val('crmLeadFecha');
      if (leadCli) body.cliente_id = leadCli.cliente_id;
      else body.prospecto = { nombre: nomNuevo, ...(val('crmLeadProspRfc') ? { rfc: val('crmLeadProspRfc').toUpperCase() } : {}) };
      if (val('crmLeadContNombre')) {
        body.contacto = { nombre: val('crmLeadContNombre') };
        if (val('crmLeadContPuesto')) body.contacto.puesto = val('crmLeadContPuesto');
        if (val('crmLeadContTel')) body.contacto.telefono = val('crmLeadContTel');
        if (val('crmLeadContEmail')) body.contacto.email = val('crmLeadContEmail');
      }
      if (val('crmLeadLinea')) body.linea_clave = val('crmLeadLinea');
      if (val('crmLeadProducto')) body.producto_interes = val('crmLeadProducto');
      if (val('crmLeadMensaje')) body.mensaje_cliente = val('crmLeadMensaje');
      if (val('crmLeadVolumen')) body.volumen_estimado = Number(val('crmLeadVolumen'));
      if (val('crmLeadPeriodo')) body.volumen_periodo = val('crmLeadPeriodo');
      if (puedeElegirAgente) {
        const ag = $n('crmNuevaAgente')?.value || '';
        if (ag) body.agente_id = ag;
      }
      try {
        await KoguApi.apiFetch(`${BASE}/leads`, { method: 'POST', body: JSON.stringify(body) });
        KoguApi.toast('Lead creado', 'success');
        close();
        await loadKpis(); await load();
      } catch (err) {
        // El modal se queda abierto: no se pierde lo capturado.
        KoguApi.toast(err.message, 'error');
      }
    };

    document.getElementById('crmNuevaGuardar').onclick = (e) => KoguUi.withLoading(e.target, async () => {
      if (tipo === 'lead') { await guardarLead(); return; }
      const titulo = document.getElementById('crmNuevaTitulo').value.trim();
      const nota = document.getElementById('crmNuevaNota').value.trim();
      const fecha = document.getElementById('crmNuevaFecha').value;
      if (!titulo) { KoguApi.toast('Escribe un título', 'error'); return; }
      if (!nota) { KoguApi.toast('Escribe una nota / plan de acción', 'error'); return; }
      if (!fecha) { KoguApi.toast('Indica una vigencia', 'error'); return; }
      const body = { origen: 'manual', titulo, descripcion: nota, fecha_limite: fecha };
      if (selCli) { body.cliente_ref = selCli.cliente_ref; body.cliente_nombre = selCli.nombre; }
      if (puedeElegirAgente) {
        const ag = document.getElementById('crmNuevaAgente')?.value || (selCli ? selCli.agente_id : '');
        // Admin: agente opcional (vacío = general). Asignador sin cartera
        // propia (ej. Director de Ventas): el agente es obligatorio.
        if (!ag && puedeAsignar && !puedeAdmin) { KoguApi.toast('Selecciona el agente responsable', 'error'); return; }
        if (ag) body.agente_id = ag;
      }
      try {
        await KoguApi.apiFetch(`${BASE}/actividades`, { method: 'POST', body: JSON.stringify(body) });
        KoguApi.toast('Actividad creada', 'success');
        close();
        await loadKpis(); await load();
      } catch (err) { KoguApi.toast(err.message, 'error'); }
    }, 'Creando…');
  }

  document.getElementById('estFil').onchange = load;
  document.getElementById('vigFil').onchange = load;
  document.getElementById('etqFil').onchange = load;
  ['filDesde', 'filHasta', 'filOrigen', 'filAgente', 'filPeriodo', 'filSev']
    .forEach((id) => { document.getElementById(id).onchange = load; });
  document.getElementById('filCliente').onclick = openCliModal;
  // Agentes para el filtro: misma lectura de la respuesta que KPIs.
  KoguApi.apiFetch(`${BASE}/agentes`).then((res) => {
    const filas = (res && res.data && res.data.rows) || (res && res.data) || [];
    const s = document.getElementById('filAgente');
    if (s && Array.isArray(filas)) {
      s.innerHTML = '<option value="">Todos los agentes</option>'
        + filas.map((a) => `<option value="${esc(a.agente_id)}">${esc(a.agente_nombre || a.nombre || a.agente_id)}</option>`).join('');
    }
  }).catch(() => {});
  if (puedeCrearAct) { const n = document.getElementById('crmNuevaActBtn'); n.style.display = ''; n.onclick = openNuevaActividad; }
  if (puedeGestEtq) { const g = document.getElementById('gestEtqBtn'); g.style.display = ''; g.onclick = openGestor; }
  // Al cambiar de empresa el cliente elegido ya no aplica: no dejar residuos.
  KoguShell.subscribeEmpresaActivaChange(async () => { cliSel = null; pintaCliente(); await loadEtiquetas(); await loadKpis(); await load(); });
  await loadEtiquetas();
  await loadKpis();
  await load();

  // Llegada por liga desde otra pantalla: actividades.html?act=<id>.
  //
  // Los KPIs de seguimiento mandan aquí para leer la retroalimentación de
  // todos. Se abre DESPUÉS de pintar la lista, para que al cerrar el detalle
  // quede la pantalla de siempre y no un fondo en blanco. Si el id no existe
  // o no es de su alcance, `openDetalle` avisa y la lista sigue usable.
  const actPorLiga = new URLSearchParams(location.search).get('act');
  if (actPorLiga) await openDetalle(actPorLiga);
});
