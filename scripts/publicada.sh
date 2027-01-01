#!/bin/bash
# Comprueba la web publicada: las 12 respuestas y una descarga entera.
set -u
U=${1:-https://y2jb-pkg.cacharrear.workers.dev}
for i in $(seq 30); do C=$(curl -sS -o /dev/null -w '%{http_code}' "$U/" 2>/tmp/e); [ "$C" = 200 ] && break; [ $((i%5)) = 1 ] && echo "intento $i: $C $(cat /tmp/e)"; sleep 10; done
[ "$C" = 200 ] || { echo "MAL  la web no responde"; exit 1; }
# La página de GitHub: abre, apunta a este puente y el puente la deja descargar.
G=https://cacharrearconjuan.github.io/y2jb-pkg/
if curl -sSf "$G" | grep -qF "\"$U\"" && curl -sSI -H "Origin: https://cacharrearconjuan.github.io" "$U/d/EUR/01.009.371" | grep -qi '^access-control-allow-origin: \*'
then echo "OK   página de GitHub"; else echo "MAL  página de GitHub"; exit 1; fi
M=""; for t in 1 2 3 4 5; do M=$(curl -sf "$U/soporte" | python3 -c "import sys,json;d=json.load(sys.stdin);print((d.get('max') or '')+' '+str(len(d.get('dats') or [])))" 2>/dev/null) && [ -n "$M" ] && break; sleep 5; done
if [ -n "$M" ]; then echo "OK   soporte ($M)"; else echo "AVISO soporte no responde aun (depende de GitHub; no bloquea)"; fi
python3 - "$U" <<'PY'
import hashlib,json,sys,urllib.request as u
U=sys.argv[1]; mal=0
P=json.load(open("src/piezas.json"))
A={"User-Agent":"Mozilla/5.0"}
for k,p in P.items():
    r=u.urlopen(u.Request(f"{U}/d/{k}",method="HEAD",headers=A))
    ok=r.status==200 and int(r.headers["Content-Length"])==p["total"] and p["nombre"] in r.headers["Content-Disposition"]
    mal|=not ok; print("OK  " if ok else "MAL ",p["nombre"])
k="EUR/01.009.371"; b=u.urlopen(u.Request(f"{U}/d/{k}",headers=A)).read(); n=P[k]["piezas"][0]["tam"]
ok=len(b)==P[k]["total"] and "/sc/"+hashlib.sha256(b[n:]).hexdigest()+".bin"==P[k]["piezas"][1]["copia"]
mal|=not ok; print("OK  " if ok else "MAL ","descarga entera",len(b))
sys.exit(mal)
PY
