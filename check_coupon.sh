#!/bin/bash
S=https://outfitzone-eg.vercel.app
echo "== coupon validate, 17 attempts (limit is 15 per 10 min)"
for i in $(seq 1 17); do
  code=$(curl -s -o /tmp/c.json -w '%{http_code}' -X POST "$S/api/coupons/validate" \
    -H 'Content-Type: application/json' -d '{"code":"NOPE-TEST","subtotal":500}')
  printf '%s:%s ' "$i" "$code"
done
echo
echo "last body:"; cat /tmp/c.json; echo
