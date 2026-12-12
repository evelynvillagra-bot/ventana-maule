// Ventana Maule · Mercado directo
// Guarda y entrega las ofertas que publican los productores (Netlify Blobs).
// GET    /api/ofertas            → ofertas vigentes (sin token ni datos privados)
// POST   /api/ofertas            → publica una oferta; responde {id, token}
// DELETE /api/ofertas?id=&token= → retira una oferta propia
import { getStore } from "@netlify/blobs";

const CANALES = ["consumidor", "intermediario", "ambos"];
const DIAS = [7, 14, 30];
const MAX_OFERTAS = 400;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
const texto = (v, max) => (typeof v === "string" ? v.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");
const redondear = (x) => Math.round(x * 50) / 50; // ~2 km: nunca se guarda la ubicación exacta

export default async (req) => {
  const store = getStore({ name: "ofertas", consistency: "strong" });

  if (req.method === "GET") {
    const { blobs } = await store.list();
    const ahora = Date.now();
    const ofertas = [];
    for (const b of blobs.slice(-MAX_OFERTAS)) {
      const o = await store.get(b.key, { type: "json" });
      if (!o) continue;
      if (o.vence < ahora) { await store.delete(b.key); continue; }
      const { token, ...publica } = o;
      ofertas.push(publica);
    }
    ofertas.sort((a, b) => b.creado - a.creado);
    return json({ ofertas, consultado: new Date().toISOString() });
  }

  if (req.method === "POST") {
    let d;
    try { d = await req.json(); } catch { return json({ error: "Formato inválido" }, 400); }
    if (d.web) return json({ ok: true }); // trampa para robots: campo oculto
    const producto = texto(d.producto, 40);
    const precio = Number(d.precio), kilos = Number(d.kilos), lat = Number(d.lat), lon = Number(d.lon), dias = Number(d.dias);
    const canal = String(d.canal || "");
    const errores = [];
    if (!producto) errores.push("producto");
    if (!(precio >= 50 && precio <= 100000)) errores.push("precio entre $50 y $100.000 por kg");
    if (!(kilos >= 1 && kilos <= 1000000)) errores.push("kilos disponibles");
    if (!(lat >= -56 && lat <= -17 && lon >= -110 && lon <= -66)) errores.push("ubicación dentro de Chile");
    if (!CANALES.includes(canal)) errores.push("canal de venta");
    if (!DIAS.includes(dias)) errores.push("vigencia");
    if (errores.length) return json({ error: "Revise: " + errores.join(", ") }, 400);

    const { blobs } = await store.list();
    if (blobs.length >= MAX_OFERTAS) return json({ error: "El registro está lleno; intente más tarde." }, 503);

    const ahora = Date.now();
    const o = {
      id: crypto.randomUUID(),
      token: crypto.randomUUID(),
      producto,
      variedad: texto(d.variedad, 40),
      calidad: texto(d.calidad, 20),
      precio: Math.round(precio),
      kilos: Math.round(kilos),
      comuna: texto(d.comuna, 40),
      lat: redondear(lat),
      lon: redondear(lon),
      canal,
      nombre: texto(d.nombre, 60),
      contacto: d.publicarContacto === true ? texto(d.contacto, 60) : "",
      creado: ahora,
      vence: ahora + dias * 864e5,
    };
    await store.setJSON(o.id, o);
    return json({ ok: true, id: o.id, token: o.token }, 201);
  }

  if (req.method === "DELETE") {
    const u = new URL(req.url);
    const id = u.searchParams.get("id") || "", token = u.searchParams.get("token") || "";
    const o = id ? await store.get(id, { type: "json" }) : null;
    if (!o || o.token !== token) return json({ error: "No autorizado" }, 403);
    await store.delete(id);
    return json({ ok: true });
  }

  return json({ error: "Método no permitido" }, 405);
};

export const config = { path: "/api/ofertas" };
