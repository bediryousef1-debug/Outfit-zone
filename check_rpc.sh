#!/bin/bash
cd /tmp/oz || exit 1
cp -f /tmp/ozscratch/getkey.py .
ANON="$(python3 getkey.py anon)"
PUB="$(python3 getkey.py outfitzone)"
echo "anon key length: ${#ANON}; publishable length: ${#PUB}"

echo "== legacy anon key, real payload"
curl -s -w '\nstatus=%{http_code}\n' -X POST \
  "https://hgbmblbxmbbcyzeeaxgs.supabase.co/rest/v1/rpc/create_guest_order" \
  -H "apikey: $ANON" -H "Authorization: Bearer $ANON" -H 'Content-Type: application/json' \
  -d '{"p_customer_name":"اختبار","p_phone":"01000000000","p_governorate":"مطروح","p_city":"مطروح","p_address":"عنوان اختبار 12345","p_notes":null,"p_items":[{"variant_id":"8b178d3a-79f8-40e5-9ebe-6df1a4d4b860","quantity":1}]}' | head -c 600
echo
echo "== publishable key"
curl -s -w '\nstatus=%{http_code}\n' -X POST \
  "https://hgbmblbxmbbcyzeeaxgs.supabase.co/rest/v1/rpc/create_guest_order" \
  -H "apikey: $PUB" -H "Authorization: Bearer $PUB" -H 'Content-Type: application/json' \
  -d '{"p_customer_name":"اختبار","p_phone":"01000000000","p_governorate":"مطروح","p_city":"مطروح","p_address":"عنوان اختبار 12345","p_notes":null,"p_items":[{"variant_id":"8b178d3a-79f8-40e5-9ebe-6df1a4d4b860","quantity":1}]}' | head -c 600
echo
