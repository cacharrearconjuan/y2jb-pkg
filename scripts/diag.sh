H=sgst.prod.dl.playstation.net; U=$(python3 -c "import json;print(json.load(open('enlaces.json'))[-1]['sc']['EUR'])")
echo "== cert"; openssl s_client -connect $H:443 -servername $H -showcerts -cipher DEFAULT@SECLEVEL=0 </dev/null 2>&1 | grep -E 'Protocol|Cipher|Verif|s:|i:|a:|v:|Peer Temp|Server Temp'
openssl s_client -connect $H:443 -servername $H </dev/null 2>/dev/null | openssl x509 -noout -subject -dates -ext subjectAltName,basicConstraints,keyUsage,extendedKeyUsage -text | grep -E 'Version|subject|not|DNS|CA:|Usage|Sign|Server' | sort -u
for t in "-tls1_3" "-tls1_2" "-tls1_2 -cipher ECDHE" ; do echo "== $t"; openssl s_client -connect $H:443 -servername $H $t </dev/null 2>&1 | grep -E 'New,|alert|Cipher *:' | head -3; done
echo "== deno"; cat > /tmp/a.mjs <<J
const c=Deno.createHttpClient({caCerts:[Deno.readTextFileSync('scripts/sony-root.pem')]});
try{const r=await fetch('$U',{client:c,headers:{Range:'bytes=0-15'}});console.log(r.status)}catch(e){console.log(String(e),'|',String(e.cause),'|',String(e.cause?.cause))}
J
deno run -A /tmp/a.mjs
echo "== node (node y deno)"; cat > /tmp/b.mjs <<J
import https from 'node:https';import fs from 'node:fs';
https.get('$U',{ca:fs.readFileSync('scripts/sony-root.pem'),headers:{Range:'bytes=0-15'}},r=>{console.log(r.statusCode);r.resume()}).on('error',e=>console.log(e.code,e.message));
J
node /tmp/b.mjs; deno run -A /tmp/b.mjs
echo "== curl"; curl -sS --cacert scripts/sony-root.pem -r 0-15 "$U" | xxd | head -1
