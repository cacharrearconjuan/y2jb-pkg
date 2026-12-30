// Puente: lee las piezas de los servidores de Sony y las entrega seguidas,
// como un solo archivo. No guarda nada.
import { createHash } from "node:crypto";

const leer = (f) => Deno.readTextFileSync(new URL(f, import.meta.url));
const PAQUETES = JSON.parse(leer("./piezas.json"));
const PAGINA = leer("./docs/index.html");
// Sony firma uno de sus servidores con su propia raíz: se comprueba contra ella.
const sony = Deno.createHttpClient({ caCerts: [leer("./scripts/sony-root.pem")] });

const CORS = { "Access-Control-Allow-Origin": "*" };
const texto = (t, status, extra) =>
  new Response(t, { status, headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8", ...extra } });

function rango(cabecera, total) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((cabecera ?? "").trim());
  if (!m || (!m[1] && !m[2])) return null; // sin rango, o raro: se manda entero
  const a = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
  const b = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  return a > b || a >= total ? "mal" : [a, b];
}

async function abrir({ pieza, a, b }, signal) {
  const parcial = a > 0 || b < pieza.tam - 1;
  const r = await fetch(pieza.url, {
    client: sony,
    signal,
    redirect: "error",
    headers: parcial ? { Range: `bytes=${a}-${b}` } : {},
  });
  if (r.status !== (parcial ? 206 : 200)) {
    await r.body?.cancel();
    throw new Error(`Sony ha contestado ${r.status}`);
  }
  return r.body;
}

// Suelta los trozos en orden. Si algo no cuadra, corta la descarga: nunca da
// por bueno un archivo incompleto o cambiado.
async function* seguidos(trozos, primero, signal) {
  for (const [i, t] of trozos.entries()) {
    const entero = t.a === 0 && t.b === t.pieza.tam - 1;
    const h = entero ? createHash("sha256") : null;
    let faltan = t.b - t.a + 1, retenido = null;
    for await (const c of i ? await abrir(t, signal) : primero) {
      faltan -= c.byteLength;
      if (faltan < 0) throw new Error("sobran datos");
      h?.update(c);
      if (retenido) yield retenido;
      retenido = c; // el último trozo no sale hasta comprobar la huella
    }
    if (faltan || (h && h.digest("hex") !== t.pieza.sha256)) throw new Error("una pieza ha llegado mal");
    if (retenido) yield retenido;
  }
}

async function descargar(req, paq) {
  const etag = `"${paq.nombre}-${paq.total}"`;
  const si = req.headers.get("If-Range");
  const rg = si && si !== etag ? null : rango(req.headers.get("Range"), paq.total);
  if (rg === "mal") return texto("Rango no válido", 416, { "Content-Range": `bytes */${paq.total}` });
  const [a, b] = rg ?? [0, paq.total - 1];
  const status = rg ? 206 : 200;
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
  if (req.method === "HEAD") return new Response(null, { status, headers });

  const trozos = [];
  let ini = 0;
  for (const pieza of paq.piezas) {
    const x = Math.max(a, ini), y = Math.min(b, ini + pieza.tam - 1);
    if (x <= y) trozos.push({ pieza, a: x - ini, b: y - ini });
    ini += pieza.tam;
  }
  const corte = new AbortController();
  let primero;
  try {
    primero = await abrir(trozos[0], corte.signal);
  } catch (e) {
    console.error(e);
    return texto("Ahora mismo no se puede leer de Sony. Prueba dentro de un rato.", 502);
  }
  const it = seguidos(trozos, primero, corte.signal);
  return new Response(
    new ReadableStream({
      async pull(c) {
        try {
          const { done, value } = await it.next();
          done ? c.close() : c.enqueue(value);
        } catch (e) {
          console.error(paq.nombre, e.message);
          c.error(e);
        }
      },
      cancel: () => corte.abort(),
    }),
    { status, headers },
  );
}

Deno.serve((req) => {
  if (req.method !== "GET" && req.method !== "HEAD") return texto("Método no permitido", 405, { Allow: "GET, HEAD" });
  const { pathname } = new URL(req.url);
  if (pathname === "/") return new Response(PAGINA, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  const id = pathname.startsWith("/d/") ? pathname.slice(3) : "";
  return Object.hasOwn(PAQUETES, id) ? descargar(req, PAQUETES[id]) : texto("No existe", 404);
});
