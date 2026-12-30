#!/usr/bin/env python3
"""Lee enlaces.json, pide a Sony la lista de piezas de cada paquete, comprueba
tamaños y huellas y escribe src/piezas.json, que es lo que usa el puente.
No guarda ningún .pkg: los baja, calcula la huella y los descarta."""
import hashlib, json, re, ssl, sys, urllib.request
from pathlib import Path
from urllib.parse import urlparse

RAIZ = Path(__file__).resolve().parent.parent
HOSTS = {"gst.prod.dl.playstation.net", "sgst.prod.dl.playstation.net"}
TITULOS = {"USA": "PPSA01650", "EUR": "PPSA01651", "JPN": "PPSA01652"}


def contexto_sony():
    # Sony firma este servidor con su propia raíz, antigua (SHA-1): se acepta
    # el algoritmo, pero el certificado se sigue comprobando contra esa raíz.
    c = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    c.load_verify_locations(RAIZ / "scripts" / "sony-root.pem")
    c.set_ciphers("DEFAULT@SECLEVEL=0")
    return c


def abrir(url):
    """Devuelve (respuesta, certificado_publico)."""
    u = urlparse(url)
    if u.hostname not in HOSTS:
        raise ValueError(f"servidor no permitido: {u.hostname}")
    try:
        return urllib.request.urlopen(url, timeout=60), True
    except urllib.error.URLError as e:
        if not isinstance(e.reason, ssl.SSLError):
            raise
        return urllib.request.urlopen(url, timeout=60, context=contexto_sony()), False


def huella(resp):
    h, n = hashlib.sha256(), 0
    while b := resp.read(1 << 20):
        h.update(b)
        n += len(b)
    return h.hexdigest(), n


def pieza(p, desde, cache):
    url, tam = p["url"], int(p["fileSize"])
    if int(p.get("fileOffset", desde)) != desde:
        raise ValueError(f"las piezas no van seguidas: {url}")
    if url not in cache:
        r, publico = abrir(url)
        with r:
            sha, n = huella(r)
        if n != tam:
            raise ValueError(f"tamaño distinto ({n} y no {tam}): {url}")
        oficial = str(p.get("hashValue", "")).lower()
        if re.fullmatch(r"[0-9a-f]{64}", oficial) and oficial != sha:
            raise ValueError(f"huella distinta a la de Sony: {url}")
        dato = {"url": url, "tam": tam}
        if not publico:
            if tam > 20_000_000:
                raise ValueError(f"pieza demasiado grande para comprobarla en el puente: {url}")
            # El puente no puede validar la raíz de Sony. Se usa http y él
            # comprueba la huella, calculada aquí por la vía segura.
            plano = "http://" + url.removeprefix("https://")
            with urllib.request.urlopen(plano, timeout=60) as r:
                if huella(r) != (sha, n):
                    raise ValueError(f"por http no llega lo mismo: {plano}")
            dato = {"url": plano, "tam": tam, "sha256": sha}
        cache[url] = dato
    return cache[url]


def main():
    salida, cache = {}, {}
    for v in json.loads((RAIZ / "enlaces.json").read_text()):
        for region, sc in v["sc"].items():
            titulo = TITULOS[region]
            if not sc.endswith("_sc.pkg") or f"/{titulo}_" not in sc:
                raise ValueError(f"el enlace no es el SC de {titulo}: {sc}")
            r, _ = abrir(sc.removesuffix("_sc.pkg") + ".json")
            with r:
                lista = json.load(r)["pieces"]
            piezas, total = [], 0
            for p in lista:
                piezas.append(pieza(p, total, cache))
                total += piezas[-1]["tam"]
            if len(piezas) < 2:
                raise ValueError(f"solo hay {len(piezas)} pieza: {sc}")
            nombre = f"YouTube.{titulo}.{region}.{v['version']}_{v['desde']}_a_{v['hasta']}.pkg"
            salida[f"{region}/{v['version']}"] = {"nombre": nombre, "total": total, "piezas": piezas}
            print(f"{nombre}: {len(piezas)} piezas, {total} bytes")
            for p in piezas:
                print("   ", p["tam"], p["url"])
    (RAIZ / "src" / "piezas.json").write_text(json.dumps(salida, indent=2) + "\n")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        sys.exit(f"ERROR: {type(e).__name__}: {e}")
