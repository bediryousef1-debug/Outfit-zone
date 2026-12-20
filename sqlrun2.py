import json
import subprocess
import sys

REF = 'hgbmblbxmbbcyzeeaxgs'
TOKEN = open('/home/sandbox/.vault/supabase-access-token-c30c6f/password').read().strip()

sql = open(sys.argv[1], encoding='utf-8').read()
outfile = sys.argv[2] if len(sys.argv) > 2 else '/tmp/sqlout.json'
body = json.dumps({'query': sql})

out = subprocess.run(
    [
        'curl', '-s', '-X', 'POST',
        '-H', 'Authorization: Bearer ' + TOKEN,
        '-H', 'Content-Type: application/json',
        'https://api.supabase.com/v1/projects/%s/database/query' % REF,
        '-d', body,
    ],
    capture_output=True, text=True,
)

with open(outfile, 'w', encoding='utf-8') as fh:
    fh.write(out.stdout)

try:
    data = json.loads(out.stdout)
    print('ok rows=%s -> %s' % (len(data) if isinstance(data, list) else 'obj', outfile))
except Exception:
    print('RAW:', out.stdout[:600])
