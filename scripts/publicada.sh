#!/bin/bash
# Comprueba la web publicada: las 12 respuestas y una descarga entera.
set -u
U=${1:-https://y2jb-pkg.cacharrear.workers.dev}
for i in $(seq 30); do C=$(curl -sS -o /dev/null -w '%{http_code}' "$U/" 2>/tmp/e); [ "$C" = 200 ] && break; [ $((i%5)) = 1 ] && echo "intento $i: $C $(cat /tmp/e)"; sleep 10; done
[ "$C" = 200 ] || { echo "MAL  la web no responde"; exit 1; }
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
