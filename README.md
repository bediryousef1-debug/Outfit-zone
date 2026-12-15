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

---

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
