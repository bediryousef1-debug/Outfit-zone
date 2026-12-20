import json
import subprocess
import sys

REF = 'hgbmblbxmbbcyzeeaxgs'
TOKEN = open('/home/sandbox/.vault/supabase-access-token-c30c6f/password').read().strip()

which = sys.argv[1] if len(sys.argv) > 1 else 'anon'

out = subprocess.run(
    [
        'curl', '-s',
        '-H', 'Authorization: Bearer ' + TOKEN,
        'https://api.supabase.com/v1/projects/%s/api-keys?reveal=true' % REF,
    ],
    capture_output=True, text=True,
)
keys = json.loads(out.stdout)
for k in keys:
    if k.get('name') == which:
        print(k.get('api_key'))
        break
