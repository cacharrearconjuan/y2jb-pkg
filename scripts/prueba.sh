#!/bin/bash
# Descarga por el puente cada paquete y compara la huella con la de unir las piezas a mano.
set -eu
npx --yes wrangler@4 dev --port 8000 > /tmp/w.log 2>&1 & P=$!; trap 'kill $P' EXIT
U=http://127.0.0.1:8000
for _ in $(seq 150); do curl -sf -o /dev/null $U/ && break; sleep 1; done
python3 - <<'PY' > /tmp/lista
import json
for k,p in json.load(open("src/piezas.json")).items(): print(k,p["nombre"],p["total"],p["piezas"][0]["url"], "salida"+p["piezas"][1]["copia"])
PY
mal=0
while read -r id nombre total base sc; do
  curl -sSf -o /tmp/a.pkg -D /tmp/h "$U/d/$id"
  { curl -sSf "$base"; cat "$sc"; } > /tmp/b.pkg
  if cmp /tmp/a.pkg /tmp/b.pkg && [ "$(stat -c%s /tmp/a.pkg)" = "$total" ] && grep -q "$nombre" /tmp/h; then echo "OK   $nombre $total"; else echo "MAL  $nombre"; mal=1; fi
done < /tmp/lista
curl -sSf -o /tmp/eur.pkg "$U/d/EUR/01.009.371"
curl -sSf -r 81985000-81986999 "$U/d/EUR/01.009.371" | cmp - <(tail -c +81985001 /tmp/eur.pkg | head -c 2000) && echo "OK   reanudar"
[ "$(curl -s -o /dev/null -w "%{http_code}" "$U/sc/$(ls salida/sc | head -1)")" = 404 ] && echo "OK   piezas no accesibles sueltas" || mal=1
exit $mal
