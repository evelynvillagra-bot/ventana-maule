/* Ventana Maule — lógica del prototipo (sin dependencias externas) */
"use strict";

const API_MINDICADOR = "https://mindicador.cl/api";
const API_METEO = "https://api.open-meteo.com/v1/forecast";
const DATOS_ODEPA = "data/precios_odepa.json";

const estado = { filas: [], meta: null, dolar: null, uf: null, clima: null, errores: {} };
const $ = (id) => document.getElementById(id);
const clp = (n, d = 0) => n == null || isNaN(n) ? "—" : "$" + n.toLocaleString("es-CL", { maximumFractionDigits: d, minimumFractionDigits: d });
const fmtFecha = (s) => { if (!s) return "—"; const [y, m, d] = s.slice(0, 10).split("-"); return `${d}-${m}-${y}`; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function getJSON(url, ms = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

/* ---------- Carga de datos ---------- */
async function cargarODEPA() {
  try {
    const j = await getJSON(DATOS_ODEPA);
    const c = j.columnas;
    estado.meta = j.meta;
    estado.filas = j.filas.map((f) => Object.fromEntries(c.map((k, i) => [k, f[i]])));
  } catch (e) {
    estado.errores.odepa = "No se pudo leer data/precios_odepa.json (" + e.message + ").";
  }
}

async function cargarIndicadores() {
  delete estado.errores.mindicador;
  try {
    const j = await getJSON(API_MINDICADOR);
    if (!j.dolar || typeof j.dolar.valor !== "number") throw new Error("respuesta sin dólar");
    estado.dolar = { valor: j.dolar.valor, fecha: j.dolar.fecha };
    estado.uf = j.uf ? { valor: j.uf.valor, fecha: j.uf.fecha } : null;
  } catch (e) {
    estado.dolar = null; estado.uf = null;
    estado.errores.mindicador = "mindicador.cl no respondió (" + e.message + "). Reintente con «Actualizar APIs».";
  }
}

async function cargarClima() {
  delete estado.errores.meteo;
  const [lat, lon] = $("fComuna").value.split(",");
  const url = `${API_METEO}?latitude=${lat}&longitude=${lon}&daily=precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min&timezone=America%2FSantiago&forecast_days=7`;
  try {
    const j = await getJSON(url);
    if (!j.daily || !j.daily.time) throw new Error("respuesta sin pronóstico");
    estado.clima = j.daily;
    estado.climaHora = new Date();
  } catch (e) {
    estado.clima = null;
    estado.errores.meteo = "Open-Meteo no respondió (" + e.message + ").";
  }
}

/* ---------- Filtros ---------- */
function opciones(sel, valores, todos) {
  const prev = sel.value;
  sel.innerHTML = (todos ? `<option value="">${todos}</option>` : "") + valores.map((v) => `<option>${esc(v)}</option>`).join("");
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
}
const unicos = (arr) => [...new Set(arr.filter((x) => x != null && x !== ""))].sort((a, b) => String(a).localeCompare(String(b), "es"));

function poblarFiltros() {
  const conKg = estado.filas.filter((f) => f.precio_kg != null);
  const prods = unicos(estado.filas.map((f) => f.producto));
  opciones($("fProducto"), prods);
  // Preferir un producto típico del Maule si existe
  const pref = ["Cereza", "Arándano", "Frambuesa", "Manzana", "Uva"].find((p) => prods.some((x) => x.toLowerCase().startsWith(p.toLowerCase())));
  if (!$("fProducto").dataset.init && pref) { $("fProducto").value = prods.find((x) => x.toLowerCase().startsWith(pref.toLowerCase())); $("fProducto").dataset.init = 1; }
  poblarDependientes();
  void conKg;
}
function poblarDependientes() {
  const p = $("fProducto").value;
  const delProd = estado.filas.filter((f) => f.producto === p);
  opciones($("fVariedad"), unicos(delProd.map((f) => f.variedad)), "Todas");
  opciones($("fMercado"), unicos(delProd.map((f) => f.mercado)), "Todos los mercados");
}
function filtradas({ ignorarMercado = false } = {}) {
  const p = $("fProducto").value, v = $("fVariedad").value, m = $("fMercado").value;
  return estado.filas.filter((f) => f.producto === p && (!v || f.variedad === v) && (ignorarMercado || !m || f.mercado === m));
}

/* ---------- Cálculos ---------- */
function promedioPonderado(rows) {
  const r = rows.filter((x) => x.precio_kg != null);
  if (!r.length) return null;
  const w = r.reduce((s, x) => s + (x.volumen || 1), 0);
  return r.reduce((s, x) => s + x.precio_kg * (x.volumen || 1), 0) / w;
}
function seriePorDia(rows) {
  const g = {};
  rows.forEach((f) => { (g[f.fecha] ||= []).push(f); });
  return Object.keys(g).sort().map((d) => ({ fecha: d, precio: promedioPonderado(g[d]), vol: g[d].reduce((s, x) => s + (x.volumen || 0), 0) }))
    .filter((x) => x.precio != null);
}
function tendencia(serie) {
  if (serie.length < 3) return null;
  const ult = serie[serie.length - 1].precio;
  const prev = serie.slice(-11, -1);
  const prom = prev.reduce((s, x) => s + x.precio, 0) / prev.length;
  return { ult, prom, var: (ult - prom) / prom };
}
function porMercado() {
  const rows = filtradas({ ignorarMercado: true }).filter((f) => f.precio_kg != null);
  if (!rows.length) return { fecha: null, lista: [] };
  const fecha = rows.reduce((m, f) => (f.fecha > m ? f.fecha : m), "");
  const delDia = rows.filter((f) => f.fecha === fecha);
  const g = {};
  delDia.forEach((f) => { (g[f.mercado] ||= []).push(f); });
  const lista = Object.entries(g).map(([mercado, r]) => ({
    mercado, region: r[0].region, precio: promedioPonderado(r),
    min: Math.min(...r.map((x) => x.precio_min / (x.kg_unidad || 1))),
    max: Math.max(...r.map((x) => x.precio_max / (x.kg_unidad || 1))),
    vol: r.reduce((s, x) => s + (x.volumen || 0), 0),
    unidades: unicos(r.map((x) => x.unidad)).join("; "), n: r.length,
  })).sort((a, b) => b.precio - a.precio);
  return { fecha, lista };
}
function diasRiesgo() {
  if (!estado.clima) return null;
  const d = estado.clima;
  return d.time.map((t, i) => ({ t, mm: d.precipitation_sum[i], p: d.precipitation_probability_max[i] }))
    .filter((x) => (x.mm ?? 0) >= 2 || (x.p ?? 0) >= 60);
}

/* ---------- Render ---------- */
function renderKPIs(serie) {
  $("kDolar").textContent = estado.dolar ? clp(estado.dolar.valor, 2) : "—";
  $("kDolarF").textContent = estado.dolar ? "mindicador.cl · " + fmtFecha(estado.dolar.fecha) : (estado.errores.mindicador || "");
  $("kUF").textContent = estado.uf ? clp(estado.uf.valor, 2) : "—";
  $("kUFF").textContent = estado.uf ? "mindicador.cl · " + fmtFecha(estado.uf.fecha) : "";
  const u = serie.length ? serie[serie.length - 1] : null;
  $("kPrecio").textContent = u ? clp(u.precio) : "—";
  $("kPrecioF").textContent = u ? "ODEPA · " + fmtFecha(u.fecha) : "sin datos con unidad en kilos";
  $("kUSD").textContent = u && estado.dolar ? "US$ " + (u.precio / estado.dolar.valor).toFixed(2) : "—";
}

function renderGrafico(serie) {
  const el = $("grafico");
  if (!serie.length) {
    el.innerHTML = `<p class="muted">${estado.filas.length ? "No hay registros con unidad en kilos para esta selección." : "Aún no hay datos ODEPA cargados: ejecute <code>extraccion/extraer_odepa.py</code> y vuelva a publicar."}</p>`;
    return;
  }
  const W = 1000, H = 280, P = { l: 70, r: 20, t: 16, b: 40 };
  const xs = serie.map((_, i) => P.l + (i * (W - P.l - P.r)) / Math.max(1, serie.length - 1));
  const vals = serie.map((s) => s.precio);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.15 || hi * 0.1 || 1; lo = Math.max(0, lo - pad); hi += pad;
  const y = (v) => P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => lo + k * (hi - lo));
  const path = serie.map((s, i) => `${i ? "L" : "M"}${xs[i].toFixed(1)},${y(s.precio).toFixed(1)}`).join("");
  const area = `${path}L${xs[xs.length - 1]},${H - P.b}L${xs[0]},${H - P.b}Z`;
  const paso = Math.ceil(serie.length / 8);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}">
    ${ticks.map((t) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" stroke="#ece8dc"/><text x="${P.l - 8}" y="${y(t) + 4}" text-anchor="end" font-size="12" fill="#6b736d">${clp(t)}</text>`).join("")}
    <path d="${area}" fill="#7a1f2b" opacity=".08"/>
    <path d="${path}" fill="none" stroke="#7a1f2b" stroke-width="2.5" stroke-linejoin="round"/>
    ${serie.map((s, i) => `<circle cx="${xs[i]}" cy="${y(s.precio)}" r="3.5" fill="#7a1f2b"><title>${fmtFecha(s.fecha)}: ${clp(s.precio)}/kg · ${s.vol.toLocaleString("es-CL")} unid.</title></circle>`).join("")}
    ${serie.map((s, i) => (i % paso === 0 || i === serie.length - 1) ? `<text x="${xs[i]}" y="${H - 14}" text-anchor="middle" font-size="12" fill="#6b736d">${fmtFecha(s.fecha).slice(0, 5)}</text>` : "").join("")}
    <text x="${P.l}" y="12" font-size="12" fill="#6b736d">CLP/kg (promedio ponderado por volumen)</text>
  </svg>`;
}

function renderMercados() {
  const { fecha, lista } = porMercado();
  if (!lista.length) { $("tablaMercados").innerHTML = `<p class="muted">Sin datos comparables.</p>`; return; }
  $("tablaMercados").innerHTML = `<p class="muted">Día ${fmtFecha(fecha)} · ${esc($("fProducto").value)}${$("fVariedad").value ? " · " + esc($("fVariedad").value) : ""}</p>
  <table class="t"><thead><tr><th>Mercado</th><th>Región</th><th>Unidad original</th><th class="n">Prom. CLP/kg</th><th class="n">Mín–máx CLP/kg</th><th class="n">Volumen</th></tr></thead><tbody>
  ${lista.map((m, i) => `<tr class="${i === 0 && lista.length > 1 ? "best" : ""}"><td>${esc(m.mercado)}${i === 0 && lista.length > 1 ? " ★" : ""}</td><td>${esc(m.region)}</td><td>${esc(m.unidades)}</td><td class="n">${clp(m.precio)}</td><td class="n">${clp(m.min)} – ${clp(m.max)}</td><td class="n">${m.vol.toLocaleString("es-CL")}</td></tr>`).join("")}
  </tbody></table>`;
}

function renderDetalle() {
  const rows = filtradas().slice().sort((a, b) => b.fecha.localeCompare(a.fecha));
  $("nFilas").textContent = rows.length;
  $("tablaDetalle").innerHTML = rows.length ? `<table class="t"><thead><tr><th>Fecha</th><th>Mercado</th><th>Variedad</th><th>Calidad</th><th>Unidad</th><th>Origen</th><th class="n">Volumen</th><th class="n">Precio prom.</th><th class="n">CLP/kg</th></tr></thead><tbody>
    ${rows.slice(0, 200).map((f) => `<tr><td>${fmtFecha(f.fecha)}</td><td>${esc(f.mercado)}</td><td>${esc(f.variedad)}</td><td>${esc(f.calidad)}</td><td>${esc(f.unidad)}</td><td>${esc(f.origen)}</td><td class="n">${f.volumen?.toLocaleString("es-CL") ?? "—"}</td><td class="n">${clp(f.precio_prom)}</td><td class="n">${clp(f.precio_kg)}</td></tr>`).join("")}
    </tbody></table>${rows.length > 200 ? `<p class="muted">Se muestran 200 de ${rows.length}; el CSV incluye todos.</p>` : ""}` : "";
}

function renderClima() {
  const el = $("climaDias");
  if (!estado.clima) { el.innerHTML = `<p class="error">${estado.errores.meteo || "Sin pronóstico."}</p>`; $("climaMeta").textContent = ""; return; }
  const d = estado.clima;
  const nom = $("fComuna").selectedOptions[0].text;
  $("climaMeta").textContent = `Open-Meteo · ${nom} · consultado ${estado.climaHora.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}`;
  el.innerHTML = d.time.map((t, i) => {
    const mm = d.precipitation_sum[i] ?? 0, p = d.precipitation_probability_max[i] ?? 0;
    const riesgo = mm >= 2 || p >= 60;
    const dia = new Date(t + "T12:00:00").toLocaleDateString("es-CL", { weekday: "short", day: "numeric" });
    return `<div class="dia ${riesgo ? "riesgo" : ""}"><div class="d">${dia}</div><div class="ll">${mm.toFixed(1)} mm</div><small>prob. ${p}%</small><small>${Math.round(d.temperature_2m_min[i])}° / ${Math.round(d.temperature_2m_max[i])}°</small><small>${riesgo ? "⚠ riesgo" : "apto"}</small></div>`;
  }).join("");
}

function calcMargen(precio) {
  const costo = parseFloat($("mCosto").value), flete = parseFloat($("mFlete").value) || 0;
  const merma = (parseFloat($("mMerma").value) || 0) / 100, kilos = parseFloat($("mKilos").value) || 0;
  if (isNaN(costo) || precio == null) return null;
  const neto = precio * (1 - merma) - flete;
  const margen = neto - costo;
  const equilibrio = (costo + flete) / (1 - merma);
  return { neto, margen, pct: margen / costo, equilibrio, total: margen * kilos, kilos };
}

function renderMargen(serie) {
  const u = serie.length ? serie[serie.length - 1].precio : null;
  const m = calcMargen(u);
  if (u == null) { $("mResultado").innerHTML = `<p class="muted">Seleccione un producto con precio en kilos.</p>`; return null; }
  if (!m) { $("mResultado").innerHTML = `<p class="muted">Precio de referencia: <strong>${clp(u)}/kg</strong>. Ingrese su costo para calcular el margen.</p>`; return null; }
  const color = m.margen >= 0 ? "var(--ok)" : "var(--bad)";
  $("mResultado").innerHTML = `<div class="senal-grid">
    <div><b class="muted">Precio de referencia</b><div class="big">${clp(u)}/kg</div></div>
    <div><b class="muted">Neto tras merma y flete</b><div class="big">${clp(m.neto)}/kg</div></div>
    <div><b class="muted">Margen</b><div class="big" style="color:${color}">${clp(m.margen)}/kg (${(m.pct * 100).toFixed(0)}%)</div></div>
    <div><b class="muted">Precio de equilibrio</b><div class="big">${clp(m.equilibrio)}/kg</div></div></div>
    ${m.kilos ? `<p>Para ${m.kilos.toLocaleString("es-CL")} kg, resultado estimado: <strong style="color:${color}">${clp(m.total)}</strong>.</p>` : ""}`;
  return m;
}

function renderSenal(serie, m) {
  const el = $("senalCuerpo");
  if (!estado.filas.length) { el.innerHTML = `<p class="error">${estado.errores.odepa || "Sin datos ODEPA cargados todavía."}</p>`; return; }
  const t = tendencia(serie), { lista } = porMercado(), r = diasRiesgo();
  const sig = [];
  if (t) {
    const v = t.var * 100, cls = v > 5 ? "ok" : v < -5 ? "bad" : "warn";
    sig.push(`<div class="sig ${cls}"><b>Tendencia del precio</b><div class="v">${v > 5 ? "▲ Subiendo" : v < -5 ? "▼ Bajando" : "● Estable"} ${v >= 0 ? "+" : ""}${v.toFixed(1)}%</div><small>Último ${clp(t.ult)}/kg vs. ${clp(t.prom)}/kg (10 días previos)</small></div>`);
  } else sig.push(`<div class="sig"><b>Tendencia</b><div class="v">Sin serie suficiente</div></div>`);
  if (lista.length > 1) {
    const dif = (lista[0].precio - lista[lista.length - 1].precio) / lista[lista.length - 1].precio * 100;
    sig.push(`<div class="sig ok"><b>Mejor mercado hoy</b><div class="v">${esc(lista[0].mercado)}</div><small>${clp(lista[0].precio)}/kg · ${dif.toFixed(0)}% sobre el más bajo</small></div>`);
  } else sig.push(`<div class="sig"><b>Mejor mercado</b><div class="v">${lista[0] ? esc(lista[0].mercado) : "—"}</div><small>Un solo mercado con datos</small></div>`);
  if (r == null) sig.push(`<div class="sig"><b>Clima 7 días</b><div class="v">Sin pronóstico</div><small>${estado.errores.meteo || ""}</small></div>`);
  else sig.push(`<div class="sig ${r.length ? (r.length >= 3 ? "bad" : "warn") : "ok"}"><b>Clima 7 días</b><div class="v">${r.length ? `⚠ ${r.length} día(s) con riesgo` : "✓ Ventana seca"}</div><small>${r.length ? "Priorice cosechar y despachar antes de " + fmtFecha(r[0].t) : "Sin lluvias relevantes pronosticadas"}</small></div>`);
  if (m) sig.push(`<div class="sig ${m.margen >= 0 ? "ok" : "bad"}"><b>¿Cubre mi costo?</b><div class="v">${m.margen >= 0 ? "Sí" : "No"}, ${clp(m.margen)}/kg</div><small>Equilibrio ${clp(m.equilibrio)}/kg</small></div>`);
  else sig.push(`<div class="sig"><b>¿Cubre mi costo?</b><div class="v">Ingrese su costo</div><small>Sección «Mi margen»</small></div>`);
  el.innerHTML = sig.join("");
}

function renderMeta() {
  const mt = estado.meta;
  $("precioMeta").textContent = mt && mt.extraido_en
    ? `ODEPA · datos ${fmtFecha(mt.desde)} a ${fmtFecha(mt.hasta)} · extraído ${mt.extraido_en}`
    : "ODEPA · sin extracción cargada";
}

function render() {
  const serie = seriePorDia(filtradas());
  renderMeta(); renderKPIs(serie); renderGrafico(serie); renderMercados(); renderDetalle(); renderClima();
  const m = renderMargen(serie);
  renderSenal(serie, m);
}

function descargarCSV() {
  const rows = filtradas();
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const csv = [cols.join(";")].concat(rows.map((r) => cols.map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(";"))).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = `ventana_maule_${$("fProducto").value}.csv`.replace(/\s+/g, "_");
  a.click();
  URL.revokeObjectURL(a.href);
}

async function actualizarAPIs() {
  const b = $("btnActualizar"); b.disabled = true; b.textContent = "Consultando…";
  await Promise.all([cargarIndicadores(), cargarClima()]);
  b.disabled = false; b.textContent = "↻ Actualizar APIs";
  render();
}

async function init() {
  await Promise.all([cargarODEPA(), cargarIndicadores(), cargarClima()]);
  poblarFiltros();
  render();
  $("fProducto").addEventListener("change", () => { poblarDependientes(); render(); });
  ["fVariedad", "fMercado"].forEach((id) => $(id).addEventListener("change", render));
  $("fComuna").addEventListener("change", async () => { await cargarClima(); render(); });
  ["mCosto", "mFlete", "mMerma", "mKilos"].forEach((id) => $(id).addEventListener("input", render));
  $("btnActualizar").addEventListener("click", actualizarAPIs);
  $("btnCSV").addEventListener("click", descargarCSV);
}
document.addEventListener("DOMContentLoaded", init);
