#!/bin/bash
# Descarga por el puente cada paquete y compara la huella con la de unir las piezas a mano.
set -eu
openssl s_client -connect sgst.prod.dl.playstation.net:443 -servername sgst.prod.dl.playstation.net -cipher DEFAULT@SECLEVEL=0 </dev/null 2>/dev/null | openssl x509 -noout -text | grep -E 'Signature Algorithm|Public-Key|Issuer:' | sort -u
PORT=8000 deno run -A main.js & P=$!; trap 'kill $P' EXIT; sleep 4
U=http://127.0.0.1:8000
python3 - <<'PY' > /tmp/lista
import json
for k,p in json.load(open("piezas.json")).items(): print(k,p["nombre"],p["total"],*[x["url"] for x in p["piezas"]])
PY
mal=0
while read -r id nombre total base sc; do
  curl -sSf -o /tmp/a.pkg -D /tmp/h "$U/d/$id"
  { curl -sSf "$base"; curl -sSf --cacert scripts/sony-root.pem --ciphers DEFAULT@SECLEVEL=0 "$sc"; } > /tmp/b.pkg
  if cmp /tmp/a.pkg /tmp/b.pkg && [ "$(stat -c%s /tmp/a.pkg)" = "$total" ] && grep -q "$nombre" /tmp/h; then echo "OK   $nombre $total"; else echo "MAL  $nombre"; mal=1; fi
done < /tmp/lista
curl -sSf -r 81985000-81986999 "$U/d/EUR/01.009.371" | cmp - <(curl -sSf "$U/d/EUR/01.009.371" | tail -c +81985001 | head -c 2000) && echo "OK   reanudar"
exit $mal
