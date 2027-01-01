// Puente: lee las piezas de los servidores de Sony y las entrega seguidas,
// como un solo archivo. La base se lee de Sony en cada descarga; la SC, que está
// en un servidor de Sony con certificado propio, se baja al construir.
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

async function abrir(env, p, a, b) {
  const parcial = a > 0 || b < p.tam - 1;
  if (p.copia) {                                      // comprobada al construir (scripts/piezas.py)
    const r = await env.ASSETS.fetch(new Request("https://interno" + p.copia));
    if (r.status !== 200) throw new Error(`falta una pieza (${r.status})`);
    return parcial ? new Response((await r.arrayBuffer()).slice(a, b + 1)).body : r.body;
  }
  const r = await fetch(p.url, parcial ? { headers: { Range: `bytes=${a}-${b}` } } : {});
  if (r.status !== (parcial ? 206 : 200)) {
    await r.body?.cancel();
    throw new Error(`Sony ha contestado ${r.status}`);
  }
  return r.body;
}

async function descargar(req, env, ctx, paq) {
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
  // Se piden ya la primera y las guardadas: si algo falla, se sabe antes de empezar.
  let listas;
  try { listas = await Promise.all(trozos.map((t, i) => (i === 0 || t[0].copia ? abrir(env, ...t) : null))); }
  catch (e) { return texto(`No se ha podido leer de Sony: ${e.message}. Prueba dentro de un rato.`, 502); }

  const { readable, writable } = new FixedLengthStream(b - a + 1);
  ctx.waitUntil((async () => {
    try {
      for (let i = 0; i < trozos.length; i++) {
        const cuerpo = listas[i] ?? (await abrir(env, ...trozos[i]));
        await cuerpo.pipeTo(writable, { preventClose: true });
      }
      await writable.close();
    } catch (e) {                                     // descarga cortada, nunca un archivo a medias dado por bueno
      await writable.abort(e).catch(() => {});
    }
  })());
  return new Response(readable, { status, headers });
}

// Lee del README del autoloader hasta qué firmware soporta (línea "Supports PS5
// firmwares 4.03-13.60"). Así, cuando añadan 14.xx, la web lo detecta sola.
async function soporte() {
  // Devuelve, del ÚLTIMO release del autoloader, hasta qué firmware llega
  // (README) y TODOS los download0.dat que publique, con su nombre y enlace.
  // La web decide, por firmware, cuál toca (puede haber uno para 4.03-13.60
  // y otro distinto para 14.00+, ambos en el mismo "latest").
  let max = null;
  let dats = [];
  let page = "https://github.com/itsPLK/ps5-y2jb-autoloader/releases/latest";
  try {
    const r = await fetch("https://api.github.com/repos/itsPLK/ps5-y2jb-autoloader/releases/latest",
      { headers: { "User-Agent": "y2jb-pkg", "Accept": "application/vnd.github+json" },
        cf: { cacheTtl: 21600, cacheEverything: true } });
    if (r.ok) {
      const j = await r.json();
      page = j.html_url || page;
      dats = (j.assets || [])
        .filter((a) => /\.dat$/i.test(a.name || ""))
        .map((a) => ({ name: a.name, url: a.browser_download_url }));
    }
  } catch (e) { /* la web usa su valor de respaldo */ }
  try {
    const r = await fetch("https://raw.githubusercontent.com/itsPLK/ps5-y2jb-autoloader/main/README.md",
      { cf: { cacheTtl: 21600, cacheEverything: true } });
    if (r.ok) {
      const m = (await r.text()).match(/Supports PS5 firmwares?\s*[\d.]+\s*[-\u2013]\s*([\d.]+)/i);
      if (m) max = m[1];
    }
  } catch (e) { /* idem */ }
  let p2jb = { page: "https://github.com/ps4macedo/y2jb-p2jb/releases/latest", last: null };
  try {
    const r = await fetch("https://api.github.com/repos/ps4macedo/y2jb-p2jb/releases/latest",
      { headers: { "User-Agent": "y2jb-pkg", "Accept": "application/vnd.github+json" },
        cf: { cacheTtl: 21600, cacheEverything: true } });
    if (r.ok) {
      const j = await r.json();
      p2jb.page = j.html_url || p2jb.page;
      // El pack va en .zip (hay varias versiones y algun .exe suelto que no es el pack);
      // cogemos el .zip subido mas recientemente. Si no hay .zip, no nombramos nada.
      const zips = (j.assets || []).filter((a) => /\.zip$/i.test(a.name || ""))
        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      if (zips.length) p2jb.last = zips[0].name;
    }
  } catch (e) { /* respaldo */ }
  if (!dats.length) {
    dats = [{ name: "download0.dat",
      url: "https://github.com/itsPLK/ps5-y2jb-autoloader/releases/latest/download/download0.dat" }];
  }
  return new Response(JSON.stringify({ max, dats, page, p2jb }),
    { headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "max-age=3600" } });
}

export default {
  async fetch(req, env, ctx) {
    if (req.method !== "GET" && req.method !== "HEAD") return texto("Método no permitido", 405, { Allow: "GET, HEAD" });
    const { pathname } = new URL(req.url);
    if (pathname === "/") return env.ASSETS.fetch(req);
    if (pathname === "/soporte") return soporte();
    const paq = pathname.startsWith("/d/") && Object.hasOwn(PAQUETES, pathname.slice(3)) && PAQUETES[pathname.slice(3)];
    return paq ? descargar(req, env, ctx, paq) : texto("No existe esa versión", 404);
  },
};
