document.addEventListener('DOMContentLoaded', async () => {
  const PAGE = '/modules/rc/mi-panel.html';
  const BASE = '/protected/rc';
  // Vendedor (su cartera) o Dirección (consulta la de cualquier agente).
  const PERM = ['screen.ventas.vendedor', 'screen.ventas.direccion'];

  const b = await KoguShell.initShell({
    currentPage: PAGE,
    title: 'Mi panel',
    description: 'Tu cartera: avance vs meta y tus clientes en riesgo · Radar Comercial.',
    requiredPermission: PERM,
  });
  if (!b) return;

  const c = document.getElementById('pageContent');
  c.innerHTML = `
<div class="stack" style="gap:16px">
  <div class="card">
    <div class="row">
      <div><div class="eyebrow">Radar · Vendedor</div><h2 id="tituloPanel">Mi panel</h2>
        <div class="hint" id="metaInfo" style="margin-top:4px;color:var(--muted)">—</div>
      </div>
      <div style="display:flex;gap:10px;align-items:center">
        <select class="select" id="anioFil" style="max-width:110px"></select>
        <select class="select" id="agenteSel" style="max-width:240px" title="Ver cartera de un agente"><option value="">Mi cartera (mi usuario)</option></select>
        <select class="select" id="metricaFil" style="max-width:160px">
          <option value="dinero">$ Dinero (MXN)</option>
          <option value="cantidad">⚖ Cantidad (kg)</option>
        </select>
        <button class="btn" id="exportBtn" title="Descargar Excel del agente">⬇ Exportar</button>
      </div>
    </div>
    <div id="cumplCard" style="margin-top:14px"></div>
  </div>

  <div class="card">
    <div class="row">
      <div><div class="eyebrow">Acción</div><h2 id="listaTitulo">Mis clientes en riesgo</h2></div>
      <div style="display:flex;gap:10px">
        <select class="select" id="vistaFil">
          <option value="riesgo">Solo en riesgo</option>
          <option value="sanos">Solo sanos</option>
          <option value="cartera">Toda la cartera</option>
          <option value="ventas">Ventas por mes</option>
        </select>
        <select class="select" id="sevFil">
          <option value="">Toda severidad</option>
          <option value="critica">Crítica</option>
          <option value="alerta">Alerta</option>
          <option value="info">Info</option>
        </select>
      </div>
    </div>

    <!-- Periodo propio de Mi panel (solo aplica a la vista "Solo en riesgo") -->
    <div id="periodoBox" style="margin-top:12px">
      <div style="display:flex;gap:10px;align-items:end;flex-wrap:wrap">
        <div style="max-width:260px">
          <div class="label-text">Periodo comparativo (independiente)</div>
          <select class="select" id="presetFil">
            <option value="auto">Meses cerrados vs año pasado</option>
            <option value="mes">Mes vs mes anterior</option>
            <option value="custom">Personalizado</option>
          </select>
        </div>
        <div id="customPeriodos" style="display:none;gap:8px;align-items:end;flex-wrap:wrap">
          <div><div class="label-text">P1 desde</div><input class="input" id="p1d" type="date"/></div>
          <div><div class="label-text">P1 hasta</div><input class="input" id="p1h" type="date"/></div>
          <span style="align-self:center;color:var(--muted)">vs</span>
          <div><div class="label-text">P2 desde</div><input class="input" id="p2d" type="date"/></div>
          <div><div class="label-text">P2 hasta</div><input class="input" id="p2h" type="date"/></div>
          <button class="btn" id="aplicarPeriodo">Aplicar</button>
        </div>
      </div>
    </div>

    <div id="carteraResumen" style="margin-top:14px"></div>
    <div id="alertas" style="margin-top:14px"></div>
  </div>
</div>`;

  const money = v => KoguUi.money(Number(v || 0));
  const sel = id => document.getElementById(id)?.value ?? '';
  const show = (id, v) => { const el = document.getElementById(id); if (el) el.style.display = v ? '' : 'none'; };
  // Filtro por MOTIVO, igual que en la Bandeja: se maneja con clic en los KPI
  // de la cartera en riesgo. El select de arriba filtra severidad; ninguno
  // filtraba motivo, así que "Encogiendo: 3" no se podía abrir.
  //
  // '' = sin filtro. 'riesgo' es el subconjunto que SUMA el primer KPI: caída
  // más dormancia, sin deriva.
  let motivoFil = '';
  const MOTIVO_PRED = {
    riesgo:    c => !!(c.caida || c.dormancia),
    caida:     c => !!c.caida,
    dormancia: c => !!c.dormancia,
    deriva:    c => !!c.deriva,
  };
  const MOTIVO_TXT = {
    riesgo: 'los que suman el monto en riesgo',
    // Vocabulario del 27-nov (opción A): el tiempo va en la palabra. A ventas
    // le costaba leer "encogiendo"; la baja de golpe del bimestre y la que
    // viene de todo el año se distinguen sin leer el subtítulo.
    caida: 'caída reciente',
    dormancia: 'sin compra',
    deriva: 'baja sostenida',
  };
  // Tarjeta KPI compacta (más eficiente en espacio que KoguUi.cardStat).
  //
  // Con `motivo` la tarjeta se vuelve un filtro: un clic recorta la lista de
  // abajo, otro clic la suelta. `motivo: ''` limpia (es la lista completa).
  const miniCard = (lbl, val, hint = '', color = '', motivo = null) => {
    const esFil = motivo !== null;
    const on = esFil && motivoFil === motivo;
    const borde = on ? 'var(--brand,#2563eb)' : 'var(--line)';
    const extra = esFil
      ? `cursor:pointer;user-select:none;transition:background .12s,border-color .12s${on ? ';background:rgba(37,99,235,.07)' : ''}`
      : '';
    const attr = esFil
      ? ` data-motivo="${KoguUi.escapeHtml(motivo)}" title="${on ? 'Quitar el filtro' : motivo === '' ? 'Ver todos' : `Ver sólo ${MOTIVO_TXT[motivo] || ''}`}"`
      : '';
    return `
    <div${attr} style="border:1px solid ${borde};border-radius:10px;padding:9px 12px;${extra}">
      <div style="font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.03em">${KoguUi.escapeHtml(lbl)}${on ? ' ●' : ''}</div>
      <div style="font-size:17px;font-weight:800;line-height:1.15;margin-top:1px;${color ? `color:${color}` : ''}">${KoguUi.escapeHtml(val)}</div>
      ${hint ? `<div style="font-size:10px;color:var(--muted)">${KoguUi.escapeHtml(hint)}</div>` : ''}
    </div>`;
  };
  let metrica = localStorage.getItem('kogu:rc-metrica') || 'cantidad';
  const esDinero = () => metrica === 'dinero';
  const nf0 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
  const fmtVal = v => esDinero() ? money(v) : `${nf0.format(Number(v || 0))} kg`;
  const measSubt = r => esDinero() ? Number(r.subt || 0) : Number(r.cantidad || 0);
  const metricaLbl = () => esDinero() ? 'MXN-eq' : 'kg (aprox)';
  const fmtBase = (v, base) => base === 'kg' ? `${nf0.format(Number(v || 0))} kg` : money(v);
  const pct = v => v == null ? '—' : `${Math.round(Number(v) * 100)}%`;
  const MESES = ['', 'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const mesIni = iso => MESES[new Date(iso).getUTCMonth() + 1] || '';
  const mesPrev = iso => MESES[new Date(iso).getUTCMonth()] || MESES[12];
  // Etiqueta de un periodo de la ficha. Lleva AÑO.
  //
  // Sin el año, la cabecera decía "JUL–AGO VS JUL–AGO" — que se lee como
  // comparar un periodo contra sí mismo, y contradecía al filtro de arriba, que
  // sí decía "Jul 26 contra Jul 25".
  //
  // `p1h` es EXCLUSIVO (día siguiente al cierre), así que la etiqueta se arma
  // sobre el día anterior. Restar el día ANTES de leer el año importa: con un
  // p1h del 1-ene-2026 el mes correcto es diciembre, pero el año es 2025, no
  // 2026.
  const menosDia = iso => { const d = new Date(iso); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
  const rangoP1 = p => p?.p1d ? rangoIncl(p.p1d, menosDia(p.p1h)) : '';
  const rangoP2 = p => p?.p2d ? rangoIncl(p.p2d, p.p2h) : '';

  // Periodos propios de Mi panel (independientes de Tablero/Bandeja).
  const pad = n => String(n).padStart(2, '0');
  const isoUTC = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const addDays = (iso, n) => { const d = new Date(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  function computePeriodos() {
    const preset = sel('presetFil');
    if (preset === 'mes') {
      const y = Number(panel.anio) || new Date().getFullYear();
      const m = Number(panel.meses_transcurridos) || 12;
      const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
      return { p1d: isoUTC(py, pm, 1), p1h: isoUTC(y, m, 1), p2d: isoUTC(y, m, 1), p2h: isoUTC(y, m, lastDay(y, m)) };
    }
    if (preset === 'custom') {
      const p1d = sel('p1d'), p1hIn = sel('p1h'), p2d = sel('p2d'), p2h = sel('p2h');
      if (!p1d || !p1hIn || !p2d || !p2h) return null;
      return { p1d, p1h: addDays(p1hIn, 1), p2d, p2h };
    }
    return null; // auto
  }
  const fmtPctCap = d => { const n = Number(d); if (n <= -1) return '−100%+'; return `${(n * 100).toFixed(1)}%`; };
  const SEM = { verde: 'var(--ok,#16a34a)', amarillo: 'var(--warning,#d97706)', naranja: '#ea580c', rojo: 'var(--danger,#dc2626)', sin_meta: 'var(--muted,#64748b)' };
  const SEM_TXT = { verde: 'Al día', amarillo: 'Atención', naranja: 'Atrasado', rojo: 'Crítico', sin_meta: 'Sin meta' };

  let panel = { agente: null, alertas: [], cumplimiento: null };
  let comp = { clientes: [], periodos: null };
  let riskSet = new Set();

  document.getElementById('metricaFil').value = metrica;

  // Selector de año (calendario Ene–Dic; misma lógica que Cumplimiento).
  const anioActual = new Date().getFullYear();
  const anioFilEl = document.getElementById('anioFil');
  anioFilEl.innerHTML = [anioActual, anioActual - 1, anioActual - 2].map(a => `<option value="${a}">${a}</option>`).join('');
  anioFilEl.value = String(anioActual);

  // Selector de agente (para Dirección/Gerencia: previsualizar cualquier cartera).
  // Solo Dirección elige agente. El vendedor (idp_agente) no tiene acceso a
  // /agentes: pedirla daba 403 y el aviso «Sin acceso» (Valeria, 16-dic-2026).
  // El select se queda oculto porque qsAgenteAnio y Exportar lo leen; vacío,
  // el backend resuelve la cartera del propio usuario.
  const puedeElegirAgente = KoguShell.hasPerm(b, 'screen.ventas.direccion');
  if (!puedeElegirAgente) document.getElementById('agenteSel').style.display = 'none';

  async function loadAgentesSel() {
    if (!puedeElegirAgente) return;
    try {
      const res = await KoguApi.apiFetch(`${BASE}/agentes?activo=true`);
      const ags = KoguApi.unwrapRows(res);
      const cur = sel('agenteSel');
      document.getElementById('agenteSel').innerHTML =
        '<option value="">Mi cartera (mi usuario)</option>' +
        ags.map(a => `<option value="${a.agente_id}">${KoguUi.escapeHtml(`${a.cve_agente} · ${a.nombre}`)}</option>`).join('');
      document.getElementById('agenteSel').value = cur;
    } catch (_) { /* sin permiso de agentes: solo "Mi cartera" */ }
  }

  function qsAgenteAnio() {
    const ag = sel('agenteSel'), anio = sel('anioFil');
    const p = new URLSearchParams();
    if (ag) p.set('agente_id', ag);
    if (anio) p.set('anio', anio);
    const s = p.toString();
    return s ? `?${s}` : '';
  }

  async function load() {
    const res = await KoguApi.apiFetch(`${BASE}/mi-panel${qsAgenteAnio()}`);
    panel = res?.data || res;
    if (!panel.agente) {
      document.getElementById('tituloPanel').textContent = 'Panel por agente';
      document.getElementById('metaInfo').textContent = '';
      // Si el selector tiene más de "Mi cartera", el usuario puede elegir
      // (Dirección): lo invitamos a seleccionar. Si no, es un vendedor sin
      // ficha de agente vinculada.
      const selEl = document.getElementById('agenteSel');
      const puedeElegir = selEl && selEl.options.length > 1;
      document.getElementById('cumplCard').innerHTML = puedeElegir
        ? '<div class="empty">Selecciona un agente en el menú de arriba para ver su panel, o entra desde <b>Cumplimiento de agentes</b> haciendo clic en un agente.</div>'
        : '<div class="empty">Tu usuario no está vinculado a un agente. Pide al administrador que lo vincule en <b>Agentes comerciales</b> (campo "Usuario KOGU vinculado").</div>';
      document.getElementById('alertas').innerHTML = '';
      return;
    }
    document.getElementById('tituloPanel').textContent = panel.agente.agente_nombre;
    document.getElementById('metaInfo').textContent =
      `Agente cve ${panel.agente.cve_agente} · año ${panel.anio} · ${panel.meses_transcurridos} meses transcurridos`;
    await loadComp();
    renderCumpl();
    render();
  }

  // Comparativo ON-DEMAND (clientes en riesgo con el periodo propio de Mi panel).
  // Lo usan las TRES vistas para clasificar estado (riesgo/sano), no solo la de riesgo.
  async function loadComp() {
    comp = { clientes: [], periodos: null }; riskSet = new Set();
    if (!panel.agente) return;
    const ag = sel('agenteSel'); const per = computePeriodos();
    const q = new URLSearchParams();
    if (ag) q.set('agente_id', ag);
    if (per) { q.set('p1d', per.p1d); q.set('p1h', per.p1h); q.set('p2d', per.p2d); q.set('p2h', per.p2h); }
    try {
      const res = await KoguApi.apiFetch(`${BASE}/mi-panel/comparativo${q.toString() ? `?${q}` : ''}`);
      comp = res?.data || res;
      riskSet = new Set((comp.clientes || []).map(c => c.cliente_ref));
    } catch (_) { comp = { clientes: [], periodos: null }; riskSet = new Set(); }
  }

  const riskRefs = () => riskSet;

  function renderResumen() {
    const cartera = panel.cartera || [];
    if (!panel.agente) { document.getElementById('carteraResumen').innerHTML = ''; return; }
    const riesgo = riskRefs();
    const total = cartera.length;
    const enRiesgo = cartera.filter(c => riesgo.has(c.cliente_ref)).length;
    const ventaImp = cartera.reduce((s, c) => s + Number(c.venta_imp || 0), 0);
    const ventaQty = cartera.reduce((s, c) => s + Number(c.venta_qty || 0), 0);
    const sinVenta = cartera.filter(c => Number(c.venta_imp || 0) === 0).length;
    document.getElementById('carteraResumen').innerHTML = `
      <div class="grid-4" style="gap:10px">
        ${miniCard('Clientes en cartera', String(total), `${sinVenta} sin compra ${panel.anio}`)}
        ${miniCard('En riesgo', String(enRiesgo), `${total ? Math.round(100 * enRiesgo / total) : 0}% de la cartera`, enRiesgo ? 'var(--danger,#dc2626)' : '')}
        ${miniCard(`Venta ${panel.anio}`, fmtVal(esDinero() ? ventaImp : ventaQty), 'cartera del agente')}
        ${miniCard('Sanos', String(total - enRiesgo), 'sin alertas', 'var(--ok,#16a34a)')}
      </div>`;
  }

  function render() {
    const vista = sel('vistaFil');
    const titulos = { riesgo: 'Mis clientes en riesgo', sanos: 'Mis clientes sanos', cartera: 'Toda mi cartera', ventas: 'Ventas por mes' };
    document.getElementById('listaTitulo').textContent = titulos[vista] || titulos.riesgo;
    show('sevFil', vista === 'riesgo');
    show('periodoBox', vista !== 'ventas');   // el periodo clasifica riesgo en las 3 vistas de cartera
    if (vista === 'riesgo') renderRiesgo();
    else if (vista === 'ventas') { renderResumen(); renderVentas(); }
    else { renderResumen(); renderCartera(vista); }
  }

  // "Solo en riesgo": comparativo ON-DEMAND con el periodo propio de Mi panel.
  //
  // El riesgo viene ya resuelto del backend en `riesgo_mxn` / `riesgo_kg`, con
  // UNA definición para las tres pantallas (ver riesgoDe() en
  // rc-engine.service.js). Aquí sólo se elige la métrica activa.
  //
  // El respaldo de abajo es el criterio viejo y sólo actúa contra un backend
  // anterior. Su defecto conocido: en kg —la métrica por defecto— le ponía CERO
  // a todo cliente dormido, porque el dato de kilos de la ventana no existía.
  // Riesgo del cliente en una base explícita ('dinero' | 'kg').
  //
  // UNA sola escalera para toda la pantalla. Antes había dos: `riesgoCli`
  // para la tarjeta y `riesgoEn` para "+ Actividad". La segunda se quedó sin
  // los escalones que entraron con los cambios de Radar —riesgo resuelto,
  // deriva, dormancia— así que la tarjeta mostraba 2,471 kg y la actividad
  // se guardaba en 0 (capturado en mi-panel el 15-oct-2026, cliente CHILES Y
  // CONDIMENTOS INDUSTRIALES, marcado sólo por deriva).
  //
  // Unificarlas ES la corrección: mientras existan dos escaleras, la próxima
  // señal que agregue el motor volverá a entrar en una sola.
  const riesgoBase = (cl, base) => {
    const esD = base === 'dinero';
    const resuelto = esD ? cl.riesgo_mxn : cl.riesgo_kg;
    if (resuelto != null) return Math.max(0, Number(resuelto));
    if (!cl.caida && cl.dormancia) return esD ? Number(cl.dormancia.venta_ventana || 0) : 0;
    const listo = esD ? cl.caida_mxn : cl.caida_kg;
    if (listo != null) return Math.max(0, Number(listo));
    if (cl.caida) {
      return esD
        ? Math.max(0, Number(cl.caida.venta_p1) - Number(cl.caida.venta_p2))
        : Math.max(0, Number(cl.caida.cant_p1) - Number(cl.caida.cant_p2));
    }
    return (cl.productos || []).reduce((s, p) => s + Math.max(0, esD
      ? Number(p.importe_p1) - Number(p.importe_p2)
      : Number(p.cant_p1) - Number(p.cant_p2)), 0);
  };

  // La tarjeta pinta en la métrica que el usuario eligió arriba.
  const riesgoCli = c => riesgoBase(c, esDinero() ? 'dinero' : 'kg');
  // Deriva de 12 meses rodantes, pegada a la tarjeta.
  //
  // Distingue dos cosas que se ven igual en una caída bimestral: el cliente que
  // tuvo un mal bimestre y el que lleva un año encogiendo. El motor de
  // incidencias (RC-005) no puede verlo — compara dos meses contra dos meses—,
  // así que un cliente que baja 3% cada mes nunca lo dispara y aun así pierde
  // un tercio de su volumen.
  // La DERIVA como razón de la tarjeta: el cliente que encoge despacio.
  //
  // Distinta de `derivaTxt`, que es sólo contexto informativo en cualquier
  // tarjeta. Esta línea aparece cuando RC-009 lo señaló: compra con
  // regularidad —10 de 12 meses o más— y aun así perdió volumen en el año.
  function derivaRazon(c) {
    const d = c.deriva;
    if (!d) return '';
    const v = esDinero() ? d.delta_mxn : d.delta_kg;
    const perdido = esDinero() ? d.caida_mxn : d.caida_kg;
    return `<div style="font-size:12px;color:var(--danger,#dc2626);margin-top:3px">`
         + `📉 Baja sostenida: <b>${fmtPctCap(v)}</b> en 12 meses · ${fmtVal(perdido)} menos que los 12 previos`
         + ` · compró ${d.meses_con_compra} de 12 meses</div>`;
  }

  function derivaTxt(c) {
    const r = c.rolling;
    if (!r) return '';
    const d = esDinero() ? r.delta_mxn : r.delta_kg;
    if (d == null) return '';
    const pct = `${d >= 0 ? '+' : ''}${(d * 100).toFixed(0)}%`;
    const col = d <= -0.10 ? 'var(--danger,#dc2626)' : (d >= 0.05 ? 'var(--ok,#16a34a)' : 'var(--muted)');
    const act = esDinero() ? r.mxn_12m : r.kg_12m;
    const prv = esDinero() ? r.mxn_prev12 : r.kg_prev12;
    return `<div style="font-size:12px;color:var(--muted);margin-top:3px" title="Últimos 12 meses cerrados contra los 12 anteriores">`
         + `12 meses: <b style="color:${col}">${pct}</b> · ${fmtVal(act)} vs ${fmtVal(prv)}</div>`;
  }


  // Estado del producto dentro de la tarjeta. Son dos cosas distintas y antes
  // se veían iguales:
  //
  //   pausa      — no compró en el bimestre, pero SIGUE comprando en el año.
  //   abandonado — cero en el bimestre y cero en los doce meses.
  //
  // Medido en ADGM antes de separarlos: de 41 etiquetas rojas, 23 eran falsas
  // —164,788 kg de volumen vivo dado por perdido— y 19 de 30 tarjetas tenían
  // al menos una. La fecha de última compra va al lado porque el volumen solo
  // no basta: 8,685 kg hace diez meses y 550 kg el mes pasado no son la misma
  // conversación.
  const estadoProd = p => {
    if (p.estado === 'abandonado' || (p.estado == null && p.abandonado)) {
      return ' <span style="color:var(--danger,#dc2626);font-weight:600" title="Sin compra en el bimestre y sin compra en los últimos 12 meses">·abandonado</span>';
    }
    if (p.estado !== 'pausa') return '';
    // fmtDateOnly y NO fmtDate: `ultima_venta` viaja dentro del json_agg de la
    // consulta, así que llega como texto "YYYY-MM-DD". fmtDate hace
    // new Date(cadena), que JS lee como medianoche UTC, y al renderizar en
    // horario de México retrocede un día: el 23 de marzo se veía como 22.
    // fmtDateOnly lee la cadena con regex y no toca zonas horarias.
    const u = p.ultima_venta ? ` · última ${KoguUi.fmtDateOnly(p.ultima_venta)}` : '';
    const m = Number(p.meses_12m) ? ` · ${p.meses_12m} de 12 meses` : '';
    return ` <span style="color:var(--warning,#d97706);font-weight:600" title="No compró en el bimestre, pero sigue comprando dentro de los últimos 12 meses">·pausa</span>`
         + `<span style="color:var(--muted)">${u}${m}</span>`;
  };

  const BASE_TXT = { yoy: 'vs año pasado', secuencial: 'vs periodo anterior' };
  // Rango legible de una ventana con extremos INCLUSIVOS (act_/yoy_).
  const rangoIncl = (d, h) => {
    if (!d || !h) return '';
    const a = new Date(d), b = new Date(h);
    const mA = `${MESES[a.getUTCMonth() + 1]} ${String(a.getUTCFullYear()).slice(2)}`;
    const mB = `${MESES[b.getUTCMonth() + 1]} ${String(b.getUTCFullYear()).slice(2)}`;
    return mA === mB ? mA : `${mA}–${mB}`;
  };

  function renderRiesgo() {
    if (!comp || !comp.agente) { document.getElementById('carteraResumen').innerHTML = ''; document.getElementById('alertas').innerHTML = '<div class="empty">Sin agente.</div>'; return; }
    const sv = sel('sevFil');
    const clientes = (comp.clientes || []).filter(c => !sv || c.severidad === sv).slice().sort((a, b) => riesgoCli(b) - riesgoCli(a));

    // Resumen
    // Suma sólo caída y dormancia: la deriva mide un año y mezclarla en el
    // mismo total daría una cifra sin significado. Va en su propia tarjeta.
    const totalRiesgo = clientes.filter(c => c.caida || c.dormancia).reduce((s, c) => s + riesgoCli(c), 0);
    const nCrit = clientes.filter(c => c.severidad === 'critica').length;
    const nProd = clientes.reduce((s, c) => s + (c.productos || []).length, 0);
    const nDorm = clientes.filter(c => c.dormancia).length;
    const enDeriva = clientes.filter(c => c.deriva);
    const perdidoDeriva = enDeriva.reduce((s, c) =>
      s + Number((esDinero() ? c.deriva.caida_mxn : c.deriva.caida_kg) || 0), 0);
    const nCaida = clientes.filter(x => x.caida).length;

    // Los conteos se calculan sobre `clientes`, o sea ANTES del filtro de
    // motivo: si se calcularan después, al filtrar "En caída" los demás se
    // irían a cero y no habría a dónde saltar. El motivo recorta la lista de
    // tarjetas, nunca los KPI.
    const visibles = motivoFil ? clientes.filter(MOTIVO_PRED[motivoFil] || (() => true)) : clientes;

    // Los conteos no suman el total: un cliente puede estar en caída y
    // encogiendo a la vez. Sin decirlo, se lee como un error de cuentas.
    const solapan = (nCaida + nDorm + enDeriva.length) > clientes.length;
    const notas = [
      motivoFil ? `Filtro activo: <b>${MOTIVO_TXT[motivoFil] || ''}</b> — ${visibles.length} de ${clientes.length}. Clic otra vez en la tarjeta para quitarlo.` : '',
      solapan ? 'Un cliente puede aparecer en más de un motivo, por eso los conteos no suman el total.' : '',
      // Desde el 27-nov (1c87ae3) la severidad se reparte contra TODA LA
      // EMPRESA: Mi panel y la Bandeja usan una sola escala. La nota de abajo
      // decía lo contrario —"dentro de tu cartera"— y quedó falsa.
      //
      // Historia: antes se repartía DENTRO de la cartera.
      // `Math.max(1, ceil(n * 0.2))` garantiza al menos una crítica por lista,
      // y hay tres listas independientes: caída, dormancia y deriva. Un agente
      // con una tarjeta de cada motivo abre las tres en rojo aunque sean
      // chicas. Caso real medido el día antes del arranque: Leticia Ceron con
      // 3 de 3 críticas y 837 kg en juego, contra ALEJANDRA con 4 críticas
      // sobre 46,364 kg. Sin decirlo, la primera cree que tiene una emergencia
      // y la segunda subestima la suya.
      nCrit ? `El rojo compara contra <b>toda la empresa</b>: ${nCrit === 1 ? 'tu crítica está' : `tus ${nCrit} críticas están`} entre los mayores casos de la empresa.` : '',
    ].filter(Boolean);

    document.getElementById('carteraResumen').innerHTML = `
      <div class="grid-5" style="gap:10px;display:grid;grid-template-columns:repeat(5,1fr)">
        ${miniCard(esDinero() ? 'Monto en riesgo' : 'Volumen en riesgo (kg)', fmtVal(totalRiesgo), 'lo que dejaron de comprar', 'var(--danger,#dc2626)', 'riesgo')}
        ${miniCard('Clientes a atender', String(clientes.length), `${nCrit} críticos · atiende estos primero`, '', '')}
        ${miniCard('Caída reciente', String(nCaida), 'compran menos que su base', '', 'caida')}
        ${miniCard('Sin compra', String(nDorm), 'clientes dormidos', '', 'dormancia')}
        ${miniCard('Baja sostenida', String(enDeriva.length), `${fmtVal(perdidoDeriva)} menos en 12 meses`, enDeriva.length ? 'var(--danger,#dc2626)' : '', 'deriva')}
      </div>
      ${notas.length ? `<div class="hint" style="margin-top:8px;color:var(--muted);font-size:12px">${notas.join('<br>')}</div>` : ''}`;

    document.querySelectorAll('#carteraResumen [data-motivo]').forEach(x => x.onclick = () => {
      const m = x.dataset.motivo;
      motivoFil = (m && motivoFil === m) ? '' : m;
      renderRiesgo();
    });

    const p = comp.periodos;
    // Antes decía "P1 Jun–Jul vs P2 Jun–Jul": el mismo rango dos veces, porque
    // la etiqueta no imprimía el año. Ahora dice contra QUÉ se compara.
    const cr = comp.criterio || {};
    const cab = p?.act_d
      ? `Periodo <b>${rangoIncl(p.act_d, p.act_h)}</b> contra <b>${rangoIncl(p.yoy_d, p.yoy_h)}</b> (mismo periodo del año pasado)`
      : (p ? `Comparativo: <b>P1 ${rangoP1(p)}</b> vs <b>P2 ${rangoP2(p)}</b>` : '');
    const piso = cr.materialidad_mxn ? ` · sólo caídas de <b>${money(cr.materialidad_mxn)}</b> o más` : '';
    const cierre = p?.mes_en_curso_excluido ? ' · el mes en curso queda fuera (sólo meses cerrados)' : '';
    const banner = p ? `<div class="hint" style="margin:0 0 12px;color:var(--muted);font-size:12px">${cab}${piso}${cierre} · periodo propio de Mi panel</div>` : '';
    if (!visibles.length) {
      document.getElementById('alertas').innerHTML = banner + `<div class="empty">${motivoFil
        ? 'Sin clientes con ese motivo — quita el filtro de la tarjeta para ver el resto'
        : 'Sin clientes en riesgo para el periodo. ¡Bien!'}</div>`;
      return;
    }

    const sevBg = { critica: 'var(--danger,#dc2626)', alerta: 'var(--warning,#d97706)', info: 'var(--muted,#64748b)' };
    const sevWord = { critica: 'Crítica', alerta: 'Alerta', info: 'Info' };
    document.getElementById('alertas').innerHTML = banner + visibles.map(c => {
      const color = sevBg[c.severidad] || sevBg.info;
      const varTxt = c.caida ? fmtPctCap(esDinero() ? c.caida.delta_importe : c.caida.delta_cantidad) : '';
      // Un −40% "vs año pasado" y uno "vs periodo anterior" no se leen igual.
      const baseTxt = c.base_comparacion ? `<span style="color:var(--muted)">${BASE_TXT[c.base_comparacion] || ''}</span>` : '';
      const prods = (c.productos || []).slice().sort((a, b) =>
        (a.caida_mxn != null && b.caida_mxn != null)
          ? (esDinero() ? b.caida_mxn - a.caida_mxn : b.caida_kg - a.caida_kg) : 0)
        .slice(0, 6).map(pr => {
        const v1 = esDinero() ? pr.importe_p1 : pr.cant_p1, v2 = esDinero() ? pr.importe_p2 : pr.cant_p2, dl = esDinero() ? pr.delta_importe : pr.delta_cantidad;
        return `<div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;padding:3px 0">
          <span style="color:var(--muted)">${pr.cve_prod ? `<span class="chip-compact">${KoguUi.escapeHtml(pr.cve_prod)}</span> ` : ''}${KoguUi.escapeHtml(pr.desc_prod || '')}${estadoProd(pr)}</span>
          <span>${fmtVal(v1)} → ${fmtVal(v2)} <b style="color:var(--danger,#dc2626)">${fmtPctCap(dl)}</b></span>
        </div>`;
      }).join('');
      return `<div style="border:1px solid var(--line);border-left:4px solid ${color};border-radius:12px;padding:14px;margin-bottom:10px">
        <div class="row" style="align-items:flex-start">
          <div style="flex:1">
            <div style="display:flex;gap:8px;align-items:center">
              <span style="display:inline-block;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:600;color:#fff;background:${color}">${sevWord[c.severidad] || 'Alerta'}</span>
              <span style="font-weight:700">${KoguUi.escapeHtml(c.nombre || c.cliente_ref)}</span>
            </div>
            ${c.caida ? `<div style="font-size:12px;color:var(--muted);margin-top:3px">Caída ${varTxt} ${baseTxt} · ${fmtVal(esDinero() ? c.caida.venta_p1 : c.caida.cant_p1)} → ${fmtVal(esDinero() ? c.caida.venta_p2 : c.caida.cant_p2)}</div>` : ''}
            ${c.dormancia ? `<div style="font-size:12px;color:var(--warning,#d97706);margin-top:3px">⏳ Sin compra hace ${c.dormancia.dias_sin_compra} días · última ${KoguUi.fmtDateOnly(c.dormancia.ultima_compra)}${c.dormancia.venta_ventana ? ` · venía comprando ${money(c.dormancia.venta_ventana)}` : ''}</div>` : ''}
            ${derivaRazon(c)}
            ${c.deriva ? '' : derivaTxt(c)}
            ${prods ? `<div style="margin-top:8px">${prods}</div>` : ''}
          </div>
          <div style="text-align:right;min-width:150px">
            <div style="font-size:11px;color:var(--muted);text-transform:uppercase">En riesgo</div>
            <div style="font-size:19px;font-weight:800;color:var(--danger,#dc2626)">${fmtVal(riesgoCli(c))}</div>
            <div style="display:flex;gap:6px;justify-content:flex-end;margin-top:8px">
              <button class="btn primary" data-ficha-ref="${KoguUi.escapeHtml(c.cliente_ref)}" data-ficha-base="${KoguUi.escapeHtml(c.base_comparacion || '')}" style="font-size:12px">Detalle</button>
              <button class="btn" data-act-ref="${KoguUi.escapeHtml(c.cliente_ref)}" title="Generar actividad de seguimiento" style="font-size:12px">+ Actividad</button>
            </div>
          </div>
        </div>
      </div>`;
    }).join('');
    document.querySelectorAll('#alertas .btn[data-ficha-ref]').forEach(x => x.onclick = () =>
      openFicha({ cliente_ref: x.dataset.fichaRef, base_comparacion: x.dataset.fichaBase || null, detalle: { periodos: comp.periodos } }));
    document.querySelectorAll('#alertas .btn[data-act-ref]').forEach(x => x.onclick = () => {
      const cli = (comp.clientes || []).find(k => k.cliente_ref === x.dataset.actRef);
      if (cli) openCrearActividad(cli);
    });
  }

  // ── Crear actividad de seguimiento (CRM) desde una tarjeta de riesgo ─────────
  const hoyMas = n => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  function closeActModal() { document.getElementById('rcCrearActModal')?.remove(); }
  // Riesgo en una base explícita (no depende del toggle de métrica activo).
  // El mes analizado sale del CIERRE de la ventana que se está midiendo.
  // Tomarlo de hoy seria el error que esta funcion existe para evitar: una
  // actividad capturada el 20 de octubre puede estar revisando septiembre.
  function mesAnalizado() {
    var p = (comp && comp.periodos) || {};
    var f = p.act_h || p.p1h || p.hasta || '';
    var m = String(f).match(/^(\d{4})-(\d{2})/);
    return m ? m[1] + '-' + m[2] : '';
  }

  function openCrearActividad(c) {
    // La MISMA escalera que pintó la tarjeta: lo que el vendedor vio es lo
    // que queda congelado en la actividad.
    const montoMXN = riesgoBase(c, 'dinero');   // monto en MXN
    const kg = riesgoBase(c, 'kg');             // volumen en kg
    const riesgoTxt = `${nf0.format(kg)} kg · ${money(montoMXN)}`;
    const nombre = c.nombre || c.cliente_ref;
    const prods = (c.productos || []).slice(0, 8).map(pr =>
      `<div style="font-size:12px;color:var(--muted)">${pr.cve_prod ? `<span class="chip-compact">${KoguUi.escapeHtml(pr.cve_prod)}</span> ` : ''}${KoguUi.escapeHtml(pr.desc_prod || '')}</div>`).join('');
    const html = `
      <div id="rcCrearActModal" style="position:fixed;inset:0;z-index:10000;background:rgba(15,23,42,.55);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:32px 16px">
        <div style="background:var(--panel,#fff);border-radius:16px;max-width:560px;width:100%;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,.3)">
          <div class="row" style="align-items:flex-start;margin-bottom:8px">
            <div><div class="eyebrow">CRM · Nueva actividad</div><h2 style="margin:4px 0 0">${KoguUi.escapeHtml(nombre)}</h2>
              <div class="hint" style="color:var(--muted);font-size:12px">En riesgo: <b>${riesgoTxt}</b> · severidad ${c.severidad || '—'} · se congela el comparativo actual</div>
            </div>
            <button class="btn" id="rcActCancel">✕</button>
          </div>
          ${prods ? `<div style="margin:8px 0 4px">${prods}</div>` : ''}
          <div style="margin-top:10px"><div class="label-text">Título</div>
            <input class="input" id="rcActTitulo" value="Recuperar ${KoguUi.escapeHtml(nombre)}"/></div>
          <div style="margin-top:10px"><div class="label-text">Nota / plan de acción</div>
            <textarea class="input" id="rcActNota" rows="3" placeholder="¿Qué vas a hacer para recuperar a este cliente?"></textarea></div>
          <div style="margin-top:10px"><div class="label-text">Mes de ventas analizado</div>
            <input class="input" id="rcActPeriodo" type="month" value="${KoguUi.escapeHtml(mesAnalizado())}" style="max-width:200px"/>
            <div class="hint" style="color:var(--muted);font-size:11px;margin-top:3px">No es la fecha de hoy: es el mes cuyo comportamiento estás revisando.</div>
          </div>
          <div style="margin-top:10px"><div class="label-text">Vigencia (fecha límite)</div>
            <input class="input" id="rcActFecha" type="date" value="${hoyMas(15)}" style="max-width:200px"/></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:18px">
            <button class="btn" id="rcActCancel2">Cancelar</button>
            <button class="btn primary" id="rcActGuardar">Crear actividad</button>
          </div>
        </div>
      </div>`;
    closeActModal();
    document.body.insertAdjacentHTML('beforeend', html);
    const close = () => closeActModal();
    document.getElementById('rcActCancel').onclick = close;
    document.getElementById('rcActCancel2').onclick = close;
    document.getElementById('rcCrearActModal').onclick = e => { if (e.target.id === 'rcCrearActModal') close(); };
    document.getElementById('rcActGuardar').onclick = (e) => KoguUi.withLoading(e.target, async () => {
      const body = {
        cliente_ref: c.cliente_ref,
        cliente_nombre: c.nombre,
        origen: 'mi-panel',
        periodo_analizado: (document.getElementById('rcActPeriodo') || {}).value || null,
        severidad: c.severidad || null,
        monto_riesgo: montoMXN,
        kg_riesgo: kg,
        metrica,
        titulo: document.getElementById('rcActTitulo').value.trim(),
        descripcion: document.getElementById('rcActNota').value.trim() || null,
        fecha_limite: document.getElementById('rcActFecha').value || null,
        snapshot: {
          capturado_at: new Date().toISOString(),
          metrica, severidad: c.severidad || null, monto_riesgo: montoMXN, kg_riesgo: kg,
          // Contra qué se comparó: un -40% "vs año pasado" y uno "rolling 12"
          // no se leen igual tres semanas después, cuando se revisa la actividad.
          base_comparacion: c.base_comparacion || null,
          periodos: comp.periodos || null,
          // Los tres motivos, no sólo dos: sin `deriva` la actividad de un
          // cliente "Encogiendo" quedaba sin la razón por la que se creó.
          caida: c.caida || null, dormancia: c.dormancia || null, deriva: c.deriva || null,
          productos: c.productos || [],
        },
      };
      const ag = sel('agenteSel'); if (ag) body.agente_id = ag;  // Dirección previsualizando otra cartera
      try {
        await KoguApi.apiFetch('/protected/crm/actividades', { method: 'POST', body: JSON.stringify(body) });
        KoguApi.toast('Actividad creada. Disponible en CRM → Actividades de seguimiento.', 'success');
        close();
      } catch (err) { KoguApi.toast(err.message, 'error'); }
    }, 'Creando…');
  }

  // Vista "Ventas por mes": pivote cliente × mes (Cantidad o Importe según métrica).
  async function renderVentas() {
    document.getElementById('alertas').innerHTML = '<div class="empty">Cargando ventas…</div>';
    let d;
    try {
      const res = await KoguApi.apiFetch(`${BASE}/ventas-mensuales${qsAgenteAnio()}`);
      d = res?.data || res;
    } catch (err) { document.getElementById('alertas').innerHTML = `<div class="empty">${KoguUi.escapeHtml(err.message)}</div>`; return; }
    if (!d || !d.agente) { document.getElementById('alertas').innerHTML = '<div class="empty">Sin agente.</div>'; return; }
    const meses = d.meses || [], clientes = d.clientes || [];
    if (!clientes.length) { document.getElementById('alertas').innerHTML = '<div class="empty">Sin ventas en el año.</div>'; return; }
    const head = `<th>Cliente</th>${meses.map(m => `<th style="text-align:right">${MESES[m] || m}</th>`).join('')}<th style="text-align:right">Total</th>`;
    const body = clientes.map(c => {
      const cells = meses.map(m => { const cell = c.mes[m]; return `<td style="text-align:right">${cell ? fmtVal(esDinero() ? cell.imp : cell.cant) : '<span style="color:var(--muted)">—</span>'}</td>`; }).join('');
      const tot = esDinero() ? c.tImp : c.tCant;
      return `<tr><td>${KoguUi.escapeHtml(c.cliente || c.cref)}</td>${cells}<td style="text-align:right;font-weight:700">${fmtVal(tot)}</td></tr>`;
    }).join('');
    document.getElementById('alertas').innerHTML =
      `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
       <div class="hint" style="margin-top:8px;color:var(--muted);font-size:12px">Métrica: ${esDinero() ? 'Importe (MXN)' : 'Cantidad (kg)'} · ${clientes.length} clientes · ${d.anio}</div>`;
  }

  // El libro del agente lleva ahora las alertas del Radar, así que el export
  // tiene que mandar el MISMO recorte que está en pantalla: la ventana propia
  // de Mi panel y los dos filtros. Sin la ventana, el Excel mediría un periodo
  // distinto del que el vendedor está viendo y nadie podría notarlo, porque el
  // archivo se lee lejos de la pantalla.
  //
  // En `auto` no se manda periodo: el backend cae en los meses cerrados, que es
  // exactamente lo que hace el comparativo de esta pantalla en ese caso.
  async function exportarAgente() {
    const ag = sel('agenteSel');
    const anio = sel('anioFil') || new Date().getFullYear();
    const q = new URLSearchParams({ anio: String(anio) });
    if (ag) q.set('agente_id', ag);
    const per = computePeriodos();
    if (per) { q.set('p1d', per.p1d); q.set('p1h', per.p1h); q.set('p2d', per.p2d); q.set('p2h', per.p2h); }
    const sv = sel('sevFil'); if (sv) q.set('severidad', sv);
    if (motivoFil) q.set('motivo', motivoFil);
    try {
      const res = await KoguApi.authFetchRaw(`${BASE}/reporte/agente?${q}`);
      if (!res.ok) { KoguApi.toast('No se pudo generar el reporte (¿agente sin resolver?).', 'error'); return; }
      const blob = await res.blob();
      const cd = res.headers.get('Content-Disposition') || '';
      const m = cd.match(/filename="?([^"]+)"?/);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = m ? m[1] : `Reporte_Agente_${anio}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (err) { KoguApi.toast(err.message, 'error'); }
  }

  function renderCartera(mode = 'cartera') {
    const riesgo = riskRefs();
    let cartera = (panel.cartera || []).slice();
    if (mode === 'sanos') cartera = cartera.filter(c => !riesgo.has(c.cliente_ref));
    if (!cartera.length) {
      const msg = mode === 'sanos' ? 'No hay clientes sanos para mostrar.' : 'Este agente no tiene clientes asignados.';
      document.getElementById('alertas').innerHTML = `<div class="empty">${msg}</div>`;
      return;
    }
    // Tarjetas homologadas con la vista "Solo en riesgo" (borde de color por estado).
    document.getElementById('alertas').innerHTML = cartera.map(c => {
      const enR = riesgo.has(c.cliente_ref);
      const sinV = Number(c.venta_imp || 0) === 0;
      const color = enR ? 'var(--danger,#dc2626)' : (sinV ? 'var(--muted,#64748b)' : 'var(--ok,#16a34a)');
      const estado = enR ? 'En riesgo' : (sinV ? 'Sin compra' : 'Sano');
      const venta = esDinero() ? Number(c.venta_imp || 0) : Number(c.venta_qty || 0);
      const ult = c.ultima_compra ? KoguUi.fmtDateOnly(c.ultima_compra) : '—';
      return `<div style="border:1px solid var(--line);border-left:4px solid ${color};border-radius:12px;padding:12px 14px;margin-bottom:8px">
        <div class="row" style="align-items:center">
          <div style="flex:1">
            <div style="display:flex;gap:8px;align-items:center">
              <span style="display:inline-block;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:600;color:#fff;background:${color}">${estado}</span>
              <span style="font-weight:700">${KoguUi.escapeHtml(c.nombre || c.cliente_ref)}</span>
              <span style="font-size:11px;color:var(--muted)">· ${KoguUi.escapeHtml(c.cliente_ref || '')}</span>
            </div>
            <div style="font-size:12px;color:var(--muted);margin-top:3px">Última compra ${ult}${c.dias_sin_compra != null ? ` · hace ${c.dias_sin_compra} días` : ''}</div>
          </div>
          <div style="text-align:right;min-width:150px">
            <div style="font-size:11px;color:var(--muted);text-transform:uppercase">Venta ${panel.anio}</div>
            <div style="font-size:18px;font-weight:800">${fmtVal(venta)}</div>
            <button class="btn primary btn-ficha" data-ref="${KoguUi.escapeHtml(c.cliente_ref || '')}" style="font-size:12px;margin-top:6px">Detalle</button>
          </div>
        </div>
      </div>`;
    }).join('');
    document.querySelectorAll('#alertas .btn-ficha').forEach(x => x.onclick = () => openFicha({ cliente_ref: x.dataset.ref, detalle: {} }));
  }

  function renderCumpl() {
    const r = panel.cumplimiento;
    if (!r || !r.tiene_meta) {
      document.getElementById('cumplCard').innerHTML =
        '<div class="empty">Sin meta capturada para este año. Captúrala en Agentes → Meta anual.</div>';
      return;
    }
    const semColor = SEM[r.semaforo] || SEM.sin_meta;
    document.getElementById('cumplCard').innerHTML = `
      <div class="grid-4" style="gap:10px">
        ${miniCard(`Meta ${panel.anio} (${r.base === 'kg' ? 'kg' : 'MXN'})`, fmtBase(r.meta, r.base))}
        ${miniCard('Vendido', fmtBase(r.actual, r.base), `esperado ${fmtBase(r.esperado, r.base)}`)}
        ${miniCard('Avance', pct(r.avance), SEM_TXT[r.semaforo] || '', semColor)}
        ${miniCard('Faltante al ritmo', fmtBase(r.faltante_ritmo, r.base), `${fmtBase(r.faltante_anual, r.base)} a meta anual`)}
      </div>`;
  }

  // ── Ficha (modal) ───────────────────────────────────────────────────────────
  // Ver la nota de bandeja.js: la ficha se abre contra la MISMA base que usó
  // la tarjeta. Si el cliente no existía hace un año, el motor comparó contra
  // el periodo anterior y la ficha tiene que hacer lo mismo — si no, abre en
  // cero contra cero.
  //
  // La ventana PRINCIPAL es el rolling 12M, no el bimestre. Ver la nota larga
  // en bandeja.js: con clientes de compra irregular, dos meses contra dos meses
  // miden en qué semana cayó el pedido, no la tendencia. Pidiéndole al endpoint
  // las ventanas del rolling, la tabla de productos también se calcula sobre el
  // año. Los bordes empatan porque P1 es medio abierto (`< p1h`) y p12_h es el
  // día anterior a r12_d.
  const rollPeriodos = () => {
    const r = comp?.criterio?.rolling;
    if (!r?.r12_d || !r?.p12_d) return null;
    return { p1d: r.p12_d, p1h: r.r12_d, p2d: r.r12_d, p2h: r.r12_h };
  };

  // Etiqueta del periodo corto, con año y contra qué se compara.
  function rangoReciente(base) {
    const p = comp?.periodos;
    if (!p?.act_d) return '';
    const act = rangoIncl(p.act_d, p.act_h);
    const ref = (base === 'secuencial' && p.prev_d) ? rangoIncl(p.prev_d, p.prev_h) : rangoIncl(p.yoy_d, p.yoy_h);
    return `${act} vs ${ref}`;
  }

  async function openFicha(a) {
    const roll = rollPeriodos();
    let qs = '';
    if (roll) {
      qs = `?p1d=${roll.p1d}&p1h=${roll.p1h}&p2d=${roll.p2d}&p2h=${roll.p2h}`;
    } else {
      const p = a.detalle?.periodos;
      let p1d = p?.p1d, p1h = p?.p1h;
      if (a.base_comparacion === 'secuencial' && p?.prev_d && p?.prev_h) {
        p1d = p.prev_d;
        p1h = addDays(p.prev_h, 1);
      }
      qs = p ? `?p1d=${p1d}&p1h=${p1h}&p2d=${p.p2d}&p2h=${p.p2h}` : '';
    }
    const cli = (comp?.clientes || []).find(c => c.cliente_ref === a.cliente_ref) || null;
    try {
      const res = await KoguApi.apiFetch(`${BASE}/clientes/${encodeURIComponent(a.cliente_ref)}/comparativo${qs}`);
      renderFicha(res?.data || res, { cli, base: a.base_comparacion || null, esRolling: !!roll });
    } catch (err) { KoguApi.toast(err.message, 'error'); }
  }
  function closeFicha() { document.getElementById('rcFichaModal')?.remove(); }
  // Los tres botones de la ficha con la misma medida y en una sola línea:
  // sin esto el texto se partía y cada botón quedaba de distinto alto.
  const BTN_FICHA = 'white-space:nowrap;min-width:132px;height:38px;padding:0 14px;font-size:13px;display:inline-flex;align-items:center;justify-content:center;gap:6px';
  // Versión cliente de la ficha (PDF o Excel): tono neutro y sólo kg, para
  // leerla frente al cliente. Pide las MISMAS ventanas que la ficha abierta;
  // si no, el archivo mediría otra cosa que lo que se está viendo.
  async function exportarFicha(d, formato) {
    const p = d.periodos || {};
    const q = new URLSearchParams({ formato });
    for (const k of ['p1d', 'p1h', 'p2d', 'p2h']) if (p[k]) q.set(k, p[k]);
    try {
      const res = await KoguApi.authFetchRaw(`${BASE}/clientes/${encodeURIComponent(d.cliente_ref)}/comparativo/export?${q}`);
      if (!res.ok) { KoguApi.toast('No se pudo generar el archivo de la ficha.', 'error'); return; }
      const blob = await res.blob();
      const m = (res.headers.get('Content-Disposition') || '').match(/filename="?([^"]+)"?/);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = m ? m[1] : `Ficha_${d.cliente_ref}.${formato}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (err) { KoguApi.toast(err.message, 'error'); }
  }
  function renderFicha(d, ctx = {}) {
    const ind = d.indicadores || {};
    const p = d.periodos || {};
    const esRolling = !!ctx.esRolling;
    const r1 = rangoP1(p), r2 = rangoP2(p);
    const vent1 = esRolling ? `12M previo ${r1}` : `P1 ${r1}`;
    const vent2 = esRolling ? `12M actual ${r2}` : `P2 ${r2}`;
    const valP1 = pr => esDinero() ? Number(pr.p1 || 0) : Number(pr.cant_p1 || 0);
    const valP2 = pr => esDinero() ? Number(pr.p2 || 0) : Number(pr.cant_p2 || 0);
    const prods = (d.productos || []).slice().sort((a, b) => (valP2(a) - valP1(a)) - (valP2(b) - valP1(b)));

    // Los totales salen del `rolling` de la TARJETA: en kg se venían sumando de
    // la tabla de productos, que descarta renglones sin cve_prod, y el número
    // no cuadraba con el de la lista.
    const roll = (ctx.cli?.rolling || ctx.cli?.deriva) || null;
    const usaRoll = esRolling && !!roll;
    const totP1 = usaRoll ? Number((esDinero() ? roll.mxn_prev12 : roll.kg_prev12) || 0)
      : (esDinero() ? Number(ind.p1_total || 0) : prods.reduce((s, x) => s + Number(x.cant_p1 || 0), 0));
    const totP2 = usaRoll ? Number((esDinero() ? roll.mxn_12m : roll.kg_12m) || 0)
      : (esDinero() ? Number(ind.p2_total || 0) : prods.reduce((s, x) => s + Number(x.cant_p2 || 0), 0));
    const deltaTot = usaRoll ? (esDinero() ? roll.delta_mxn : roll.delta_kg)
      : (totP1 ? (totP2 - totP1) / totP1 : null);
    const perdido = Math.abs(totP2 - totP1);
    const colDelta = v => Number(v) < 0 ? 'var(--danger,#dc2626)' : 'var(--brand,#2563eb)';
    const mesesTxt = roll?.meses_con_compra != null ? ` · compró ${roll.meses_con_compra} de 12 meses` : '';
    const titular = esRolling ? `
      <div style="border:1px solid var(--line);border-left:4px solid ${colDelta(deltaTot)};border-radius:12px;padding:14px 16px;margin-bottom:12px;background:var(--panel2,#f8fafc)">
        <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em">Rolling 12 meses · ${metricaLbl()} · ${r2} vs ${r1}</div>
        <div style="display:flex;gap:14px;align-items:baseline;flex-wrap:wrap;margin-top:4px">
          <div style="font-size:30px;font-weight:800;line-height:1.05;color:${colDelta(deltaTot)}">${fmtPctCap(deltaTot)}</div>
          <div style="font-size:15px;font-weight:700;color:${colDelta(deltaTot)}">${deltaTot == null
            ? 'sin base de comparación: no compró en los 12 meses previos'
            : `${fmtVal(perdido)} ${deltaTot < 0 ? 'menos' : 'más'} que los 12 previos`}</div>
        </div>
        <div style="font-size:12px;color:var(--muted);margin-top:3px">${fmtVal(totP1)} → ${fmtVal(totP2)}${mesesTxt} · ventanas contiguas de 12 meses cerrados</div>
      </div>` : '';
    const cai = ctx.cli?.caida || null;
    const deltaRec = cai ? (esDinero() ? cai.delta_importe : cai.delta_cantidad) : null;
    const lblRec = rangoReciente(ctx.base);
    const kpi = (lbl, val, hint = '') =>
      `<div style="border:1px solid var(--line);border-radius:10px;padding:10px"><div style="font-size:11px;color:var(--muted);text-transform:uppercase">${lbl}</div><div style="font-size:18px;font-weight:700;margin-top:2px">${val}</div>${hint ? `<div style="font-size:11px;color:var(--muted)">${hint}</div>` : ''}</div>`;
    const filas = prods.slice(0, 40).map(pr => {
      const a = valP1(pr), bb = valP2(pr);
      const dlt = a ? (bb - a) / a : null;
      const color = bb < a ? 'var(--danger,#dc2626)' : 'var(--muted)';
      const ab = a > 0 && bb === 0;
      return `<tr><td><span class="chip-compact">${KoguUi.escapeHtml(pr.cve_prod)}</span></td>
        <td>${KoguUi.escapeHtml(pr.desc_prod || '')}${ab ? ' <span style="color:var(--danger,#dc2626);font-weight:600">abandonado</span>' : ''}${
          // Renombre (WWP0782-RS → ADE0782-RS): el backend ya unió las dos
          // claves; sin esto el previo de $6.36 M no se explica con una
          // clave que empezó a venderse en jul-2025.
          (pr.claves_anteriores || []).length
            ? ` <span style="color:var(--muted);font-size:12px">· antes ${KoguUi.escapeHtml(pr.claves_anteriores.join(', '))}</span>` : ''}</td>
        <td style="text-align:right">${fmtVal(a)}</td><td style="text-align:right">${fmtVal(bb)}</td>
        <td style="text-align:right;color:${dlt == null && bb > 0 ? 'var(--success,#16a34a)' : color};font-weight:600">${
          // Un porcentaje contra cero no existe, pero previo 0 con venta
          // actual sí dice algo: el cliente empezó a comprarlo (ADE0890 y
          // ADE1117 en GOOD FOODS, captura del 27-nov). Mismo criterio que
          // "nueva" en Consulta de ventas.
          dlt == null ? (bb > 0 ? 'nuevo' : '—') : fmtPctCap(dlt)}</td></tr>`;
    }).join('');
    const meses = d.meses || [];
    const maxM = Math.max(1, ...meses.map(measSubt));
    const trend = meses.map(m => {
      const v = measSubt(m); const w = Math.round(100 * v / maxM);
      return `<div style="display:flex;align-items:center;gap:10px;margin:5px 0"><div style="width:64px;font-size:12px;color:var(--muted)">${MESES[m.mes] || m.mes} ${String(m.anio).slice(2)}</div><div style="flex:1;background:var(--panel2,#f1f5f9);border-radius:6px"><div style="width:${w}%;min-width:2px;height:16px;background:${v < 0 ? 'var(--danger,#dc2626)' : 'var(--brand,#2563eb)'}"></div></div><div style="width:120px;text-align:right;font-size:12px">${fmtVal(v)}</div></div>`;
    }).join('');
    const html = `
      <div id="rcFichaModal" style="position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.55);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:32px 16px">
        <div style="background:var(--panel,#fff);border-radius:16px;max-width:920px;width:100%;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,.3)">
          <div class="row" style="align-items:flex-start;margin-bottom:8px">
            <div><div class="eyebrow">Ficha de cliente · ${esRolling ? `rolling 12 meses · ${r2} vs ${r1}` : `${r1} vs ${r2}`}</div>
              <h2 style="margin:4px 0 0">${KoguUi.escapeHtml(d.cliente_nombre || d.cliente_ref)}</h2></div>
            <div style="display:flex;gap:8px;align-items:center;flex-shrink:0">
              <button class="btn" data-ficha-export="pdf" title="Versión cliente: tono neutro, sólo kg" style="${BTN_FICHA}">⬇ Exportar PDF</button>
              <button class="btn" data-ficha-export="xlsx" title="Versión cliente: tono neutro, sólo kg" style="${BTN_FICHA}">⬇ Exportar Excel</button>
              <button class="btn" id="rcFichaClose" style="${BTN_FICHA}">Cerrar ✕</button>
            </div>
          </div>
          ${titular}
          <div class="grid-4" style="gap:12px;margin-bottom:8px">
            ${kpi(`${vent1} (${metricaLbl()})`, fmtVal(totP1))}
            ${kpi(`${vent2} (${metricaLbl()})`, fmtVal(totP2))}
            ${esRolling
              ? kpi('Periodo reciente', deltaRec == null
                    ? '<span style="color:var(--muted)">—</span>'
                    : `<span style="color:${colDelta(deltaRec)}">${fmtPctCap(deltaRec)}</span>`,
                  deltaRec == null ? 'sin caída marcada en el bimestre' : `${lblRec} · contexto, no titular`)
              : kpi('Variación', `<span style="color:${colDelta(deltaTot)}">${fmtPctCap(deltaTot)}</span>`)}
            ${kpi('Última compra', KoguUi.fmtDateOnly(ind.ultima_compra) || '—', ind.dias_sin_compra != null ? `${ind.dias_sin_compra} días sin comprar` : '')}
          </div>
          <div class="eyebrow" style="margin:16px 0 8px">Productos (${prods.length}) · ${metricaLbl()} · ${esRolling ? `últimos 12 meses ${r2} vs los 12 previos ${r1}` : `${r1} vs ${r2}`} · ordenados por mayor caída</div>
          <div class="table-wrap"><table><thead><tr><th>Cve</th><th>Producto</th><th style="text-align:right">${vent1}</th><th style="text-align:right">${vent2}</th><th style="text-align:right">Var</th></tr></thead><tbody>${filas || '<tr><td colspan="5" class="empty">Sin productos</td></tr>'}</tbody></table></div>
          <div style="margin-top:16px"><div class="eyebrow" style="margin-bottom:8px">Tendencia mensual</div>${trend || '<div class="empty">Sin datos</div>'}</div>
        </div>
      </div>`;
    closeFicha();
    document.body.insertAdjacentHTML('beforeend', html);
    document.getElementById('rcFichaClose').onclick = closeFicha;
    document.querySelectorAll('#rcFichaModal [data-ficha-export]').forEach(b => b.onclick = (e) =>
      KoguUi.withLoading(e.currentTarget, () => exportarFicha(d, b.dataset.fichaExport), 'Generando…'));
    document.getElementById('rcFichaModal').onclick = e => { if (e.target.id === 'rcFichaModal') closeFicha(); };
  }

  document.getElementById('metricaFil').onchange = (e) => {
    metrica = e.target.value;
    localStorage.setItem('kogu:rc-metrica', metrica);
    renderCumpl(); render();
  };
  document.getElementById('sevFil').onchange = render;
  document.getElementById('vistaFil').onchange = render;
  document.getElementById('presetFil').onchange = async () => {
    document.getElementById('customPeriodos').style.display = sel('presetFil') === 'custom' ? 'flex' : 'none';
    if (sel('presetFil') !== 'custom') { await loadComp(); render(); }
  };
  document.getElementById('aplicarPeriodo').onclick = (e) => KoguUi.withLoading(e.target, async () => { await loadComp(); render(); }, 'Calculando…');
  document.getElementById('agenteSel').onchange = load;
  document.getElementById('anioFil').onchange = load;
  document.getElementById('exportBtn').onclick = (e) => KoguUi.withLoading(e.target, exportarAgente, 'Generando…');
  KoguShell.subscribeEmpresaActivaChange(async () => { await loadAgentesSel(); await load(); });
  await loadAgentesSel();
  // Drill-down de Dirección: ?agente_id=… abre directo la cartera de ese
  // agente (preselecciona el selector; si el usuario no tiene el agente en
  // su lista, el backend responde 403/empty y se muestra "Mi cartera").
  const urlAgente = new URLSearchParams(location.search).get('agente_id');
  if (urlAgente) {
    const selEl = document.getElementById('agenteSel');
    if (selEl && [...selEl.options].some(o => o.value === urlAgente)) selEl.value = urlAgente;
  }
  await load();
});
