#!/bin/bash
S=https://outfitzone-eg.vercel.app
echo "waiting for deploy..."
for i in $(seq 1 30); do
  h=$(curl -s -D - -o /dev/null "$S/api/health")
  if echo "$h" | grep -qi 'x-content-type-options'; then break; fi
  sleep 5
done

echo "== headers on /"
curl -s -D - -o /dev/null "$S/" | grep -iE 'x-content-type-options|x-frame-options|referrer-policy|permissions-policy|HTTP/'
echo "== headers on /api/products"
curl -s -D - -o /dev/null "$S/api/products" | grep -iE 'x-content-type-options|x-frame-options|referrer-policy|permissions-policy'
echo "== headers on /favicon.svg"
curl -s -D - -o /dev/null "$S/favicon.svg" | grep -iE 'x-content-type-options|x-frame-options|referrer-policy|permissions-policy'
echo "== headers on a 404"
curl -s -D - -o /dev/null "$S/zzz-not-real-999" | grep -iE 'x-content-type-options|x-frame-options|referrer-policy|permissions-policy|HTTP/'
echo "== health"
curl -s "$S/api/health"; echo
