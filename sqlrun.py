import json
import subprocess
import sys

REF = 'hgbmblbxmbbcyzeeaxgs'
TOKEN = open('/home/sandbox/.vault/supabase-access-token-c30c6f/password').read().strip()

sql = open(sys.argv[1], encoding='utf-8').read()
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
print(out.stdout[:4000])
if out.stderr:
    print('STDERR', out.stderr[:500])
