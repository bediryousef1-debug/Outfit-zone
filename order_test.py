import json
import subprocess
import urllib.request

REF = 'hgbmblbxmbbcyzeeaxgs'
TOKEN = open('/home/sandbox/.vault/supabase-access-token-c30c6f/password').read().strip()
SITE = 'https://outfitzone-eg.vercel.app'


def sql(query):
    body = json.dumps({'query': query}).encode()
    req = urllib.request.Request(
        'https://api.supabase.com/v1/projects/%s/database/query' % REF,
        data=body,
        headers={
            'Authorization': 'Bearer ' + TOKEN,
            'Content-Type': 'application/json',
        },
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode())


def post(path, payload):
    req = urllib.request.Request(
        SITE + path,
        data=json.dumps(payload).encode(),
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return resp.status, json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:500]


# 1. a variant with stock, its product, and a governorate that has an active rate
row = sql("""
select pv.id as variant_id, pv.product_id, pv.stock_quantity, pv.color, pv.size,
       (select governorate from public.shipping_rates where is_active = true limit 1) as gov
from public.product_variants pv
join public.products p on p.id = pv.product_id
where pv.stock_quantity > 2 and p.is_active = true
limit 1;
""")[0]
print('variant before:', row)

gov = row['gov']
payload = {
    'customer': {
        'customer_name': 'اختبار السرعه',
        'phone': '01000000000',
        'governorate': gov,
        'city': gov,
        'address': 'عنوان اختبار مؤقت 12345',
    },
    'items': [{
        'product_id': row['product_id'],
        'variant_id': row['variant_id'],
        'quantity': 1,
    }],
}

status, body = post('/api/orders', payload)
print('POST /api/orders ->', status, json.dumps(body, ensure_ascii=False)[:400])

order_number = None
if isinstance(body, dict):
    order_number = (body.get('order') or {}).get('order_number') or body.get('order_number')

if not order_number:
    print('NO ORDER CREATED - stopping')
    raise SystemExit(1)

after = sql("""
select order_number, status, total, phone, created_at
from public.orders where order_number = %s;
""" % ("'" + order_number.replace("'", "''") + "'"))
print('order row:', after)

stock = sql("""
select stock_quantity from public.product_variants where id = %s;
""" % ("'" + row['variant_id'] + "'"))
print('variant after:', stock)

# 2. clean up: delete the order (items cascade) and restore the stock
sql("""
delete from public.orders where order_number = %s;
""" % ("'" + order_number.replace("'", "''") + "'"))
sql("""
update public.product_variants
set stock_quantity = %d
where id = %s;
""" % (row['stock_quantity'], "'" + row['variant_id'] + "'"))

check = sql("""
select (select count(*) from public.orders where order_number = %s) as order_rows,
       (select stock_quantity from public.product_variants where id = %s) as stock;
""" % ("'" + order_number.replace("'", "''") + "'", "'" + row['variant_id'] + "'"))
print('after cleanup:', check)
