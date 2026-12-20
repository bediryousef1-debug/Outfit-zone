#!/bin/bash
S=https://outfitzone-eg.vercel.app
echo "== /api/products (default page)"
curl -s -o /tmp/live_p1.json -w 'bytes=%{size_download} time=%{time_total}\n' "$S/api/products"
python3 -c "import json;d=json.load(open('/tmp/live_p1.json'));print('rows',len(d))"
echo "== gzip"
curl -s -H 'Accept-Encoding: gzip' -o /tmp/live_p1.gz -w 'gz_bytes=%{size_download}\n' "$S/api/products"
echo "== homepage html"
curl -s -o /tmp/live_home.html -w 'bytes=%{size_download}\n' "$S/"
grep -o 'href="/products/[^"]*"' /tmp/live_home.html | sort -u | wc -l
echo "== products html"
curl -s -o /tmp/live_products.html -w 'bytes=%{size_download}\n' "$S/products"
echo "cards:"; grep -o 'oz-seo-product' /tmp/live_products.html | wc -l
echo "links:"; grep -o 'href="/products/[^"]*"' /tmp/live_products.html | sort -u | wc -l
echo "== sitemap"
curl -s -o /tmp/live_sitemap.xml -w 'bytes=%{size_download}\n' "$S/sitemap.xml"
grep -c '<url>' /tmp/live_sitemap.xml
echo "== category filter"
curl -s -D /tmp/lc.txt -o /tmp/lc.json "$S/api/products?category=jackets&limit=5"
grep -i x-total-count /tmp/lc.txt
python3 -c "import json;d=json.load(open('/tmp/lc.json'));print([x['name'][:22] for x in d])"
echo "== product page"
SLUG=$(python3 -c "import json;print(json.load(open('/tmp/live_p1.json'))[0]['slug'])")
curl -s -o /dev/null -w "slug=$SLUG status=%{http_code} bytes=%{size_download}\n" "$S/products/$SLUG"
echo "== every sitemap product URL reachable"
python3 - <<'PY'
import re, subprocess, concurrent.futures
xml = open('/tmp/live_sitemap.xml', encoding='utf-8').read()
urls = re.findall(r'<loc>([^<]+)</loc>', xml)
products = [u for u in urls if '/products/' in u]
def check(u):
    out = subprocess.run(['curl','-s','-o','/dev/null','-w','%{http_code}','--max-time','30',u], capture_output=True, text=True)
    return u, out.stdout.strip()
bad = []
with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
    for u, code in ex.map(check, products):
        if code != '200':
            bad.append((u, code))
print('products in sitemap:', len(products), 'non-200:', len(bad))
for b in bad[:10]:
    print(' ', b)
PY
