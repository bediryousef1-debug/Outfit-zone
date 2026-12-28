<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/e12086fe-488b-4f0c-87f5-d19d37a1aa6c

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Handover — private supplier metadata in the admin, December 2026

The admin product form now stores the supplier price (EGP), supplier code, and warehouse/source reference separately from the public product catalogue. The data lives in `public.product_supplier_details`, not `public.products`; the customer-facing product API does not select it. Migration: `supabase/migrations/020_product_supplier_details.sql`.

Row-level security is enabled. Anonymous access is revoked, authenticated access is limited by `public.is_admin()`, and the admin API checks the signed-in administrator before reading or writing this table. The product list shows the supplier price beside the selling price and includes the code/reference. The edit form lets the owner change all three values. Existing static cost floors remain a fallback for older products until they are saved in the admin form.

The current Telegram-sourced trousers product is recorded through the admin form after deployment; no supplier details are customer-facing.

## Handover — box-fit tracksuit: five colours, three sizes, the clip first in the gallery, December 2026

**Why:** the supplier's post for the box-fit set sells five colourways and three sizes cut to weight
ranges, and the owner filmed a short clip of it. The page carried one colour, one photo and the
generic size list, so four of the five colourways could not be sold at all.

### What changed in the code

- `src/pages/ProductDetailPage.tsx`: a `PRODUCT_VIDEOS` map (slug → clip path). When a product has
  an entry, the first still paints as usual and the `<video>` mounts only after that still fires
  `load`, so a slow phone shows the photo and never a black box. It is muted, `playsInline`, loops,
  has no controls, `preload="metadata"`, and the still doubles as its poster, so a refused autoplay
  shows the photo plus a play badge. Tapping the clip pauses or resumes it; picking a colour or a
  still thumbnail leaves the clip. On `saveData` or 2G the clip is never fetched. The clip's own
  thumbnail is the first thumbnail in the row.
- `server.ts` (the SEO shell painted before the app boots): its thumbnails now point at the 640px
  sibling instead of the 1200px original and load lazily, and the hero image carries a 640/1200
  `srcset`. Before this the shell pulled four 1200px originals into 72px boxes, about 520 KB.
- `public/media/products/`: the clip (17 s, 540×960, H.264 main, CRF 35, no audio, faststart,
  626 KB, cut from a 3.2 MB 720×1280 source) and four colour stills as 1200/640 WebP pairs (q75).

### What changed in the data (no code)

Five colours — كحلي، أخضر داكن، رمادي فاتح، أسود، بيج — each with its own photo recorded on
`product_images.color`, so the colour buttons switch the picture. Variants are L, XL and XXL in every
colour, at the 10-per-colour-size the catalogue already uses for dropship items; the old M/2XL/3XL
rows are gone. Beige keeps the mirror-selfie photo it already had. Price stays 860 with 900 as the
comparison.

### Weight, cold, at 360 px

| | Before | After |
| --- | --- | --- |
| Before the gallery clip starts | 437 KB | 761 KB |
| Once the clip is playing | — | 1.39 MB |

The extra weight before the clip is four more stills (one photo per colour); the clip itself is
fetched only after the hero still has painted, and the thumbnails are lazy.

### Not touched, on purpose

Checkout, the order function, and the two-for-1680 price, which stays off the site and is handled on
WhatsApp.

### Verified on the live URL

https://outfitzone-eg.vercel.app/products/tracksuit-box-fit-cotton — the clip autoplays muted and
loops at 360 and at 1280; each of the five colour buttons switches to its own photo; L, XL and XXL
all read as available in every colour. Not run on a real iPhone or in Safari: the clip is H.264
main / yuv420p with faststart, which Safari plays, but that is format reasoning rather than a device
test.

## Handover — the direction change was reverted in full, December 2026

`877b35a` (and its follow-up) are reverted in one commit at the owner's request. The document
direction stays locked to RTL in both languages, exactly as it was, and every per-component `dir`
override it had removed is back: the home bar, the home hero, the piece cards, the shared site
header bar, and the category, guides, guide, account and account-auth page wrappers. Nothing else
changed. The home page revert (`2da2e8c`) stays.

## Handover — the home page keeps its 23 December 20:40 render, December 2026

**Why:** the owner asked for the home page, on phone and desktop, to look the way it did at
20:40 on 23 December. The earlier revert (`c9d6182`) had already taken the hero drift and the
gold depth veil out, but one thing added after that timestamp still sat above the home layout:
the sale strip, which `b690481` had put on the landing page at 00:12 on 24 December because the
home page draws its own bar and never received the header's strip.

**What changed** (`2da2e8c`, one file, `src/App.tsx`): the home route no longer renders
`SaleStrip`. Every other route still gets it from the header, and the home page's own prices
still show the live sale price through `priceView`, so the sale itself is untouched. The
WhatsApp tracking cell (asked for at 11:43 on 24 December) and the sale prices stay as they are.

**What is intentionally still different from 20:40 on 23 December**, because each was the owner's
own instruction afterwards: the sale price in the hero spotlight callout, and the WhatsApp
tracking cell that replaced the 14-day exchange promise. Reverting those would put a shelf price
and an exchange promise back on a live sale page.

**Checked on the live URL:** at 360 and at 1280 the sale strip is gone from the home page, the
`/products` page still shows it, and the served bundle is `index-AKgLxYuR.js`.

## Handover — security and build hygiene pass, December 2026

**Why:** a third-party audit of the public repository found an internal test-account password written
in a script, high-severity advisories in `sharp`, and a pile of one-off operational scripts (database
and key helpers, deploy and live-check scripts) committed next to the app.

**What changed**

- The internal run scripts are gone: `check_admin403.py`, `getkey.py`, `sqlrun.py`, `sqlrun2.py`,
  `push.sh`, `order_test.py`, `check_coupon.sh`, `check_headers.sh`, `check_rpc.sh`, `live_check.sh`.
  Nothing in the build, the workflows or the cron used them; they were run by hand.
- `check_admin403.py` contained a literal password for a throwaway QA account. Deleting the file does
  not delete it from git history, so that password is treated as public and burnt. The account itself
  no longer exists in Supabase Authentication (checked: only two real users remain), so nothing is
  reachable with it.
- `sharp` 0.34.5 → 0.35.6, which clears the advisories; `npm audit --omit=dev` reports no
  vulnerabilities. `scripts/optimize-images.mjs` still produces the same WebP set (same widths, valid
  images, comparable sizes).
- `server.ts` no longer tries to read `dist/index.html` while developing. The SEO routes use the
  embedded HTML shell there and only a production server reads the built file; a missing build is
  logged in production and stays silent in development.
- One package manager: npm. Vercel resolves `package-lock.json` ahead of `bun.lock` (bun only wins when
  a `yarn.lock` is also present), so npm is what the live site is actually built with. `bun.lock` is
  removed, `package-lock.json` is regenerated, and the quality-check workflow runs `npm ci` instead of
  `bun install`.
- The quality-check workflow was failing on every push since the catalogue guard landed, because CI has
  no catalogue credentials. CI now builds with `ALLOW_EMPTY_CATALOGUE=1`: it checks that the bundle
  compiles, and real builds keep the guard.

**Verified:** `tsc --noEmit` and `npm run build` pass, `npm audit --omit=dev` is clean, the image
pipeline produces the expected WebP set.

**Still open:** the catalogue guard fails a build with no environment at all, but it accepts any
non-empty URL and key, so a placeholder environment (`https://your-project.supabase.co`) still builds
and ships an empty shop. That is the most likely cause of the “builds fine, shows nothing” report. It
is deliberately left as it is: tightening it could break the AI Studio build, which appears to run
with placeholder values. Decide whether to reject placeholders and set the real values there too.

## Handover — the storefront opens light instead of following the OS, December 2026

**Why:** the owner opened a product page on his Windows desktop and saw an almost entirely black
page with ghosted text. It was not an overlay: the storefront followed the operating system's colour
scheme on a first visit, his browser is set to dark, and the shop was never designed dark. With no
saved choice in that window it opened on the dark theme, where the near-black surfaces plus a dark
product photograph read as a broken page.

**What changed:** `ThemeContext` starts a first visit on light, and only the visitor's own toggle
moves the theme from there. The saved choice still wins, and the OS colour-scheme listener no longer
flips a visitor who never chose. No colour, layout or type was touched; dark mode still works when
someone picks it.

**Verified:** with the operating system set to dark, home → shop → product → cart stay light in both
languages at 1024 and 360.

## Handover — every string switches language, December 2026

**Status:** branch `feat/i18n-ltr-english-catalog`, merged to `main` and deployed to
https://outfitzone-eg.vercel.app on 23 December 2026. Base commit `9a6a767`, merge commit
`fb7201c`.

**Restore point before the animation and 3D work:** tag `pre-3d-2026-12-23`, branch
`stable-before-3d`, both at commit `fb7201c` (23 December 2026). Nothing moves that branch or tag.
To go back to the state that was live before any motion work:

```
git fetch --tags origin
git checkout stable-before-3d      # or: git checkout pre-3d-2026-12-23
git switch -C main stable-before-3d && git push origin main   # only when a revert is wanted
```

**Why:** the owner said «فيه نصوص مبتتبدلش» — with the toggle on EN some text stayed Arabic and
the other way round. The English page also kept the right-to-left geometry, so an English
sentence's full stop rendered at the start of the line.

### What was wrong, and the fix for each one

| Symptom | Cause | Fix |
| --- | --- | --- |
| Product names, descriptions, fabric lines and related-product names stayed Arabic | The rows carry `name_en` / `description_en` / `fabric_details_en`, but 195 of 241 products had them empty, and every component fell back to Arabic silently | One localization layer in `src/utils/constants.ts` (`getLocalizedProductName`, `getLocalizedCategoryName`, `getLocalizedColorName`) plus `src/utils/productCopy.ts` for the long copy. The English text for those rows lives in `src/data/en-catalog.ts` and `src/data/en-catalog-details.ts`, keyed by slug. A value in Supabase always wins, so filling a field in the admin retires the entry here |
| Category chips, footer links and the filter sheet showed Arabic | Five of eight categories have an empty `name_en`, and the footer's own English map was missing `tracksuits` | `getLocalizedCategoryName(name, lang, slug)` resolves by slug first, from one table |
| Colour names (`اسود`, `زيتى`, `هافان`, `ابيض تطعيم اسود`) stayed Arabic in the card title and the variant picker | The colour dictionary only covered the 18 brand colours, not the 48 in the catalogue, and it matched the spelling exactly | The dictionary now folds the Arabic spelling variants (`أ/ا`, `ى/ي`, `ة/ه`) and translates compound names word by word, dropping a word repeated in the same name |
| The language button's label was Arabic while the site was English | `aria-label` was hard-coded `التحويل إلى العربية` | `Switch to Arabic` / `Switch to English`, on both headers |
| English kept RTL geometry | `LanguageContext` pins `documentElement.dir = 'rtl'` on purpose, and that is the owner's decision | Kept exactly as it is. Direction never changes: changing the layout direction is forbidden on this project unless the owner asks for it in so many words |
| `fabric_details_en` sometimes printed a raw supplier URL on the product page | The admin stores the supplier link in that column for 44 rows | `getLocalizedFabricDetails` never prints a value that is a URL |

### Verified on

Crawl of every storefront route in both languages (home, shop, product, category, about, contact,
cart, checkout, track, guides, size calculator, policies, account) at 360 and 1280. English mode now
reports no Arabic text on any of them apart from the «ع» glyph on the language switcher itself,
which is the button's target-language label. Arabic is unchanged, and the document stays RTL in both
languages exactly as it was before this change.

### Known, not changed

- The five buying-guide articles (`src/data/seoGuides.ts`) and the category landing copy
  (`src/data/seoCategories.ts`) are still Arabic-only. They are long-form SEO content, so they need
their own English version rather than a machine pass. Tracked as the next step.
- Products added after 23 December will read Arabic in English mode until their `name_en` is filled
  in the admin, because the English table is keyed by the slugs that existed on that date.

## Handover — colour names: consistent spelling, honest swatches, English that reads, December 2026

**Status:** merged to `main` (53b3819) and deployed to https://outfitzone-eg.vercel.app.

### What changed

| Fault | Cause | Fix |
| --- | --- | --- |
| Swatches contradicted the colour name: «بني / Brown» was a black dot, «بيج / Beige» a black dot, «أبيض × أسود» a grey dot | Every variant carried either the admin default `#333333` or the generic `#888888`, whatever the colour | 354 variants across 58 name groups take the colour the name leads with. A swatch that already held a specific colour, including the ones taken from a product photo, was left alone |
| The same colour was spelled two ways: `اسود` and `أسود`, `رمادى` and `رمادي`, `دهبي` and `ذهبي` | The earlier pass only normalised single-word names; compound names kept the supplier's spelling | 604 variants across 110 compound names normalised, checked first for a product that would end up with two variants of the same colour and size (none did) |
| English mode showed Arabic inside the colour name: "Black تطعيم Grey", "White في Black" | `COLOR_NAME_EN` held 48 entries and the fallback translated the words it knew, leaving the rest in Arabic | The dictionary covers every word the catalogue uses, and `getLocalizedColorName` builds English word order for compounds: «أبيض تطعيم ذهبي» is "White with Gold Trim", «أسود أبيض خطوط» is "Black with White Stripes" |

All 272 colour names in the database now render with no Arabic in English mode; 131 did before. The
Arabic side renders exactly as it did. The stored Arabic names were not rewritten into a new format:
the supplier's colourway names («أسود اسود ابيض», «بيج AF-8 رمادي») are accurate descriptions, and the
supplier codes stay in them because they are what tells one colourway from another on a product that
sells six of them off four photos.

### Before the next product import

Open one product from the import on the **English** page and look at its colour buttons. A new colour
name whose words are not in `COLOR_NAME_EN` (`src/data/en-catalog.ts`) will show those words in Arabic
on the English site, and nothing will crash or warn. Add the missing words to the dictionary, then run
the sweep that prints any name still containing Arabic characters:

```bash
# one colour name per line, e.g. select distinct color from product_variants order by color;
npx tsx scripts/check-colors.ts /tmp/colour-names.txt
```

It prints every name whose English reading still contains an Arabic character and exits non-zero
while any do. On 24 December it reported `272 names, 0 still contain Arabic`.

## Handover — admin usable on a phone, December 2026

**Status:** merged to `main` (54cf462) and deployed to https://outfitzone-eg.vercel.app. Admin only; no
storefront file was touched and nothing was redesigned.

**Why:** the owner said the admin pages break on his phone — «في صفحات الادمن برضه في مشاكل زي جست اغير صورة
القسم باقي الصفحة تحت حدود الموبايل و مش عارف انزلها أو عناصر بتداري عناصر مهمة».

### What changed, and the fault behind each one

1. **Modals could not be finished on a phone.** The mobile bottom bar (المتجر / تسجيل الخروج) was fixed at
   `z-50`, the same layer as the category, coupon and order modals, and it comes later in the DOM, so it painted
   over the bottom of every modal and swallowed taps. The category editor's «حفظ القسم» sat at y 871–903 on a
   740px screen and `elementFromPoint` over it returned the bar. Those overlays are now `z-[100]`, the layer the
   settings modals already used. Panels are capped at `min(90vh, calc(100dvh - 2rem))` instead of `90vh`, because
   `90vh` is the tall mobile viewport and ran past the visible area whenever the browser bar was showing; on
   desktop the cap is still the old `90vh`.
2. **The admin header and the page save bars never stuck.** The shell root and `main` used `overflow-x-hidden`,
   which computes to `overflow-y: auto` and made each of them a scroll container that never scrolls, so every
   `position: sticky` inside admin was pinned to a scroller that never moved. Both are `overflow-x-clip` now.
   Measured on `/admin/content` at 360: after scrolling 900px the header used to sit at -835; it now holds at 0.
3. **Row actions were off-screen in the lists.** At 360 the products table is 952px wide inside a 326px
   container, so the first action button sat 472px off the left edge with nothing on screen saying the table
   scrolled. The actions cell in products, categories and orders is `max-sm:sticky` to the inline end edge with
   an opaque background, so edit/archive/delete stay visible while the row scrolls under them. Desktop unchanged.
4. **The content and contact pages lost a fifth of the phone screen.** Their whole header block was sticky and
   151px tall at 360. Under 640px the title and description now scroll away and only the 55px save row sticks;
   desktop keeps the single sticky row.

### Verified on

Cloudflare Pages preview of the same commit at 360 and 1280, then the production domain after the Vercel deploy.

### Known, not changed

- The products list still renders every product on one page (268 rows, a 28,699px page on a phone). Paging it is
  a feature, not a fault fix, so it is left for the owner to ask for.
- Settings has an English heading, "Shipping per (Governorate)", inside the Arabic shipping section. Copy, not
  layout.

## Handover - storefront redesign and performance pass, December 2026

**Status:** branch `feat/redesign-performance-webgl`, merged to `main` and deployed to https://outfitzone-eg.vercel.app
in this pass. Nothing else was touched: the year-end sale work, the cart and the pricing logic are exactly as
they were, and no library was added.

**Why:** the owner looked at the storefront and asked for a design and performance pass, then said "fix first,
then publish" after seeing the first preview.

### What changed

| Area | Change | Why |
| --- | --- | --- |
| Product card title | One line with a single trailing ellipsis on a phone, two lines from `sm` up | On the live catalogue the long bilingual names wrapped, and the ellipsis landed at the start of a second line. To a person that reads as the name being cut in the middle |
| Old price | The strike sits on the number; the Arabic currency word stays clean | A line through 12px joined Arabic cuts the letterforms in half and the word reads as broken, not as an old price |
| Product page | One cash-on-delivery note on desktop instead of two | The note was printed in the price row and again underneath it |
| Category tiles | Portrait crop on phones; the wide feature tile only from `lg` | A portrait category photo cropped into a 16:9 box showed fabric instead of a garment |
| Hero headline | A spoken label on the `h1` | The headline is two styled spans, so its text ran together as one word for assistive tech and search |
| Category covers | Four generated 2:3 covers bundled as a fallback for a category with no photo of its own | Safety net only. Every live category already has its own photo, so these are not in use today |
| Editorial banner | A generated image wired into the home banner, with the column, aspect and ring fix | The band was empty in the middle at 1440 and the image edge disappeared into it |
| WhatsApp button | Hidden on a phone on the product page, still on every other page and on desktop | It floated over the start of the product name and then over the price at the first view. That page carries its own "help choosing a size on WhatsApp" link under the add-to-cart, so contact stays one tap away |

### Still open

- **The 3D look is not in this branch.** The garment moment on the home page and the quieter WebGL element on the
  other pages are the next pass, on a fresh branch. The current hero uses the owner's own slide row.
- **The generated hero image is a file, not a slide.** Wiring it means writing his hero row in Supabase, which
  needs his word first.
- The four generated category covers are unused while every category has its own photo.

### Waiting on your decision

1. Replace the hero creative with the generated hero image, or keep his own.
2. Whether the floating WhatsApp button should come back on the product page on a phone. It is off there because it
   covered the product name and the price; the page's own WhatsApp help link is the way to reach you from it now.

## Handover — two-day year-end sale, December 2026

**Status:** live. Merged to `main` in `23cc642` (squash of PR #61), repriced for Target, given a coupon block and a
home-page fix, and deployed to https://outfitzone-eg.vercel.app. The sale switched itself on at 00:00 Cairo on
Thursday 24 December 2026 and switches itself off at 00:00 on Saturday 26 December 2026 with nothing to undo.

Verified on the live link after 00:00 on 24 December, not on a branch:
- `/api/sale` answers `active: true` with 204 prices; `products.price` is untouched.
- At 360 and 1280 the shop and a product page show the red strip with the countdown, the sale price as the live
  price and the normal price struck through (the Harley jacket shows 900 struck from 1,200).
- `POST /api/coupons/validate` refuses OZ10 and WELCOME50 with the sale message and `sale_active: true`.
- A real order on a far governorate through `create_guest_order`: the Harley jacket charged 900 + 80 shipping =
  980, stored with `unit_price` 900 and `original_unit_price` 1,200. Target's cost for that order is 820 + 160 =
  980, so the margin is zero, never negative. The test order, its items, its status history and its customer row
  were deleted afterwards and the stock restored.

**Why:** the owner asked for Thursday 24 and Friday 25 December to sell at the supplier's own price, with the
normal price struck through next to it, a strip that says when the sale ends, and no manual step to put the
prices back afterwards.

### How it works

| Area | Change | Why |
| --- | --- | --- |
| `supabase/migrations/016_store_sale.sql` | New tables `store_sales` (window + label) and `product_sale_prices` (one price per product per sale) | The sale is a separate state; `products.price` is never written to, so no product can lose its real price |
| `supabase/migrations/016_store_sale.sql` | `effective_product_price(product, shelf)` returns the sale price only while `now()` is inside the window | One rule for the whole app, and the store reverts by itself at `ends_at` with no cron and nothing to undo |
| `supabase/migrations/016_store_sale.sql` | `create_guest_order()` charges `effective_product_price()` and writes `order_items.original_unit_price` when a sale price was charged | The stored order, its items and the receipt all carry the price the customer actually pays, and the admin can see it was a sale line |
| `server.ts` | `GET /api/sale` returns the window and the price map, cached 30s; the product and category server-rendered pages and their JSON-LD use the same price | The price a crawler or a social preview sees matches the price at checkout |
| `src/context/SaleContext.tsx` | Loads the sale once, flips itself at `ends_at`, re-checks on focus | The storefront cannot keep showing sale prices after the window closes |
| `src/context/CartContext.tsx` | Cart lines are re-priced from the live sale before the subtotal, the pairs offer and checkout | A cart saved before the sale (or during it) always agrees with what the order will be charged |
| `ProductCard`, `ProductDetailPage`, `CartPage`, `Header` | Live price + struck normal price, discount badge, red sale strip with countdown | The discount reads as a discount, and the strip says when it ends |
| `App.tsx`, `WireHome.tsx` | The home page draws its own top bar and skips the site header, so the strip is rendered above the home bar while a sale is live, and the hero callout reads the live price through `SaleContext` | Without this the busiest page announced no sale and its callout showed the shelf price (400) while the product page charged 300 |

### Where the sale prices come from

A sale price is the supplier's own floor, read from the supplier on 22 December, not a percentage:

- **Vendoor (113 products):** the "الأدنى" (minimum) price on the product row. Vendoor's own order screen
  refuses a price below it, so this is the lowest price the order can be placed at. Note that at that floor
  the marketer still earns Vendoor's commission (the listed price minus commission is the true cost), so a
  Vendoor line is not literally zero margin, but it is the lowest price Vendoor allows.
- **Ledger & Logic (78 products):** the floor already recorded in `src/data/supplierFloors.ts`. These were
  already sold at floor + 20, so the sale takes off that 20.
- **Target Affiliate (11 products):** supplier base + 80, rounded up to the next 0/50. The owner's rule:
  the lowest sellable price plus (160 - 80), so the sale price plus the 80 the store collects covers Target's
  worst governorate shipping of 160. Worked example: the leather biker, base 820, sells at 900; the customer
  pays 980 with shipping and Target charges 980 in the worst band, so the order is exactly zero margin and
  never negative. In cheaper bands it keeps 20 to 70. The customer still pays the store's 80 shipping on top;
  Target's shipping is not in the price twice.
- **Taager (2 products):** Taager's "أقل سعر للبيع".

Prices that would end in 9 were moved up to the next 0/50 so nothing shows a psychological price.

**Covered:** 204 of 209 active products. **Not covered (5):** `bundle-leather-look` (a bundle of four supplier
items, no single supplier price), `jacket-6186` (its Vendoor page returns 404 — the store is still selling it),
`shoe-990464` and `shoe-990469` (no supplier floor recorded), and `tracksuit-adidas-soft-imported` (already at
its supplier floor).

### Verified

- A real order placed through `create_guest_order()` while a temporary sale row was live charged the sale
  price (500 x 2 + 80 shipping = 1,080) and recorded `unit_price` 500 with `original_unit_price` 550. The test
  order, its items and its stock movement were removed afterwards and the temporary sale row deleted.
- `effective_product_price()` returns the shelf price before the window and after it.
- Screenshots at 360px and 1280px in both themes: home, product grid, product page, cart and checkout, all
  showing the sale price as the live price and the normal price struck through.

### Coupons during the sale

**How it landed.** The code is `ee3fdf0` (PR #75), and it is what blocks coupons today. Vercel refused to build
that commit on the night of 23 December (`build-rate-limit`: the Hobby plan allows 100 deployments per rolling
24 hours and that day's admin work used them), so for a few hours the block was done at the data level
instead: `supabase/migrations/018_temporary_coupons_view.sql` created a `coupons` view reporting both live
coupons inactive inside any live sale window and active outside it. The view also made creating or editing a
coupon in the admin fail.

Once a build went through on the night of 24 December and the deployed code was confirmed to refuse OZ10 with
`sale_active: true`, the view was dropped, so coupon editing in the admin is back to normal and the block is
the code alone. Re-checked after the drop: OZ10, WELCOME50 and a made-up code all answer with the sale
message and `sale_active: true`.

Coupons do not apply while the sale runs. `POST /api/coupons/validate` answers with a clear message and
`create_guest_order`'s caller ignores any coupon in the request, both keyed off the same live sale window, so
the block lifts by itself when the sale ends and no coupon can take a sale-priced order below the supplier
floor. The customer is told the prices are already at their lowest and the coupon works again after the sale.

### Held for the owner

- the far governorates on Target orders are accepted by the owner: the +80 rule covers the worst band;
- `jacket-6186` has a dead supplier link and should be hidden or relinked;
- 32 products discount by less than 3 percent, which reads as a very small sale;
- **37 active products have no sale price and sell at their normal price through the sale.** They were left
  that way deliberately rather than priced on a guess: 32 of them were added after the sale was seeded and
  carry no supplier link at all (their `fabric_details_en` holds only a private Telegram post link), and no
  supplier price is recorded for them anywhere - the admin's «سعر المورد» column reads the hard-coded list in
  `src/data/supplierFloors.ts`, which has no entry for any of the 37. `jacket-6186`'s Vendoor page 404s,
  `bundle-leather-look` is four items with no single supplier row, and `tracksuit-adidas-soft-imported`,
  `shoe-990464` and `shoe-990469` need a signed-in supplier dashboard to read a floor.

### Known gap, not introduced here

Coupons and the "buy two pairs" offer are applied in the browser and in the server's response, but
`create_guest_order()` stores the order total without them, so a coupon order shows a lower total on screen
than the total stored on the order. Worth a separate fix.

---

## Handover — supplier links moved out of the product row, December 2026

**Status:** merged to `main` in `36a729f` and deployed. Verified in the admin on https://outfitzone-eg.vercel.app.

**Why:** the supplier link used to live on the product row itself, which meant anyone reading the public
catalogue API could see where every product came from. The admin "فتح عند المورد" button now reads a
private map instead, so the link is only reachable by an authenticated admin request.

### What changed

| Area | Change | Why |
| --- | --- | --- |
| `data/supplier-sources.json` | One entry per product UUID: `{ slug, url }`. Grew from 200 to 212 entries | The only place a supplier link lives now; not served by the public catalogue API |
| `server.ts` | `GET /api/admin/products/:id/supplier-source`, behind `requireAdmin`, reads the map at startup and answers `404` with `لا يوجد رابط مورد مسجّل لهذا المنتج.` when a product has no entry | The admin products list calls this for the "فتح عند المورد" button |
| `src/pages/admin/AdminProductEditPage.tsx` | Still writes `fabric_details_en` | The edit form never carried the supplier link; that field is not rendered publicly |

### This merge

- Branch `target-affiliate-import`, commit `636c312`, cut from `main` at `e3c4f96`; `main` had not moved since, so the merge is a fast-forward in content terms (`36a729f`).
- The branch changed exactly one file, `data/supplier-sources.json`: **+12 entries, 0 removed, 0 changed**. No source, style, route or config file is touched, so a build from the merged `main` is the live site plus those 12 keys.
- The 12 entries are the Target Affiliate products added this week (`targetaffilliate.com/affiliate/products/<id>`).

### Known gaps in the map

- ~~One active product had no entry: `tracksuit-adidas-soft-imported`.~~ Fixed on 22 December: its link (`https://aff.ven-door.com/product/6199`) is now in the map, keyed by product id `f560e326-54d0-4fa1-bc5f-7b7bc6429824`. The `fabric_details_en` field still holds the same URL because the product page and the order detail page both read that field; nothing was cleared.
- 23 inactive products (demo rows and older imports) have no entry. They are not on the storefront.

### Held for the owner

- the supplier link for `tracksuit-adidas-soft-imported` should be moved into the map, so the products-list button works for it too;
- whether older imports should be backfilled into the map or left in `fabric_details_en`.

---

## Handover — category pages, buying guides and a size calculator, December 2026

**Status:** committed and deployed to `main`. Verified on https://outfitzone-eg.vercel.app.

**Why:** the sitemap held 197 product pages of roughly 50-90 words each, all carrying the same
cash-on-delivery and exchange boilerplate, and no page for the categories people actually search
for. Categories only existed as a query parameter (`/products?category=shoes`), which is not a URL a
search engine can rank. A product grid with no category pages and no advice content is the classic
"crawled, currently not indexed" shape.

### What changed

| Area | Change | Why |
| --- | --- | --- |
| `src/data/seoCategories.ts` | Arabic buying copy for the nine live categories (intro, two or three sections, FAQ, nav label) | One source of truth, imported by both the server renderer and the React page |
| `src/data/seoGuides.ts` | Three guides (shoe sizing, winter jacket fabric and fit, cash on delivery step by step) plus the size-calculator copy | Advice pages that answer real questions and can earn links |
| `server.ts` | New server-rendered routes: `/category/:slug`, `/guides`, `/guides/:slug`, `/size-calculator`. Each one sets title, description, canonical, Open Graph and a JSON-LD graph (CollectionPage or Article, BreadcrumbList, ItemList, FAQPage). Unknown slugs return the real 404 page | The copy has to exist in the HTML a crawler receives, not only after React mounts |
| `server.ts` | Product pages now emit a `BreadcrumbList` alongside the `Product` node | Breadcrumbs in search results, and a link path back to the category |
| `server.ts` | Sitemap now lists the nine category URLs, the guides hub, the three guides and the calculator | They were invisible to crawlers before |
| `src/pages/CategoryPage.tsx`, `GuidesPage.tsx`, `GuidePage.tsx`, `SizeCalculatorPage.tsx` | Client routes for the same pages, so navigation and refresh work | SSR and the hydrated page show the same thing |
| `src/App.tsx` | Known routes, titles and render blocks for the new paths | Otherwise the client would render "not found" over a valid page |
| `Footer.tsx` | Sitewide links to every category, the guides and the calculator | Internal linking from every page |
| `vercel.json` | Routes for the four new path patterns | Send them to the server instead of the static shell |

### The size calculator

It estimates a men's top size from height and weight, and a shoe size from foot length, then says
plainly that it is an estimate and that the size table on the product page is the reference. It stores
nothing and sends nothing. No supplier size charts were available, so nothing here claims to be one.

### Held for the owner (not invented anywhere in this pass)

- the real shipping table per governorate (the guide explains the cash-on-delivery steps without
  quoting a price or a delivery time);
- the return window he actually honours (the copy only repeats the 14-day size exchange the store
  already states);
- supplier size charts per category, to replace the estimate with real tables.

### Next

IndexNow submission for the new URLs, then watch Search Console for which category queries start
impressions, and deepen the copy for those categories first.

---

## Handover — catalogue paging and security pass, December 2026

**Status:** committed to `main` and deployed. Everything below was measured on https://outfitzone-eg.vercel.app, not only locally.

**Why the paging work:** every visitor downloaded the whole catalogue. `GET /api/products` returned all 200 products in one 1,122,799-byte body (137,986 gzipped, ~1.0 s) and ignored `?limit`. The homepage called the same endpoint to show 8 models, `/products` server-rendered all 200 products into 133 KB of HTML and then the browser fetched the same 1.12 MB again, and the browser also queried Supabase directly for the same full set. At the measured ~5.6 KB per product that is 5.6 MB at 1,000 products and 56 MB at 10,000.

### What changed

| File | Change | Why |
| --- | --- | --- |
| `server.ts` | `/api/products` pages (default 24, max 60) with `offset`, and filters for category, search, price, size, colour, stock, new arrivals, ids and featured; sort is server-side; `X-Total-Count` carries the total | One page per request instead of the whole catalogue |
| `server.ts` | The `/products` server-rendered fallback renders 24 cards plus a plain link for every product; the homepage fallback renders links only | Keeps every product crawlable without shipping 200 cards |
| `server.ts` | `/api/admin/orders` pages (25/page) and runs search and status in SQL | The admin list selected every order with its items |
| `src/services/api.ts` | `getProductsPage`, `getProductsByIds`, `adminGetOrders` returning `{ orders, total }`, `adminGetAllOrders`; the direct Supabase path applies the same filters and range as the API | Both paths had to respect the page |
| `src/pages/HomePage.tsx` | Asks for the 8 featured models only | It showed 8 and downloaded 200 |
| `src/pages/ProductsPage.tsx` | Filters and sorts on the server, 24 at a time, with a load-more button | Filtering used to require the whole catalogue in the browser |
| `src/pages/CheckoutPage.tsx` | Verifies stock for the cart's products only | Checkout downloaded the catalogue to check two items |
| `src/pages/admin/AdminOrdersPage.tsx` | Paged list with server-side search and status | Same |
| `supabase/migrations/012_catalog_and_order_indexes.sql` | Indexes on `order_items(order_id)`, `product_images(product_id)`, `products(is_active, sort_order, created_at)`, `orders(created_at)`, `orders(status, created_at)` | Postgres does not index foreign keys; the nested selects were scanning |
| `supabase/migrations/013_revoke_anon_create_guest_order.sql` | EXECUTE on `create_guest_order` is now service-role only | See the security section below |
| `supabase/migrations/010_harden_function_permissions.sql` | One comment line pointing at 013 | The old comment told the next person to keep the anon grant |
| `vercel.json` | The four security headers moved into the routes array as an entry with `continue: true` | With the legacy `builds` + `routes` form a top-level `headers` block is ignored |
| `server.ts` | Admin identity checks match `user_id` instead of `ilike('email', ...)` | `%` and `_` are wildcards in ILIKE, and the database's own `is_admin()` uses `user_id` |
| `server.ts` | `/api/health` no longer returns `ordersCount` or `customersCount` | They were public |
| `server.ts` | `enforcePublicRateLimit()` on `/api/orders` (6 per 10 min), `/api/coupons/validate` (15 per 10 min), `/api/orders/track` (30 per 10 min), `/api/checkout/start` (30 per 10 min), `/api/analytics/event` (240 per min) | Public writes had no limit; coupon validation allowed code enumeration |

`product_variants(product_id)` was left alone on purpose: `unique_product_color_size (product_id, color, size)` already covers that lookup, so a second index would only cost writes.

### Measured on the live domain

| Check | Before | After |
| --- | --- | --- |
| `GET /api/products` | 200 rows, 1,122,799 B (137,986 gzip), ~1.11 s | 24 rows, 159,998 B (19,942 gzip), 0.18 s warm |
| `/products` HTML | 133,505 B | 69,859 B |
| Homepage HTML | 43,506 B | 29,458 B |
| Sitemap | 204 URLs | 204 URLs, and all 200 product URLs answered 200 on a full crawl |

Also checked after deploy: a category filter (`?category=jackets`) returns its 8 products, a product page answers 200, search and price/size filters return the expected rows, and page 2 has no overlap with page 1.

### Security, verified

- **Order creation:** a direct `POST /rest/v1/rpc/create_guest_order` with the legacy anon key and with the publishable key both return `401` / `42501 permission denied for function create_guest_order`. A real order placed through the site still succeeds: the row landed in `public.orders`, stock moved from 3 to 2, and the test order was then deleted with the stock restored.
- **Headers:** `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy` now arrive on `/`, `/api/products`, `/favicon.svg` and a 404.
- **Admin identity:** a real non-admin Supabase session gets `403` on `/api/admin/users`, `/api/admin/orders` and `/api/products?admin=true`; no session gets `401`. The temporary user was deleted afterwards.
- **Rate limit:** 15 coupon validations pass and the 16th answers `429` with `Retry-After`, so a normal shopper is untouched and enumeration is capped.
- **Storage:** `site-images` already allowed public read only; insert, update and delete all require `is_admin()`. No anonymous upload path existed, so nothing changed.

### Still open

1. The rate limiter is an in-memory map. On Vercel it protects each warm instance, not the fleet; a shared store is the next step if abuse actually shows up.
2. `adminGetAllOrders()` walks pages up to 10,000 orders for the dashboard totals. Past that the dashboard would need a server-side aggregate endpoint.
3. `/api/products` sends `s-maxage=30` but Vercel answers `cache-control: public`, so the page is not edge-cached. Worth a look if the catalogue gets busy.

## Handover — storefront fixes, December 2026

**Status:** the fixes are committed on a branch. They are **not pushed and not deployed**. The push is blocked because the GitHub token in the vault can read this repo but GitHub refuses writes from it.

**Branch:** `oz/fixes-2026-12-15`, cut from `main` at `efea669`.

### What changed

| File | Change | Why |
| --- | --- | --- |
| `src/context/StoreContext.tsx` | Default WhatsApp and phone numbers are now 201008464188 / 01008464188 | The floating button fell back to a placeholder number when settings loaded late |
| `src/pages/admin/AdminSettingsPage.tsx` | Same default number | Saving settings without editing would have stored the placeholder |
| `src/components/layout/Footer.tsx` | Shipping line now points to the checkout fee instead of "65 EGP for all governorates"; five nav buttons became links | The footer contradicted the real fee |
| `src/components/layout/Header.tsx` | Navigation is `<a href>` on desktop and mobile | Google saw buttons, not links |
| `src/components/product/ProductCard.tsx` | Card is now `<a href="/products/slug">`; removed role, tabIndex, onKeyDown | Same reason |
| `src/pages/ProductDetailPage.tsx` | Product image uses the responsive srcSet (WebP) | It loaded the 675 KB original |
| `src/components/layout/SocialBar.tsx` | Hidden below 1024px | It sat on top of the slider arrows |
| `src/components/layout/WhatsAppFloatingButton.tsx` | Raised above the mobile bottom nav | It covered the hero copy |
| `vercel.json` | Four security headers | Only HSTS was present |

### Deployed vs not

- Deployed: the old `main` build on Vercel, unchanged.
- Not deployed: everything above, until the branch is pushed and merged.
- No store data was touched: no stock, no prices, no shipping rates, no orders.

### Waiting on your decision

1. A GitHub token with `Contents: Read and write` (fine-grained) or the `repo` scope, for `bediryousef1-debug/Outfit-zone`.
2. Real stock per colour and size.
3. Prices: are 450 / 550 / 650 / 450 real or demo figures?
4. Shipping: 500 per governorate, or 65 flat?
5. The four demo orders: delete or keep?
6. The `/products/tt` slug: change it from the admin panel.
7. English: a full LTR switch now, or after launch?

### Next steps

1. New token in the vault.
2. Push the branch, review the file list, open a Deploy Preview from the branch.
3. Merge to `main` = automatic deploy.
4. Verify after deploy: the floating button opens wa.me/201008464188, the footer no longer claims 65, the product page is under 300 KB, and the four headers are present (`curl -I`).
5. Set shipping, stock and prices in the admin panel.
6. Delete the demo orders and fix the `/products/tt` slug.
7. Then: real product photography, terms / returns / privacy pages, and only after that, marketing.

**Customer accounts:** registration, login, password reset and the account page live at `/account`. Auth is Supabase Auth; confirmation and reset emails use Supabase's built-in mailer for now, so swapping in Resend later is a Supabase setting, not a rebuild. Guest checkout never touches auth: `POST /api/orders` links `user_id` only when a valid session is present and ignores a missing one. Account status lives in `public.profiles.status` (`active` | `banned`); a banned account is refused at sign-in, by the profile update policy, and by `GET /api/account/orders`. The migration is `supabase/migrations/011_profiles_and_account_status.sql` and must be applied before bans or profile rows exist.

**Image uploads:** every admin upload (products, hero slides, categories, editorial and rich-text images) goes through `optimizeImageForUpload` in `src/lib/supabase.ts`. It re-encodes to WebP at quality 75, caps the long edge at 1200px, strips metadata, writes a 640px thumbnail sibling, and fails loudly instead of storing the original. Any new upload surface must call `uploadProductImage` (or that helper) rather than writing to Storage directly, so this stays the only path.

**Not done:** the BreadcrumbList structured data. It needs a short session of its own in `server.ts` to find the exact injection point.

---

## Handover — soft 404 fix and IndexNow key, December 2026

**Status:** committed and deployed to `main`. Verified on https://outfitzone-eg.vercel.app, not just locally.

**Why:** Google had the store at "Discovered — currently not indexed". Two things on the site were feeding that: every URL that did not exist answered `200` with the storefront HTML (a soft 404, so junk paths look like real pages and eat crawl budget), and there was no IndexNow key file, so instant URL submission to Bing/Yandex was impossible.

### What changed

| File | Change | Why |
| --- | --- | --- |
| `vercel.json` | Last catch-all route now sends unmatched paths to `server.ts` instead of rewriting them to `/index.html` | The rewrite answered every unknown path with the homepage at `200`; the server is now the one deciding |
| `server.ts` | Added `isStorefrontRoute()` with the list of real routes; the production catch-all serves `dist/index.html` only for those and answers everything else with `404` + `dist/404.html` + `X-Robots-Tag: noindex` | A real 404 status is what tells Google the URL is not a page |
| `public/404.html` | New standalone not-found page (Arabic, RTL, dark-mode aware, links to home / collection / contact) | The 404 has to be a usable page, not a blank one |
| `src/pages/NotFoundPage.tsx` | New in-app not-found view | Client-side navigation to a bad path shows the same page instead of an empty shell |
| `src/App.tsx` | Added `isKnownRoute`; unknown paths render `NotFoundPage` and get `noindex` + no canonical; title becomes "الصفحة غير موجودة" | Keeps the client consistent with the server and stops a junk URL advertising itself as canonical |
| `public/64776849624c82805a81ef3d324d8bd4.txt` | New IndexNow key file, exactly the 32-character key, no newline | Bing and Yandex read this file to accept URL pings |

**Routes that still resolve exactly as before:** `/`, `/products`, `/products/:slug`, `/cart`, `/checkout`, `/order-success/:orderNumber`, `/about`, `/contact`, `/policies/returns|shipping|exchange`, `/track`, `/account` and its auth screens, `/admin` and every admin tab. Static files in `public/` are served by the filesystem handler before the catch-all, so images, `llms.txt`, `ai-catalog.json` and the Google verification file are untouched. `/products/<unknown-slug>` now answers the same 404 page instead of a plain-text line.

### Verified on the live domain after deploy

- `GET /64776849624c82805a81ef3d324d8bd4.txt` → `200`, `text/plain`, body is exactly the key (checked the body, not just the status, because of the catch-all).
- `GET /zzz-not-real-12345.txt` → `404` with the not-found page and `X-Robots-Tag: noindex`.
- `GET /`, `/products` and a product page → `200` with their real content.
- `GET /account/login` and `/policies/shipping` → `200` with the app shell, so client routes still work on a hard refresh.

### Still open

1. A brand-new 404 page does not itself fix "Discovered — not indexed". It stops the crawl-budget leak; the sitemap resubmission and the indexing requests are what move the pages.
2. Anything that links to a URL with a typo will now show the 404 page instead of the homepage. That is intended, but if a real route is missing from `isStorefrontRoute()` it will 404 — add the path there and in `isKnownRoute` in `src/App.tsx` together.

---

## Handover — indexing checklist pass, December 2026

**Status:** committed to `main`; verified on https://outfitzone-eg.vercel.app after deploy.

**Why:** a seven-point indexing checklist was applied to the store. Each item was checked on the live HTML a crawler receives (not in the source), across all 215 URLs in the sitemap.

### What changed

| File | Change | Why |
| --- | --- | --- |
| `server.ts` | The `setMeta` helper for `/`, `/products`, `/about` and `/contact` used `new RegExp('<meta\s+...')`; in a JS string `\s` is just `s`, so the pattern never matched and every meta tag was appended instead of replaced. It now replaces in place by index. | Those four pages carried two `<meta name="description">`, two `og:title`, two `og:description` and two `og:url`, and the first `og:url` on `/products`, `/about` and `/contact` pointed at the homepage |
| `server.ts` | `renderSeoPage` now sets `og:image`, `og:image:width/height` and `twitter:image` | The 14 category, guide and size-calculator pages had no `og:image` at all |
| `server.ts`, `index.html` | Default social image is `og-image.png` (1200×630 raster) instead of `og-image.svg` | Facebook, WhatsApp, X and LinkedIn do not render SVG previews, so those pages previewed with no image |
| `server.ts` | Category cards use `<h2>` instead of `<h3>`, with a matching style rule | The nine category pages went `h1` → `h3`, skipping a level |
| `server.ts`, `src/pages/ProductDetailPage.tsx` | Gallery thumbnails carry `alt` text (`<product> — صورة N`) instead of `alt=""` | 248 product photos were marked decorative |
| `server.ts` | A product whose display name is shared with another active product gets the available sizes (or the price) in its `<title>` | Three pairs of different products share a name, so six pages had duplicate titles |
| `public/og-image.png` | New raster social card | Same artwork as the SVG, 1200×630 |
| `src/App.tsx` | The client no longer replaces a page's server-rendered description with one generic line | After hydration every category, guide, size-calculator and product page showed the same description (`اكتشف هذا الموديل من Outfit Zone...`), so the rendered DOM still repeated one string |
| `server.ts` | The server's product JSON-LD now carries `id="oz-product-jsonld"` | The client adds its own Product block on hydration; with different ids the rendered page carried two Product entities |
| `server.ts`, `vercel.json` | New `GET /og/product/<slug>.jpg` renders the product's own photo into a 1200×630 JPEG (padded, never cropped) and product pages point `og:image` and `twitter:image` at it, with the WebP still used on the page | Facebook, WhatsApp and X do not render WebP, so a shared product link previewed with no image. Generating it per request covers products added later without a backfill |

### What was already right

- Titles and descriptions are unique per page; one `<h1>` per page on all 215 URLs.
- `sitemap.xml` lists every indexable URL on the canonical host; `robots.txt` allows crawling, blocks `/admin`, `/cart`, `/checkout`, `/order-success/` and `/track`, and points at the sitemap on the same host.
- Product pages carry `Product` + `BreadcrumbList`, categories `CollectionPage` + `ItemList` + `FAQPage`, guides `Article` + `FAQPage`; prices in the markup match the price on the page and availability follows real stock.

### Still open

1. Product `og:image` is the product's WebP photo. Facebook's crawler only accepts JPEG/PNG/GIF, so those previews may fall back to no image. A JPEG sibling per product would fix it.
2. Three products share a display name with another product (`جاكيت — اسود`, `حذاء جلد طبيعي — اسود`, `حذاء كلاسيك — كحلي`). The meta titles are now distinct, but the visible names are still duplicated — renaming one of each pair is a catalog decision.

---

## Handover — colour photo persistence in the admin product form, December 2026

**Status:** committed to `main` and deployed. Verified on https://outfitzone-eg.vercel.app.

**Why:** the "صورة اللون" dropdown on the product form appeared to work and then lost itself. Saving a product left every photo with `color: null`, so the storefront had nothing to match a colour button against, and the same save also wiped `color_hex` off the variants, which turned all four swatches grey. The jogger had been patched by hand in the database, which hid the cause for one product.

### What changed

| File | Change | Why |
| --- | --- | --- |
| `src/pages/admin/AdminProductEditPage.tsx` | The images payload carries `color`, taken from the colour group whose photo matches the image | The dropdown only ever set a variant field; `product_images.color` was never written, and that is the column the storefront switches photos on |
| `src/pages/admin/AdminProductEditPage.tsx` | Images are sent on every edit instead of only when the gallery changed | A save that did not touch the gallery skipped the images payload entirely, so a colour could never be applied to an existing product |
| `src/services/api.ts` | `adminCreateProduct` and `adminUpdateProduct` insert `product_images.color`; the 015 trigger then records it in `product_image_colours` | Without the column being written, no amount of UI work reaches the storefront |
| `src/services/api.ts` | `adminUpdateProduct` keeps `color_hex` when it re-inserts variants | The edit path re-inserted variants with `product_id, color, size, stock_quantity` only, so every save erased the swatch colours |
| `src/services/api.ts` | The variant insert no longer sends `image_url` | `product_variants` has no such column, so the insert was rejected with `PGRST204`; the error was swallowed and the save silently fell back to the server path, which re-inserted the variants without `color_hex`. This was the actual cause of the grey swatches |

### What was already right

- `supabase/migrations/015_product_image_colours.sql` preserves a photo's colour across the delete-and-reinsert the admin save performs, so an existing product that is re-saved without touching the colour dropdown keeps the colours it had.
- The storefront already preferred `product_images.color` over guessing from gallery position; it only needed the data.

### Still open

1. `data/supplier-sources.json` is keyed by product UUID and is the only thing the products list reads for "فتح عند المورد", while the edit page reads `fabric_details_en` when it starts with `http`. Two sources for one fact: a product deleted and re-created loses its entry, and a product with English fabric copy loses its button. The product row should be authoritative, with the file as a fallback until it is backfilled.
2. Variant `color_hex` is now written on save, but there is no migration backfilling products whose hexes were erased before this fix; they need one save from the admin.

## Handover - home page rebuilt to the owner's wireframe, December 2026

**Status:** merged to `main` (PR #69, merge commit `01886fe`) and live on https://outfitzone-eg.vercel.app,
verified on the production domain. Rollback anchors: `main` was `0beadb55` before the merge; reverting
`74030d6` and `01886fe` returns the site to that state.

**What the home page is now.** The composition is the owner's own wireframe, a 9:16 phone poster, rebuilt in
React as `src/components/home/WireHome.tsx` with its own scoped stylesheet `src/styles/home-wire.css`.
`src/pages/HomePage.tsx` owns only the live data behind it. In order down the page: a bar that is its own
rounded strip with a gap above the hero; the hero card; a `A NEW COLLECTION` tab cut into the hero's top edge
with an inward fillet and its dot; a gallery card bitten into the hero's left edge; three category pills top
right, clear of the subject; the two heavy bars mid-left; the serif display line bottom left with the slide
dots; an inset preview card bitten into the hero's bottom-right corner; then the cream collection band with
"Made for your space", four staggered pieces each with its own quarter-circle notch and an arrow button seated
in the cut, the price pills, and the footer line.

**Geometry used, and where it deviates from his measurement sheet.**

| Piece | Sheet | Built | Why |
| --- | --- | --- | --- |
| Top bar | 60px tall, 32px radius | 56px / 28px at phone, 66px / 33px at desktop | The sheet's height is for a 390-wide phone frame; 56 keeps the hero above the fold on a 360x760 screen |
| Gallery card | 160x160 | 88x88 inside a 104 panel at phone, 152x152 inside 176 at desktop | Scaled with the card so the bite geometry stays proportional |
| Category pills | r=28 | 24px tall at phone, 30px at desktop | Matches the render's own pill size; 28 was the sheet's radius, not its height |
| Preview card | inset 20px from the hero's edges | bitten flush into the corner | A 20px inset reads as pasted on; his own rule is that the neighbour sits inside the bite |
| Product cards | 380/340/340/420 wide, 360/340/360/420 tall | equal columns at desktop, his heights kept per card (360/330/380/410), 2x2 at phone | Unequal widths in a four-column grid leave ragged gutters at 1440; the stagger carries the variation |
| Product notch | r=24 | 44/38/50/42 at desktop, 30/26/34/28 at phone | One per card, so no two cuts match, which is his stated law |
| Circle button | 28px | 36/32/40/34 at desktop | Seated in the notch, so it scales with the cut |
| Two heavy bars | - | 56% of the card width, 9px thick, second bar 64% of the first | His own correction to the first build |

**The site header steps aside on the home route.** The composition carries its own bar, and two bars stacked
read as a mistake, so `App.tsx` renders `Header` on every route except `/`. The cart and the language switch
move into the composition's bar, and both were checked on production. If the owner wants the site header back
on the home page, it is the one conditional in `App.tsx`.

**Nothing about pricing, the cart or the sale work was touched.** The home page renders `formatPrice` on the
store's own number, in the store's own order, and the product, category and slide data all come through the
existing services.

**Still open.** The desktop hero photo. His live hero slides are portrait, the wireframe's photo is landscape,
and the desktop card is 1.85:1, so a portrait slide crops to a face and shoulders. At 360 the card is 0.63:1
and the crop is right. This needs a landscape hero image from the owner, or his decision on a different crop
rule; it is not something to change silently.


## Handover - brand model, December 2026

`brand/model/` holds Outfit Zone's standing brand model: `ref-front.jpg`, `ref-threequarter.jpg`, `ref-profile.jpg` and `ref-fullbody.jpg`. The four frames were pulled from the leather-jacket ad he sent, and they replace the earlier street clips.

Every generated clip must start from `ref-front.jpg`, with the other three used as reference images, so the face stays the same man from beat to beat. Do not start a clip from another face, and do not let the model drift between outfits.

## Handover - size advisor, December 2026

**Status:** merged to `main` (3386985) and deployed to https://outfitzone-eg.vercel.app.

**What it is.** The product page's «حاسبة المقاسات» button now opens a two-step size advisor
modelled on the reel he sent (Instagram `DhHOqR8x6km`). Step 1 is the measurements: height and
weight sliders with a CM / FT-IN toggle and +/- steppers, a live estimate that moves as the slider
moves, and the line that the answers stay on the device. Step 2 is the recommendation: the size in
a ring, one line saying why, the answers and the rule behind them, the item's whole size ladder
with the pick marked, then a primary button that sets the size on the page and puts it in the bag.
Under it, "select it on the page" (sets the size only) and "edit details" (back to step 1).

The little figure beside the height slider is the body the customer is describing. It is one small
SVG whose coordinates come from both sliders, so it gets taller with height and wider with weight.
No canvas and no animation loop: a drag rewrites about ten attributes inside a 60x120 viewBox, so it
costs no frame on a mid-range phone.

**One engine, three surfaces.** `src/utils/sizeEstimate.ts` still holds the store's numbers - the
weight bands, the height nudge, the shoe table, the waist step-up - and is unchanged.
`src/utils/sizeAdvisor.ts` is new and holds the other half: which of the sizes an item actually sells
the estimate lands on, and what is in stock there. That logic was lifted out of the old sheet
unchanged. The sheet (`SizeCalculatorSheet.tsx`), the panel (`SizeAdvisor.tsx`) and the size page
(`SizeCalculatorPage.tsx`) all run that one copy, so the guide page and a product page can never
name different sizes for the same height and weight.

**The size page** now runs the same component inline with a Tops / Trousers / Sneakers switch: with
no item in hand it uses the store's standard ladder for that kind. Its old three-input form is gone.
The page was also forcing `dir="rtl"` on the English version; it now follows the language.

**What the panel refuses to say, and why.** The reel's breakdown ticks "chest fits", "waist fits",
"hips", "length". We cannot: the catalogue holds no per-garment measurement table. A product has a
size ladder and stock, and nothing about how wide its chest is cut. So the breakdown lists only what
the store can stand behind - the height and weight the customer gave, the store's own rule that
turned them into a size, and whether that size is in stock. When the estimated size is sold out the
panel says so, names the closest size in stock, and the button adds that one instead.

**What data would let it go further.** For every product, for every size: chest, waist, hips and
length in cm, sleeve and inseam where they apply, and the fit it is cut for (slim / regular /
oversized). With that the panel can compare the customer's own measurements with the garment's and
tick a row honestly. Until a supplier or the owner supplies it, a tick would be invented.

**Deviations from the reel, on purpose.** The reel has a Menswear / Womenswear toggle; the store
sells menswear only, so there is no toggle. The reel says "Step 1 of 3"; this is two steps, because
its third step is the add-to-bag action itself. The panel follows the page language for its reading
direction - RTL in Arabic, LTR in English - because English sentences set inside the site's RTL
layout put their full stops at the wrong end of the line.

**Verified** at 360 and 1280, Arabic and English, light and dark: sliders, live estimate,
recommendation, the out-of-stock fallback, the shoes question, and the size page inline.
`tsc --noEmit` and `npm run build` are clean.

**On production, checked from the deployed site rather than the build log**, at 360 wide:

- the size page (`/size-calculator`) renders the advisor inline: step 1 of 2, the
  Tops / Trousers / Sneakers switch, height and weight sliders with the body figure, the live
  estimate, and the continue button
- the product page's «حاسبة المقاسات» button opens the same advisor in its sheet: step 1 of 2, the
  foot-length slider, the estimate (42 for 26.0 cm), and the continue button

Both read Arabic on the Arabic page and the numbers match what the sliders show.

### Fit preference, snug to roomy (December 2026)

The result screen carries a five-stop preference - snug, a bit snug, just right, a bit roomy, roomy -
with just right as the default. It is allowed exactly one rung of movement, and only where the store's
own rule lands on a boundary: a weight within 4% of a band limit (never less than 2 kg), a height
within 2.5 cm of the 185 / 165 nudge, or a foot within 0.15 cm of a shoe-table limit. In the middle of
a band it changes nothing, and the panel says so instead of pretending to a precision the rule does
not have. The bands and the shoe table live in `sizeEstimate.ts` and nowhere else; `sizeAdvisor.ts`
applies the single rung to the final sold size, never to the raw estimate, so it cannot walk off the
item's own ladder. When it moves, the line reads like the reference: "بين L و XL: L أقرب للجسم و XL
أوسع. انت اخترت أوسع، فالمقاس XL."

There is no fit percentage and no per-size Room / Loose / Fitted label. Both need per-garment
measurements, which is the next section.

### Sizing from the supplier's chart (December 2026)

The owner's report: the calculator "determines size from height instead of weight", and it should run on a
size chart taken from a product the store already sells. Both halves are fixed here.

**The defect.** For tops the estimate was the store's weight table with a height override: at 185 cm or
more it added a full size, at 165 cm or less it took one away. Dragging the height slider moved the size
by a whole step, which is what he saw. That override is gone from `estimateTopSize` - a top is now sized
by weight alone. Trousers keep his own rule (weight decides, and height only adds one when the weight is
already high), and shoes still use foot length.

**The charts.** `src/data/sizeCharts.ts` holds the supplier charts the store actually has, keyed by
product slug, each row carrying only what the supplier published and each chart carrying the page it was
read from. Two products have one today, both read off Target Affiliate's own product pages in the owner's
signed-in marketer account on 25 December 2026:

| Store product | Supplier code | Chart rows |
| --- | --- | --- |
| هودي ميلتون قطن ساده (`hoodie-milton-cotton-plain`) | PRD-8960 | M, L, XL, 2XL - chest width, length, approximate weight range |
| هودي رجالي سوستة كاملة (`hoodie-mens-full-zip-charcoal`) | PRD-6372 | S, M, L, XL - chest width, length, weight range, suitable height range |

**The rule.** A product with a chart is sized by the chart's weight bands, and the panel quotes that size's
chest width and length as the reason. Height is used in exactly one place: when a weight lands on the
boundary between two rows of a chart that also publishes height ranges, the row whose height range holds
the customer wins. On a chart with no height column - which is most of them - height changes nothing.
Above the chart's top band the answer is its largest row and the panel says so; below the bottom, its
smallest.

**The fallback, stated honestly.** 238 of the 240 live products have no supplier chart, so they run the
store's own weight bands, and the panel says that is what it used rather than implying a chart exists.
Charts are per product and they do not agree on their columns (two other Target products in the catalogue
publish no chart at all), which is why this is a table of charts and not one store-wide table: a single
table would have to invent the missing columns.

**Adding one.** Read the supplier's own chart off the product page, add an entry to `SUPPLIER_CHARTS`
keyed by the store's slug, with `productCode`, `sourceUrl`, `readOn` and one row per size. Leave a column
undefined when the supplier did not publish it. Never interpolate a row the supplier does not sell.

### Supplier size charts - research, December 2026

Checked the supplier pages behind the live catalogue, in the account sessions, one platform at a time.

- **Vendoor** (229 of the 240 live products). No chart field, no chart API: size information lives as
  free text in the product description. In a 13-product sample across categories it came in three
  shapes - weight bands («المقاس بالوزن: M 60-75، L 75-85، XL 85-95، 2XL 95-110»), which is the
  same rule the store's estimator already encodes; a real per-size table in the text (sweatshirt
  6192: size, length cm, width cm, approximate weight, S to 6XL); and a link to a Google Drive folder
  holding the chart images (jeans 6044: «جدول التلبيس: drive.google.com/...»). The rest carry nothing.
  Parsing is possible per product, but the shapes are not consistent enough to run over the
  catalogue unattended.
- **Target Affiliate** (11 live products). The marketing copy carries a clean, parseable chart:
  «M — عرض الصدر 60 سم | الطول 70 سم | مناسب تقريبًا 50–65 كجم» for each size, followed by a line
  saying the weights are indicative and chest and length should decide. This one can be parsed.
- **Taager** (2 live products). Not checked: the product page needs a sign-in this browser session did
  not have. Two products out of 240, so it did not seem worth a separate sign-in.
- **Ledger & Logic**: 83 supplier links are stored, but none of them is attached to a live product -
  the live catalogue's supplier field holds vendoor and target only.
- **The store's own copy** does not help either: 0 of 240 products carry a number with سم or cm, and
  the 197 that mention sizes only name the ladder («المقاسات: 41، 42، 43»).

**What would unlock the chest / waist / hips ticks:** a chart per product stored on the product row -
size, chest width, length, and waist and hips where they apply, in cm. Target's copy can be parsed
into it automatically; Vendoor's needs a person or a one-off pass per product, because the chart is
either free text, an image in a Drive folder, or absent. Until that exists the panel keeps to the
answers, the rule and the stock, and says so.


## Handover — cart quoted by variant, December 2026

**What it fixes.** The cart priced every line from its own saved copy of the product, while the order
charged the variant. When a product is replaced or merged in the admin the variant keeps its id but the
saved copy keeps pointing at the dead product, so a line could show one price and be charged another
(seen on shoe-990363: 450 on the line, 430 charged). The same saved copy decided whether the line was
still available, so those carts lost the line at checkout with "some products are no longer available".

**How it works now.** `quote_guest_order(items, governorate)` in `supabase/migrations/019_quote_guest_order.sql`
answers what the cart costs right now, keyed on variant id: it reads the variant, the product behind it and
`effective_product_price`, and returns each line's price, stock, live product id, slug and image. `POST
/api/cart/quote` serves it; the cart, the drawer, the cart page and checkout all read from it. On submit the
order path re-quotes and refuses with 409 `OZ_TOTAL_CHANGED` when the total moved, and the checkout re-quotes
and shows «الأسعار اتغيرت أثناء الطلب... لسه متسجلش أي طلب» without clearing the cart. The stock pre-check
finds the variant by its own id and falls back to the quote line, so a line whose saved copy is stale is
repriced rather than removed, and the order records the variant's own product id.

**Verified** on a branch preview against the production database: a cart whose saved copy pointed at the
dead product submitted at 430 with the right product recorded, and a mid-checkout price change produced the
refusal with the cart intact and no order created. Test orders are deleted with their items, status history
and customer row, and stock restored.

**Deploy order.** Merge only after the December sale window has closed and the live site is back on shelf
prices; the sale revert was verified first, then this branch was merged and checked on the live site with a
real cart.

**Separate job for later — migration history.** `supabase/migrations/` cannot rebuild a database from
scratch: it holds two `001`s, two `002`s and two `007`s, no `017`, and `001_hardening.sql` expects tables
that only exist in `supabase/schema.sql` (`public.admin_users`). A fresh clone therefore has no defined
order to run. The fix is a baseline dump of the current schema as `000_baseline.sql` plus a manifest that
names the order the remaining files were applied in, after which new migrations can be numbered normally.
Do this on a quiet day, not during a sale, and check the result against production before relying on it.

## Handover — variant-derived product claims, December 2026

Colour and size lines in product descriptions are derived from the product's actual variants, not trusted from free-text copy. Colours are taken from distinct, named variant colours; stock lines include only sizes whose variant quantity is above zero. This avoids advertising a colour or size that the customer cannot select, which can create a mismatch at delivery and raise cash-on-delivery refusal or return risk. When a colour is unclear in the supplier data, do not infer it: three products still need the owner's decision on the supplier colour: `جاكت جوخ كباسين`, `سويتشيرت ميلتون شتوي`, and `بوكليت كاردونية`.

The helpers live in `src/utils/productCopy.ts` (`getVariantColourLine`, `getVariantSizeLine`, and `stripVariantClaims`). `src/pages/ProductDetailPage.tsx` uses them to replace unsupported colour/size sentences with the variant-backed lines. `src/utils/constants.ts` supplies the existing localized colour names. When a claim is removed, the copy helper trims leftover edge punctuation and repeated spaces so a stray full stop does not appear before an English sentence in the RTL page layout.

The earlier catalogue audit found 93 descriptions needing cleanup across 241 products, with none becoming empty. That count predates the English-label extension and is an audit result, not a final post-extension count. No catalogue values, prices, or admin behavior were changed in this code patch.
