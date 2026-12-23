# Home page to his target render - state and open work

Branch: `feat/home-reference-layout`, remote head 161e0d3, local commit 2baa01d on top.
NOT PUSHED: this environment has no git credentials. Pushing must go through the
GitHub web editor (paste file contents into `.cm-content`, commit to the branch),
as the earlier pushes on this branch were done.

Clone in use: `/workspace/oz-build` (node_modules symlinked from `/workspace/outfitzone-qa`).
Build: `npx vite build` (~105s). Serve: `NODE_ENV=production npx tsx server.ts` on :3000.
Hero slides must be stubbed from `data/hero_slides.json` on `/api/hero-slides` or the
hero does not render at all (currentSlide is null).

## What is already done (commit 2baa01d)

`src/pages/HomePage.tsx`, hero block replaced:
- Rounded bar inside the card's top edge: mark left, links centred, light pill right.
- Product thumbnail card with caption under the bar at the top left (0.7% / 10.3%,
  15.3% x 26.4%), new-collection tab beside it (16.5% / 10.3%, 15.6% x 6.9%) with a
  radial mask for the inward notch.
- Three real category pills at the top right (1.7% from the right edge, 10.3% down).
- Arabic paragraph mid left at 57%, free-shipping label mid right at 52%.
- Headline flush to the bottom edge at the left.
- Inner card at the bottom right, flush into the corner, rounded bottom corners only.
- Band: paragraph and arrow now sit beside the centred heading on lg, and underneath
  on small screens.

All hero containers carry `dir="ltr"`; `dir="rtl"` sits on text elements only.
Verified: no shape moves when the Arabic strings are replaced with much longer ones,
no horizontal scroll at 360 or 1440, zero console errors.

## Open work, in the order the parent gave

1. **Blank region below the band at both widths.** Hundreds of px of nothing between
   the marquee and the footer. Find the section that stopped rendering.
2. **Product cards were never converted.** Still the old white card with heart,
   جديد badge, red discount chip and size row. Target: light neutral panel, notch at
   the TOP RIGHT with the circular arrow button seated in it, photo, name plus a dark
   price pill at the bottom, staggered heights rather than a level row.
   `src/components/product/ProductCard.tsx` (shared with the products page).
3. **The circular arrow sits on the band heading** «قطع تُلبس». It belongs beside the
   paragraph. The absolute block added in the band is anchored `right-0 top-1/2`
   inside the `max-w-[36rem]` centred container, which overlaps the heading.
4. **Photo crop too tight.** Knees cut at 1440, shins at 360. The card height is
   viewport driven (`calc(100svh - 104px)`, min 480, max 860), which forces the crop;
   the card's aspect is the thing to change, not just object-position.
5. **At 360:** headline sits on the slide dots, thumbnail caption clipped
   («تصفح ال...»), category pills missing entirely.
6. **New-collection notch does not read** at any size. The mask is in the markup and
   invisible - the mask image is probably being clipped by the element's own
   `overflow-hidden`/`backdrop-blur` stack.
7. **Inner card at the bottom right** renders as a plain rounded rectangle; it should
   be rounded on the bottom corners only with straight top edges.

## Reference material

- Target render (his build): `/downloads/1000282264-764e7b82-608faa33.jpg`
- Reference spec sheet: `/downloads/1000282246-b533f3ed-faa80aa7.jpg`
- Phone sheet (RETRACTED by him, do not apply): `/downloads/1000282269-abb6d930.jpg`
- Latest crops: `/downloads/qa/app/full-{360,1440}.png`, `hero-{360,1440}.png`
- QA script: `/workspace/oz-build/qa-home.mjs` (geometry check + screenshots)

## Decisions from the parent (next run starts here)

1. **Push first.** Do it through the GitHub web editor before any other work. If the
   editor route eats the run, push only the two blocking fixes and leave the rest
   committed.
2. **Scope.** Build the home card as its own component. Do not touch the shared
   `src/components/product/ProductCard.tsx` - it also renders the products page.
3. Work the seven items in the order given. Item 1 (the blank region) and item 2 (the
   cards) are the blockers; nothing is shown to him before both are gone.
4. Item 6: if the mask cannot survive the `overflow-hidden` + `backdrop-blur` stack,
   stop forcing the mask and cut the notch with `clip-path` or a solid fill. It has to
   be visible on screen.
5. Item 4: change the card's aspect, not the crop. His render is not a viewport-filling
   card.
6. Delivery for each pass: 360 and 1440 full page, hero close-ups, and the direction
   check result.

## The push (blocking the preview he is waiting on)

Remote head on `feat/home-reference-layout` is still `161e0d3` (the pre-target hero).
The preview he has open therefore shows the old page.

Local commits to land, in order:
- `0a3bf5e` Home: piece cards carry their own bites
- `92d072b` Home: piece cards render with their bites, panels visible, skeletons collapsed

Ways that DO NOT work from this environment, checked:
- `git push`: no credentials, no helper, no token in env or config.
- `tools github`: read-only for content (get-file-content, search-code, issues, PRs).
  There is no create-or-update-file action.
- Pasting the user's source into a public paste service to fetch it from the browser:
  refused, it discloses private code.

Ways that DO work:
1. Anyone with credentials: `git fetch origin feat/home-reference-layout` in a clone
   that has the two commits, then `git cherry-pick 0a3bf5e 92d072b` and push.
2. Cloud browser + GitHub web editor, one file at a time. Push
   `src/components/home/HomePieceCard.tsx` FIRST (a new, unused file cannot break the
   build), then `src/pages/HomePage.tsx`. HomePage.tsx is ~60KB, which is more than one
   message of output, so it has to go in as several inserts at the cursor and then be
   verified by reading the file back from raw.githubusercontent.com.

## The reference is a 9:16 poster, and that decides the layout argument

His reference card measures 1.52:1. At a 1440 viewport that is 888px tall, and with
the 120px site header it does not fit an 800px screen. His own render cannot be
reproduced at full height on a real desktop display: the drawing is a phone-shaped
poster (the measurement sheet's own prompt text says "Create a modern 9:16 webpage
UI layout"), so the composition was drawn for a tall frame.

What that means in practice:

- 360 is the design, not a mobile afterthought. The hero is built to the wireframe at
  that width: tall card, photo filling it, inset gallery card top-left, new-collection
  tab beside it, category pills top-right, two lines of type bottom-left, inset
  preview card bitten into the bottom-right corner.
- Desktop is an adaptation of a portrait design. The photo becomes its own panel at
  the photo's own shape, and the viewport caps the card's height
  (`lg:max-h-[calc(100svh-186px)]`) with the aspect kept as a floor. The panel keeps
  his proportions; the viewport caps the height. That is a constraint of the drawing,
  not a defect in the build, and it is the honest answer the next time the desktop
  reads as "still far".

Geometry, so the numbers are on record: at 1440x800 the card is 1376x614. A 3:4
portrait photo at 88% of that height is 540 tall and 405 wide, 29% of the card. To
give the photo 63% of the card width at that height it has to be cropped to 1.61:1,
which cuts the head off. Widening the panel and keeping the whole photo cannot both
be true at a card height that fits the viewport.

## Push route that works

GitHub's upload page in the signed-in cloud browser, one file per directory, committed
straight to the branch:
`https://github.com/bediryousef1-debug/Outfit-zone/upload/feat/home-reference-layout/<dir>`
Then verify with `tools github get-file-content` and compare md5 against the built file.
The directory in the URL is what puts the file in the right place; the page itself has
no path field.

## Shipped: the wireframe is the home page (December 2026)

Merged to `main` as PR #69 (`01886fe`) with one follow-up commit (`74030d6`), live on
https://outfitzone-eg.vercel.app and verified there. Rollback anchors: `main` was `0beadb55` before
the merge; revert `74030d6` and `01886fe` to return to it.

The composition lives in `src/components/home/WireHome.tsx` with `src/styles/home-wire.css`; the page
file owns only the live data. The site header steps aside on `/` so the composition's own bar carries the
cart and the language switch. Geometry values and the deviations from the measurement sheet are in the
README's "Home page rebuilt to the owner's wireframe" section; the short version is that the sheet's numbers
are kept wherever they fit a real viewport and deviated only where they would leave ragged gutters or push
the hero below the fold, and each deviation is listed with its reason.

Open: the desktop hero photo needs a landscape image from the owner, because the live slides are portrait
and the desktop card is 1.85:1.
