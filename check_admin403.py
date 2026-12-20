import json
import subprocess
import urllib.error
import urllib.request

SITE = 'https://outfitzone-eg.vercel.app'
PROJECT = 'https://hgbmblbxmbbcyzeeaxgs.supabase.co'


def key(name):
    return subprocess.run(['python3', 'getkey.py', name], capture_output=True, text=True).stdout.strip()


SERVICE = key('service_role')
ANON = key('anon')
email = 'qa-nonadmin@example.com'
password = 'Qa-Test-2026!x'

# 1. create (or reuse) a normal, non-admin user
try:
    req = urllib.request.Request(
        PROJECT + '/auth/v1/admin/users',
        data=json.dumps({'email': email, 'password': password, 'email_confirm': True}).encode(),
        headers={'apikey': SERVICE, 'Authorization': 'Bearer ' + SERVICE, 'Content-Type': 'application/json'},
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        user = json.loads(r.read().decode())
        user_id = user['id']
    print('created user', user_id)
except urllib.error.HTTPError as e:
    body = e.read().decode()
    print('create failed', e.code, body[:200])
    # look up instead
    req = urllib.request.Request(
        PROJECT + '/auth/v1/admin/users?page=1&per_page=200',
        headers={'apikey': SERVICE, 'Authorization': 'Bearer ' + SERVICE},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        users = json.loads(r.read().decode()).get('users', [])
    match = [u for u in users if u.get('email') == email]
    user_id = match[0]['id'] if match else None
    print('found existing', user_id)

# 2. sign in as that user to get a real session
req = urllib.request.Request(
    PROJECT + '/auth/v1/token?grant_type=password',
    data=json.dumps({'email': email, 'password': password}).encode(),
    headers={'apikey': ANON, 'Content-Type': 'application/json'},
    method='POST',
)
with urllib.request.urlopen(req, timeout=30) as r:
    session = json.loads(r.read().decode())
token = session['access_token']
print('signed in, token length', len(token))

# 3. a normal session on an admin route
for path in ['/api/admin/users', '/api/admin/orders', '/api/products?admin=true']:
    req = urllib.request.Request(SITE + path, headers={'Authorization': 'Bearer ' + token})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            print(path, '->', r.status, r.read()[:120])
    except urllib.error.HTTPError as e:
        print(path, '->', e.code, e.read().decode()[:160])

# 4. no session at all
req = urllib.request.Request(SITE + '/api/admin/users')
try:
    with urllib.request.urlopen(req, timeout=30) as r:
        print('/api/admin/users anon ->', r.status)
except urllib.error.HTTPError as e:
    print('/api/admin/users anon ->', e.code)

# 5. clean up the temp user
req = urllib.request.Request(
    PROJECT + '/auth/v1/admin/users/' + user_id,
    headers={'apikey': SERVICE, 'Authorization': 'Bearer ' + SERVICE},
    method='DELETE',
)
with urllib.request.urlopen(req, timeout=30) as r:
    print('deleted temp user ->', r.status)
