/* Ventana Maule · Mercado directo: los productores publican su precio y ubicación aproximada */
"use strict";
{
const API = "/api/ofertas";
const NOMINATIM = "https://nominatim.openstreetmap.org";
const COMUNAS = [
  ["Talca", -35.43, -71.66], ["Curicó", -34.98, -71.24], ["Linares", -35.85, -71.59], ["San Clemente", -35.54, -71.49],
  ["Molina", -35.11, -71.28], ["Constitución", -35.33, -72.41], ["Cauquenes", -35.97, -72.32], ["Parral", -36.14, -71.83],
  ["San Javier", -35.60, -71.73], ["Longaví", -35.97, -71.68], ["Teno", -34.87, -71.17], ["Romeral", -34.96, -71.13],
  ["Sagrada Familia", -35.00, -71.38], ["Maule", -35.53, -71.70], ["Pencahue", -35.40, -71.82], ["Río Claro", -35.28, -71.27],
  ["Pelarco", -35.37, -71.45], ["San Rafael", -35.32, -71.53], ["Colbún", -35.70, -71.41], ["Yerbas Buenas", -35.75, -71.58],
  ["Villa Alegre", -35.69, -71.75], ["Retiro", -36.05, -71.76], ["Isla de Pascua", -27.15, -109.43],
];
const CANAL = { consumidor: "Consumo directo", intermediario: "Intermediarios", ambos: "Consumidores e intermediarios" };
const COLOR = { consumidor: "#f2762e", intermediario: "#1e5b2e", ambos: "#c0213d" };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clp = (n) => n == null || !isFinite(n) ? "—" : "$" + Math.round(n).toLocaleString("es-CL");
const r2 = (x) => Math.round(x * 50) / 50;
const leer = (k, d) => { try { const v = localStorage.getItem("vm_" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const guardar = (k, v) => { try { localStorage.setItem("vm_" + k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } };

const st = { ofertas: [], mapa: null, capa: null, punto: null, lat: null, lon: null, odepa: {}, disponible: true };

/* Referencia mayorista ODEPA por producto: promedio del último día (lo calcula desde el JSON ya publicado) */
async function cargarReferencia() {
  try {
    const r = await fetch("data/precios_odepa.json"); const j = await r.json();
    const ix = Object.fromEntries(j.columnas.map((c, i) => [c, i]));
    const ult = {};
    j.filas.forEach((f) => { const p = f[ix.producto], k = f[ix.precio_kg]; if (k == null) return; if (!ult[p] || f[ix.fecha] > ult[p].fecha) ult[p] = { fecha: f[ix.fecha], v: [] }; if (f[ix.fecha] === ult[p].fecha) ult[p].v.push(k); });
    Object.entries(ult).forEach(([p, o]) => { st.odepa[p.toLowerCase()] = { precio: o.v.reduce((a, b) => a + b, 0) / o.v.length, fecha: o.fecha }; });
    $("listaProductos").innerHTML = Object.keys(ult).sort((a, b) => a.localeCompare(b, "es")).map((p) => `<option value="${esc(p)}">`).join("");
  } catch (e) { /* sin referencia */ }
}
function refODEPA(producto) {
  const k = producto.toLowerCase();
  return st.odepa[k] || Object.entries(st.odepa).find(([p]) => p.startsWith(k) || k.startsWith(p))?.[1] || null;
}

/* ---------- Mapa (OpenStreetMap) ---------- */
function iniciarMapa() {
  if (typeof L === "undefined") { $("mapa").innerHTML = `<p class="of-vacio">No se pudo cargar el mapa. Las ofertas se muestran en la lista.</p>`; return; }
  st.mapa = L.map("mapa", { scrollWheelZoom: false }).setView([-35.55, -71.6], 8);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(st.mapa);
  st.capa = L.layerGroup().addTo(st.mapa);
  st.mapa.on("click", (e) => fijarPunto(e.latlng.lat, e.latlng.lng, "punto marcado en el mapa", true));
}
function fijarPunto(lat, lon, origen, buscarNombre) {
  st.lat = r2(lat); st.lon = r2(lon);
  if (st.mapa) {
    if (st.punto) st.punto.setLatLng([st.lat, st.lon]);
    else st.punto = L.circleMarker([st.lat, st.lon], { radius: 10, color: "#15231a", weight: 3, fillColor: "#e3f2cf", fillOpacity: 1 }).addTo(st.mapa).bindTooltip("Tu predio (aprox.)");
  }
  $("geoTxt").textContent = `Ubicación: ${origen} (${st.lat.toFixed(2)}, ${st.lon.toFixed(2)}, redondeada a ~2 km).`;
  if (buscarNombre) nombreLugar(st.lat, st.lon);
}
/* OpenStreetMap Nominatim: nombre del lugar a partir de la ubicación (redondeada) */
async function nombreLugar(lat, lon) {
  try {
    const r = await fetch(`${NOMINATIM}/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=12&accept-language=es`);
    if (!r.ok) throw new Error();
    const j = await r.json(), a = j.address || {};
    const lugar = a.city || a.town || a.village || a.municipality || a.county || "";
    if (lugar) {
      $("geoTxt").textContent += ` Cerca de ${lugar}${a.state ? ", " + a.state : ""} (OpenStreetMap).`;
      const sel = $("oComuna"), op = [...sel.options].find((o) => o.textContent.toLowerCase() === lugar.toLowerCase());
      if (op) sel.value = op.value; else { const nueva = new Option(lugar, "osm:" + lugar); sel.add(nueva, 0); sel.value = nueva.value; }
    }
  } catch (e) { /* sin nombre: la ubicación igual queda fijada */ }
}
/* OpenStreetMap Nominatim: buscar una localidad o dirección en Chile */
async function buscarLugar(q) {
  const out = $("geoTxt");
  if (q.trim().length < 3) { out.textContent = "Escribe al menos 3 letras."; return; }
  out.textContent = "Buscando en OpenStreetMap…";
  try {
    const r = await fetch(`${NOMINATIM}/search?format=jsonv2&countrycodes=cl&limit=1&accept-language=es&q=${encodeURIComponent(q)}`);
    if (!r.ok) throw new Error();
    const j = await r.json();
    if (!j.length) { out.textContent = "No encontré ese lugar. Prueba con la localidad y la comuna."; return; }
    const lat = +j[0].lat, lon = +j[0].lon;
    fijarPunto(lat, lon, esc(j[0].display_name.split(",").slice(0, 2).join(",")), true);
    if (st.mapa) st.mapa.setView([st.lat, st.lon], 12);
  } catch (e) { out.textContent = "OpenStreetMap no respondió. Marca tu predio en el mapa."; }
}

/* ---------- Ofertas ---------- */
async function cargarOfertas() {
  try {
    const r = await fetch(API, { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    st.ofertas = (await r.json()).ofertas || []; st.disponible = true;
  } catch (e) { st.ofertas = []; st.disponible = false; }
  const prods = [...new Set(st.ofertas.map((o) => o.producto))].sort((a, b) => a.localeCompare(b, "es"));
  const sel = $("ofFiltroProd"), prev = sel.value;
  sel.innerHTML = `<option value="">Todos</option>` + prods.map((p) => `<option>${esc(p)}</option>`).join("");
  if (prods.includes(prev)) sel.value = prev;
  pintar();
}
function pintar() {
  const fp = $("ofFiltroProd").value, fc = $("ofFiltroCanal").value, mias = leer("misOfertas", []);
  const lista = st.ofertas.filter((o) => (!fp || o.producto === fp) && (!fc || o.canal === fc || o.canal === "ambos"));
  $("ofResumen").textContent = st.disponible ? `${lista.length} oferta(s) vigente(s) · ${lista.reduce((s, o) => s + o.kilos, 0).toLocaleString("es-CL")} kg disponibles` : "";
  if (st.capa) {
    st.capa.clearLayers();
    lista.forEach((o) => {
      const ref = refODEPA(o.producto);
      L.circleMarker([o.lat, o.lon], { radius: Math.min(18, 6 + Math.sqrt(o.kilos) / 8), color: "#fff", weight: 2, fillColor: COLOR[o.canal], fillOpacity: 0.9 })
        .bindPopup(`<b>${esc(o.producto)}${o.variedad ? " " + esc(o.variedad) : ""}</b><br>${clp(o.precio)}/kg · ${o.kilos.toLocaleString("es-CL")} kg<br>${esc(o.comuna)} · ${CANAL[o.canal]}${ref ? `<br>Mayorista ODEPA: ${clp(ref.precio)}/kg` : ""}${o.contacto ? `<br>Contacto: ${esc(o.contacto)}` : ""}`)
        .addTo(st.capa);
    });
  }
  if (!st.disponible) { $("ofLista").innerHTML = `<p class="of-vacio">El registro de ofertas no está disponible en este momento. Funciona en el sitio publicado (ventana-maule.netlify.app).</p>`; return; }
  if (!lista.length) { $("ofLista").innerHTML = `<p class="of-vacio">Aún no hay ofertas${fp ? " de " + esc(fp) : ""}. ¿Eres productor? Publica la primera con el formulario.</p>`; return; }
  $("ofLista").innerHTML = lista.map((o) => {
    const ref = refODEPA(o.producto), dif = ref ? (o.precio - ref.precio) / ref.precio : null, mia = mias.find((m) => m.id === o.id);
    const vence = new Date(o.vence).toLocaleDateString("es-CL", { day: "numeric", month: "short" });
    return `<article class="of">
      <div class="t"><b>${esc(o.producto)}${o.variedad ? " · " + esc(o.variedad) : ""}</b><span class="p">${clp(o.precio)}/kg</span></div>
      <small>${o.kilos.toLocaleString("es-CL")} kg · ${esc(o.calidad)} · ${esc(o.comuna || "Chile")}${o.nombre ? " · " + esc(o.nombre) : ""}</small>
      <small>${CANAL[o.canal]} · vigente hasta el ${vence}</small>
      ${dif != null ? `<span class="cmp ${dif > 0 ? "mas" : ""}">${dif >= 0 ? "+" : "−"}${Math.abs(dif * 100).toFixed(0)} % vs. mayorista ODEPA (${clp(ref.precio)}/kg)</span>` : ""}
      ${o.contacto ? `<p class="ct">Contacto: ${esc(o.contacto)}</p>` : ""}
      ${mia ? `<button type="button" data-retirar="${esc(o.id)}">Retirar mi oferta</button>` : ""}
    </article>`;
  }).join("");
}

async function publicar(ev) {
  ev.preventDefault();
  const msg = $("ofMsg"), btn = ev.submitter || ev.target.querySelector("button[type=submit]");
  const comuna = $("oComuna").value, sel = $("oComuna").selectedOptions[0];
  if (st.lat == null && !comuna.startsWith("osm:")) { const c = COMUNAS.find(([n]) => n === comuna); if (c) fijarPunto(c[1], c[2], "centro de " + c[0], false); }
  const d = {
    producto: $("oProducto").value.trim(), variedad: $("oVariedad").value.trim(), calidad: $("oCalidad").value,
    precio: +$("oPrecio").value, kilos: +$("oKilos").value, canal: $("oCanal").value, dias: +$("oDias").value,
    comuna: sel ? sel.textContent : "", lat: st.lat, lon: st.lon,
    nombre: $("oNombre").value.trim(), contacto: $("oContacto").value.trim(), publicarContacto: $("oConsent").checked, web: $("oWeb").value,
  };
  const faltan = [];
  if (!d.producto) faltan.push("producto");
  if (!(d.precio >= 50 && d.precio <= 100000)) faltan.push("precio por kg");
  if (!(d.kilos >= 1)) faltan.push("kilos");
  if (d.lat == null) faltan.push("ubicación");
  if (d.contacto && !d.publicarContacto) faltan.push("aceptar publicar el contacto (o dejarlo vacío)");
  if (faltan.length) { msg.className = "of-msg err"; msg.textContent = "Falta: " + faltan.join(", ") + "."; return; }
  btn.disabled = true; msg.className = "of-msg"; msg.textContent = "Publicando…";
  try {
    const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(d) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
    if (j.id) guardar("misOfertas", leer("misOfertas", []).concat([{ id: j.id, token: j.token }]));
    msg.className = "of-msg ok"; msg.textContent = "✓ Tu precio quedó publicado. Ya aparece en el mapa.";
    ["oPrecio", "oKilos", "oVariedad"].forEach((id) => { $(id).value = ""; });
    await cargarOfertas();
  } catch (e) { msg.className = "of-msg err"; msg.textContent = "No se pudo publicar: " + e.message; }
  finally { btn.disabled = false; }
}

async function retirar(id) {
  const m = leer("misOfertas", []).find((x) => x.id === id); if (!m) return;
  try {
    const r = await fetch(`${API}?id=${encodeURIComponent(m.id)}&token=${encodeURIComponent(m.token)}`, { method: "DELETE" });
    if (!r.ok) throw new Error();
    guardar("misOfertas", leer("misOfertas", []).filter((x) => x.id !== id));
    await cargarOfertas();
  } catch (e) { $("ofMsg").className = "of-msg err"; $("ofMsg").textContent = "No se pudo retirar la oferta. Intenta de nuevo."; }
}

function init() {
  $("oComuna").innerHTML = COMUNAS.map(([n]) => `<option>${esc(n)}</option>`).join("");
  // buscador OpenStreetMap junto al botón de ubicación
  $("btnGeo").insertAdjacentHTML("afterend", `<span class="buscar"><input id="oBuscar" placeholder="Buscar localidad (OpenStreetMap)" maxlength="80"><button type="button" id="btnBuscar" class="borde">Buscar</button></span>`);
  iniciarMapa();
  $("oComuna").addEventListener("change", () => {
    const c = COMUNAS.find(([n]) => n === $("oComuna").value);
    if (c) { fijarPunto(c[1], c[2], "centro de " + c[0], false); if (st.mapa) st.mapa.setView([st.lat, st.lon], c[0] === "Isla de Pascua" ? 11 : 10); }
  });
  $("btnGeo").addEventListener("click", () => {
    if (!navigator.geolocation) { $("geoTxt").textContent = "Tu navegador no permite ubicación. Marca tu predio en el mapa."; return; }
    $("geoTxt").textContent = "Pidiendo tu ubicación…";
    navigator.geolocation.getCurrentPosition(
      (p) => { fijarPunto(p.coords.latitude, p.coords.longitude, "tu ubicación", true); if (st.mapa) st.mapa.setView([st.lat, st.lon], 11); },
      () => { $("geoTxt").textContent = "No se obtuvo tu ubicación. Busca tu localidad o marca tu predio en el mapa."; },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
  });
  $("btnBuscar").addEventListener("click", () => buscarLugar($("oBuscar").value));
  $("oBuscar").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); buscarLugar($("oBuscar").value); } });
  $("fOferta").addEventListener("submit", publicar);
  ["ofFiltroProd", "ofFiltroCanal"].forEach((id) => $(id).addEventListener("change", pintar));
  $("ofLista").addEventListener("click", (e) => { const b = e.target.closest("[data-retirar]"); if (b) retirar(b.dataset.retirar); });
  cargarReferencia().then(cargarOfertas);
  setInterval(cargarOfertas, 120000);
}
document.addEventListener("DOMContentLoaded", init);
}
