// Puente: lee las piezas de los servidores de Sony y las entrega seguidas,
// como un solo archivo. No guarda nada.
import PAQUETES from "./piezas.json";

const CORS = { "Access-Control-Allow-Origin": "*" };
const texto = (t, status, extra) =>
  new Response(t, { status, headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8", ...extra } });

export function rango(cabecera, total) {
  if (!cabecera) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(cabecera.trim());
  if (!m || (!m[1] && !m[2])) return null;           // formato raro: se manda entero
  let a, b;
  if (!m[1]) { a = Math.max(0, total - Number(m[2])); b = total - 1; if (m[2] === "0") return "mal"; }
  else { a = Number(m[1]); b = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1; }
  return a > b || a >= total ? "mal" : [a, b];
}

async function abrir(p, a, b) {
  if (p.sha256) {                                     // pequeña y por http: se comprueba entera
    const r = await fetch(p.url);
    if (r.status !== 200) throw new Error(`Sony ha contestado ${r.status}`);
    const datos = await r.arrayBuffer();
    const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", datos))]
      .map((x) => x.toString(16).padStart(2, "0")).join("");
    if (h !== p.sha256) throw new Error("una pieza ha llegado cambiada");
    return new Response(datos.slice(a, b + 1)).body;
  }
  const parcial = a > 0 || b < p.tam - 1;
  const r = await fetch(p.url, parcial ? { headers: { Range: `bytes=${a}-${b}` } } : {});
  if (r.status !== (parcial ? 206 : 200)) {
    await r.body?.cancel();
    throw new Error(`Sony ha contestado ${r.status}`);
  }
  return r.body;
}

async function descargar(req, ctx, paq) {
  const etag = `"${paq.nombre}-${paq.total}"`;
  const ifRange = req.headers.get("If-Range");
  const rg = ifRange && ifRange !== etag ? null : rango(req.headers.get("Range"), paq.total);
  if (rg === "mal") return texto("Rango no válido", 416, { "Content-Range": `bytes */${paq.total}` });
  const [a, b] = rg ?? [0, paq.total - 1];
  const headers = {
    ...CORS,
    "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename="${paq.nombre}"`,
    "Content-Length": String(b - a + 1),
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store, no-transform",
    ETag: etag,
    ...(rg && { "Content-Range": `bytes ${a}-${b}/${paq.total}` }),
  };
  const status = rg ? 206 : 200;
  if (req.method === "HEAD") return new Response(null, { status, headers });

  const trozos = [];
  let ini = 0;
  for (const p of paq.piezas) {
    const x = Math.max(a, ini), y = Math.min(b, ini + p.tam - 1);
    if (x <= y) trozos.push([p, x - ini, y - ini]);
    ini += p.tam;
  }
  // La primera y las que hay que comprobar se piden ya: si algo falla, se sabe antes de empezar.
  let listas;
  try { listas = await Promise.all(trozos.map((t, i) => (i === 0 || t[0].sha256 ? abrir(...t) : null))); }
  catch (e) { return texto(`No se ha podido leer de Sony: ${e.message}. Prueba dentro de un rato.`, 502); }

  const { readable, writable } = new FixedLengthStream(b - a + 1);
  ctx.waitUntil((async () => {
    try {
      for (let i = 0; i < trozos.length; i++) {
        const cuerpo = listas[i] ?? (await abrir(...trozos[i]));
        await cuerpo.pipeTo(writable, { preventClose: true });
      }
      await writable.close();
    } catch (e) {                                     // descarga cortada, nunca un archivo a medias dado por bueno
      await writable.abort(e).catch(() => {});
    }
  })());
  return new Response(readable, { status, headers });
}

export default {
  async fetch(req, env, ctx) {
    if (req.method !== "GET" && req.method !== "HEAD") return texto("Método no permitido", 405, { Allow: "GET, HEAD" });
    const { pathname } = new URL(req.url);
    if (pathname === "/estado")
      return Response.json(Object.fromEntries(Object.entries(PAQUETES).map(([k, p]) => [k, { nombre: p.nombre, total: p.total }])),
        { headers: { ...CORS, "Cache-Control": "no-store" } });
    const paq = pathname.startsWith("/d/") && Object.hasOwn(PAQUETES, pathname.slice(3)) && PAQUETES[pathname.slice(3)];
    return paq ? descargar(req, ctx, paq) : texto("No existe esa versión", 404);
  },
};
