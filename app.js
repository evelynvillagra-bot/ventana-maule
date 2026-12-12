/* Ventana Maule v2 — panel comercial (sin dependencias) */
"use strict";
{
const API_MINDICADOR = "https://mindicador.cl/api";
const API_METEO = "https://api.open-meteo.com/v1/forecast";
const DATOS_ODEPA = "data/precios_odepa.json";
const REFRESCO_MIN = 10;
const C = { berro: "#1e5b2e", berro2: "#2f7d3b", zan: "#f2762e", cereza: "#c0213d", durazno: "#f5b041", ok: "#3d9a3f", soft: "#eef4e8" };
const PALETA_DIST = ["#1e5b2e", "#f2762e", "#c0213d", "#f5b041", "#6aa84f", "#8e5a2b", "#a9d18e", "#f7b98b"];

// Ubicación aproximada de cada mercado (ciudad), para estimar distancias
const MERCADOS_GEO = [
  ["lo valledor", -33.488, -70.687], ["vega central", -33.427, -70.648], ["santiago", -33.45, -70.66],
  ["talca", -35.426, -71.655], ["chill", -36.606, -72.103], ["concepci", -36.827, -73.050],
  ["temuco", -38.739, -72.598], ["serena", -29.905, -71.250], ["calera", -32.787, -71.207],
  ["limar", -30.601, -71.199], ["puerto montt", -41.469, -72.942], ["arica", -18.478, -70.312],
  ["valpara", -33.047, -71.612], ["rancagua", -34.170, -70.744], ["curic", -34.983, -71.239],
];
const PERFILES = {
  productor: "Como productor: fíjate en el precio neto en tu predio, no en el bruto, y cosecha antes de los días con lluvia. Si no cubre tu precio de equilibrio, evalúa esperar o vender en grupo.",
  cooperativa: "Como cooperativa: compara mercados con el flete real, revisa si el grupo alcanza el volumen que pide el comprador y reparte los costos fijos por kilo.",
  comprador: "Como comprador: el ranking muestra dónde la fruta sale más barata puesta en tu comuna (precio + flete) y el clima anticipa cuándo puede escasear.",
};
const CHECK = [
  "Tengo un comprador o mercado de destino confirmado",
  "Conozco mi costo real por kilo, incluida la cosecha",
  "Coticé el flete y sé cuánto demora el viaje",
  "La fruta cumple la calidad y el calibre del destino",
  "Revisé la lluvia de los próximos días antes de cosechar",
  "Tengo envases y cadena de frío disponibles",
];

const st = { filas: [], meta: null, dolar: null, clima: null, horaApis: null, errores: {}, perfil: "productor", rango: 30 };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clp = (n, d = 0) => n == null || !isFinite(n) ? "—" : "$" + n.toLocaleString("es-CL", { maximumFractionDigits: d, minimumFractionDigits: d });
const num = (id) => { const v = parseFloat($(id).value); return isFinite(v) ? v : null; };
const fFecha = (s) => { if (!s) return "—"; const [y, m, d] = s.slice(0, 10).split("-"); return `${d}-${m}-${y}`; };
const fDia = (s) => new Date(s + "T12:00:00").toLocaleDateString("es-CL", { weekday: "long", day: "numeric" });
const fCorto = (s) => new Date(s + "T12:00:00").toLocaleDateString("es-CL", { weekday: "short", day: "numeric" });
const corto = (m) => m.replace(/^(Mercado Mayorista|Terminal Hortofrutícola|Terminal|Feria|Comercializadora del Agro de|Vega)\s+/i, "").replace(/ de Santiago$/, "");
const unicos = (a) => [...new Set(a.filter((x) => x != null && x !== ""))].sort((x, y) => String(x).localeCompare(String(y), "es"));
const guardar = (k, v) => { try { localStorage.setItem("vm_" + k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } };
const leer = (k, def) => { try { const v = localStorage.getItem("vm_" + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } };

async function getJSON(url, ms = 12000) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal, cache: "no-store" }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}

/* ---------- Carga ---------- */
async function cargarODEPA() {
  try { const j = await getJSON(DATOS_ODEPA, 30000); st.meta = j.meta; st.filas = j.filas.map((f) => Object.fromEntries(j.columnas.map((k, i) => [k, f[i]]))); }
  catch (e) { st.errores.odepa = "No se pudieron leer los datos de ODEPA (" + e.message + ")."; }
}
async function cargarIndicadores() {
  delete st.errores.dolar;
  try { const j = await getJSON(API_MINDICADOR); if (!j.dolar || typeof j.dolar.valor !== "number") throw new Error("sin dólar"); st.dolar = j.dolar; st.ind = j; }
  catch (e) { st.errores.dolar = "el dólar no respondió"; }
}
async function cargarClima() {
  delete st.errores.clima;
  const [lat, lon] = $("fComuna").value.split(",");
  try {
    const j = await getJSON(`${API_METEO}?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code&daily=precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min&timezone=America%2FSantiago&forecast_days=7`);
    if (!j.daily || !j.daily.time) throw new Error("sin pronóstico"); st.clima = j.daily; st.ahora = j.current || null;
  } catch (e) { st.clima = null; st.errores.clima = "el pronóstico no respondió"; }
}
async function refrescarAPIs() {
  const b = $("btnActualizar"); b.disabled = true; $("btnTxt").textContent = "Consultando…";
  await Promise.all([cargarIndicadores(), cargarClima()]);
  st.horaApis = new Date(); b.disabled = false; $("btnTxt").textContent = "Ver dólar y clima de hoy";
  render();
}

/* ---------- Filtros ---------- */
function opciones(sel, vals, todos) {
  const prev = sel.value;
  sel.innerHTML = (todos ? `<option value="">${todos}</option>` : "") + vals.map((v) => `<option>${esc(v)}</option>`).join("");
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
}
function poblarFiltros() {
  const prods = unicos(st.filas.filter((f) => f.precio_kg != null).map((f) => f.producto));
  opciones($("fProducto"), prods);
  const pref = prods.find((p) => /^cereza/i.test(p)) || prods.find((p) => /^ar[aá]ndano/i.test(p)) || prods[0];
  const g = leer("producto", null);
  if (pref) $("fProducto").value = prods.includes(g) ? g : pref;
  poblarDependientes();
}
function poblarDestinos() {
  const ms = unicos(st.filas.map((f) => f.mercado)).filter((m) => geoMercado(m));
  opciones($("mViajeDest"), ms);
  const g = leer("mViajeDest", null), def = ms.find((m) => /valledor/i.test(m)) || ms[0];
  $("mViajeDest").value = ms.includes(g) ? g : def;
}
function poblarDependientes() {
  const p = $("fProducto").value, del = st.filas.filter((f) => f.producto === p && f.precio_kg != null);
  opciones($("fVariedad"), unicos(del.map((f) => f.variedad)), "Todas");
  opciones($("fMercado"), unicos(del.map((f) => f.mercado)), "Todos los mercados");
}
const fechaMax = () => st.filas.reduce((m, f) => (f.fecha > m ? f.fecha : m), "");
function desdeRango() { const max = fechaMax(); return max ? new Date(new Date(max + "T12:00:00") - st.rango * 864e5).toISOString().slice(0, 10) : ""; }
function filtradas({ sinMercado = false, sinRango = false, sinVariedad = false } = {}) {
  const p = $("fProducto").value, v = $("fVariedad").value, m = $("fMercado").value, d = desdeRango();
  return st.filas.filter((f) => f.producto === p && (sinVariedad || !v || f.variedad === v) && (sinMercado || !m || f.mercado === m) && (sinRango || f.fecha >= d));
}

/* ---------- Cálculos ---------- */
function ponderado(rows) {
  const r = rows.filter((x) => x.precio_kg != null); if (!r.length) return null;
  const w = r.reduce((s, x) => s + (x.volumen || 1), 0); return r.reduce((s, x) => s + x.precio_kg * (x.volumen || 1), 0) / w;
}
function serie(rows) {
  const g = {}; rows.forEach((f) => (g[f.fecha] ||= []).push(f));
  return Object.keys(g).sort().map((d) => ({ fecha: d, precio: ponderado(g[d]) })).filter((x) => x.precio != null);
}
function tendencia(s) {
  if (s.length < 3) return null;
  const ult = s[s.length - 1].precio, prev = s.slice(-11, -1), prom = prev.reduce((a, x) => a + x.precio, 0) / prev.length;
  return { ult, prom, var: (ult - prom) / prom };
}
const geoMercado = (n) => { const g = MERCADOS_GEO.find(([k]) => n.toLowerCase().includes(k)); return g ? [g[1], g[2]] : null; };
function kmCarretera(a, b) {
  const r = (x) => x * Math.PI / 180, dLat = r(b[0] - a[0]), dLon = r(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h)) * 1.25;
}
/* Flete: el productor da una cotización por viaje (monto, kilos, destino); se convierte a CLP por kg cada 100 km */
function tarifaFlete() {
  const monto = num("mViaje"), kg = num("mViajeKg"), dest = $("mViajeDest").value, el = $("fleteRes");
  if (monto == null || !kg || !dest) { el.textContent = "Sin cotización, el ranking compara precios sin descontar el flete."; return null; }
  const geo = geoMercado(dest), origen = $("fComuna").value.split(",").map(Number);
  const km = geo ? kmCarretera(origen, geo) : null, porKg = monto / kg;
  if (!km || km < 10) { el.textContent = `Flete: ${clp(porKg)} por kilo. Elige un mercado más lejano que tu comuna para estimar el resto.`; return null; }
  const tarifa = porKg / (km / 100);
  el.textContent = `Tu flete: ${clp(porKg)} por kilo hasta ${corto(dest)} (${Math.round(km).toLocaleString("es-CL")} km aprox.). La app aplica la misma tarifa, según la distancia, a cada mercado.`;
  return tarifa;
}
function calcRanking() {
  const rows = filtradas({ sinMercado: true, sinRango: true }).filter((f) => f.precio_kg != null);
  if (!rows.length) return { fecha: null, lista: [] };
  const fecha = rows.reduce((m, f) => (f.fecha > m ? f.fecha : m), "");
  const g = {}; rows.filter((f) => f.fecha === fecha).forEach((f) => (g[f.mercado] ||= []).push(f));
  const origen = $("fComuna").value.split(",").map(Number), flete = tarifaFlete(), comprador = st.perfil === "comprador";
  const lista = Object.entries(g).map(([mercado, r]) => {
    const geo = geoMercado(mercado), km = geo ? kmCarretera(origen, geo) : null;
    const precio = ponderado(r), cf = flete != null && km != null ? flete * km / 100 : 0;
    return { mercado, precio, km, neto: comprador ? precio + cf : precio - cf, vol: r.reduce((s, x) => s + (x.volumen || 0), 0) };
  }).sort((a, b) => comprador ? a.neto - b.neto : b.neto - a.neto);
  return { fecha, lista, conFlete: flete != null };
}
function climaDias() {
  if (!st.clima) return null;
  const d = st.clima;
  return d.time.map((t, i) => {
    const mm = d.precipitation_sum[i] ?? 0, p = d.precipitation_probability_max[i] ?? 0;
    return { t, mm, p, min: d.temperature_2m_min[i], max: d.temperature_2m_max[i], nivel: mm >= 2 || p >= 60 ? "riesgo" : p >= 30 ? "atencion" : "apto" };
  });
}

/* ---------- Minigráficos ---------- */
function sparkLinea(svg, vals, color) {
  const W = 140, H = 60; svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  if (vals.length < 2) { svg.innerHTML = ""; return; }
  const lo = Math.min(...vals), hi = Math.max(...vals), y = (v) => 6 + (H - 12) * (1 - (v - lo) / ((hi - lo) || 1)), x = (i) => (i * W) / (vals.length - 1);
  const d = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  svg.innerHTML = `<path d="${d}L${W},${H}L0,${H}Z" fill="${color}" opacity=".14"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"/>`;
}
function sparkBarras(svg, vals, colorFn) {
  const W = 140, H = 60; svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  if (!vals.length) { svg.innerHTML = ""; return; }
  const max = Math.max(...vals.map(Math.abs), 1e-9), bw = W / vals.length;
  svg.innerHTML = vals.map((v, i) => { const h = Math.max(3, (Math.abs(v) / max) * (H - 4)); return `<rect x="${i * bw + bw * 0.18}" y="${H - h}" width="${bw * 0.64}" height="${h}" rx="${Math.min(4, bw * 0.3)}" fill="${colorFn(v, i)}"/>`; }).join("");
}

/* ---------- Render ---------- */
function renderIndicadores() {
  const el = $("indicadores");
  if (!st.ind) { el.innerHTML = `<p class="error">${esc(st.errores.dolar || "Sin datos")}: pruebe con «Ver dólar y clima de hoy».</p>`; return; }
  const def = [["dolar", "Dólar observado", 2], ["euro", "Euro", 2], ["uf", "Unidad de Fomento", 2], ["utm", "UTM", 0], ["ipc", "IPC mensual", 1]];
  el.innerHTML = def.filter(([k]) => st.ind[k] && typeof st.ind[k].valor === "number").map(([k, nom, d]) => {
    const o = st.ind[k], v = k === "ipc" ? o.valor.toLocaleString("es-CL", { maximumFractionDigits: 1 }) + " %" : clp(o.valor, d);
    return `<div class="ind"><span>${nom}</span><b>${v}</b><span>${fFecha(o.fecha)}</span></div>`;
  }).join("");
}

function renderCabecera(s, t, rk, cd) {
  const prod = $("fProducto").value, merc = $("fMercado").value, lugar = merc ? corto(merc) : "mercados mayoristas", u = s[s.length - 1];
  if (!st.filas.length) { $("titular").textContent = "Aún no hay datos de ODEPA cargados"; $("bajada").textContent = st.errores.odepa || ""; return; }
  if (!u) { $("titular").textContent = `${prod}: sin precios por kilo en este período`; $("bajada").textContent = "Pruebe otra variedad, otro mercado o un período más largo."; return; }
  const verbo = t ? (t.var > 0.05 ? `sube ${(t.var * 100).toFixed(0)} %` : t.var < -0.05 ? `baja ${Math.abs(t.var * 100).toFixed(0)} %` : "se mantiene estable") : "";
  $("titular").textContent = `${prod} en ${lugar}: ${clp(u.precio)}/kg${verbo ? ", " + verbo : ""}`;
  const partes = [];
  if (rk.lista.length > 1) partes.push(`${st.perfil === "comprador" ? "Más barato" : "Mejor precio"}${rk.conFlete ? " con flete" : ""}: ${corto(rk.lista[0].mercado)} (${clp(rk.lista[0].neto)}/kg).`);
  if (cd) { const r = cd.find((d) => d.nivel === "riesgo"); partes.push(r ? `Lluvia probable el ${fDia(r.t)}.` : "Sin lluvias relevantes en 7 días."); }
  $("bajada").textContent = partes.join(" ");
}

function renderKPIs(s, t, cd) {
  const u = s[s.length - 1];
  $("kPrecio").textContent = u ? clp(u.precio) : "—";
  $("kPrecioF").textContent = u ? "CLP/kg · ODEPA · " + fFecha(u.fecha) : "CLP/kg · ODEPA";
  sparkLinea($("spPrecio"), s.map((x) => x.precio), C.berro2);
  const kv = $("kVar"); kv.className = "";
  if (t) { kv.textContent = (t.var >= 0 ? "+" : "−") + Math.abs(t.var * 100).toFixed(1) + " %"; kv.className = t.var > 0.05 ? "sube" : t.var < -0.05 ? "baja" : ""; } else kv.textContent = "—";
  const cambios = s.slice(1).map((x, i) => (x.precio - s[i].precio) / s[i].precio).slice(-14);
  sparkBarras($("spVar"), cambios, (v) => (v >= 0 ? C.ok : C.cereza));
  $("kDolar").textContent = st.dolar ? clp(st.dolar.valor, 2) : "—";
  $("kDolarF").textContent = st.dolar ? "mindicador.cl · " + fFecha(st.dolar.fecha) : (st.errores.dolar || "mindicador.cl");
  $("kUSD").textContent = u && st.dolar ? "US$ " + (u.precio / st.dolar.valor).toFixed(2) : "—";
  if (cd) {
    const aptos = cd.filter((d) => d.nivel !== "riesgo").length;
    $("kAptos").textContent = `${aptos} de 7`; $("kAptosF").textContent = "lluvia diaria en mm →";
    sparkBarras($("spLluvia"), cd.map((d) => Math.max(d.mm, 0.15)), (v, i) => (cd[i].nivel === "riesgo" ? C.cereza : cd[i].nivel === "atencion" ? C.durazno : C.ok));
  } else { $("kAptos").textContent = "—"; $("kAptosF").textContent = st.errores.clima || "próximos 7 días"; $("spLluvia").innerHTML = ""; }
}

function dibujarGrafico(s) {
  const svg = $("grafico"), W = Math.max(300, svg.clientWidth || 700), H = svg.clientHeight || 320;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  if (!s.length) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#5f6e63" font-size="15">Sin datos para esta selección</text>`; return; }
  const P = { l: 62, r: 14, t: 12, b: 30 }, vals = s.map((x) => x.precio);
  let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.15 || hi * 0.1 || 1; lo = Math.max(0, lo - pad); hi += pad;
  const x = (i) => P.l + (i * (W - P.l - P.r)) / Math.max(1, s.length - 1), y = (v) => P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => lo + k * (hi - lo));
  const path = s.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.precio).toFixed(1)}`).join("");
  const paso = Math.ceil(s.length / Math.max(2, Math.floor(W / 80))), u = s[s.length - 1];
  svg.innerHTML = `<defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.zan}" stop-opacity=".35"/><stop offset="1" stop-color="${C.zan}" stop-opacity="0"/></linearGradient></defs>
    ${ticks.map((tk) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(tk)}" y2="${y(tk)}" stroke="#e1e8dc"/><text x="${P.l - 8}" y="${y(tk) + 4}" text-anchor="end" font-size="12" fill="#5f6e63">${clp(tk)}</text>`).join("")}
    <path d="${path}L${x(s.length - 1)},${H - P.b}L${x(0)},${H - P.b}Z" fill="url(#ga)"/>
    <path d="${path}" fill="none" stroke="${C.zan}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    ${s.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.precio)}" r="10" fill="transparent"><title>${fFecha(p.fecha)}: ${clp(p.precio)}/kg</title></circle>`).join("")}
    <circle cx="${x(s.length - 1)}" cy="${y(u.precio)}" r="6" fill="${C.berro}" stroke="#fff" stroke-width="2"/>
    ${s.map((p, i) => (i % paso === 0 && i < s.length - 2) || i === s.length - 1 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="${i === s.length - 1 ? "end" : "middle"}" font-size="12" fill="#5f6e63">${fFecha(p.fecha).slice(0, 5)}</text>` : "").join("")}`;
}

function renderSenal(t, rk, cd, num) {
  const it = [];
  const ic = (c, txt) => `<span class="ic" style="background:${c}">${txt}</span>`;
  if (t) it.push(`<li>${ic(t.var > 0.05 ? C.ok : t.var < -0.05 ? C.cereza : C.durazno, t.var > 0.05 ? "↑" : t.var < -0.05 ? "↓" : "→")}<div><b>${t.var > 0.05 ? "Precio al alza" : t.var < -0.05 ? "Precio a la baja" : "Precio estable"}</b>${clp(t.ult)}/kg vs. ${clp(t.prom)}/kg de los 10 días previos</div></li>`);
  if (rk.lista.length) it.push(`<li>${ic(C.zan, "★")}<div><b>${st.perfil === "comprador" ? "Más barato" : "Mejor mercado"}: ${esc(corto(rk.lista[0].mercado))}</b>${clp(rk.lista[0].neto)}/kg ${rk.conFlete ? (st.perfil === "comprador" ? "puesto en tu comuna" : "neto en predio") : "sin descontar flete"}</div></li>`);
  if (cd) { const r = cd.filter((d) => d.nivel === "riesgo"); it.push(`<li>${ic(r.length ? C.cereza : C.ok, r.length ? "!" : "✓")}<div><b>${r.length ? `${r.length} día(s) con riesgo de lluvia` : "Semana seca"}</b>${r.length ? "Cosecha y despacha antes del " + esc(fDia(r[0].t)) : "Buena ventana para cosechar"}</div></li>`); }
  it.push(num ? `<li>${ic(num.ok ? C.ok : num.cubre ? C.durazno : C.cereza, num.ok ? "✓" : num.cubre ? "~" : "✕")}<div><b>${num.ok ? "Supera tu precio objetivo" : num.cubre ? "Cubre costos, no tu margen" : "No cubre tu costo"}</b>Equilibrio ${clp(num.equilibrio)}/kg</div></li>` : `<li>${ic("#9aa79f", "?")}<div><b>¿Cubre tu costo?</b><a href="#numeros">Ingresa tu costo por kilo</a></div></li>`);
  $("senal").innerHTML = it.join("");
}

function renderMercados(rk) {
  const comprador = st.perfil === "comprador";
  $("tMercados").textContent = comprador ? "Dónde conviene comprar" : "Dónde conviene vender";
  $("rkSub").textContent = rk.fecha ? `Último día con datos: ${fFecha(rk.fecha)}. ${rk.conFlete ? (comprador ? "Precio + flete hasta tu comuna." : "Precio menos flete desde tu comuna.") : "Sin flete: completa la cotización del camión para ver cuánto te queda."} Distancia aproximada por carretera.` : "Sin datos comparables.";
  if (!rk.lista.length) { $("columnas").innerHTML = ""; $("tiles").innerHTML = ""; return; }
  const max = Math.max(...rk.lista.map((m) => m.neto)) * 1.08;
  $("columnas").innerHTML = rk.lista.map((m, i) => `<div class="col ${i === 0 && rk.lista.length > 1 ? "top" : ""}" title="${esc(m.mercado)}: ${clp(m.neto)}/kg">
      <div class="pista"><div class="relleno" data-h="${Math.max(8, (m.neto / max) * 100).toFixed(1)}" style="height:0%"><span>${clp(m.neto)}</span></div></div>
      <div class="nom">${esc(corto(m.mercado))}</div></div>`).join("");
  requestAnimationFrame(() => document.querySelectorAll("#columnas .relleno").forEach((r) => { r.style.height = r.dataset.h + "%"; }));
  $("tiles").innerHTML = rk.lista.map((m, i) => `<div class="tile ${i === 0 && rk.lista.length > 1 ? "top" : ""}"><div><span>${esc(m.mercado)}</span><b>${m.km != null ? Math.round(m.km).toLocaleString("es-CL") + " km" : "— km"} · ${rk.conFlete ? "flete " + clp(Math.abs(m.precio - m.neto)) + "/kg" : m.vol.toLocaleString("es-CL") + " unid."}</b></div><span class="chip">#${i + 1}</span></div>`).join("");
}

function renderHeat() {
  const rows = filtradas({ sinMercado: true }).filter((f) => f.precio_kg != null);
  const dias = unicos(rows.map((f) => f.fecha)).slice(-15), mercados = unicos(rows.map((f) => f.mercado));
  if (!dias.length) { $("heat").innerHTML = `<p class="nota">Sin datos.</p>`; return; }
  const g = {}; rows.forEach((f) => { if (dias.includes(f.fecha)) (g[f.mercado + "|" + f.fecha] ||= []).push(f); });
  const vals = Object.values(g).map(ponderado), lo = Math.min(...vals), hi = Math.max(...vals);
  const color = (v) => { const k = (v - lo) / ((hi - lo) || 1); const a = [253, 227, 207], b = [217, 95, 26]; return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * k)).join(",")})`; };
  $("heat").style.gridTemplateColumns = `minmax(110px,1.4fr) repeat(${dias.length},minmax(22px,1fr))`;
  $("heat").innerHTML = `<span></span>${dias.map((d) => `<span class="h">${fFecha(d).slice(0, 5)}</span>`).join("")}` +
    mercados.map((m) => `<span class="m" title="${esc(m)}">${esc(corto(m))}</span>` + dias.map((d) => { const r = g[m + "|" + d]; const v = r ? ponderado(r) : null; return `<span class="c" ${v != null ? `style="background:${color(v)}" title="${esc(corto(m))} ${fFecha(d)}: ${clp(v)}/kg"` : `title="Sin transacción"`}></span>`; }).join("")).join("");
}

function renderDist() {
  const rows = filtradas({ sinVariedad: true });
  const g = {}; rows.forEach((f) => { g[f.variedad || "Sin especificar"] = (g[f.variedad || "Sin especificar"] || 0) + (f.volumen || 0); });
  let lista = Object.entries(g).sort((a, b) => b[1] - a[1]);
  if (lista.length > 7) { const resto = lista.slice(6).reduce((s, x) => s + x[1], 0); lista = lista.slice(0, 6).concat([["Otras", resto]]); }
  const tot = lista.reduce((s, x) => s + x[1], 0) || 1;
  $("dist").innerHTML = lista.map(([v, n], i) => `<i style="flex:${n};background:${PALETA_DIST[i % PALETA_DIST.length]}" title="${esc(v)}: ${(n / tot * 100).toFixed(0)} %"></i>`).join("");
  $("distL").innerHTML = lista.map(([v, n], i) => `<li><span class="sw" style="background:${PALETA_DIST[i % PALETA_DIST.length]}"></span><span>${esc(v)}</span><span class="p">${n.toLocaleString("es-CL")} unid.</span><b>${(n / tot * 100).toFixed(0)} %</b></li>`).join("");
}

const CIELO = (c) => c == null ? "" : c === 0 ? "Despejado" : c <= 2 ? "Parcialmente nublado" : c === 3 ? "Nublado" : c <= 48 ? "Neblina" : c <= 57 ? "Llovizna" : c <= 67 ? "Lluvia" : c <= 77 ? "Nieve" : c <= 82 ? "Chubascos" : "Tormenta";
function renderAhora() {
  const el = $("climaAhora"), a = st.ahora, nom = $("fComuna").selectedOptions[0].text;
  if (!a) { el.innerHTML = `<p class="nota">${esc(st.errores.clima || "Sin datos del clima actual")}.</p>`; return; }
  const hora = a.time ? a.time.slice(11, 16) : "";
  el.innerHTML = `<div class="ahora-t"><span class="vivo"><i></i>En vivo</span><b>${esc(nom)} ahora</b><span class="nota">${esc(CIELO(a.weather_code))}${hora ? " · " + hora + " h" : ""}</span></div>
    <div class="ahora-v"><div><span>Temperatura</span><b>${Math.round(a.temperature_2m)}°C</b></div><div><span>Humedad</span><b>${Math.round(a.relative_humidity_2m)} %</b></div><div><span>Viento</span><b>${Math.round(a.wind_speed_10m)} km/h</b></div><div><span>Lluvia</span><b>${(a.precipitation ?? 0).toFixed(1)} mm</b></div></div>`;
}
function renderClima(cd) {
  renderAhora();
  const nom = $("fComuna").selectedOptions[0].text;
  $("tClima").textContent = `Ventana de cosecha en ${nom}: próximos 7 días`;
  if (!cd) { $("climaDias").innerHTML = `<p class="error">${esc(st.errores.clima || "Cargando pronóstico…")}. Pruebe con «Ver dólar y clima de hoy».</p>`; $("climaMeta").textContent = ""; return; }
  const col = { apto: C.ok, atencion: C.durazno, riesgo: C.cereza };
  $("climaDias").innerHTML = cd.map((d) => `<div class="dia"><div class="top"><span>${esc(fCorto(d.t))}</span><i style="background:${col[d.nivel]}"></i></div><b>${d.p} %</b><small>${d.mm.toFixed(1)} mm · ${Math.round(d.min)}°/${Math.round(d.max)}°</small><div class="prog"><i style="width:${Math.max(4, d.p)}%;background:${col[d.nivel]}"></i></div></div>`).join("");
  $("climaMeta").textContent = "Open-Meteo · consultado " + (st.horaApis ? st.horaApis.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" }) : "");
}

function renderNumeros(rk) {
  const el = $("mResultado"), merc = $("fMercado").value, ref = merc ? rk.lista.find((m) => m.mercado === merc) : rk.lista[0];
  const costo = num("mCosto"), otros = num("mOtros") || 0, merma = (num("mMerma") || 0) / 100, margen = (num("mMargen") || 0) / 100, kilos = num("mKilos") || 0;
  if (!ref) { el.innerHTML = `<p class="vacio">Seleccione un producto con precio por kilo.</p>`; return null; }
  const pr = st.perfil === "comprador" ? ref.precio : ref.neto;
  if (costo == null) { el.innerHTML = `<p class="vacio">Precio de referencia: <b>${clp(pr)}/kg</b> en ${esc(corto(ref.mercado))}. Ingresa tu costo por kilo para saber si te conviene.</p>`; return null; }
  const equilibrio = (costo + otros) / (1 - merma), objetivo = equilibrio * (1 + margen), mk = pr * (1 - merma) - otros - costo, ok = pr >= objetivo, cubre = pr >= equilibrio;
  el.innerHTML = `<div class="res-grid">
    <div><span>Precio de referencia</span><b>${clp(pr)}</b><span>${esc(corto(ref.mercado))}${rk.conFlete ? ", neto de flete" : ""}</span></div>
    <div><span>Precio de equilibrio</span><b>${clp(equilibrio)}</b><span>cubre costo, otros y merma</span></div>
    <div><span>Precio objetivo (+${(margen * 100).toFixed(0)} %)</span><b>${clp(objetivo)}</b><span>para lograr tu margen</span></div>
    <div><span>Resultado por kilo</span><b class="${mk >= 0 ? "sube" : "baja"}">${clp(mk)}</b><span>${kilos ? "Total " + clp(mk * kilos) + " en " + kilos.toLocaleString("es-CL") + " kg" : "ingresa kilos para el total"}</span></div></div>
    <p class="veredicto">${ok ? "✓ Supera tu precio objetivo: buen momento para vender." : cubre ? "◐ Cubre tus costos, pero no alcanza tu margen. Compara mercados o negocia." : "✕ Hoy el precio no cubre tu costo. Evalúa esperar, otro canal o vender en grupo."}</p>`;
  return { equilibrio, objetivo, ok, cubre };
}

function renderAsociatividad() {
  const el = $("aResultado"), n = num("aN") || 0, kg = num("aKg"), min = num("aMin"), costo = num("aCosto") || 0;
  if (kg == null || min == null) { el.innerHTML = `<p class="vacio">Ingresa los kilos por productor y el volumen mínimo del comprador.</p>`; return; }
  const total = n * kg, cumple = total >= min, dif = Math.abs(total - min), nec = kg > 0 ? Math.ceil(min / kg) : null;
  el.innerHTML = `<div class="res-grid">
    <div><span>Volumen del grupo</span><b>${total.toLocaleString("es-CL")} kg</b><span>${n} × ${kg.toLocaleString("es-CL")} kg</span></div>
    <div><span>${cumple ? "Excedente" : "Faltan"}</span><b class="${cumple ? "sube" : "baja"}">${dif.toLocaleString("es-CL")} kg</b><span>frente a ${min.toLocaleString("es-CL")} kg</span></div>
    <div><span>Productores necesarios</span><b>${nec ?? "—"}</b><span>con el mismo volumen cada uno</span></div>
    <div><span>Costo compartido por kilo</span><b>${total ? clp(costo / total, 1) : "—"}</b><span>${costo ? clp(costo / Math.max(n, 1)) + " por productor" : "sin costo fijo"}</span></div></div>
    <p class="veredicto">${cumple ? "✓ El grupo alcanza el volumen mínimo." : `✕ No alcanza el mínimo: faltan ${dif.toLocaleString("es-CL")} kg.`}</p>`;
}

function renderChecklist() {
  const m = leer("check", []);
  $("check").innerHTML = CHECK.map((t, i) => `<li><label><input type="checkbox" data-i="${i}" ${m.includes(i) ? "checked" : ""}> ${esc(t)}</label></li>`).join("");
  contarCheck();
}
function contarCheck() { $("checkN").textContent = `${document.querySelectorAll("#check input:checked").length} de ${CHECK.length} listos`; }

function renderTabla() {
  const rows = filtradas().slice().sort((a, b) => b.fecha.localeCompare(a.fecha));
  $("nFilas").textContent = rows.length.toLocaleString("es-CL");
  $("tablaDetalle").innerHTML = rows.length ? `<table class="t"><thead><tr><th>Fecha</th><th>Mercado</th><th>Variedad</th><th>Calidad</th><th>Unidad</th><th>Origen</th><th>Volumen</th><th>Precio prom.</th><th>CLP/kg</th></tr></thead><tbody>
    ${rows.slice(0, 25).map((f) => `<tr><td>${fFecha(f.fecha)}</td><td>${esc(f.mercado)}</td><td>${esc(f.variedad)}</td><td>${esc(f.calidad)}</td><td>${esc(f.unidad)}</td><td>${esc(f.origen)}</td><td class="n">${f.volumen?.toLocaleString("es-CL") ?? "—"}</td><td class="n">${clp(f.precio_prom)}</td><td class="n">${clp(f.precio_kg)}</td></tr>`).join("")}</tbody></table>` : `<p class="nota">Sin registros.</p>`;
}

function renderEstado() {
  $("bOdepa").textContent = st.meta && st.meta.hasta ? `Precios ODEPA al ${fFecha(st.meta.hasta)}` : "ODEPA sin datos";
  const err = [st.errores.dolar, st.errores.clima].filter(Boolean);
  const min = st.horaApis ? Math.round((Date.now() - st.horaApis) / 60000) : null;
  $("estado").textContent = err.length ? err.join(", ") + ": pruebe de nuevo" : min == null ? "Conectando…" : `Dólar y clima ${min < 1 ? "recién consultados" : `hace ${min} min`}`;
  $("dApis").className = "dot " + (err.length ? "bad" : min == null ? "" : "ok");
}

function render() {
  const s = serie(filtradas()), t = tendencia(s), rk = calcRanking(), cd = climaDias();
  renderCabecera(s, t, rk, cd); renderKPIs(s, t, cd); dibujarGrafico(s); renderMercados(rk);
  renderHeat(); renderDist(); renderClima(cd);
  const n = renderNumeros(rk); renderSenal(t, rk, cd, n);
  renderAsociatividad(); renderTabla(); renderEstado(); renderIndicadores();
  $("guia").textContent = PERFILES[st.perfil];
  $("precioMeta").textContent = st.meta && st.meta.extraido_en ? `ODEPA, extraído ${st.meta.extraido_en}` : "";
}

function descargarCSV() {
  const rows = filtradas(); if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const csv = [cols.join(";")].concat(rows.map((r) => cols.map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(";"))).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = `ventana_maule_${$("fProducto").value}.csv`.replace(/\s+/g, "_");
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const imprimir = () => { try { window.print(); } catch (e) { /* impresión no disponible */ } };

/* aparición al hacer scroll */
function activarReveal() {
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const els = document.querySelectorAll(".card, .cabeza");
  const io = new IntersectionObserver((ents) => ents.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("vis"); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
  els.forEach((el) => {
    const hermanos = el.parentElement ? [...el.parentElement.children].filter((c) => c.classList.contains("card")) : [];
    el.style.setProperty("--d", (Math.max(0, hermanos.indexOf(el)) * 0.08) + "s");
    el.classList.add("rv"); io.observe(el);
  });
  addEventListener("beforeprint", () => els.forEach((el) => el.classList.add("vis")));
}

async function init() {
  activarReveal();
  st.perfil = leer("perfil", "productor"); st.rango = leer("rango", 30);
  document.querySelectorAll("[data-perfil]").forEach((b) => b.classList.toggle("on", b.dataset.perfil === st.perfil));
  document.querySelectorAll("[data-rango]").forEach((b) => b.classList.toggle("on", +b.dataset.rango === st.rango));
  const campos = ["mCosto", "mOtros", "mMerma", "mMargen", "mKilos", "mViaje", "mViajeKg", "aN", "aKg", "aMin", "aCosto"];
  campos.forEach((id) => { const v = leer(id, null); if (v != null) $(id).value = v; });
  const com = leer("comuna", null); if (com && [...$("fComuna").options].some((o) => o.value === com)) $("fComuna").value = com;
  renderChecklist();
  await Promise.all([cargarODEPA(), cargarIndicadores(), cargarClima()]);
  st.horaApis = new Date();
  poblarFiltros(); poblarDestinos(); render();

  $("fProducto").addEventListener("change", () => { guardar("producto", $("fProducto").value); poblarDependientes(); render(); });
  ["fVariedad", "fMercado"].forEach((id) => $(id).addEventListener("change", render));
  $("fComuna").addEventListener("change", async () => { guardar("comuna", $("fComuna").value); await cargarClima(); render(); });
  campos.forEach((id) => $(id).addEventListener("input", () => { guardar(id, $(id).value); render(); }));
  document.querySelectorAll("[data-perfil]").forEach((b) => b.addEventListener("click", () => {
    st.perfil = b.dataset.perfil; guardar("perfil", st.perfil);
    document.querySelectorAll("[data-perfil]").forEach((x) => x.classList.toggle("on", x === b)); render();
  }));
  document.querySelectorAll("[data-rango]").forEach((b) => b.addEventListener("click", () => {
    st.rango = +b.dataset.rango; guardar("rango", st.rango);
    document.querySelectorAll("[data-rango]").forEach((x) => x.classList.toggle("on", x === b)); render();
  }));
  $("mViajeDest").addEventListener("change", () => { guardar("mViajeDest", $("mViajeDest").value); render(); });
  $("check").addEventListener("change", () => { guardar("check", [...document.querySelectorAll("#check input:checked")].map((c) => +c.dataset.i)); contarCheck(); });
  $("btnActualizar").addEventListener("click", refrescarAPIs);
  $("btnCSV").addEventListener("click", descargarCSV); $("btnCSV2").addEventListener("click", descargarCSV);
  $("btnImprimir").addEventListener("click", imprimir); $("btnImprimir2").addEventListener("click", imprimir);
  const ro = new ResizeObserver(() => dibujarGrafico(serie(filtradas()))); ro.observe($("grafico"));
  setInterval(refrescarAPIs, REFRESCO_MIN * 60000);
  setInterval(renderEstado, 30000);
}
document.addEventListener("DOMContentLoaded", init);
}
