/**
 * Prints every colour name whose English reading still contains Arabic.
 *
 * Usage:
 *   psql/supabase: select distinct color from product_variants order by color;
 *   save one name per line to /tmp/colour-names.txt, then
 *   npx tsx scripts/check-colors.ts /tmp/colour-names.txt
 */
import fs from 'node:fs';
import { getLocalizedColorName } from '../src/utils/constants';

const file = process.argv[2];
if (!file) {
  console.error('usage: npx tsx scripts/check-colors.ts <names.txt>');
  process.exit(1);
}

const names = fs
  .readFileSync(file, 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean);

const arabic = /[\u0600-\u06FF]/;
let bad = 0;

for (const name of names) {
  const english = getLocalizedColorName(name, 'en');
  if (arabic.test(english)) {
    bad += 1;
    console.log(`${name}  ->  ${english}`);
  }
}

console.log(`${names.length} names, ${bad} still contain Arabic`);
process.exit(bad === 0 ? 0 : 1);
