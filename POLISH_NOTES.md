# FarmMarket Polish — feat/polish-professional (1 Dec 2026)

Branch theke neoa: GitHub main `811b312` + ei branch-er change. Zip extract kore age
localhost-e chaliye dekho, tarpor push/merge-er chinta koro.

## Update 2 — delivery partners + grouped nav (1 Dec 2026, raat ~22:30)

- **Delivery partner (Steadfast / Pathao / RedX / Paperfly):** age delivery mane
  shudhu nijer transporter chilo. Ekhon farmer (order accept korar por) order
  detail theke dui vabe delivery dite pare: (a) নিজস্ব ট্রান্সপোর্টার, (b) কুরিয়ার
  পার্টনার — partner dropdown + delivery charge (partner-er base fee theke auto
  fill, edit kora jay) + tracking ID. Buyer order-e partner-er naam, charge ar
  tracking ID dekhte pay. Eta **manual phase**: kono live courier API call hoy
  na — Steadfast/Pathao/RedX-er asol booking-er jonno merchant account + API key
  lagbe, sheta pore. Partner catalog admin manage kore: `/admin/delivery-partners`
  (add/edit/deactivate/delete; delete block hoy jodi kono order partner-ta use
  kore thake). Seed-e 4 partner thake (charge khali — admin boshabe, banano charge
  bosano hoyni). Order-er total_amount-e delivery fee add hoyni — fee shudhu
  record/display hoy; fee ke dibe (farmer na buyer) — sheta pore decide kore
  total-e add kora jabe.
- **Sidebar sub-category:** 22-ta item ek line-e chilo — ekhon group kora:
  ড্যাশবোর্ড (upore), বাজার, অর্ডার ও মেসেজ, আমার খামার, ডেলিভারি, টুলস, অ্যাডমিন.
  Section collapsible (shuru-te khola), khali group dekhay na. Duplicate "ডেলিভারি"
  label thik: `/logistics` ekhon "রুট পরিকল্পনা" (route planner), `/deliveries`
  "ডেলিভারি"-i ache. Desktop sidebar + mobile drawer — duitai eki group.
- **API (notun):** `GET /api/v1/delivery-partners` (public, active shudhu),
  `GET/POST/PATCH/DELETE /api/v1/admin/delivery-partners` (admin), assign-e
  `PATCH /api/v1/orders/{id}/assign` ekhon `{transporter_id}` **ba** `{partner_id,
  delivery_fee?, tracking_id?}` ney — duita ba konotai dile 422.

## Ki bodleche (update 1)

- **Sidebar duplicate shorano:** left navbar theke Profile + Notification bad — duitai
  header-e ache (bell icon + avatar dropdown). Route/page duita ekhono ache, shudhu
  sidebar theke shorano. Mobile bottom nav-er 5th button ekhon asol menu button.
- **Light / dark mode:** header-e sun/moon toggle (sidebar topbar + public header).
  Choice `localStorage`-e save thake. Main surface-gula (layout, dashboard,
  landing, marketplace, card, login) dark-e theme kora.
- **Dashboard-e "আমার পণ্য":** farmer dashboard-e tar nijer product-er section
  (card grid, max 4, "সব দেখুন" → আমার পণ্য page). Extra fetch nai.
- **Landing + footer (Bismillah-style):** footer ekhon kalo, 4 column
  (logo+mission / যোগাযোগ / explore / other links) + alada bottom bar.
  Contact-e email ache, **phone number nai — number dile add kore dibo**.
  Contact / FAQ / Privacy / Terms / Refund page notun banano.
  Featured grid 3→4 col, photo-tile category row, B2B (পাইকারি) section,
  trust strip-e live number, hero price card ekhon live cheapest listing
  (age hardcoded টমেটো ৳৩৮ chilo). Header-e boro pill search bar.
- **Login theke demo-account button shorano.** Seed account backend-e ache,
  UI theke shudhu button-ta geche.
- **Krishi Bondhu: Gemini → OpenRouter (free).** `backend/app/services/
  openrouter_assistant.py`, model `google/gemma-4-31b-it:free`, fallback
  `google/gemma-4-26b-a4b-it:free`. System instruction, template fallback,
  vision no-fabrication rule — shob ager moto. Key na thakle template
  mode-e cholbe (ageo tai hoto).
- **Forgot password: link-er bodle OTP.** ৬ সংখ্যার code, 10-min expiry,
  5 bar vul dile lock, code kokhono plaintext-e save hoy na.
  Flow: email → OTP (mail-e) → verify → notun password. `verify-reset-otp`
  endpoint notun; `reset-password` ager motoi. Alembic migration ache.
- **Prices page-er ডেমো badge + notice iccha kore rakha hoyeche** — oi price
  history synthetic seed data, asol dam bole chalano thik hobe na.

## Localhost-e run (Windows, tomar setup)

```bat
cd D:\Playground\zTest
git checkout -b feat/polish-professional
REM zip extract koro repo root-e (backend\..., frontend\... path thakbe)

REM backend
cd backend
D:\Playground\venv\Scripts\activate
pip install -r requirements.txt
REM logistics test-er jonno (optional): pip install -r requirements-ortools.txt
alembic upgrade head
REM .env-e add koro (free key: https://openrouter.ai/keys):
REM OPENROUTER_API_KEY=sk-or-v1-...
uvicorn app.main:app --reload --port 8000

REM frontend (notun terminal)
cd ..\frontend
npm ci
npm run dev
```

MySQL docker-compose diye chalale ager motoi; SQLite fallback-eo cholbe.

## Check korar list

1. Sidebar-e Profile/Notification nai; bell + avatar theke duita khole.
2. Sun/moon toggle-e dark mode; refresh dile choice thake.
3. Farmer dashboard-e "আমার পণ্য" section dekha jay.
4. Footer kalo, 4 column, /contact /faq /privacy /terms /refund khole.
5. Forgot password: mail-e 6-digit code ashe (Brevo) → verify → reset → login.
6. Krishi Bondhu: `/assistant/status`-e mode `openrouter` (key thakle),
   na thakle template reply dey.
7. `npm run build` + `pytest` — amar ekhane pass: frontend build + 169/169,
   backend 600 passed, 24 skipped.

## Janar moto

- 1-ta pre-existing test fail ache, ei change-er na: logistics optimize
  OR-Tools na thakle 503 dey (404-er bodle). `requirements-ortools.txt`
  install korle pass kore.
- Email verification-er link flow bodlayni (shudhu forgot-password OTP holo).
- Advisor (Anthropic) ar vision grading (sklearn/PyTorch) touch korini.

## Update 3 — v3 UI/UX overhaul (2 Dec 2026)

Bismillah Agro + GhorerBazar-er design dekhe puro UI/UX bodlano — leaf-green
(#1E7A4C) ekmatro accent, dark navy heading, warm cream (#FBF9F5) background,
kalo footer. Orange second accent hishebe ana hoyni.

- **Design system:** token-e lekha — ekhon ar ek-off hex colour nei (Button,
  Badge, StatCard, ErrorState shob token class). Off-palette nil badge bad —
  in-progress status ekhon marigold. Photo fallback shob jaygay (ProductImage:
  grey tile + naam, emoji/gradient nei); hero-o ekhon ProductImage use kore.
  Skeleton screen marketplace/landing-e.
- **Header (public):** shada uporer row (logo, 440px pill search, Track Order,
  Sign In) + niche sticky dark-green nav bar (category + site links). Uporer
  row scroll-e chole jay, dark bar atke thake. Mobile-e logo row, tarpor
  full-width search row.
- **Landing:** ekta photo-banner hero (380px, asol HTML headline), circular
  category tiles (~142px, chevron carousel), 5-col featured grid, B2B +
  How-it-works ekta slab-e, trust strip-e shudhu asol count (live products,
  district, verified sellers — kono vanity stat nei).
- **Product card:** shada card, 8px radius, halka shadow; naam 16px (2 line),
  dam bold dark; weight badge upore-dan (shada pill); "নতুন এসেছে" pill
  (shudhu 14 diner moddhe list hole — created_at theke); Order button shada +
  leaf border (~44px). % OFF / Best Selling pill nei — old-price ba sales
  data nei, tai banano hoyni. Card-e stock dekhay na (detail page-e ache).
- **Marketplace:** toolbar (Sort By, per-page 12/24/48, "Showing 1–12 of N"),
  pagination, 5-col grid (xl), mobile-e filter collapse.
- **Product detail:** dam bold row (photo-r upor pill uthay deoa), seller chip
  (naam + verified badge + district), qty stepper (order modal-e preset hoy),
  2x2 action (Order / Offer / Message full-width), Description / Reviews tab —
  Reviews-e shotti empty state (0 review, banano review nei). Delivery
  section-e 4 partner (naam, coverage, COD, fee ba "অ্যাডমিন নির্ধারণ করবেন").
- **Buyer dashboard:** duplicate stat bad — backend ekhon `delivered_orders`
  dey (age `recent_orders` == `total_orders` chilo). Delivery summary strip,
  order-e delivery status + partner + tracking + fee, khoroch-er total,
  price watchlist (Bangla crop/hub + up/down %), recommended products,
  demands list (কেজি unit-e). Email-verification banner ager motoi.
- **Farmer dashboard:** pending-action count, earnings total, delivery summary,
  "আমার পণ্য" auto-fill grid (1-ta product-eo 75% khali thake na), quick
  stock/price edit, market-vs-my-price insight (hub-er naam Bangla-e, match
  na hole section dekha jay na — banano dam nei), recent order-e inline
  Accept/Reject.
- **Prices page:** history table-e up/down change column (ager point-er
  tulonay; 6–8 din gap hole "গত সপ্তাহের তুলনায়", na hole "আগের পয়েন্টের
  তুলনায়"; synthetic change-e demo note thake). Hub/crop Bangla, "down" →
  "কমেছে", model id (sklearn-...) ar dekha jay na. Freshness ekhon absolute
  date — market day + record-er tarikh alada kore. Mobile-e table-er bodle
  stacked card. Map load na hole Bangla fallback message.
- **Delivery UX (buyer):** order list-e delivery status + partner + tracking
  link (partner-er website thakle asol link, na thakle plain text — tracking
  URL banano hoyni); order detail-e 5-step timeline stepper (Bangla label),
  fee + "আনুমানিক মোট" (display-only — total_amount bodlayni), courier
  website link, COD/coverage/per-kg fee jekhane data ache shekhane dekha jay.
- **Sidebar:** prottek role-e prottek group-e kompokkhe 2-ta item — ব্যাচ
  টুলস-e, `/logistics` shudhu transporter+admin.
- **API change (2-ta, choto):** (1) buyer dashboard `GET /api/v1/dashboard`
  ekhon `recent_orders`-er bodle `delivered_orders` dey (delivery_status ==
  "delivered" count). (2) `GET /api/v1/products` list-e ekhon `created_at`
  dey (New Arrival pill-er jonno; detail endpoint-e age thekei chilo).
- **Ja kora hoyni (jene rakho):** cart banano hoyni (single-item order modal
  ager motoi); payment method (bKash/Nagad/COD) footer-e dekhano hoyni —
  order flow-te kono payment selection nei, tai badge bosano shotti hoto na;
  photo Unsplash theke ashe — sandbox-e load hoyni (curl-e 200 ashe, asol
  browser-e cholbe); "০ জন যাচাইকৃত বিক্রেতা" — seed-e keu verified na, tai
  0 dekhay (asol data).
- **Test:** frontend build + 170/170 pass; backend 609 passed, 24 skipped,
  1 pre-existing fail (OR-Tools logistics test, ageo chilo).

## Update 5 — v5 cart bug (stale-schema) + COD only (2 Dec 2026)

Maruf v4 test kore bollen: cart-e add + quantity barle count bare, kintu
KONO order place hoy na. Cart-er code-e bug chilo na — karon-ta chilo
DATABASE-er schema.

- **ROOT CAUSE (ek line-e):** Maruf-er localhost DB `orders.payment_method`
  column chara purono schema-e chilo — v4-er migration `e7f3a1b9c2d4` kokhono
  apply hoyni — tai prottek POST /api/v1/orders 500 korto.
- **Keno migration apply hoyni:** `seed_demo.py` (`Base.metadata.create_all`)
  diye banano DB-te `alembic upgrade head` choltei pare na — prothom
  migration-i `CREATE TABLE categories`-e more ("table categories already
  exists", exit 1). Tai v4-er column kokhono asheni, othocho app thik moto
  boot hoto — cart (shudhu localStorage) cholto, kintu order create, order
  list AR buyer dashboard — tin-tai 500 ("table orders has no column named
  payment_method"). Drawer-e "Internal server error" dekhaito, kintu karon
  bojha jeto na. Fresh DB + fresh build-e (sandbox) Maruf-er exact flow
  (add → qty+ → checkout COD) prothom thekei kaj korto — bug-ta code-e na,
  Maruf-er DB-te chilo. Eta proman kora hoyeche: purono-schema DB-te COD
  shoho O chara — duibhabi 500; fresh DB-te 200.
- **Fix (code):** backend ekhon startup-e live schema check kore
  (`validate_live_schema`, `backend/app/main.py`): model-er kono column
  DB-te na thakle app boot-i hobe na — porishkar RuntimeError debe kon
  column nei + recovery command shoho. Ar kokhono chupchap 500 diye
  checkout bhangbe na. Test: `backend/tests/test_schema_guard.py` (4 test).
- **RECOVERY — Maruf-er localhost-er jonno (Windows):** age check koro
  column ache kina — SQLite hole: `sqlite3 farmmarket.db "PRAGMA
  table_info(orders);"` (payment_method khujo); MySQL hole: `SHOW COLUMNS
  FROM orders LIKE 'payment_method';`. Na thakle:
  ```bat
  cd D:\Playground\zTest\backend
  D:\Playground\venv\Scripts\activate
  alembic stamp c9d8e7f6a5b4
  alembic upgrade head
  ```
  (`alembic current` jodi age thekei `c9d8e7f6a5b4` dekhay, tahole shudhu
  `alembic upgrade head`-i jothesto. `alembic upgrade head` eka kokhono
  chalale hobe na — create_all DB-te ota "table already exists" diye
  more.) Tarpor backend restart — checkout cholbe. Eta sandbox-e
  purono-schema DB diye proman kora: stamp+upgrade-er por COD order 200.
- **COD only:** checkout-e ekhon shudhu Cash on Delivery — bKash/Nagad
  cart drawer, OrderModal, ar footer badge theke bad. Ekta method bolei
  selector nei — "Payment method: Cash on Delivery" lekha thake. Backend:
  notun order-e shudhu `cod` (bkash/nagad/rocket → 422). Purono order-e
  jader payment_method bkash/nagad ache, tader kichu bodlayni — kono
  migration nei, kono row rewrite nei (UI-te payment_method kothao
  dekhanoi hoy na, tai display bodlayni).
- **Verification (v5):** frontend `npm run build` pass + `npm test`
  200/200 (27 file); backend pytest 621 passed, 24 skipped, 1 fail —
  shudhu purono OR-Tools test `test_plan_and_optimize_unknown_hub_404`
  (ortools venv-e nei, ageo chilo). Live smoke (throwaway SQLite + seed,
  backend :8003, built SPA): Maruf flow (add → qty+ → checkout COD →
  order #1, payment_method=cod, buyer orders-e dekha jay) + logged-out
  checkout (sign-in prompt, kono order POST na) + 2-product cart (order
  #2, #3) + detail Buy Now → checkout COD (order #4) + footer-e shudhu
  "Cash on Delivery" badge — 15/15 check pass. Stale-schema guard-o
  proman kora: purono DB-te backend boot-i hoy na (porishkar RuntimeError),
  stamp+upgrade-er por COD order 200, bkash 422.
- **Ekta jinish jene rakho (v5-er scope-er baire):** `OrderModal.tsx`
  ekhon ar kothao mount hoy na — kono page/component eta render kore na
  (v4-e ProductDetail-e ADD TO CART + BUY NOW ase; BUY NOW cart checkout-e
  jay). Tar payment selector COD-only kora hoyeche + unit test ache,
  kintu live-e modal-ta dekha jay na. Modal-ta abar jodi chai, seta
  ProductDetail-er kaj — onno agent-er scope.
- **Ja kora hoyni (jene rakho):** checkout failure-er message ager motoi
  dekhay (v4 thekei chilo: kon line fail holo + API-r asol karon); stale
  DB-te ekhon ar 500-r bodle startup-ei porishkar karon dekhabe.

- **UI clean-up (v5, eki round):** (a) Unsplash photo URL shob-gula curl-e
  200 — grey tile-ta sandbox-er artifact chilo, kintu fallback-tai AI
  feel dito — ekhon designed fallback (cream tile + orange-tinted
  circle-e leaf mark + naam). (b) Trust strip-e 0-count card ar dekhay na
  ("০ জন যাচাইকৃত বিক্রেতা" bad). (c) Shopping page
  (landing/marketplace/product detail/prices/weather) ekhon shob shomoy
  public top-nav layout-e — logged-in thakleo dark sidebar ashe na;
  sidebar shudhu dashboard/app page-e. Eta-i "বাজার"-e click korle
  page left-e sore jaoar karon chilo — route level-e thik kora hoyeche
  (AppLayout `lg:pl-64` vs PublicLayout `max-w-7xl`); ekhon logo x=104
  ar content left edge x=80 — landing ar marketplace-e ekdom ek.
  Navbar-r prottek item asol jaygay jay (category → filtered
  marketplace, বাজারদর → /prices, Track Order → /orders ba /login,
  Cart → drawer). (d) Choto polish: product detail-e district duibar
  dekhato (pill bad), order-detail stepper label wrap (nowrap), 390px-e
  2px overflow (Topbar gap/padding), footer mission text clip
  (max-w-xs bad).
- **New Arrival pill — ekhon shotti meaningful:** ager 14-diner rule-e
  seed-er 10-ta product-ei pill uthto. Ekhon shudhu newest 4-ta
  (created_at desc, tie-break id desc) — parent (Landing/Marketplace)
  `newArrival` prop hishebe dey, Best Selling-er motoi; prop na thakle
  3-diner fallback. Marketplace-e ekhon exactly 4-ta pill.
- **Guest cart:** Add to Cart age shudhu buyer dekhte peto — logged-out
  user cart-i bhorti korte parto na. Ekhon guest-o add korte pare
  (Offer shudhu buyer-er); checkout-e sign-in prompt ashe, kokhono
  chupchap fail hoy na.
- **OrderModal DELETED (uporer "mount hoy na" paragraph-ta ekhon purono):**
  v5-e modal-ta tule deoa hoyeche (`OrderModal.tsx` + test + dead
  `orderNow` key) — ProductDetail BUY NOW-i single-item path (add →
  cart checkout), tai duita checkout rakhar mane chilo na.
- **"কার্টে যোগ করুন" button ekhon ek line-e** (whitespace-nowrap,
  h=44) — age du line-e bhangto.
- **Final verification (coordinator, shob nije chaliye):** frontend
  build pass + `npm test` 199/199 (26 file — order-modal test file-ta
  delete hoyeche); backend pytest 620 passed, 25 skipped, 1 fail —
  shudhu purono OR-Tools test `test_plan_and_optimize_unknown_hub_404`
  (ortools venv-e nei). Live smoke (throwaway SQLite + seed, backend
  :8003, built SPA, script `/tmp/fm-v5-final.mjs`): **30/30 check pass**
  — Maruf flow (add → qty+ ৳৫৫→৳১১০ → checkout COD → order #4,
  buyer orders-e dekha jay), 2-product cart (order #5, #6), guest
  add → checkout-e sign-in prompt (kono order POST na), landing →
  Bazar alignment (logo/content edge ek), New Arrival exactly 4,
  button ek line, footer-e shudhu Cash on Delivery, desktop 1440px +
  mobile 390px — landing/marketplace/product/orders — shob page-e zero
  horizontal overflow. Stale-DB guard-o nije proman kora: payment_method
  column chara DB-te backend boot-i hoy na (RuntimeError-e column-er
  naam + recovery); `alembic stamp c9d8e7f6a5b4` → `upgrade head`-er por
  COD order 200, bkash 422. Screenshots `~/workspace/farmmarket-v5-shots/`
  (v5-d-landing, v5-d-marketplace[-loggedin], v5-d-cart-drawer,
  v5-d-checkout, v5-d-orders, v5-m-*).

## Update 4 — v4 full GhorerBazar style + cart (2 Dec 2026)

Maruf bollen "fully ghorerbazar style ui koro" + cart chai + hero image bodlate.
V3-er Bismillah blend bad diye ekhon puro GhorerBazar system: orange
(#F48721) ekmatro action accent, dark-green (#041F1E) nav, cream (#FBF9F5)
background shob page-e ek, shada footer.

- **Colour system:** token-e `ghorange #F48721`, `savegreen #34BE82`,
  `navgreen #041F1E`, `ink2 #222831` jog. Dam, Add to Cart button/border,
  View All link, active state, focus ring — shob orange. Leaf-green primary
  accent hishebe ar nei (dark nav/hero panel/success-e green thake). Dark mode
  chalu ache.
- **Hero image:** Unsplash hotlink bad — ekhon local asset
  `frontend/public/images/hero-bazar.jpg` (2048x1152, ~492KB, generated
  photorealistic bazaar stall: aam, kola, tomato, morich, piyaj, shak —
  text/logo/mukh nei, bam dik shanto jate headline pore). `HERO_PHOTO`
  ekhon `/images/hero-bazar.jpg`.
- **Header:** shada uporer row + sticky dark-green nav (chevron dropdown),
  dan dik-e Track Order, Sign In, Cart icon (orange count badge). Mobile-e
  hamburger drawer menu + cart thakle niche sticky cart bar.
- **Footer:** kalo theke shada 5-column (brand + asol contact, Information,
  Shop By, Support, Consumer Policy) + niche text badge: Cash on Delivery,
  bKash, Nagad — shudhu ei 3-ta, karon checkout ekhon ei 3-ta record kore
  (Rocket/Visa/Mastercard deoa hoyni — claim shotti hoto na).
- **Product card:** dam bold orange; Save pill / % OFF nei (old-price data
  nei); "Best Selling" pill shudhu asol order data theke — backend ekhon
  product-e `sold_count` dey (live order-er quantity-r jog; cancel/reject
  bad), top 5 seller-e pill; "নতুন এসেছে" ager 14-diner rule-e. Star/sold
  count nei.
- **Landing:** section spacing 64px, heading + choto orange underline +
  orange "সব দেখুন →"; featured grid-e LOAD MORE (10-ta kore).
- **Marketplace:** bam dik-e filter sidebar (category checkbox, orange
  price-range slider + min/max, district checkbox, New Arrival flag, Clear
  filters — shob asol filter-e jukto); toolbar (Sort By, 12/24/48, "Showing
  1–N of M") + pagination.
- **Product detail:** dam bold orange 24px, qty stepper, ADD TO CART (solid
  orange) + BUY NOW (dark green); Offer/Message niche secondary link hishebe
  ache (asol feature, tai bad deoa hoyni). Delivery section ager motoi.
- **Cart (notun):** CartContext + localStorage (`fm_cart`): add/remove/qty
  (stock-er beshi na), subtotal, count. Dan dik theke slide-in drawer (thumb,
  dam, stepper, remove, subtotal, Checkout). Checkout-e delivery address +
  payment method (Cash on Delivery / bKash / Nagad — record hoy, kono real
  gateway nei). Login chara checkout hoyna (sign-in prompt). Checkout-e
  prottek cart line-er jonno alada order hoy (ager POST /api/v1/orders
  diyei); success-e order number dekhay, cart khali hoy; kono line fail
  hole sheta cart-e theke jay. Backend: orders-e nullable `payment_method`
  column (migration `e7f3a1b9c2d4`, head ekta-i); order-create-e validate kore
  (cod/bkash/nagad chara 422), detail + list-e ferot dey. OrderModal-eo
  eki 3-ta payment option jog hoyeche (default COD). Offer-accept
  order-e payment_method NULL thake (oi flow-te payment nei).
- **Ja kora hoyni (jene rakho):** guest phone-number tracking banano hoyni
  (Track Order ager motoi /orders-e jay, login lage); /cart page nei
  (drawer + checkout-i jothesto); wishlist nei.
- **Test:** frontend build + 200/200 pass (27 file); backend 628 passed,
  14 skipped, 0 failed (OR-Tools fail-ta ebar asheni — venv-e ortools
  install chilo). Live smoke (throwaway SQLite + seed, backend :8003 theke
  built SPA): cart add → bKash diye checkout → order #1 toiri
  (payment_method=bkash) → buyer orders-e dekha jay; Playwright 18/18
  check pass, desktop 1440px + mobile 390px — landing, marketplace,
  product, cart drawer, checkout, orders, order detail — shob page-e zero
  horizontal overflow; hero photo asol-e render hoy.

## Update 6 — v6 GhorerBazar-grade + production-ready (2 Dec 2026)

Audit → build → verify, tin dhap: audit-e P0 4-ta, P1 8-ta, P2 7-ta pawa jay;
shob fix kora hoyeche; verify-e verdict **ship-with-fixes** (1 Medium + 3 Low —
Low 3-ta coordinator nije fix koreche, Medium-ta Maruf-er decision-er jonno
khola ache, niche dekho). Kono vulnerability paini (scan kora hoyeche).

- **P0-1 blank delivery address:** backend `OrderIn.delivery_address`-e
  `min_length=5` + strip validator (khali / space / 2 okkhor → 422); frontend-e
  Place Order disabled thake jotokkhon address 5 okkhor na hoy + inline error.
  Regression test ache (backend + frontend).
- **P0-2 dark-mode logo:** `brand.tsx`-e wordmark-e `dark:text-paper` — dark-e
  "Farm" ar invisible na (live-e computed color `#EDEBE3`).
- **P0-3 guest add-to-cart detail page-e:** marketplace card-er moto detail
  page-eo guest qty stepper + ADD TO CART + BUY NOW pay; BUY NOW → checkout,
  logged-out hole sign-in prompt (chupchap fail na).
- **P0-4 checkout-e price revalidation:** checkout khullei prottek line-er
  live price + stock refetch hoy — dam bodle gele notun subtotal + notice,
  sold-out line drop hoy, qty clamp hoy. Success screen-e ekhon per-order
  total dekha jay (age shudhu number chilo).
- **P1:** hero CTA-r double arrow bad (`→` string theke gelo, icon thaklo);
  sold-out state ("স্টক শেষ" pill card-e + disabled button detail-e);
  backend API error Bangla-e map hoy (`apiErrorMessage` — "Not your order"
  ityadi, ojana message ager motoi raw ashe); farmer/transporter/admin-er
  jonno detail page-e role hint; clear-cart-e inline confirm ("সব মুছবেন?");
  partner-er `base_fee` null hole assign form-e fee warning + Assign disable
  (admin link shudhu admin dekhe); backend suite flaky chilo — ekhon
  per-process test DB (`FM_TEST_PID`), duibar porpor green; mobile sticky
  cart bar-er jonno footer-e spacer (footer content ar chapa pore na).
- **P2:** font self-hosted (`@fontsource/sora`, `hind-siliguri`, `inter` —
  Google Fonts CDN link bad, `dist`-e kono `fonts.googleapis` ref nei);
  stat strip ekhon plain tinted tile (content card-er moto shadow/border
  ar nei); sidebar/drawer group label sentence-case (ALL-CAPS bad);
  `sendResetLink` key → `sendOtpCode` (flow OTP, naam-ta vul chilo);
  Prices page-e demo dam whole taka (৳৭৯.২৯ → ৳৭৯, display shudhu);
  production + mailer configure na thakle app boot-i hobe na (fail-closed,
  schema guard-er moto — dev/test-e kono effect nei).
- **Token sprawl:** `ink2`, `navy`, `surface`, `savegreen`, `--fm-scroll`
  retired; `leaf` shudhu success-e, `mint`/`sand`/`marigold` document kora;
  focus ring ekhon orange.
- **Verify-er Low 3-ta (coordinator fix):** revalidation dedupe key-te qty
  jog + checkout chharle reset (qty bodle stale subtotal dekhaito na);
  price change-e `products` query invalidate (detail page-er dam ar cart-er
  dam milbe); test tmp dir leak — child `python -c` process-er dir
  `atexit`-e clean hoy (full run-er por 0-ta dir thake).
- **OPEN — offer-accept path-e ekhono blank address-e order hoy (Medium,
  verify):** offer accept korle `Order` shorashori banano hoy, `OrderIn`
  validator-er moddhe diye jay na — tai `delivery_address=""` niye order
  toiri hoy, courier-er kache thikana thake na. Eta v6 regression NA — age
  thekei chilo. Fix-er jonno product decision dorkar: (a) offer korar
  shomoy-i delivery address collect kora, ba (b) address blank thakle
  delivery assign block kora. Maruf decide korle porer round-e hobe.
- **Test:** frontend build pass + `npm test` **212/212** (28 file, +13 notun
  regression test); backend pytest **630 passed, 24 skipped, 1 fail** —
  shudhu purono OR-Tools test `test_plan_and_optimize_unknown_hub_404`
  (build-er duibar + verify-er ekbar + coordinator-er final — tinbar ek-i
  result). Live smoke: coordinator **14/14** + verify **22/22** — Maruf
  flow (add → qty+ ৳৫৫→৳১১০ → checkout COD → order, buyer orders-e dekha
  jay), blank address 422 (API + UI), guest detail cart, price revalidation
  (৳৪০→৳৬৫ refresh), zero horizontal overflow 1440/768/390, zero console
  error. Screenshots `~/workspace/farmmarket-v6-shots/` (14-ta — nije dekha
  hoyeche: landing light+dark, marketplace, product guest, cart drawer,
  checkout, order success, orders, farmer dashboard, prices, mobile
  landing/marketplace/product/footer-bar).
- **Choto ja jene rakho:** seed-er product photo sandbox-e fallback tile
  dekhay (Unsplash sandbox-e block — asol browser-e photo ashe); seed-er
  shob product notun bole "নতুন এসেছে" pill onek card-e; mobile hero
  headline photo-r upor 3 line-e bhangey; category nav mobile-e scrollable
  (dan dik-e "অন্যান্য" kata dekha jay, scroll korle ashe).
- **RECOVERY — v5-er motoi:** Maruf-er localhost DB-te age `alembic stamp
  c9d8e7f6a5b4` → `alembic upgrade head` korte hobe (Update 5 dekho) —
  na korle checkout 500 dibe. Zip-e shudhu code; DB/bundle kora hoyni.

## Update 7 — v7 visible fixes + GhorerBazar layout (2 Dec 2026)

Maruf v6 chaliye bollo "kono improvement e to nai" — v5 vs v6 landing
screenshot pray ek-i chilo (v6 chilo logic hardening, chokhe pore na).
Tai v7 shudhu visible jinish: ja chokhe dekha jay, tai bodleche. GhorerBazar
audit (desktop 1919px, homepage + Honey listing + Honey Nuts product page)
theke layout map kora hoyeche — header, category nav, card, listing filter,
product page, footer — jotota FarmMarket-er data model-e sombhob.

- **Chobi (sobscheye boro issue):** Rice chilo ranna kora fried rice-er
  chobi, Jute chilo bona kapor, শস্য circle-eo oi ranna bhaat, Banana chilo
  golapi studio background-e ekta khosa charano kola. Char-ta-i bodle
  notun LOCAL photorealistic chobi (hero-r moto bazaar style): kacha chal
  bosta-y, pater aash + gach, bazar-er kolar chhora. Aro 6-ta (tomato,
  potato, onion, mango, brinjal, chili, cauliflower) thik chilo — oi
  chobi-guloo ekhon local (`frontend/public/images/crops/`, 10-ta, ~880KB).
  TRAP fix: Maruf-er DB-te purono Unsplash URL save kora chilo — shudhu
  seed bodle hoto na. Tai duita layer: (1) migration `8f7e6d5c4b3a`
  (niche dekho), (2) frontend `resolveProductImage` purono Unsplash ID
  chine local chobi-te map kore, onno kono remote URL ignore kore.
  Built output-e grep kore dekha: `unsplash` / CDN kichu nei.
- **Bangla naam:** product-er naam ekhon shob jaygay Bangla (card,
  detail, cart, checkout, orders) — English shudhu detail-e choto
  secondary line. Migration purono English row-gulo-ke Bangla kore
  (Tomato→টমেটো, Rice→চাল, Jute→পাট, ityadi) + description-o puropuri
  Bangla ("Illustrative demo listing" ar nei). Migration na chalaleo
  frontend display map-e Bangla dekhay.
- **Detail page:** related products row (eki category, nijeke bad diye,
  max 4); Reviews tab-er khali "0" bad — ekhon "এখনো কোনো রিভিউ নেই"
  (kokhono fake review na); delivery-partner card bad (delivery charge
  shudhu checkout-e thake, GB audit onujayi); BUY NOW ekhon solid orange.
- **Hero:** "বাজার ঘুরে দেখুন" ekhon `/marketplace`-e jay (scroll na);
  hero ekhon two-column split — bam-e auto-rotating carousel (dot +
  prev/next), dan-e static promo banner.
- **Card-e seller:** prottek card-e "বিক্রেতা: <naam> · <jela>" dekhay.
- **Footer:** kata line thik — "কৃষকের ফসল সরাসরি ক্রেতার কাছে পৌঁছে
  দেওয়া — ন্যায্য দাম, যাচাইকৃত কৃষক, আর প্রতিটি ব্যাচের স্বচ্ছ ইতিহাস।
  খুচরা ও পাইকারি — দুই ধরনের ক্রেতার জন্যই FarmMarket পাশে আছে।"
  Dark-green 5-column footer, email hasanmaru095@gmail.com, COD-only
  payment badge — kono phone nei (Maruf ekhono dey ni, banano hoy ni).
- **Sidebar BAD:** bam-er navigation sidebar puropuri tule dewa hoyeche
  (dashboard, app page, marketplace — kothao nei). Navigation ekhon
  top-only: header (logo, search, cart, account) + dark-green category
  nav row. Dashboard-gulo top nav + in-page card/tab-e cholbe. Listing
  page-er LEFT FILTER COLUMN KINTU ACHE (GB audit-e dekha geche listing-e
  filter column thake — ~300px: category + count, price slider, district,
  New Arrival). Mobile-e filter collapsible panel.
- **Cart badge:** badge ekhon DISTINCT product goney, moat quantity na.
  1kg tomato add kore qty+ korle badge 1-i thake; notun product add
  korle 2 hoy. Mobile sticky bar-eo eki niyom. Regression test ache.
- **Delivery charge (Maruf-er niyom, buyer checkout-e dey):** Dhaka ৳৭০,
  Dhaka-r baire ৳১২০, 5kg porjonto; 5kg-r beshi hole proti extra kg-te
  +৳৫ (7kg Dhaka = ৳৮০). Checkout-e zone selector ("ঢাকার মধ্যে" /
  "ঢাকার বাইরে"), cart-e estimate + checkout-e full breakdown (মোট +
  ডেলিভারি চার্জ = সর্বমোট). Fee SERVER-side hisab hoy (zone + live
  cart weight) — client-er pathano fee kokhono trust kora hoy na.
  Ek checkout-e ONE fee: order hoy proti line-e ekta kore, shobai eki
  `checkout_id` pay, fee thake SHUDHU prothom order-e; `total_amount`
  proti line-er motoi thake. Weight: kg-unit line-er quantity jog hoy;
  onno unit (piece/quintal/ton) proti unit 1kg dhora hoy — eta
  documented approximation (catalogue-e proti unit-er ozon nei).
  Endpoint: `POST /api/v1/orders/checkout` (atomic — kono line fail
  korle kichui order hoy na), `GET /api/v1/delivery-fee` (quote, display
  shudhu). **Eita diye "delivery fee ke dibe" prosno-ta resolve holo —
  buyer checkout-e dey. Maruf jodi onno kichu bujhiye thake, bolle
  bodle dewa hobe.**
- **Track Order ekhon asol-e kaj kore:** `/track` page. Login kora
  user nijer order-gulo dekhe (status timeline + courier tracking link).
  Guest order ID + phone diye khunjte pare — checkout-e phone field
  jog hoyeche (11-digit BD mobile, +880 form-o chole), order-e store
  hoy. Bhul ID ba bhul phone — duita-tei eki generic "not found"
  (onno karo order enumerate kora jay na). Track endpoint public bole
  30/min/IP rate limit ache (verify-er por jog kora).
- **100% Bangla (Bangla mode-e):** button, label, placeholder, validation,
  error, empty state, toast, pagination, unit (কেজি), payment text
  ("Cash on Delivery" → "ক্যাশ অন ডেলিভারি"), section heading, footer,
  loading text — shob Bangla, dam/poriman Bangla digit (০-৯). Brand naam
  FarmMarket thake. EN mode-e shob English (UI string; store kora
  description ar seller-er naam je bhashay lekha, shei bhashay-i thake —
  data, UI copy na). Live scan: landing/marketplace/product/track/
  dashboard/cart/checkout — 1280 + 390 — Bangla chara shudhu proper
  noun (seller/buyer-er naam, email, "Banana" secondary line) pawa
  geche; ekta leak dhora porechilo ("Khulna demo market") — fix kora
  hoyeche (`marketNameLabel`: "খুলনা ডেমো বাজার").
- **Loading:** hero + product image-e leaf-mark skeleton (pulsing cream
  tile) — ar kokhono blank rong-er rectangle dekhay na. Product image
  ekhon eager load (catalogue 10-ta local chobi, ~880KB): lazy chilo
  bole full-page screenshot-e nicher card-gulo leaf dekhachilo — ekhon
  shob chobi-i ashe.
- **GB layout (audit onujayi):** header row 1 sada (~88px, search pill,
  Track Order / Sign In / Cart / More), row 2 dark-green category nav;
  floating orange cart pill (dan edge, count + subtotal), back-to-top
  button; homepage section order — hero split, Featured Categories
  (centred, gol chobi), Top Selling (horizontal card, shudhu asol
  `sold_count >= 1` thakle — fresh demo DB-te section-ta ashe na, fake
  na), category carousel row (5 per row + VIEW ALL), Just For You grid
  (5 per row + LOAD MORE), B2B slab, trust strip (shunno count-er card
  bad). Card: sada, gol, halka shadow; dam BOLD ORANGE; Add To Cart
  sada/orange border. **Bad dewa hoyeche (data nei bole):** testimonials
  (fake quote/star kokhono na), Our Brands, Combo Deals, WhatsApp/Call
  order link (phone nei), Wishlist, chat button.
- **v6 logic okkhoto ache:** COD-only, address gate (backend min 5 +
  frontend disabled), checkout price/stock revalidation, mailer
  fail-closed, schema guard, self-hosted font, dark mode, delivery
  partners manual phase.
- **Code-reviewer pass (diff-er upor):** 3-ta finding pawa geche, 3-tai
  fix: (1) migration kono farmer-er nijer "Rice" naam-er listing-er
  description-o bodle dichchilo — ekhon shudhu purono demo marker
  ("Illustrative demo listing") thaka row-r description bodlay; (2)
  public track endpoint-e rate limit chilo na — 30/min/IP jog; (3)
  client-er `cartWeightKg` unit-er case dekhto na ("KG" hole quote ar
  charge milto na) — ekhon server-er motoi lowercase kore. Float-dust
  fee, route shadowing, checkout atomicity check kora hoyeche — kono
  somossa pai ni (200k random trial-e 5kg dust case 0-ta).
- **Test:** frontend build pass + `npm test` **239/239** (30 file, v6-er
  212 + 27 notun); backend pytest **646 passed, 14 skipped** (v6-er 630
  theke +16 — notun checkout/fee/track/migration test; OR-Tools-er
  purono 1-ta fail `test_plan_and_optimize_unknown_hub_404` ager motoi
  ignore kora, alada file-e ache). Live smoke (production build +
  preview + purono v6 seed diye banano DB → migration → verify):
  Maruf flow (add → qty+ → COD checkout → buyer orders-e order) +
  fee quote Dhaka 5kg=৳৭০ / 7kg=৳৮০ / baire 5kg=৳১২০ / 7kg=৳১৩০ /
  5.5kg=৳৭৫ + guest track (thik phone-e 200, bhul phone/id-te eki
  404) + client-er pathano fee ignore hoy. `check_ui.mjs` 375 + 1280:
  landing/marketplace/product — 0 console error, 0 overflow, focus
  shob visible. Screenshots `~/workspace/farmmarket-v7-shots/` (13-ta —
  nije dekha hoyeche: landing, marketplace, product, cart drawer,
  checkout, order success, dashboard, track, mobile landing/marketplace/
  product). v6-er sathe tulona korle ek nojore-i alada dekha jay.
- **Choto ja jene rakho:** EN mode-e product-er description Bangla-i
  thake (store kora data — English description data model-e nei);
  price filter-er min/max input-e browser-er number field bole Latin
  digit dekhay (label-e Bangla ৳১৮০); "মোট ব্যয়" stat-ti line total-er
  jogfol (delivery fee alada kore prottek order row-e dekhano hoy);
  quintal/ton unit-er ozon 1kg/unit dhora hoy (Maruf-er niyom onujayi —
  2 quintal asol-e 200kg, kintu fee hobe 2kg-r moto; jodi bodlate hoy,
  unit-onujayi ozon table lagbe).
- **RECOVERY — v6-er motoi, head bodleche:** Maruf-er localhost DB-te
  age `alembic stamp c9d8e7f6a5b4` → `alembic upgrade head` korte hobe
  (Update 5 dekho) — ekhon head `8f7e6d5c4b3a`. Na korle checkout 500
  dibe + purono English naam/chobi dekhabe. Zip-e shudhu code;
  DB/bundle kora hoyni.

## Update 7 — fix (2 Dec 2026, raat ~23:40)

Verify-er FIX-LIST verdict chilo: v7 visibly + functionally done,
kintu EKTA jinish shipping block korto — migration recovery. Sheta +
3-ta choto nit ei round-e thik kora hoyeche.

- **Migration recovery — age bhanga chilo, ekhon kaj kore (BLOCKER):**
  seed diye banano DB-te (`seed_demo.py`, create_all) documented
  recovery `alembic stamp c9d8e7f6a5b4` → `alembic upgrade head`
  `e7f3a1b9c2d4`-e `CircularDependencyError` diye morto
  (payment_method column create_all DB-te age thekei ache, ar batch
  re-add chok korto), DB `c9d8e7f6a5b4`-e atke jeto. Karon-ta code-e
  chilo, Maruf-er DB-te na. Fix: `e7f3a1b9c2d4` ar `8f7e6d5c4b3a`
  — duitai ekhon idempotent — live table-e column/index age thakle
  skip kore (inspector diye check, backend-agnostic — MySQL-eo eki
  niyom, duplicate column hobe na). Prothome throwaway seed DB-te
  failure reproduce kora hoyeche (eki error, DB atke gelo), tarpor
  fix-er por OI EKI DB-te stamp → upgrade head chaliye head
  `8f7e6d5c4b3a`-te pouchano geche, ar COD checkout kaj koreche
  (order #1, payment_method=cod, Dhaka fee ৳৭০). Fresh
  migration-built DB-teo upgrade clean (kono regression nei).
  Regression test: `backend/tests/test_migration_idempotent.py`
  (seed-shape DB recovery + custom Rice row + fresh DB).
- **Naam rename ekhon scoped (nit 1):** v7 migration age JE KONO
  "Rice" naam-er product-kei "চাল" kore dito — farmer-er nijer
  listing-o. Ekhon shudhu "Illustrative demo listing" marker thaka
  row rename hoy (naam + description ek sathe); demand/price row
  shudhu tokhoni rename hoy jokhon oi naam-er demo product row
  chilo. Custom "Rice" row naam + description — duitai ager motoi
  thake. Uporer "custom names are untouched" claim-ta age naam-er
  jonno bhul chilo — ekhon shotti. Regression test ache.
- **Stale comment (nit 2):** `App.tsx`-e "sidebar + bottom nav"
  comment chilo — sidebar v7-e tule dewa hoyeche; ekhon "top nav +
  mobile bottom nav" lekha.
- **Bangla orders page-er "PM" (nit 3):** `bn-BD` toLocaleString
  "৫:৩৬:৩৮ PM" dito — Bangla mode-e ekta English leftover.
  `fmtDateTime` ekhon Bangla mode-e 24-hour format dey (kono day
  period nei), English mode-e ager moto 12-hour + PM. Regression
  test: `frontend/src/i18n/LanguageContext.test.tsx`.
- **Schema guard-er message-o thik:** guard ekhon ar bole na je
  seed DB "alembic cannot upgrade" — recovery path-ta (stamp
  c9d8e7f6a5b4 → upgrade head) ekhon shotti kaj kore, ar shetai
  message-e lekha ache.
- **Ja verify kora JAYNI:** MySQL path — idempotency check
  backend-agnostic (live table inspect kore), kintu asol MySQL-e
  chaliye dekha hoyni (sandbox-e MySQL nei); Maruf-er localhost
  SQLite path-ta proman kora hoyeche.
- **RECOVERY — CORRECTED (Maruf-er localhost-er jonno, Windows):**
  ager motoi, kintu ekhon shotti kaj kore (notun zip-er code diye):
  ```bat
  cd D:\Playground\zTest\backend
  D:\Playground\venv\Scripts\activate
  alembic stamp c9d8e7f6a5b4
  alembic upgrade head
  ```
  Head hobe `8f7e6d5c4b3a` (`alembic current` diye check koro).
  Tarpor backend restart — checkout + Bangla naam/chobi cholbe.
  (`alembic current` jodi age thekei `8f7e6d5c4b3a` dekhay, kichu
  korte hobe na. `alembic upgrade head` eka kokhono chalale hobe na —
  create_all DB-te ota "table already exists" diye more.)

## Update 7.1 — floating cart pill clip fix (3 Dec 2026)

- **Bug:** floating orange cart pill (`frontend/src/components/cart/
  FloatingCartPill.tsx`) `right-0` diye viewport-er ekebare kinaray
  boshano chilo — Windows Chrome-er classic scrollbar-er niche dan
  dik-ta dhaka pore jeto, tai pill-ta kata dekhato (Maruf-er local
  tunnel-e 3 Dec ~00:27-e dekha geche; v7 screenshot-eo kata chilo).
- **Fix:** pill ekhon kinar theke 1rem vetore vashe
  (`right-[max(1rem,env(safe-area-inset-right))]`, safe-area aware),
  char dik-e gol (`rounded-2xl`, age shudhu bam dik gol chilo),
  `max-w-[calc(100vw-2rem)]` + `whitespace-nowrap` jate lomba
  subtotal-eo kokhono viewport-er baire na jay. Ar kichu bodlayni.
- **Verify:** 1440px-e pill-er right edge 1424 (kina theke 16px gap),
  768/390-e pill `lg` breakpoint-er niche hidden (mobile sticky bar
  kaj kore), tin width-ei `scrollWidth == innerWidth` — zero
  horizontal overflow. Typecheck + production build pass, frontend
  test 241/241 (31 files). Screenshot:
  `~/workspace/farmmarket-v7.1-shots/` (before/after pill crop +
  1440 + 390).

## Update 7.2 — Vite dev server allowedHosts (3 Dec 2026)

- **Bug:** localtunnel diye dev server khulle Vite "Blocked request.
  This host is not allowed" page dekhay (Maruf 3 Dec ~00:48,
  `floppy-friends-notice.loca.lt`). Karona: `frontend/vite.config.ts`-e
  `allowedHosts` shudhu `.devtunnels.ms` chilo — VS Code tunnel Host
  rewrite kore bole cholto, kintu Host preserve kora tunnel
  (localtunnel, cloudflared, ngrok) block hoto.
- **Fix:** allowedHosts-e aro jog holo: `.loca.lt`,
  `.trycloudflare.com`, `.ngrok-free.app`, `.ngrok.io`. Dev-only;
  production-e kono effect nei. Ar kichu bodlayni.
- **Verify:** dev server-e fake Host header diye check — `loca.lt`
  ar `trycloudflare.com` host-e index.html ashe, ochena host
  (`evil.example.com`) ekhono blocked. Typecheck + production build
  pass, frontend test 241/241 (31 files).

## Update 7.3 — Profile dropdown overlap + no-duplicate drawer (3 Dec 2026)

- **Bug 1 (overlap):** mobile-e (390px) avatar dropdown khulle sticky
  dark-green nav bar dropdown-er majhkhane kete jeto — naam/email
  dekha jeto, kintu role line-ta nav-er niche lukiye jeto (Maruf 3 Dec
  ~02:24, phone screenshot). Karona: header-e kono stacking context
  chilo na, dropdown chilo `absolute z-20`, ar nav chilo `sticky
  top-0 z-40` — eki root context-e z-40 upore paint hoto. Desktop-eo
  eki bug chilo (dropdown nav-er niche).
- **Fix 1:** duita layout-er header-ei `relative z-50` — header ekhon
  nav-er (z-40) upore nijer stacking context banay, tai dropdown
  (z-20) ar backdrop (z-10) nav, bottom bar (z-40) ar cart pill
  (z-40)-er upore paint hoy. Mobile drawer z-50 (DOM-e pore, tai
  header-er uporei thake), cart drawer z-[90] — ogula thik ache.
  PublicLayout-er "More" menu-teo eki stacking bug chilo, eki fix.
  Ar kichu bodlayni.
- **Bug 2 / niyom (Maruf, 3 Dec ~02:27 — NO DUPLICATE NAV):** homepage
  chrome-e ja ache, drawer-e abar thakbe na; prottek destination
  mobile-e exactly ek jayga theke reachable hobe. Drawer theke sorano
  holo: Profile (avatar dropdown-e ache), Notifications (bell-e ache),
  Marketplace / Smart matches / Market prices / Orders (bottom tab
  bar-e ache). Drawer-e thaklo: Dashboard, Weather, Offers, Messages,
  Krishi Bondhu, Verify batch (+ role onujayi Farms / My listings /
  New listing / Quality / Batches ityadi). Header avatar dropdown,
  bell, bottom bar — kothao theke destination sorano hoyni, shudhu
  drawer-er duplicate copy sorano hoyeche.
- **Audit-note:** sticky top nav row drawer-er motoi eki entries list
  render kore — oita dhore duplicate bolle drawer puropuri faka hoye
  jeto, ar drawer-ke kaj korte hobe. Tai nav row-ke duplicate hishebe
  dhora hoyni: drawer oi nav-er full-list mobile view. Dedicated
  chrome affordance (avatar, bell, bottom tab) thaka destination-gulai
  drawer theke sorano hoyeche.
- **Verify:** live smoke (seed DB + dev server, farmer login):
  390px-e dropdown khula obosthay paint-order check — overlap
  area-r 3 point-ei (naam, role line, Logout row) sobcheye uporer
  element dropdown-er bhitore; Profile click → /profile, bell →
  /notifications, bottom tab → /orders + /marketplace — sob route
  kaj kore. Drawer screenshot-e farmer-er 11 entry, kono duplicate
  nei. 1440px sanity shot-e dropdown thik, cart pill-er gap-o thik
  ache. Typecheck + production build pass, frontend test 241/241
  (31 files). Screenshot: `~/workspace/farmmarket-v7.3-shots/`
  (before/after dropdown 390 + 1440, drawer 390, closed 390).

## Update 7.4 — full nav dedup, all devices (3 Dec 2026)

- **Niyom (Maruf, 3 Dec ~11:27 + ~11:30 — NO DUPLICATE NAV, shob device):**
  phone/tablet-e kono option ekbar-er beshi thakbe na — tarpor PC/laptop-eo
  same, "full clean UI". Prottek destination nav system-e exactly ek
  jayga theke reachable hobe. Content link (hero CTA, category circle/card,
  "sob dekhun", product card, in-page section link) nav duplication na —
  ogula jemon chilo temoni ache.
- **Mobile/tablet (<lg) — AppLayout:** sticky top nav row lukano
  (`hidden lg:block`) — or destination-gula bottom bar + drawer-e ache.
  Header hamburger sorano — bottom bar-er Menu button-i drawer kholar
  ekmatro trigger. Drawer-e thaklo shudhu ja ar kothao nei (farmer:
  Dashboard, Weather, Offers, Messages, Farms, My products, New product,
  Quality, Batches, Krishi Bondhu, Verify batch — 11 entry).
- **Mobile/tablet — PublicLayout:** sticky nav bar lukano (`hidden
  lg:block`), "More" menu-o lukano (`hidden lg:block` — age `md:block`
  chilo). Drawer-ei category + Prices / How it works / About / Verify.
  Drawer theke Track Order sorano (header icon-e ache); Login shudhu
  phone-e drawer-e (`sm:hidden`) — tablet-e header-er Login button-i
  ekmatro route. Contact + FAQ drawer-e jog kora holo (na hole mobile-e
  ogula kothao thakto na — More lukano, footer Support column nei).
- **Desktop (lg+) — PublicLayout:** "More" menu-e shudhu Contact + FAQ
  (About / How it works / Verify nav bar-e, Privacy / Terms / Refund
  footer-e — tai menu theke sorano). Nav bar, header — ar bodlayni.
- **Desktop — footer:** brand column + Consumer Policy (Privacy / Terms /
  Refund) shudhu. Information (About / How it works / Prices / Verify),
  Shop By (category), Support (Contact / FAQ / Track Order) column
  sorano — ogula shob primary nav-e ache. Grid rebalance: brand
  `lg:col-span-3`, policy `lg:col-span-2` — footer faka lage na, brand +
  policy pura width jure boshe. Footer logo-te kono link nei (Logo
  component `<span>`, tai `/` shudhu header logo theke ashe).
- **Cart judgment call:** floating orange pill SORANO (component file
  delete) — header cart icon-i shob device-e cart-er ekmatro entry.
  v7.1-er pill positioning fix tai superseded. MobileCartBar rakha holo:
  eta shudhu cart non-empty thakle shopping page-e dekha jay (subtotal
  soho checkout-context bar), ar mobile-e header scroll kore upore chole
  jay — eta na thakle scroll kora obosthay cart-e jaoar rasta thakto na.
  Search box kono nav link na (function) — oita thik ache.
- **Verify:** programmatic audit — prottek surface-er (header / top nav
  row / bottom bar / drawer / avatar dropdown / More menu / footer)
  visible link alada kore tule 390px, 768px, 1440px — guest public +
  farmer login, 6 combination-ei **DUPLICATES: NONE**. Screenshot nije
  porechi: 390 + 768 + 1440, drawer khula, avatar dropdown khula, More
  khula, footer — pill kothao nei, header-e hamburger nei (AppLayout
  mobile), nav row mobile-e nei, desktop-e thik ache. Typecheck +
  production build pass, frontend test 241/241 (31 files). Screenshot:
  `~/workspace/farmmarket-v7.4-shots/` (15 ta: public + app, 390/768/1440).

## Update 7.5 — floating cart pill ferot (3 Dec 2026)

- **Siddhanto (Maruf, 3 Dec ~12:07):** floating orange cart pill-ta
  ferot chai. Or jukti: pill-ta nav option na, cart-er status widget —
  distinct-product count + cart total dekhay — ar mobile-e header scroll
  kore upore chole gele pill-i cart-e jaoar quick rasta. Header cart
  icon-o thakbe — duitai thaklo.
- **Restore:** `frontend/src/components/cart/FloatingCartPill.tsx`
  v7.3 (commit 939ffe8) theke byte-identical ferot ana holo — v7.1-er
  positioning fix soho: dan viewport edge theke 16px vitore
  (`right-[max(1rem,env(safe-area-inset-right))]`), safe-area aware,
  kokhono clip hobe na. AppLayout + PublicLayout-e v7.3-er motoi
  `<MobileCartBar>`-er pore, `<BackToTop>`-er age bosano — duita layout-ei.
- **Baki shob v7.4-er motoi:** mobile top nav row lukano, footer brand +
  policy shudhu, drawer deduped, desktop dedup — kono file-e ar hat deoa
  hoyni (pill restore + ei note chara).
- **Ekta kotha mone rakhar moto:** v7.3-er pill `hidden lg:flex` — mane
  desktop-e (lg+) shudhu dekha jay; phone/tablet-e dekha jay na. Mobile-e
  cart-er kaaj-ta MobileCartBar kore (cart non-empty thakle shopping
  page-e niche orange bar, subtotal soho). Pill-ta jodi phone-eo dekhate
  hoy, ek line-er change (`hidden lg:flex` sorano) — kintu tokhon mobile
  shopping page-e pill + bottom bar duitai vasbe.
- **Verify:** typecheck + production build pass, frontend test 241/241
  (31 files). Screenshot nije porechi: 1440px-e pill dan edge-e 16px gap
  soho, majhkhane vertically centered, "১টি পণ্য / ৳১১০" dekhacche
  (1 distinct product, 2 × ৳55); 390px-e pill nei (design onujayi),
  MobileCartBar niche dekhacche. Screenshot:
  `~/workspace/farmmarket-v7.5-shots/` (2 ta: desktop 1440 + phone 390).

## Update 7.6 — pill sob device-e (3 Dec 2026)

- **Siddhanto (Maruf, 3 Dec ~12:13):** floating orange cart pill-ta
  phone/tablet-eo chai — mobile shopping page-e pill (dan dike majhkhane)
  + MobileCartBar (niche) duitai ek sathe thakbe, mene niyechi.
- **Change (ek line):** `frontend/src/components/cart/FloatingCartPill.tsx`
  theke `hidden lg:flex` sorano — ekhon `flex` sob viewport-e. Baki shob
  ager motoi: v7.1-er positioning (dan edge theke 16px vitore,
  `right-[max(1rem,env(safe-area-inset-right))]`, safe-area aware),
  count + subtotal, styling, wire-up — kichui bodlay ni.
- **Verify:** typecheck + production build pass, frontend test 241/241
  (31 files). Screenshot nije porechi, cart-e 1 product (2 × ৳55 = ৳110):
  390px phone-e pill dan edge-e 16px gap soho, majhkhane, "১টি পণ্য /
  ৳১১০" — MobileCartBar niche alada, duitar kono overlap nei; 768px
  tablet-eo ek-i rokom (gap 16px); 1440px desktop-eo thik ache. Floating
  element hishebe pill-ta scroll-er somoy content-er upore vashe (jemon
  phone-e sort dropdown-er dan kinara / tablet-e product photo-r ekta
  ongsho) — desktop-eo hero image-r upore eki vabe vase, eta-i or
  design. Screenshot: `~/workspace/farmmarket-v7.6-shots/` (3 ta:
  phone 390 + tablet 768 marketplace, desktop 1440).

## Update 7.7 — chobi, navbar, Just For You (3 Dec 2026)

- **Chobi na ashar asol karon (Issue 1):** `ProductImage`-er `[src]` reset
  effect-ta chilo shudhu `setFailed(false); setLoaded(false)`. Cache kora
  ba localhost-fast chobi-r `load` event React `onLoad` attach korar AGE,
  ba effect flush howar AGE, fire hoye jeto — ar effect-ta oi early
  `onLoad`-er `loaded=true`-ke `false` diye overwrite kore dito. Tarpor ar
  kono load event ashe na (chobi already complete), tai download howa
  chobi-ta `opacity-0`-te leaf skeleton-er pichone chirokal atke thakto.
  Tai SPA navigation-e (cache theke instant load, race hare) chobi asto
  na, ar refresh-e (network theke slow load, race jite) asto — ar
  kokhono kokhono click korle asto (race-ta flaky). Reproduce korechi:
  fresh load-ei mango + jute `complete=true, naturalWidth=800` hoyeo
  `opacity=0` chilo, kono 404/request-fail charai. Fix:
  `ProductImage` ekhon ref diye `img.complete` check kore — complete +
  `naturalWidth > 0` hole sathe sathe `loaded=true`, complete + 0 width
  hole `failed=true` (fast 404-o eki vabe dhora pore). `onLoad`/`onError`
  ager motoi ache slow-load-er jonno. Regression test ache:
  `frontend/src/components/ui/__tests__/product-image.test.tsx` (3 ta).
- **Navbar sob page-e (Issue 2):** `/marketplace`, `/prices`, `/weather`
  chilo PublicLayout-e, jar bar-ta shudhu category (সব ক্যাটাগরি, সবজি,
  ফল...) — app-er nav row (ড্যাশবোর্ড, স্মার্ট ম্যাচ, অর্ডার...) chilo
  shudhu AppLayout-e. Tai bazar-e gele ar order-e jaoar rasta thakto na.
  Fix: login kora user-er jonno PublicLayout-eo AppLayout-er motoi nav —
  desktop-e role nav row (`TopNav`, `navForRole`), mobile-e bottom tab
  bar + drawer (drawer-e role entry, bottom bar-er 4-ta bad diye —
  AppLayout-er motoi filter). Guest-er jonno kichui bodlay ni (category
  bar + category drawer ager motoi). Dedup thik ache: header-er
  Dashboard button sorano (Dashboard ekhon nav row-te), mobile-e header
  hamburger sorano (Menu button-i ekmatro drawer trigger). Ekta choto
  parthokko: PublicLayout-er nav row-te Messages-er unread badge nei
  (AppLayout-e ache) — link-ta thik ache, badge-ta shudhu app shell-e.
  Ar Profile/Notifications public page-e header-e nei (ager motoi) —
  Dashboard-e giye avatar/bell theke jaoa jay.
- **Just For You bad (Issue 3):** homepage theke puro section-ta sorano
  — heading, grid, LOAD MORE button, `visibleCount` state soho. Hero,
  Featured Categories, Top Selling, category row, B2B/How-it-works —
  baki shob section ager motoi ache. `gb_justForYou`/`loadMore` i18n key
  duta dictionary-te pore ache (unused, kono khoti nei).
- **Verify:** typecheck + production build pass, frontend test 244/244
  (32 files — 241 ager + 3 notun ProductImage test). Live verify korechi
  (Playwright, localhost, buyer login): home → marketplace → detail →
  back → prices → weather → orders → dashboard, 3 round SPA navigation —
  stuck chobi 0-ta (fix-er age 1 round-ei 2-ta stuck chilo); nav row
  /marketplace, /prices, /weather, /orders — sob page-e ache (10-ta
  role link); mobile 390px-e /marketplace-e bottom bar ache, drawer-e
  6-ta entry (ড্যাশবোর্ড, আবহাওয়া, অফার, মেসেজ, কৃষি বন্ধু, ব্যাচ
  যাচাই), chobi 0-ta stuck; homepage-e (desktop + mobile) "Just For
  You"/"শুধু আপনার জন্য" nei; guest-er category bar ager motoi ache.
  Screenshot: `~/workspace/farmmarket-v7.7-shots/` (9 ta).

## Update 7.8 — profile menu sob page-e + farmer nav choto (3 Dec 2026)

- **Profile menu sobsomoy (Issue 1):** login kora user-er avatar +
  profile dropdown (নাম/email/role, প্রোফাইল, লগআউট) ar bell
  (Notifications) age shudhu AppLayout-e chilo — homepage/marketplace/
  prices/weather (PublicLayout) khulle header-e লগইন / যোগ দিন dekhaito,
  login thaka sotteo; avatar pete dashboard-e jete hoto. Eta v7.7-er
  janano gap chilo. Fix: `UserMenu` + `NotificationBell` AppLayout theke
  notun shared file `frontend/src/components/layout/UserMenu.tsx`-e tola
  holo, ar PublicLayout-er header-eo eki component bosano holo — login
  thakle sob page-e (homepage soho) right top corner-e avatar + bell
  thake, dropdown khulle Profile + Logout. Guest-der jonno kichui
  bodlay ni (লগইন / যোগ দিন). Dedup thik ache: Profile shudhu avatar
  dropdown-e, Notifications shudhu bell-e.
- **Farmer nav choto (Issue 2):** Maruf bollo farmer dashboard thekei
  notun ponno add kora jay ar amar ponno dekha jay, tai nav theke 5-ta
  entry sorate: নতুন পণ্য, আমার পণ্য, ব্যাচ যাচাই, মান যাচাই, ব্যাচ.
  Dashboard-e jachai korechi (live): **sorano hoyeche 2-ta** — নতুন
  পণ্য (`/listings/new`: dashboard header-er "পণ্য যোগ করুন" button +
  khali obosthar button) ar আমার পণ্য (`/listings/mine`: "আমার পণ্য"
  section-er "সব দেখুন" link + product card). **Rakha hoyeche 3-ta** —
  ব্যাচ যাচাই (`/verify`), মান যাচাই (`/quality`), ব্যাচ (`/batches`):
  ei 3-tar konotai farmer dashboard-er kothao link kora nei (code +
  live dashboard — 0-ta link), tai sorale oi page-e jaoar ar kono
  rasta thakto na. Dashboard-e kokhono link ele nav thekeo sorano
  jabe. Farmer top nav row ekhon 13-ta (ড্যাশবোর্ড, বাজার, স্মার্ট ম্যাচ,
  বাজারদর, আবহাওয়া, অর্ডার, অফার, মেসেজ, খামার, মান যাচাই, ব্যাচ,
  কৃষি বন্ধু, ব্যাচ যাচাই);
  mobile drawer-e 9-ta. Buyer nav bodlay ni (10-ta role link).
- **Verify:** typecheck + production build pass, frontend test 244/244
  (32 files — bodlay ni). Live verify korechi (Playwright, localhost,
  buyer + farmer login): buyer homepage/marketplace/prices-e avatar
  ache, dropdown-e Profile + Logout; farmer dashboard-e "পণ্য যোগ
  করুন" button ar "আমার পণ্য — সব দেখুন" ache, nav-e notun ponno/amar
  ponno nei, ব্যাচ যাচাই/মান যাচাই/ব্যাচ ache. Screenshot:
  `~/workspace/farmmarket-v7.8-shots/` (4 ta).

## Update 7.9 — ব্যাচ যাচাই, মান যাচাই, ব্যাচ — puro webapp theke sorano (3 Dec 2026)

Maruf-er decision (3 Dec ~14:19): ei 3-ta feature ekhon dorkar nei, tai
full webapp thekei sorano holo — shudhu nav theke na, page/route/component
soho shobkichu.

- **Delete kora page/route/component:** `pages/Verify.tsx` (`/verify`,
  `/verify/:code`), `pages/Quality.tsx` (`/quality`), `pages/Batches.tsx`
  (`/batches`), `pages/BatchDetail.tsx` (`/batches/:code`),
  `components/BatchView.tsx` (shared twin view) + tar test
  `components/__tests__/batch-view.test.tsx`. `App.tsx` theke 4-ta lazy
  import + 5-ta route geche. Route-gulo ekhon app-er not-found page
  dekhay ("Page not found — The page you are looking for does not exist
  or has been removed", Go home button).
- **Nav/link shob shorano:** `nav.tsx` theke `/quality`, `/batches`,
  `/verify` entry (farmer top nav row ekhon 10-ta, mobile drawer-e 6-ta:
  ড্যাশবোর্ড, আবহাওয়া, অফার, মেসেজ, খামার, কৃষি বন্ধু); PublicLayout-er
  guest category bar + guest drawer theke `/verify` link; FAQ theke
  "ব্যাচ যাচাই কী?" entry; About copy theke "crop quality grading /
  batch provenance" ar "batch tracking" kotha (aboutText2/howFarmerText,
  bn + en).
- **Dead client code shorano:** `services/api.ts` theke `twinApi`,
  `BatchPublic`/`BatchMine`, `visionApi`/`VisionResult` (shudhu deleted
  file-guloi bebohar korto); `components/charts.tsx` theke
  `SensorTempChart` (shudhu BatchView bebohar korto); `utils/format.ts`
  theke "Batch not found" error mapping; i18n theke 34-ta dictionary key
  (bn + en — navQuality/navBatches/navVerify, quality/batches section
  puro, errBatchNotFound) + 31-ta legacy `ti_*` key (twin/vision tab,
  title, field label — jemon ti_tabTwin, ti_twinTitle, ti_batchPh,
  ti_crop, ti_origin, ti_na, ti_assessBtn); e2e spec theke batch/quality/
  verify test (core-flow-er step 7–8, smoke + responsive-er quality test,
  public verify test, responsive pages list) + orphan fixture
  `e2e/fixtures/tomato.jpg`.
- **Backend CHHOYA HOY NI — ichcha kore:** `/twin/*` ar `/vision/*`
  endpoint, migration, table/data shob ager motoi ache, shudhu dormant
  (UI theke ar kono call jay na). Table/data delete kora destructive
  hoto, ar Maruf data delete korte bole ni. Feature kokhono ferot ante
  hole backend ready ache — shudhu frontend page/nav banate hobe.
- **Ichcha kore rakha hoyeche (NOT deleted):** email verification
  (`/verify-email`, VerifyEmailPage, verifyEmail API, verifyOtp) —
  eta batch verify na, account-er email jachai; admin user verify
  (`verifyUser`/`unverifyUser`); "quality" shobdo onno copy-te
  adjective hishebe (jemon Terms-e); legacy `ti_pageSub`/`ti_authNote`
  ar baki bebohar-hoyna-ti_* key (forecast/advisor/logistics-er) —
  ogulo ei 3 feature-er na, age thekei dead chilo.
- **Verify:** typecheck + production build pass, frontend test 238/238
  (31 files — v7.8-e chilo 244/244, 32 files; komlo 6-ta — shudhu
  deleted `batch-view.test.tsx`-er 6-ta test). Live verify korechi
  (Playwright, localhost, farmer + buyer login): guest homepage,
  farmer dashboard, buyer nav, farmer drawer (390px) — kothao 3-tar
  kono text/link nei; `/verify`, `/quality`, `/batches` khulle
  not-found page ashe. Screenshot: `~/workspace/farmmarket-v7.9-shots/`
  (6 ta).

## Update 7.10 — phone-e pill hero-r upore porto, ekhon niche dock kora (3 Dec 2026)

- **Dhora poreche (3 Dec ~15:28, sob page-er screenshot-e):** phone-e (390px)
  floating cart pill-ta `top-1/2` howay hero-r majhkhane dan dike boshe
  headline ("ফসলের ন্যায্য দাম, বাজার এখন হাতের মুঠোয়!") ar "বাজার ঘুরে
  দেখুন" button-er upore porto — guest + buyer homepage duitai.
- **Change:** `frontend/src/components/cart/FloatingCartPill.tsx` — `lg`-er
  niche (phone/tablet) pill ekhon bottom-right-e dock kora (`bottom-20
  right-4`, bottom tab bar theke 20px clearance, BackToTop-er motoi);
  desktop (`lg:`) ager motoi dan edge-er majhkhane (`top-1/2`). BackToTop
  (`frontend/src/components/layout/BackToTop.tsx`) phone-e ekhon pill-er
  upore boshe (`bottom-[8.75rem]` = 80px + ~44px pill + 16px gap), jate
  scroll korle duita floating button ek jaigai na pore; desktop-e ager
  motoi `bottom-6`.
- **Verify:** typecheck + production build pass, frontend test 238/238
  (31 files — v7.9-er soman). Playwright verify (localhost preview,
  guest homepage): 390px first paint-e hero puropuri clear — headline +
  "বাজার ঘুরে দেখুন" button-e pill-er kono overlap nei; scroll korle
  BackToTop circle pill-er thik upore, overlap nei; 1440px desktop ager
  motoi (pill dan edge-er majhkhane). Screenshot:
  `~/workspace/farmmarket-v7.10-shots/` (3 ta).

## Update 7.11 — cart-e add korle mobile menu bar (tab bar) hariye jeto (3 Dec 2026)

- **Dhora poreche (3 Dec ~19:46, Maruf-er screenshot + live repro):** phone-e
  (390px) cart-e product add korar por nicher tab bar-ta (বাজার, স্মার্ট
  ম্যাচ, বাজারদর, অর্ডার, মেনু) ekdom dekha jeto na. Root cause:
  `MobileCartBar` ar `BottomNav` — duitai `fixed inset-x-0 bottom-0
  z-40`, ar cart bar DOM-e pore thakay tab bar-er upore paint hoto —
  44px cart bar tab bar-er 60px-er moddhe 44px dhেকে dito, shudhu icon-er
  uporer ~13px peek korto. Playwright-e measure korechi: overlap 44px,
  tab bar-er majhkhane `elementFromPoint` cart bar-kei dito. Cart bar-er
  text nije viewport-er baire chilo na (bottom = vh) — screenshot-e "kata"
  lagata chilo tab bar-er icon-er tukro + duita komola bar ek hoye jawa.
- **Change:** cart bar ekhon tab bar-er UPORE stack hoy (logged-in user-der
  jonno): `frontend/src/components/cart/CartDrawer.tsx`-e notun
  `CART_BAR_STACKED_BOTTOM` (`bottom-[calc(4rem+env(safe-area-inset-bottom))]`)
  ar shared `useCartBarVisible()` hook; `AppLayout` / `PublicLayout`
  (logged-in) shei offset pass kore, guest-der jonno `bottom-0`-ei thake
  (guest-der tab bar nei). Pill ar BackToTop-o dynamic: cart bar dekhale
  pill `bottom-[calc(7.5rem+...)]`, na dekhale `bottom-[calc(5rem+...)]`;
  BackToTop `bottom-[calc(11rem+...)]` / `bottom-[calc(8.75rem+...)]` —
  shob offset-e home-indicator safe-area dhora, jate notched phone-eo
  stack thik thake. Desktop (`lg:`) kichu bodlay ni.
- **Verify:** typecheck + production build pass, frontend test 238/238
  (31 files — v7.10-er soman). Playwright verify (localhost, buyer +
  farmer + guest, 390px): homepage/marketplace/dashboard — cart bar
  y 736–780, tab bar y 785–844, overlap 0px, 5-ta tab icon-i top-e;
  pill-cart gap 12px, pill-BackToTop overlap 0; Orders tab-e tap korle
  /orders-e jay; cart bar-e tap korle drawer khole; guest-der cart bar
  bottom-0, tab bar nei; desktop 1440px pill ager motoi majh-dane.
  Screenshot: `~/workspace/farmmarket-v7.11-shots/` (7 ta).

## Update 7.13 — admin nav-e smart matches sorano, অ্যাডমিন → ড্যাশবোর্ড, কৃষি বন্ধু greeting ekbar (4 Dec 2026)

- **Maruf-er ask (4 Dec ~15:17, admin-dashboard screenshot):** (1) admin nav-e
  স্মার্ট ম্যাচ-er kono dorkar nai — sorano; (2) majher "অ্যাডমিন" entry-ta
  "ড্যাশবোর্ড" naam-e rakha (page heading "অ্যাডমিন ড্যাশবোর্ড" jemno chilo
  temon-i); (3) কৃষি বন্ধু jeno sudhu chat-er shurute hello bole — porer
  kono answer-er shurute hello/hi na.
- **Admin nav (age 11 entry → ekhon 10):** `/matches` gelo — admin-er
  roles ekhon `["farmer","buyer","transporter"]` (`nav.tsx`); buyer/farmer/
  transporter-er nav bodlay ni, shudhu admin-er theke gelo. Guest-er
  public nav thekeo gelo — `/matches` login chara khole na (ProtectedRoute),
  tai guest-ke dekhano dead end chilo (click korle /login-e jeto). Baki 10:
  Marketplace, Market prices, Weather, Orders, Krishi Bondhu, Dashboard,
  Users, Data sources, Audit logs, Delivery partners. Mobile drawer-e
  (390px) ekoi list minus bottom-tab-bar-er 4-ta (Marketplace / Smart
  matches / Market prices / Orders — v7.4 theke drawer-e thake na, tab bar
  owns kore): Weather, Krishi Bondhu, Dashboard, Users, Data sources,
  Audit logs, Delivery partners.
- **অ্যাডমিন → ড্যাশবোর্ড:** dictionary key `navAdmin` ekhon bn
  "ড্যাশবোর্ড" / en "Dashboard" — shudhu nav label bodleche; `/admin`
  route bodlay ni, `/dashboard` route phire ashe ni (v7.12-e delete kora
  duplicate — admin-er `/dashboard` `/admin`-e redirect hoy). Page heading
  `adminTitle` ("অ্যাডমিন ড্যাশবোর্ড") jemno chilo temon-i ache.
- **Krishi Bondhu greeting (root cause):** OpenRouter call stateless —
  prottekbar shudhu `[system, user]` jay, kono history na — tai model
  bujhte parto na prothom msg na follow-up, ar SYSTEM_INSTRUCTION-er
  "When you greet the user, use a simple 'Hi' or 'Hello'" dekhe prottek
  answer-ei hello/hi diye shuru korto. Fix: `openrouter_assistant.py`-e
  `_system_instruction(is_first)` — prothom exchange-e "you may greet
  the user once", follow-up-e "do NOT greet... never begin with 'Hi',
  'Hello', or any other greeting"; `generate_reply` / `stream_openrouter_reply`
  / `_call_openrouter` / `_openrouter_post*` — shobai `is_first` ney.
  Router-er `_prepare_chat` conversation-er ager message count dekhe
  `is_first` ber kore (`/chat`, `/chat/stream` duita-tei; `/chat-image`
  signature update shudhu) — vision path-e shobshomoy no-greet
  (structured রোগের নাম / কারণ / সমাধান / প্রতিরোধ label diye shuru).
  Template fallback-e age thekei kono greeting chilo na (header + notes +
  officer line), frontend-er welcome screen-o shudhu `messages.length === 0`
  hole dekhay (chat start). Deferred welcome-bubble order / slow-reply
  item-e haat deoa hoy ni.
- **Verify:** typecheck + production build pass, frontend test 244/244
  (242 + 2 notun nav test — admin exact 10-entry list + label). Backend
  test 658 passed + 1 failed + 24 skipped — failed-ta eki
  `test_plan_and_optimize_unknown_hub_404` (OR-Tools env fail, v7.6
  thekei). Notun backend test: `test_system_instruction_greets_only_at_
  chat_start`, `test_generate_reply_sends_greet_once_then_never` (mocked
  OpenRouter payload-er system content check), `test_chat_passes_is_first_
  flag` (router: 1st msg True, 2nd msg False), stream + vision no-greet
  assertion. Playwright verify (localhost :5173, scratch DB): admin 1440px
  nav 10 entry ("ড্যাশবোর্ড" active, স্মার্ট ম্যাচ nei); drawer 390px 7
  entry; farmer-er nav-e স্মার্ট ম্যাচ ekhono ache; assistant-e 2-ta
  template reply — duitai greeting chara shuru ("এটি ফার্মমার্কেট নোট
  থেকে টেমপ্লেট পরামর্শ…"). Live AI call test kora hoy ni — kono
  OPENROUTER_API_KEY nei ei environment-e; AI path-er proof holo mocked
  payload test + system prompt text. Screenshot:
  `~/workspace/farmmarket-v7.13-shots/` (3 ta).

## Update 7.12 — admin nav dedup, রুট পরিকল্পনা removal, admin delivery update, farmer/admin ordering block (4 Dec 2026)

- **Maruf-er ask (4 Dec ~01:04, admin-dashboard screenshot):** (1) admin nav-e
  duplicate + admin-er access nei emon entry sorano; (2) রুট পরিকল্পনা
  puropuri sorano; (3) transporter-er pashapashi admin-o delivery status
  update korte parbe (courier API ashar age porjonto manual step); (4)
  farmer (= seller) ar admin order korte parbe na.
- **Admin nav (age 14 entry → ekhon 11):** `/dashboard` gelo — admin-er
  jonno `/dashboard` `/admin`-e redirect hoy (eki destination, duplicate);
  `/offers` gelo — route guard admin-ke block kore (farmer/buyer-only),
  nav-e thakle click korle forbidden dekhato; `/logistics` gelo (niche
  dekho). Baki 11: Marketplace, Smart matches, Market prices, Weather,
  Orders, Krishi Bondhu, Admin, Users, Data sources, Audit logs, Delivery
  partners. Mobile drawer (390px) + desktop (1440px) duita-tei eki list,
  kono duplicate nei. `nav.tsx`-e `/dashboard`-er roles ekhon
  `["farmer","buyer","transporter"]`, `/offers`-er roles
  `["farmer","buyer"]`.
- **রুট পরিকল্পনা removed (v7.9 pattern):** `Logistics.tsx` page,
  `RouteMap.tsx`, `/logistics` route + lazy import, `logisticsApi`,
  `LogisticsStop/LogisticsPlanIn/LogisticsPlan` interfaces, `BD_LOCATIONS` /
  `DEFAULT_DEPOT` (`utils/geo.ts`), 23-ta logistics i18n key × 2 bhasha,
  36-ta legacy `ti_*` line, Landing-er dispatch teaser, e2e spec-er 2 entry
  — shob delete. Backend logistics router ichcha kore untouched (dormant,
  v7.9-er moto — pore courier API boshanor shomoy lagbe).
- **Admin delivery update:** backend `PATCH /api/v1/deliveries/{order_id}`
  ekhon transporter (nijer delivery) OR admin (jekono order, courier-assigned
  shoho) — eki state machine: assigned → picked_up → in_transit →
  delivered (picked_up theke delivered-o jay). Frontend-e admin-er Order
  Detail page-e shudhu valid next step-er button dekhay ("Mark picked up" /
  "Mark in transit" / "Mark delivered", `markPickedUp` / `markInTransit` /
  `markDelivered` key — age thekei dictionary-te chilo). Transporter-er
  Deliveries page bodlay ni; buyer `/track`-e prottek step dekhe.
- **Farmer/admin ordering block:** backend age thekei `require_role("buyer")`
  chilo `POST /orders` + `POST /orders/checkout`-e (farmer/admin 403) —
  ebar test diye pin kora holo; frontend-e `CartButton`, `FloatingCartPill`,
  `MobileCartBar` (`useCartBarVisible()`), ar layout spacer ekhon
  farmer/admin-er jonno kichu render kore na. Product card/detail-er
  add-to-cart/Buy Now age thekei buyer/guest-only chilo. Offer accept
  bodlay ni — farmer jokhon buyer-er offer accept kore tokhon order hoy
  seller hishebe, eta legitimate selling, ordering na.
- **Future note (courier API):** ekhono kono live courier API nei — manual
  phase cholche. Admin ekhon courier-assigned order-o hate update korte
  pare, tai courier-er tracking link buyer `/track`-e dekhay ar admin
  status egiye ney. Courier API (Steadfast/Pathao/RedX/Paperfly) pore
  ashbe — tokhon merchant account + API key lagbe, Maruf arrange korbe;
  ei version-e kono API key / API integration kora hoy ni.
- **Verify:** typecheck + production build pass, frontend test 242/242
  (31 file + notun `nav.test.tsx` — admin nav dedup + logistics-gone +
  role entries; `cart.test.tsx`-e farmer/admin CartButton/pill-null test).
  Backend test 654 passed + 1 failed + 24 skipped — failed-ta
  `test_plan_and_optimize_unknown_hub_404`: `/optimize` OR-Tools na
  thakle hub check-er agei 503 dey; `~/.fm-venv`-e OR-Tools install nei —
  v7.6 thekei chena pre-existing environment fail, v7.12-er change-er
  shathe shomporko nei (backend diff shudhu `deliveries.py`). Notun backend
  test `test_v712_admin_delivery.py` (5 ta): admin courier-assigned +
  transporter-assigned order egiye ney, step-skip 400, buyer 403,
  farmer/admin order 403, offer-accept ekhono order banay. Playwright
  verify (localhost :8123, scratch DB): admin 1440px nav 11 entry, drawer
  390px clean; admin UI-te courier order #8 (Paperfly, TRK-V712-3) ar
  transporter order #9 — duitai assigned → picked_up → in_transit →
  delivered, status Completed; buyer `/track`-e (order #8 + 01712345678)
  5 step-er timeline + tracking link dekhe; farmer product page-e Add to
  Cart / Buy Now / header cart — 0 ta; buyer checkout end-to-end: Place
  order → order #10 (৳108). Screenshot:
  `~/workspace/farmmarket-v7.12-shots/` (9 ta).

## Update 7.14 — admin nav-e ড্যাশবোর্ড sobar prothome (4 Dec 2026)

- **Maruf-er ask (4 Dec ~15:32, admin-dashboard screenshot):** admin nav-er
  Dashboard option-ta sobar prothome daw — tarpor বাজার, বাজারদর etc.
- **Fix:** `nav.tsx`-e admin-only `/admin` entry-ta `NAV_ENTRIES` list-er
  ekdom upore niye jaoa hoyeche. Entry-ta `roles: ["admin"]` bole shudhu
  admin-er order-ei bodol eseche — onno kono role-er nav order bodlay ni
  (buyer-er nav live check-e ager motoi: ড্যাশবোর্ড, বাজার, স্মার্ট ম্যাচ,
  বাজারদর, আবহাওয়া, অর্ডার, অফার, মেসেজ, কৃষি বন্ধু). Link bodlay ni —
  ড্যাশবোর্ড ekhono `/admin`-e jay; `/dashboard` route phire ashe ni.
- **Admin nav ekhon (10 entry):** ড্যাশবোর্ড, বাজার, বাজারদর, আবহাওয়া,
  অর্ডার, কৃষি বন্ধু, ব্যবহারকারী, ডেটা উৎস, অডিট লগ, ডেলিভারি পার্টনার.
  Mobile drawer-e (390px) ekoi order minus bottom-tab-bar-er 3-ta
  (বাজার / বাজারদর / অর্ডার — v7.4 theke drawer-e thake na, tab bar
  owns kore): ড্যাশবোর্ড, আবহাওয়া, কৃষি বন্ধু, ব্যবহারকারী, ডেটা উৎস,
  অডিট লগ, ডেলিভারি পার্টনার. Top nav + drawer ekoi `navForRole` list
  use kore, tai ekta change-e duitai bodleche.
- **Verify:** typecheck + production build pass, frontend test 244/244
  (v7.13-er admin exact-order test update kora hoyeche — `/admin` ekhon
  list-er prothom entry). Backend-e kono change nai, backend test chalano
  hoy ni. Playwright verify (localhost :5173, scratch DB): admin 1440px
  nav 10 entry — ড্যাশবোর্ড prothome (active pill); drawer 390px 7 entry —
  ড্যাশবোর্ড prothome. Screenshot: `~/workspace/farmmarket-v7.14-shots/`
  (2 ta).

## Update 7.15 — 4 Dec SQA-r 13-ta defect fix (4 Dec 2026)

- **Maruf-er ask (4 Dec ~16:46):** SQA pass-e (live tunnel, v7.14) paoa
  13-ta issue sob fix kore daw. Report:
  `~/workspace/your_files/farmmarket/farmmarket-sqa-report-2026-12-04.md`.
- **D1 (role-gating hole):** homepage "সবচেয়ে বেশি বিক্রি হচ্ছে" section-e
  admin-keo Add to Cart / Buy Now dekhachhilo. `TopSellingCard` ekhon
  marketplace card-er motoi gate kore — shudhu guest + buyer ordering
  button pay; farmer/admin/transporter pay na. Live verify: admin 0/0,
  farmer 0/0, buyer 13/4 (control).
- **D2 (ek product, dui dam):** root cause duita. (a) Product-er dam ek
  source (`Product.price_per_unit`), kintu ProductDetail-er "বাজারদর"
  line arek table (`PriceRecord`) theke ashto — seed ekbar insert kore
  ar update korto na, tai purono DB-te drift (টমেটো record ৳40 vs
  product ৳38). Ekhon detail page-e shudhu REAL record dekhay (demo
  record hole "কোনো বাজারদরের রেকর্ড নেই।"), ar seed re-run-e demo
  record-er dam product-er dam-e sync hoy (verify: 40 → 38). (b) Sort
  unstable chilo: `/products` endpoint-e `created_at DESC`-er pore id
  tiebreak nai, ar frontend-er price/best sort-eo tiebreak chilo na —
  tai add-to-cart-er por list reshuffle hoto. Sob sort ekhon total
  (id tiebreak). Offer-er dam alada thake — oita explicit offer amount.
- **D3 (message preview vs khali thread):** code-e kono bug pai ni — live
  round-trip-e list preview ar thread ekoi message dekhay, khali
  conversation-e kono preview thake na. SQA "টমেটো ৫০০ কেজি লাগবে, দাম
  কত?" text-ta code-e ba seed-e kothao nai — Maruf-er DB-r asol user
  data; `/messages/1` khali conversation chilo, messaged conversation-er
  id alada. Kono code change kora hoy ni.
- **D4 (Prices page hub section khali):** section-ta `/prices/latest`
  (PriceObservation) theke ashe, kintu map popup PriceRecord theke —
  purono DB-te PriceObservation table khali chilo bolei section khali
  ar map-e dam dekhachhilo. Fix: server boot-er somoy table khali thakle
  seed-er motoi synthetic history (seed=7, 2 bochor, labelled demo)
  ekbar backfill kore — kono dam banano hoy na, stored row dekhay.
  Verify: khali table niye boot → 2600 row insert, `/latest` count 25.
- **D5 (weather chart-e gap):** chart-er data thik chilo (live-e 15 din-i
  full line), kintu Recharts mount animation line-ta left-to-right
  ~1.5s-e draw kore — screenshot-e shudhu prothom 2-ta point dekha
  jeto (11-27–11-28 ar 12-04–12-05). 4-ta Line-ei animation off —
  ekhon first paint-ei pura line. Verify: render howar sathe sathe
  past line 555px + forecast line 647px, 30 dots.
- **D6 (partner fee "—"):** fee-r kono number banano hoy ni. Admin
  delivery-partners page-e fee age thekei set kora jeto (edit modal +
  PATCH); khali fee ekhon "—"-er bodle "এখনো নির্ধারণ হয়নি" dekhay.
- **D7 (ভূমিকা label):** Admin Users table ar buyer Profile page-e
  "আপনার ভূমিকা বেছে নিন" chilo — oita Register dropdown-er placeholder.
  Notun `role` key ("ভূমিকা") diye label bodlano hoyeche; placeholder
  jekhane chilo shekhanei ache.
- **D8 (breadcrumb):** code age thekei thik chilo — "তাজা পণ্যের বাজার"
  `/marketplace`-e jay (live verify + test). Kono change kora hoy ni.
- **D9:** (a) Data Sources ar Audit Logs page-er subtitle ekhon alada
  (dashboard-er subtitle ar reuse hoy na). (b) Successful login age
  audit hoto na — shudhu login_failed row thakto. Ekhon prottek
  successful login-e `login_success` audit row lekha hoy.
- **D10 (Bangla UI-te English):** Smart Matches reason ekhon backend
  theke code hishebe ashe, frontend dictionary diye Bangla kore
  ("পণ্য ও একক মিলেছে", "সম্পূর্ণ পরিমাণ মজুত আছে"...). "Partial
  quantity: 100%" contradiction-er karon: 99.6% ke `:.0f` diye round
  kora hoto — ekhon percent floor kora hoy (99.6 → 99). Offer
  notification Bangla ("অফার গৃহীত হয়েছে / টমেটো পণ্যের জন্য আপনার
  অফারটি গৃহীত হয়েছে।"), vehicle type Bangla map ("Refrigerated truck"
  → "রেফ্রিজারেটেড ট্রাক"; ochena type stored text-i dekhay). Krishi
  Bondhu greeting ekhon message-er script onujayi — Bangla proshne
  "হ্যালো", English/Banglish-e "Hello"; follow-up-e ekhono kono greeting
  na (v7.13 rule intact).
- **D11 (৫ dekhte ৳-er moto):** font load thik chilo, DOM value ৫-i
  chilo — kintu Hind Siliguri-te bold ৫ ar ৳ dekhte pray eki. Count
  stat-e ekhon Bangla classifier "টি" jog hoy (৫টি অর্ডার, ১২টি
  ব্যবহারকারী) — count kokhono currency bole pora jabe na. Takar stat
  (৳ prefix) ar kg stock-e "টি" nai.
- **D12:** (a) Transporter-o order korte pare na — header cart, mobile
  cart bar ar floating pill ekhon transporter-er jonno lukano (buyer-er
  pill thake — header cart + pill eksathe buyer-er jonno Maruf-er
  approved exception). (b) Transporter dashboard-er "যানবাহন যোগ করুন"
  button-er vitore link chilo (invalid nesting) — link-tai ekhon
  button-er styling pay.
- **D13 (transporter Deliveries khali + /matches redirect):** seed-e
  demo transporter "Rahim Uddin" na — Rahim Uddin farmer; transporter-er
  naam "Transporter". Deliveries query thik chilo: live end-to-end-e
  (order → accept → assign) transporter-er Deliveries page-e order
  dekha geche, farmer-er naam alada field-e. Khali page-ta thik chilo —
  oi order-ta oi transporter-ke assign kora chilo na (ba courier
  assign chilo). Asol bug chilo redirect: transporter login `/deliveries`
  (shudhu list) ar stale `from` state-er karone `/matches`-e jeto.
  Ekhon `roleHome("transporter")` = `/dashboard`, ar login `from`-ke
  shudhu ekoi user holei mane — role switch korle notun role-er
  dashboard-e jay.
- **Verify:** typecheck + production build pass, frontend test 253/253
  (v7.14-er 244 + 9-ta notun pinning test: D1, D2, D7, D8, D10, D11),
  backend test 661 passed + 1 pre-existing OR-Tools env fail
  (`test_plan_and_optimize_unknown_hub_404` — `~/.fm-venv`-e OR-Tools
  nai bole /optimize 503 dey; v7.13 baseline-eo eki chilo), 24 skipped.
  Playwright verify (localhost :5173, scratch DB, notun seed): D1/D4/
  D5/D6/D7/D8/D11/D12a/D13 sob live check pass; screenshot
  `/tmp/fm715/shots/v715-*.png`.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, tarpor build + preview. DB
  migration lagbe na (kono schema change nai). Purono DB-te prothom
  boot-e hub price history auto backfill hobe (2600 demo row).

## Update 7.16 — v7.15 SQA re-verification-er baki + notun N1–N8 (4 Dec 2026)

- **Maruf-er ask (4 Dec ~21:05):** v7.15 re-verification-e (live tunnel,
  4 Dec ~20:41) ja baki chilo (D7, D9, D10, D13 partial) ar 8-ta notun
  issue (N1–N8) fix kore daw. Report:
  `~/workspace/your_files/farmmarket/farmmarket-sqa-report-2026-12-04-v715.md`.
- **D7 (role header + value English):** v7.15-er fix shudhu Profile label
  cover korechilo. Ekhon Admin Users table-er role cell + Profile page-e
  role code dictionary diye Bangla dekhay (কৃষক/ক্রেতা/পরিবহনকারী/
  অ্যাডমিন), ar district-o Bangla (ঢাকা/গাজীপুর/...). Header age thekei
  `ভূমিকা` chilo (code-e `t("role")`) — live-e ja dekha gechilo sheta
  purono build chilo. District map ekhon shudhu 8-ta seed district na —
  64 jela-r purno list (অচেনা district ager motoi as-is thake, kokhono
  banano hoy na). Admin dashboard-er role chip-eo eki map.
- **D9 (audit-e login_success nai):** code-e kono bug chilo na — login
  endpoint age thekei `login_success` lekhe, ar v7.15-er test-eo proman
  chilo. SQA session-er backend process-ta purono code-e cholchilo
  (login-er row oi process likhte pare ni; purono login-er row ar
  ferot pawa jabe na). Sandbox-e live login kore verify: `login_success`
  row lekha hoy. Extra ja pawa geche: audit endpoint `user_id` dito,
  kintu page `actor_name` porto — tai কার্যকারী column shob shomoy
  "—" chilo. Ekhon endpoint `actor_id` + `actor_name` dey (join kore),
  column-e naam dekhay (\"Dhaka Fresh Mart\", \"Rahim Uddin\"...). **Backend
  restart na korle notun login-er row ashbey na — code update-er por
  uvicorn restart kortei hobe.**
- **D10 (notification English):** shob 8-ta notification template ekhon
  Bangla (`নতুন অর্ডার`, `অর্ডার আপডেট`, `নতুন অফার`, `ডেলিভারি নিয়োগ
  হয়েছে`, `নতুন মেসেজ`...). Offer note (\"Regular buyer — can collect
  this week.\") user-er lekha offer message — stored data, code-er
  template na; purono row English-i thakbe, notun event Bangla hobe.
  User-er lekha text kokhono translate kora hoy na. Verify: sandbox-e
  notun order → farmer-er notification \"নতুন অর্ডার — Dhaka Fresh Mart
  1.0 কেজি টমেটো অর্ডার করেছেন।\"; accept → buyer-er \"অর্ডার আপডেট —
  অর্ডার #2: গৃহীত হয়েছে\"; assign → transporter-er \"ডেলিভারি নিয়োগ
  হয়েছে — অর্ডার #2: টমেটো এর ডেলিভারি আপনাকে দেওয়া হয়েছে।\".
- **D13 (transporter Deliveries khali):** kono bug na — thik behaviour.
  Order #5 (Maruf-er DB) Steadfast courier-ke assign kora, tai
  transporter-er list-e ashbey na; \"Delivery assigned\" notification-ta
  purono/stale history. Sandbox-e dui dik-ei proman: transporter-ke
  assign kora order #2 transporter-er list-e ashe (\"নিয়োগ হয়েছে\"),
  ar Steadfast-ke assign kora order #1 ashe na. Kono code change kora
  hoy ni.
- **N1 (track lookup kora jay na):** order-er phone UI-te kothao chilo
  na. Ekhon logged-in buyer-er phone track form-e auto fill hoy
  (profile theke), ar order detail-e checkout phone dekhay. Verify:
  order #2 + phone 01710000002 diye lookup sofol, 5-step timeline
  dekhay. `/track-order` bole kono link/code-e nai — asol route `/track`.
- **N2 (site slow 30–60s):** app-er dosh na — tunnel latency. Local-e
  mapa: `/prices/latest` 73ms, `/products` 19ms, `/forecast/hubs` 7ms,
  `/prices/history` 15ms, weather 1st call 1.2s (live Open-Meteo fetch)
  tarpor cache-e 2.7ms, frontend page 34ms. Kono app-side change kora
  hoy ni.
- **N3 (Data Sources English):** status badge (ম্যানুয়াল/উপলব্ধ/বাতিল/
  সেটআপ হয়নি), source description (kind onujayi Bangla), crop dropdown
  (টমেটো/আলু/...), hub dropdown (ঢাকা, বাংলাদেশ), ar \"সর্বশেষ সিঙ্ক: —\"
  ekhon \"এখনো সিঙ্ক হয়নি\" dekhay. Source-er naam (FAOSTAT, World Bank)
  proper noun bole English-i thake.
- **N4 (\"ডেমো ডেমো\"):** source cell-e badge-o \"ডেমো\" ar source text-o
  \"ডেমো\" bolto. Ekhon demo source-er text bad — badge-i demo status
  bojhay; note thakle sheta dekhay. Helper `sourceText` ekhon
  `priceLabels.ts`-e shared (ProductDetail-eo use hoy).
- **N5 (demo account-e email banner):** demo account (`@farmmarket.demo`)
  kokhono verification mail pabe na — tai seed-e verified hishebe toiri
  hoy, ar server boot-er somoy purono DB-r demo account-gulokeo verified
  kore dey (shudhu demo address, asol user-e hat dey na). Verify: boot
  log-e \"Marked 12 demo account(s) email-verified\", banner ar ashe na.
- **N6 (aro English value):** admin dashboard role chip Bangla; weather
  hub dropdown + heading Bangla (\"ঢাকা, বাংলাদেশ\", \"— ঢাকা\"); chart/
  forecast-er tarikh ekhon Bangla digit-e (axis tick + tooltip — forecast
  chart-er YYYY-MM shape thik rekhe digit Bangla kora hoyeche);
  vehicle capacity \"২,০০০ কেজি\" (age \"২,০০০kg\").
- **N7 (product detail-e bazar tulona khali):** comparison age shudhu
  purono PriceRecord table porto — beshirbhag product-e row chilo na.
  Ekhon prices page-er motoi `/prices/latest` (hub PriceObservation)
  theke fallback ney — product-er jela-r hub age, na pele jekono hub —
  ar demo/real label badge diye shototar sathe dekhay. Real PriceRecord
  thakle shetai age dekhay (D2 rule intact). Verify: টমেটো detail-e
  \"বাজারদর: ৳৭৩.৪৪/কেজি (সিলেট) ডেমো\".
- **N8 (Farms orphan button):** a11y-tree artifact — kono bug na. DOM-e
  thik 4-ta button (2-ta farm × 1 jora), prottek jora tar card-er
  vitore, shob visible. Button card-er header-e, naam-er (h3) upore
  thake bolei flat tree-te card-er naam-er age dekha jay — shetai
  \"orphan\" mone hoyechilo. Kono code change kora hoy ni.
- **Farmer dashboard nesting (v7.15 note):** \"পণ্য যোগ করুন\" header
  button-eo Link-er vitore Button chilo (D12b-r moto). Ekhon link-tai
  button-er styling pay (transporter dashboard-er \"যানবাহন যোগ করুন\"-er
  motoi).
- **Verify:** typecheck + production build pass, frontend test 263/263
  (v7.15-er 253 + 10-ta notun pinning test: D7, D9 actor, N1, N7,
  N4, role/district map), backend test 662 passed + 1 pre-existing
  OR-Tools env fail (`test_plan_and_optimize_unknown_hub_404` — v7.15
  baseline-eo fail kore, amar change-er sathe somporko nai), 24 skipped.
  Playwright live verify (localhost :5173 + backend :8000, sandbox DB):
  20/21 check pass + N8 DOM proman; screenshot
  `~/workspace/your_files/farmmarket/v716-shots/`.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, tarpor build + preview. **Backend
  restart kortei hobe** (uvicorn bondho kore abar chalu) — na korle D9-er
  login_success row ar N5-er verified banner fix dekhabe na. Kono
  migration lagbe na (schema change nai). Purono DB-r notification/
  offer row English-i thakbe — shudhu notun event Bangla hobe.

## Update 7.17 — v7.16 SQA-r 10-ta notun issue ND-1–ND-10 (5 Dec 2026)

- **Maruf-er ask (5 Dec ~11:11):** v7.16 re-verification-e (live tunnel,
  4 Dec ~23:32) 10-ta notun issue (ND-1–ND-10) + Users table "যাচাই হয়নি"
  prosno — "Fix all koro". Report:
  `~/workspace/your_files/farmmarket/farmmarket-sqa-report-2026-12-04-v716.md`.
- **ND-1 (first-paint English flash, sob role):** code-e kono async
  translation chilo na — asol karon stale React Query cache: role bodle
  geleo ager role-er row cache theke first paint-e dekha jeto (transporter
  Orders-e buyer-er #5/#2, tarpor settle hoye sudhu #9). Ekhon login,
  register ar logout-e shob cached query clear hoy
  (`services/queryClient.ts` singleton, `clearCachedUserData()`) — first
  paint-e spinner ashe, ager user-er row kokhono na. Ar PWA service worker
  ar `index.html` precache kore na (vite.config.ts) — deploy-er por prothom
  visit-e purono build-er shell ar serve hobe na; JS/CSS content-hash kora,
  tai cache thakbe. Verify: Playwright first-paint screenshot — khali
  spinner, kono stale row na; settled-e transporter shudhu nijer #2 dekhe.
- **ND-2 (district English):** 64-district Bangla map ekhon Messages list
  + thread header (রাজশাহী), Smart Matches card (খুলনা/গাজীপুর/বগুড়া/
  রাজশাহী), Farms card (গাজীপুর · বাংলাদেশ — raw "BD" code ar na), ar admin
  dashboard "সাম্প্রতিক কার্যক্রম"-eo. Activity feed-er jonno backend ekhon
  detail-er part-gulo structured pathay (role/product/qty/unit/district),
  frontend prottek-ta translate kore — `detail` string shudhu fallback.
  Verify: screenshot-e shob jayga Bangla district.
- **ND-5 (order "সম্পন্ন" vs delivery "পথে আছে"):** asol karon — farmer
  order complete korte parto jokhon delivery shudhu assigned chilo, tarpor
  delivery in_transit-e geleo order completed-i thakto. Backend G4 guard
  ekhon assigned/picked_up/in_transit — tin obosthatei complete block kore
  (400, Bangla error `errCompleteWhileDelivering`); farmer-er "সম্পন্ন করুন"
  button-o active delivery thakle lukano thake (Orders + OrderDetail);
  startup-e purono ulto row (completed + picked_up/in_transit) accepted-e
  firiye dey (idempotent heal, log kore). Verify: API-te assigned order
  complete korte 400; Nasrin-er Orders-e #4 (delivery nai)-te button ache,
  #3 (assigned)-te nai.
- **ND-6 (link-er vitore button):** repo jure 22-ta jayga chilo (buyer
  dashboard "বাজার", Profile "ড্যাশবোর্ড", Matches "পণ্য দেখুন", Landing
  CTA, admin quick action, cart login, back link...). Notun shared
  `LinkButton` component (`components/ui/core.tsx`) — ekta `<a>`-i button-er
  styling pay, nested button ar kothao nai. Verify: grep-e `a button` 0;
  Playwright DOM check prottek page-e 0.
- **ND-7 (dark-mode Smart Matches):** match card-er detail line-gulo
  dark text chilo dark card-e. Ekhon `dark:text-nightmuted` /
  `dark:text-paper` variant, ar score-er jonno bright green dark variant.
  Verify: dark-mode screenshot-e shob line pora jay (detail color
  #9DB3A6).
- **ND-8 (vehicle capacity unit double):** "ধারণক্ষমতা (কেজি): ২,০০০কেজি"
  — label-e unit ache bolei trailing unit sorano hoyeche.
- **ND-10 (minors):** (a) ErrorState-er hardcoded "Try again" ekhon
  `t("retry")` — "আবার চেষ্টা করুন"; (b) Data Sources date input-e
  `lang={lang}` — Bangla date format; (c) admin activity badge ar title-er
  majhe explicit space — "মোট অর্ডার #9"; (d) cart drawer-er delivery
  charge (checkout breakdown + cart-view estimate — duitai) quote ashar age
  loading spinner + "লোড হচ্ছে..." dekhay, bare "—" na.
- **ND-4 (messages preview vs khali thread — CHECK, kono bug na):** sandbox-e
  2-ta conversation baniye proman: Nasrin-er thread-er preview thik moto
  "আসসালামু আলাইকুম, পেঁয়াজের দাম কেমন?" dekhay, khali thread-er preview
  null ar thread khali. SQA-r /messages/1 chilo onno (khali) thread — D3-r
  motoi thread-id confusion. Kono code change lage ni.
- **ND-3 / D10 (notification English — PROVEN):** sandbox-e fresh event
  end-to-end: order → "নতুন অর্ডার", accept → "অর্ডার আপডেট", assign →
  "ডেলিভারি নিয়োগ হয়েছে", offer → "নতুন অফার", offer accept → "অফার
  গৃহীত হয়েছে", message → "নতুন মেসেজ" — title + message shob Bangla.
  (Shudhu Latin holo buyer-er stored English naam "Dhaka Fresh Mart" —
  user-er data, template na.) **Purono DB-r English notification row
  English-i thakbe — shudhu notun event Bangla hobe.**
- **ND-9 (delivery-partner fee — code fix na):** admin edit modal diye
  proman: Steadfast-er base_fee ৳70 + per_kg_fee ৳5 save hoy ar public
  list-e dekhay. Baki 3 partner-er fee khali — admin-ke boshate hobe.
- **Users table "যাচাই হয়নি" (open item — thik behaviour, label fix):**
  table `is_verified` pore — ADMIN-er deoa seller badge; banner pore
  `email_verified`. Demo account-gulo kokhono admin-verify hoyni, tai table
  thik dekhachhe. Header ekhon "অ্যাডমিন যাচাই" (age "যাচাইকৃত" chilo —
  mone hoto account-i verify hoyni). `is_verified` hook diye set kora
  hoy ni — sheta vul hoto.
- **Verify:** typecheck + production build pass, frontend test 270/270
  (v7.16-er 263 + 7-ta notun pinning test: ND-1 cache clear, ND-2
  district, ND-5 active-delivery + error map, ND-6 LinkButton, ND-2/ND-7
  Matches card), backend test 664 passed + 1 pre-existing OR-Tools env
  fail (`test_plan_and_optimize_unknown_hub_404` — v7.16 baseline-eo fail
  kore), 24 skipped. Playwright live verify (production build :4173 +
  backend :8000, sandbox DB): ND-1–ND-10, D10, ND-4, ND-9 shob pass;
  screenshot `~/workspace/your_files/farmmarket/v717-shots/`.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, tarpor build + preview. **Backend
  restart kortei hobe** (uvicorn bondho kore abar chalu) — na korle ND-5-er
  G4 guard ar startup heal cholbe na. Kono migration lagbe na (schema
  change nai). Purono DB-r notification English-i thakbe — shudhu notun
  event Bangla hobe. Partner fee admin-ke `/admin/delivery-partners`
  theke boshate hobe (Steadfast chara baki 3-ta khali).

## Update 7.18 — v7.17 SQA-r baki + 5-ta notun defect (5 Dec 2026)

- **Maruf-er ask (5 Dec ~13:34):** v7.17 SQA live verification-e (5 Dec
  ~13:20) ND-2 partial, ND-5 partial, ND-10(b), ND-4, D10 baki + 5-ta notun
  defect — "all fix kore daw ja ja problem ache". Report:
  `~/workspace/your_files/farmmarket/farmmarket-sqa-report-2026-12-05-v717.md`.
- **ND-2 partial (upazila + Deliveries district English):** Farms card-e
  upazila raw chilo ("গাজীপুর, Gazipur Sadar") — notun `upazilaName()`
  helper (`utils/crops.ts`, 494 upazila map) ekhon Farms-e use hoy
  ("গাজীপুর, গাজীপুর সদর · বাংলাদেশ"); Profile-eo farmer-er upazila
  farm theke neoa hoy (demo user-er `upazila` khali chilo). Transporter
  Deliveries page-e raw status/district/unit chilo — ekhon badge
  `dlv_status_*` dictionary label ("ডেলিভারি হয়েছে"), district
  `districtName` ("চট্টগ্রাম"), quantity `unitLabel` ("১ কেজি").
  Farm-er NAAM ("Uddin Farm — Gazipur Sadar") English-i thakbe — stored
  proper name, data; translate kora hoy na.
- **ND-5 partial (VERDICT — "ডেলিভারি সম্পন্ন করুন" button thik behaviour):**
  v7.17-er G4 guard shudhu FARMER-er order-complete path-e (`PATCH
  /orders/{id}/status`) — delivery assigned/picked_up/in_transit thakle
  order complete kora jay na (400). Kintu admin/transporter-er
  "ডেলিভারি সম্পন্ন করুন" (in_transit → delivered) delivery complete
  korar-i upay — state machine-e explicitly allowed, ar v7.12 thekei
  admin manually delivery advance korte pare. Eta block korle delivery
  kokhono complete hoto na. SQA #9-er delivery complete koreche — sheta
  thik kaj, data revert lagbe na. Verify: sandbox-e farmer complete korte
  assigned + in_transit — duibar-i 400; transporter delivered korte 200,
  order "সম্পন্ন" + delivery "delivered" — consistent, kono contradiction
  na. Kono code change lage ni (pinning test ache).
- **ND-10(b) (Data Sources date "12/05/2026"):** v7.17-er `lang="bn"` Chrome-e
  native date input-e kaj kore na — browser nijer locale-e render kore.
  Ekhon visible face Bangla long date ("৫ ডিসেম্বর, ২০২৬") + calendar icon;
  click korle native picker khole (opacity-0 input face-er upore), submit
  value ISO-i thake. Verify: screenshot-e Bangla date, kono numeric date
  na.
- **ND-4 (messages thread/preview — abar proman, code-e bug chilo na):**
  sandbox-e notun kore end-to-end: conversation banano → message pathano
  → buyer list-e preview "আসসালামু আলাইকুম, পাটের দাম কত?", thread-e
  message dekha jay; FARMER-er list-eo eki thread + preview dekha jay.
  Duijon-er thread-i load hoy. SQA-r khali thread-ta Maruf-er DB-r purono
  snapshot-er karone hote pare (conversation snapshot-er age, message
  pore) — code path-e kono delete/lost mapping nai. Kono code change
  lage ni.
- **D10/ND-3 (notification English — GAP DHORA PORECHE):** shob template
  code-e Bangla-i chilo, kintu DELIVERY COMPLETE korle kono notification-i
  toiri hoto na — tai SQA #9 complete korar poreo 5 Dec-er kono notification
  chilo na. Ekhon `PATCH /deliveries/{id}` delivered hole buyer + farmer
  — duijonkei Bangla notification jay ("ডেলিভারি সম্পন্ন হয়েছে | অর্ডার
  #1: পাট এর ডেলিভারি সম্পন্ন হয়েছে।"). Verify: sandbox fresh event
  end-to-end — order, accept, assign, deliver, offer, offer-accept,
  message — shob notification Bangla. **Purono DB-r English row English-i
  thakbe — shudhu notun event Bangla hobe.**
- **Defect 1 (MAJOR — /track lookup fail):** asol karon — UI profile phone
  prefill kore (01710000002), kintu order-e checkout-e lekha phone thake
  (01710000009); lookup phone match korto, tai 404. Ekhon signed-in buyer
  nijer order track korle phone match skip hoy (`get_optional_user()`,
  `security.py`); guest ar onno buyer-er jonno checkout phone-i lagbe
  (onno karor order enumerate kora jay na). Verify: sandbox-e owner
  mismatched phone-e 200, guest mismatched phone-e 404, guest checkout
  phone-e 200; UI-teo profile phone diye order #1 pawa geche.
- **Defect 2 (MAJOR — Deliveries raw "delivered"):** ND-2 dekhun — badge,
  district, unit — tintai Bangla hoyeche.
- **Defect 3 (MINOR — floating cart pill clip):** pill-er right clearance
  barano hoyeche (mobile 1rem → 1.5rem, desktop 1rem → 1.5rem). Verify:
  Playwright bounding-box 1920px / 1440px / 393px — tintai viewport-er
  vitore, dan dike 24px clearance ("০টি পণ্য / ৳০" puropuri dekha jay).
- **Defect 4 (TRANSIENT — /notifications error + stale build prothom session-e):**
  reproduce kora jay ni (notun deploy-er por prothom load-e purono service
  worker wait korto). Hardening: `registerSW` ekhon `onNeedRefresh`-e
  sathe sathe reload kore — notun worker ready holei notun build ashe;
  v7.17 thekei PWA `index.html` precache kore na ar login/logout-e React
  Query cache clear hoy. 401 interceptor age thekei `/login?expired=1`-e
  pathay. Verify: notun build-e prothom load-ei Bangla UI, kono stale
  symptom na.
- **Defect 5 (MINOR — English string + spacing):** audit-log action code
  ekhon Bangla label ("সফল লগইন", "ব্যর্থ লগইন", "হাতে দাম লেখা হয়েছে"
  — dictionary key, unknown code raw fallback); notification + audit +
  data-source-er shob date ekhon month-name format ("৫ ডিসেম্বর, ২০২৬ এ
  ০৭:৫৩" — numeric "৪/১২/২০২৬" ar na, M/D/Y misread shesh); category tile-er
  img `alt=""` (decorative — "সবজি সবজি" double ar na); farmer profile
  upazila farm theke; weather/price chart-er x-axis short date ("৫ ডিসে",
  tooltip-e full date). "৭৯৯কেজি"/"১কেজি" spacing code-e chilo na — shob
  `fmtNum + unitLabel` site-e space ache (screenshot-eo "১ কেজি" thik);
  SQA-r quote text-extraction artifact hote pare. DATA hishebe ja thakbe:
  seller naam "Abdul Malek", "Dhaka Fresh Mart", user-er offer note,
  Leaflet attribution, farm-er naam — egula translate kora hoy na.
- **Verify:** typecheck + production build pass, frontend test 277/277
  (v7.17-er 270 + 7-ta notun `sqa-v718.test.tsx`: upazila, Deliveries
  Bangla badge, ND-5 in-transit button, audit label, long date), backend
  test 666 passed + 1 pre-existing OR-Tools env fail
  (`test_plan_and_optimize_unknown_hub_404` — v7.17 baseline-eo fail
  kore), 24 skipped. Playwright live verify (vite dev :5173 + backend
  :8000, sandbox DB): track owner-bypass, ND-5 guard (400/400) + delivery
  complete (200), ND-4 thread duijon-er, D10 fresh-event shob Bangla,
  Deliveries badge, Farms upazila, AdminData date + audit label, pill
  1920/1440/393 — shob pass; screenshot
  `/tmp/fm-v718-sandbox/shots/`.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, tarpor build + preview. **Backend
  restart kortei hobe** (uvicorn bondho kore abar chalu) — na korle track
  owner-bypass ar delivery-completion notification cholbe na. Kono migration
  lagbe na (schema change nai). Order #9-er "সম্পন্ন / ডেলিভারি হয়েছে"
  state thik ache — revert lagbe na (delivery complete korai thik kaj).
  Purono DB-r notification English-i thakbe — shudhu notun event Bangla
  hobe. Partner fee admin-ke `/admin/delivery-partners` theke boshate hobe.

## Update 7.19 — v7.18 SQA-r baki + 6-ta notun defect (5 Dec 2026)

- **Maruf-er ask (5 Dec ~15:01):** v7.18 SQA live verification-e (5 Dec
  ~14:51) ND-2 partial, ND-4, D10 baki, Defect 5 mixed + 6-ta notun defect —
  "koro. eibar sob valovabe fix koro jeno erpore kono issue na thake".
  Report: `~/workspace/your_files/farmmarket/farmmarket-sqa-report-2026-12-05-v718.md`.
- **ND-2 partial (farm card TITLE Latin — ROOT CAUSE DHORA PORECHE):** Farms
  page-er location line Bangla chilo, kintu title-er location ongsho seed
  data-r stored naam thekei ashto ("Uddin Farm — Gazipur Sadar" — naam-ta
  literally ei text diye save kora). Notun `farmDisplayName()` helper
  (`utils/crops.ts`) title-er shesher ` — <raw district/upazila>` ongsho
  farm-er nijer district/upazila field-er sathe miliye kete Bangla
  location bosay ("Uddin Farm — গাজীপুর সদর", "Uddin Farm — কাপাসিয়া");
  Bangla suffix-ola notun seed naam ar suffix-chara naam jemon ache temon-i
  thake. Farms.tsx (card title + delete modal) ar ProductDetail.tsx-e use
  hoy. Seed FARMS-o Bangla naam-e rename kora hoyeche, ar rerun-e purono
  naam auto-repair hoy (product-er moto). **Maruf-er existing DB-r row
  code diyei thik hoy — data touch kora lage na.**
- **ND-4 (messages — ROOT CAUSE, 3rd pass — ebar asol karon pawa geche):**
  seed-e kono conversation/message-i banano hoto na; "message seller"
  click (`POST /conversations`, create-or-find) click korlei KHALI
  conversation row banato — SQA-r khali Nasrin thread-tai shei khali row
  (kono message kokhono pathano hoy ni). List preview ar thread — duitai
  eki `ChatMessage` row pore — mapping-e kono bug chilo na; v7.16/v7.17-te
  preview dekha gechilo ND-1-er stale cache-er karone (v7.17-te cache-clear
  fix howar por preview ure geche). Fix: `list_mine` ekhon shudhu ≥1
  message-ola conversation dey (khali thread MessageButton theke khulbe,
  prothom message pathalei list-e ashbe); seed-e asol conversation banano
  hoy (buyer ↔ Nasrin Akter, পেঁয়াজ, 2 message; buyer ↔ Rahim Uddin,
  টমেটো, 1 message) — idempotent, rerun-e khali thread heal hoy. **Farmer
  (Rahim Uddin)-er khali /messages EXPECTED — thread Nasrin Akter-er
  sathe, onno farmer — eta bug na.** Verify: fresh seed DB-te buyer list-e
  preview + thread-e message, farmer side-eo eki thread + preview, buyer
  message pathale farmer-er thread-e ashe, farmer reply buyer dekhte pay.
- **D10/ND-3 (notification English):** code-er 10-ta creation site-i
  Bangla verify kora hoyeche (order/accept/assign/delivered/offer/offer-
  accept/message + v7.18-er delivery-completion). Fresh-event sandbox
  sweep-e order → accept → assign → picked_up/in_transit/delivered →
  offer → offer-accept → message — shob notification Bangla, kono English
  title nai. **Purono DB-r English row English-i thakbe — data, code na;
  notun event thekei Bangla proman hobe.**
- **Defect 5 (M/D/Y date — ROOT FIX):** shared formatter-i doshi chilo:
  `fmtDate`/`fmtDateTime` bare `toLocaleDateString(locale)` use korto —
  bn-BD default numeric M/D/Y ("১/১২/২০২৬"). Duitar-i ekhon month-name
  option (`fmtDateLong`-er moto): bn "৫ ডিসেম্বর, ২০২৬" / "৪ ডিসেম্বর,
  ২০২৬ এ ১৫:০১", en "December 5, 2026". Eki bodol-e shob call site thik
  (Users table, admin Recent activity, buyer dashboard demands, buyer
  Orders, farmer order detail, Prices table + forecast table, Weather
  table + observation timestamp, Offers, Messages, chart tooltip).
  Forecast chart-er x-axis-o thik: ISO "2024-12, 2025-01…" Latin label-er
  bodole Bangla short date ("১ ডিসে") — weather axis-er moto. Verify:
  shob page-e M/D/Y regex-e kono match nai; date month-name.
- **Defect 1 (dark-mode Profile unreadable — SWEEP):** root pattern =
  `bg-cream` tile-er value light `text-paper` inherit korto dark-e, ar
  `text-forest`/`text-ink` heading dark card-e boshto. Profile.tsx (6 tile
  + 6 label + 2 heading) soho OrderDetail, Deliveries, Messages, Admin
  (Users/Data/Partners/Dashboard), Farms, Vehicles, Orders, Offers,
  Notifications, Dashboard, MyListings, ProductDetail, Weather, Prices,
  About, Assistant, auth pages, `ui/core` + `ui/fields` — shob jaygay
  explicit `dark:` variant. Baki self-contained light chip/pill (badge,
  role pill, score pill, suggestion chip) duitai mode-e readable — ichha
  kore rakha hoyeche. Verify: dark screenshot — buyer/farmer/transporter
  Profile, OrderDetail, admin Users — shob readable.
- **Defect 2 (transporter-er delivery #5 hariye geche — ROOT CAUSE):**
  assign endpoint "assigned" obosthay re-assign korte dito; order #5
  transporter-assigned howar por Steadfast-e re-assign kora hoyechilo —
  `transporter_id` chupchap clear hoye geche, transporter-ke kono khobor
  jay ni. Fix: reassign-e displaced transporter-ke Bangla notification
  jay ("ডেলিভারি পুনঃনিয়োগ হয়েছে" — courier hole কুরিয়ার, transporter
  hole ট্রান্সপোর্টার mention). Transporter-er list-e #5 na thaka THIK —
  ota ekhon courier delivery. **Maruf-er live DB change kora hoy ni —
  code/seed shudhu.**
- **Defect 5 (reassignment offer):** OrderDetail-e `canAssign` ekhon
  `!hasActiveDelivery(o.delivery_status)`-o chay — assigned/picked_up/
  in_transit thakle "ডেলিভারি নিয়োগ করুন" section lukano thake; shudhu
  active delivery na thakle dekha jay.
- **Defect 6 (minors):** /track timeline-er prothom step-e delivery status
  ("নির্ধারণ হয়নি")-er bodole step-er naam ("অর্ডার করা হয়েছে",
  `tr_stepPlaced`). Delivery Partners-e fee "এখনো নির্ধারণ হয়নি" display
  thik-i chilo (data gap — admin-ke fee boshate hobe); ekhon kono
  partner-er fee khali thakle hint banner dekha jay (row edit button-er
  dike ishara kore).
- **Defect 4 (slow load 20–60s — HONEST VERDICT):** app-level karon pawa
  jay ni. Endpoint choto data (12 user, 9 order), paginated, `selectinload`
  ache; admin Recent activity 3-ta bounded query (limit 5); sandbox-e
  measure kora latency: admin /users 13ms, admin /stats 17ms, buyer
  /orders/my 8ms, /conversations 40ms, farmer /orders/my 5ms, transporter
  /deliveries 7ms. Tunnel latency-i shobcheye somvabbo karon — kono
  banano fix deoa hoy ni.
- **Verify:** typecheck + production build pass, frontend test 287/287
  (v7.18-er 277 + 10-ta notun `sqa-v719.test.tsx`: fmtDate/fmtDateTime
  bn+en, farmDisplayName, TrackOrder first step, OrderDetail assign gate,
  AdminPartners fee hint), backend test 670 passed + 1 pre-existing
  OR-Tools env fail (`test_plan_and_optimize_unknown_hub_404` — v7.18
  baseline-eo fail kore), 24 skipped. API sweep fresh DB-te 39/39
  (latency, ND-4, D10 fresh-event shob Bangla, Defect 2 notification,
  track owner-bypass). Playwright live verify (vite dev :5173 + backend
  :8000, sandbox DB): messages end-to-end duijon-er, farm title Bangla,
  shob page-e M/D/Y nai, forecast axis Bangla, dark screenshot 5-ta,
  track first step, assignment gate, transporter list — shob pass;
  screenshot `/tmp/fm-v719-sandbox/shots/`.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, tarpor build + preview. **Backend
  restart kortei hobe** (uvicorn bondho kore abar chalu). Kono migration
  lagbe na (schema change nai). Tunnel-e notun ekta event trigger kore
  (order place ba delivery complete) D10 Bangla live-e proman koro —
  purono English row English-i thakbe. Partner fee admin-ke
  `/admin/delivery-partners` theke boshate hobe. Order #9-er "সম্পন্ন /
  ডেলিভারি হয়েছে" state thik ache — revert lagbe na.

## Update 7.20 — v7.19 SQA-r baki + notun defects, FINAL (5 Dec 2026)

- **Maruf-er ask (5 Dec ~15:55):** v7.19 SQA live verification-e (5 Dec
  ~15:51) message button dead (CRITICAL), D10 ekhono broken, dark-mode
  OrderDetail/Users, transporter #5 inconsistency, OrderDetail timeline,
  minors — "sob fix koro. final kore daw jeno kono issue or error na
  thake". Report:
  `~/workspace/your_files/farmmarket/farmmarket-sqa-report-2026-12-05-v719.md`.
- **A (message button dead — CRITICAL, v7.19 REGRESSION, ROOT CAUSE):**
  sandbox-e REPRODUCE kora hoyeche UI-te click kore: "কৃষককে মেসেজ করুন"
  click → `/messages/3` → "কথোপকথন পাওয়া যায়নি". Karon: ThreadView
  conversation-ta khujto inbox list theke, kintu `list_mine` khali thread
  lukay (v7.19 ND-4) — notun khali thread kokhono khola jeto na, prothom
  message-o pathano jeto na (chicken-and-egg). Fix: notun backend endpoint
  `GET /api/v1/conversations/{id}` (participant-checked) + ThreadView ekhon
  nijer conversation nije load kore (`conversationsApi.get`) — khali holeo
  composer dekha jay. Inbox list khali thread lukanoi thake (ND-4 thik).
  Verify (sandbox UI, duidik): buyer → Karima (আলু) message pathalo,
  Karima-r inbox-e preview elo, Karima reply dilo, buyer-er list-e reply-r
  preview elo. Seeded thread (Nasrin/Rahim) age thekei kaj korto — khali
  thread-ei bug-ta chilo, tai v7.19-er sandbox verify pass korechilo kintu
  live (purono DB, khali thread) fail korechilo.
- **B (D10 — notification toiri-i hoy ni, na shudhu bhasha):** order place
  korle notification jeto SHUDHU farmer-ke ("নতুন অর্ডার") — buyer kichui
  peto na, tai live order #10-er jonno buyer-er kono notun notification
  ashe ni. Eta design chilo, bug na — kintu buyer-er nijer order-er kono
  khobor na pawa UX gap. Fix: order place-e (single `POST /orders` +
  `POST /orders/checkout` — duitai) buyer-keo Bangla confirmation jay
  ("অর্ডার সফল হয়েছে — অর্ডার #N: ... অর্ডার করা হয়েছে।"), order-er
  sathe EKI transaction-e (order ar duita notification eksathe commit hoy).
  Fresh-event sweep sandbox-e (Nasrin seller hishebe login koreo check):
  place → buyer + farmer, accept → buyer "অর্ডার আপডেট", assign →
  transporter, deliver → buyer + farmer, offer → farmer, offer-accept →
  buyer, message → recipient — shob Bangla, shob toiri hoy. Purono English
  row Maruf-er DB-te English-i thakbe (data).
- **C (dark-mode OrderDetail timeline):** current step chilo dark-green
  `text-forest`, dark-e pray pora jeto na ("পথে আছে"). Ekhon current step
  dark-e orange (`dark:text-ghorange`, /track-er moto), baki step
  `dark:text-nightmuted`, khali circle-o dark variant pelo. TrackOrder-er
  timeline age thekei thik chilo (current orange). Dark screenshot-e verify.
- **D (dark-mode admin Users date dim):** Hind Siliguri-r Bangla digit
  patla stroke — `nightmuted`-e choto size-e dim dekhay (screenshot-e
  "৫" pray adrishya). Date-bearing muted text (AdminUsers cell,
  admin activity, Messages timestamp, Notifications timestamp, Orders /
  Offers / demands line-er date ongsho) dark-e ekhon `dark:text-paper/80`
  — ujjol, pora jay; light mode ager motoi. Screenshot-e verify.
- **E (transporter #5 inconsistency):** code-e v7.19-er reassign-notify fix
  age thekei ache — sandbox-e verify: transporter assign → courier-e
  reassign korle displaced transporter "ডেলিভারি পুনঃনিয়োগ হয়েছে" pay,
  ar tar list theke order-ta shore jay. Seed-e #5-er kono transporter
  assignment-i nai — Maruf-er DB-r stale notification live-e haate kora
  history (age transporter-assigned, pore Steadfast-e reassign), data-only;
  code-e ar kichu fix korar nai.
- **F (OrderDetail timeline prothom step):** /track-er fix onno component
  chilo. OrderDetail-eo ekhon `not_assigned` step-er naam "অর্ডার করা
  হয়েছে" (`tr_stepPlaced`) — status field-ta ("ডেলিভারির অবস্থা") thik-i
  "নির্ধারণ হয়নি" dekhay, ota status, step-er naam na.
- **G (minors):** (a) data-sources note-er ISO date "২০২৬-১১-১৭" →
  "১৭ নভেম্বর, ২০২৬" (EN: "17 November 2026"); (b) dashboard stat tile-er
  top-right-er bichhinno "৳" span soriye Banknote icon (farmer "মোট আয়",
  buyer "মোট ব্যয়" — duitai); (c) transporter Orders "১কেজি× ৳৬৫" —
  NOT-A-BUG: sandbox-e asol card-e "১ কেজি × ৳৩৮" space-soho render hoy
  (code-eo space ache) — v7.19 SQA-r crop-ta bhul pora hoyechilo;
  (d) admin Users-e Admin account "যাচাই হয়নি" — badge-ta admin-set
  SELLER badge, admin verifier, seller na; Admin row-e ekhon "—", toggle
  button-o nai; farmer/buyer/transporter row ager motoi.
- **H (final self-SQA sweep):** sandbox-e char role-e shob page ghure
  dekha hoyeche (homepage, marketplace, product detail, cart + checkout,
  orders, messages, notifications, profile, farmer dashboard/farms/orders,
  transporter deliveries/vehicles, admin pages, prices, weather, matches,
  offers, track, dark mode, EN toggle) — 66/66 pass, M/D/Y kothao nai,
  kono console error nai. Sweep-e ar kono notun issue pawa jay ni.
- **Verify:** typecheck + production build pass, frontend test 291/291
  (v7.19-er 287 + 4-ta notun `sqa-v720.test.tsx` + messages.test.tsx-te
  empty-thread test), backend test 675 passed + 1 pre-existing OR-Tools
  env fail (`test_plan_and_optimize_unknown_hub_404` — v7.19 baseline-eo
  fail kore), 24 skipped. Notun backend test 5-ta `test_v720_final.py`:
  empty thread GET + first message, 403/404, buyer+farmer placement
  notification (single + checkout), fresh-event Bangla sweep + reassign.
  API sweep fresh DB-te 13/13, Playwright UI verify 66/66 + message
  duidik + transporter spacing; screenshot
  `~/workspace/fm-v720-sandbox/shots/`.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, tarpor build + preview. **Backend
  restart kortei hobe** (uvicorn bondho kore abar chalu). Kono migration
  lagbe na (schema change nai). Ebar message button click kore test koro —
  thread khulbe, message jabe. Notun order dile buyer-er notification
  Bangla-te asbe ("অর্ডার সফল হয়েছে"). Partner fee admin-ke
  `/admin/delivery-partners` theke boshate hobe. Order #9-er "সম্পন্ন /
  ডেলিভারি হয়েছে" state ar test order #10 (অপেক্ষমাণ) jemon ache temon-i
  thakbe — data touch kora hoy ni.

## Update 7.21 — v7.20 SQA + live proof-er baki, FINAL (5 Dec 2026)

- **Maruf-er ask (5 Dec ~18:11):** v7.20 live proof (5 Dec ~18:17, tunnel-e
  order #11 + test message) pass koreche — D10 PROVEN, message flow kaj
  kore. Kintu proof-e ar SQA-te 5-ta notun problem beriyeche: khali thread
  inbox-e dekha jay na, transporter-er messaging-i nai, order detail-er
  total checkout-er sathe mile na (৳৩৮ vs ৳১০৮), farmer notification-e order
  number nai, notification dekhte reload lage, kichu product-e leaf
  placeholder, admin revenue vs buyer spend mile na. "hmm proof koro then
  ja ja problem ache fix kore final koro, etai jeno final fix hoi erpore r
  kono problem na thake". Report:
  `~/workspace/your_files/farmmarket/farmmarket-sqa-report-2026-12-05-v720.md`.
- **A (khali thread inbox-e dekha jay na):** v7.19-er khali-thread lukano
  ultano holo — `/messages` ekhon user-er SHOB conversation dekhay, khali
  holeo, "এখনো কোনো মেসেজ নেই — প্রথম মেসেজটি পাঠান।" line-soho. Product /
  matches / order / offers theke thread khullei inbox-e pawa jay, navigate
  kore fire eleo thake, prothom message pathale preview update hoy.
  Seed-e age thekei prottek conversation-e asol prothom message ache
  (kono hollow thread nai). Backend `list_mine`-er empty-filter sorano;
  `test_messaging.py` + `test_v720_final.py`-er purono "list khali"
  assertion notun behaviour-e bodlano.
- **B (transporter-er messaging — age ekdom chilo na):** transporter nav-e
  ekhon মেসেজ ache (ekmatro entry point — no-duplicate-nav rule bhanga
  hoy ni), `/messages` route + `canChat` ekhon transporter-keo dey.
  Transporter tar assigned delivery-r buyer + farmer-ke message korte
  pare — order-anchored thread (`order_id` diye scope promanito):
  Deliveries page-e prottek delivery card-e "ক্রেতাকে মেসেজ করুন" /
  "কৃষককে মেসেজ করুন" button, ar OrderDetail-e buyer/farmer "পরিবহনকারীকে
  মেসেজ করুন" button pay. Onno order, onno transporter, listing/offer
  scope — shob 403/400. Schema change: `chat_conversations`-e notun
  `transporter_id` + `order_id` (nullable FK), `farmer_id`/`buyer_id`
  nullable holo — migration `a7c3e9f1b2d4` (idempotent; nameless FK
  batch-copy trap: notun column-er FK-er naam dite hoyeche, naile
  "Constraint must have a name" — debug kore ber kora). **Maruf-ke
  `alembic upgrade head` chalatei hobe** (schema change ache).
- **C (order total — checkout ৳১০৮ vs detail ৳৩৮):** detail page, orders
  list, dashboard-er recent orders — shob jaygay ekhon payable total
  (items + recorded delivery fee): detail-er tile + delivery section-e
  breakdown (পণ্যের মোট ৳৩৮ + ডেলিভারি ফি ৳৭০ = সর্বমোট ৳১০৮), "আনুমানিক
  মোট" row + note sorano. TrackOrder age thekei thik chilo (subtotal +
  fee + grand total). Buyer dashboard-er "মোট ব্যয়"-o ekhon fee-soho
  (backend `total_spent` = items + fee; age shudhu items chilo — 2-ta
  ৳৩৮ order-e ৳৭৬ dekhato, asol khoroch ৳১৪৬).
- **D (farmer notification-e order number nai):** "নতুন অর্ডার" ekhon
  "অর্ডার #11: ..." diye shuru hoy (single + checkout — duitai, flush-er
  pore likha). Offer notification-eo id jog holo: "নতুন অফার" → "অফার
  #N: ...", offer-accept → "অফার #N গৃহীত হয়েছে — অর্ডার #M: ...",
  reject/cancel → "অফার #N: ...". Shob Bangla-i ache. Ekta asol bug-o
  dhora porlo: transporter thread-e message pathale recipient ber korte
  giye `send_message` NULL user-e notification likhte giye crash korto —
  ekhon `_other_user` diye recipient ber kora hoy.
- **E (notification dekhte reload lagto):** Notifications page ekhon
  `staleTime: 0` — mount-e shobshomoy fresh fetch kore; ar checkout
  success-e `["notifications"]` invalidate kora hoy (bell badge + page
  duitai sathe sathe update). Single-order `POST /orders`-er kono UI
  caller nai (checkout-i ekmatro UI path) — tai CartDrawer-i cover kore.
- **F (product photo — NOT-A-BUG):** marketplace + product detail
  screenshot-e verify: 10-ta crop-er shob photo-i asol (`crops/`-er
  800x533 JPEG, git-e tracked) — টমেটো, পাট, ফুলকপি, বেগুন, পেঁয়াজ-soho
  kono leaf placeholder nai; 10/10 image load hoy. v7.20 SQA-te jeta
  dekha gechilo seta slow-tunnel-e loading skeleton chilo, asol
  placeholder na. Code-e kichu bodlano hoy ni.
- **G (admin revenue ৳৪,০৬৫ vs buyer spend ৳৫,১১৮):** definition alada
  chilo, duitai thik chilo — ekhon label-ei lekha: admin "মোট রাজস্ব
  (সম্পন্ন অর্ডার)" = accepted+completed order-er items total; farmer
  "মোট আয় (গৃহীত ও সম্পন্ন অর্ডার)" = items-only (fee farmer pay na);
  buyer "মোট ব্যয় (সব অর্ডার)" = shob order-er items + fee (C-te fix).
  Fee kono pokkho-r earning-e dhora hoy na — fee delivery side-er.
- **H (final self-SQA sweep):** sandbox-e (fresh seed DB, production
  build + preview) char role-e ghure dekha: A–G shob UI-te verify
  (36/36 check pass) + dashboard dark mode + EN toggle — kono M/D/Y
  date nai, console-e shudhu 2-ta benign 404 (`prices/latest?crop=jute` —
  jute-er kono market price record nai, UI "কোনো বাজারদরের রেকর্ড নেই।"
  dekhay, age thekei emon). Floating cart pill desktop-e marketplace
  card-er konay ektu overlap kore — age thekei emon, Maruf pill-ta
  nijei cheyeche, tai sorano hoy ni.
- **Verify:** typecheck pass, frontend test 299/299 (v7.20-er 291 + 8-ta
  notun `sqa-v721.test.tsx` — empty-thread row, transporter nav/copy,
  MessageButton orderId, detail/list/dashboard total, notifications
  no-reload refetch), backend test 682 passed + 1 pre-existing OR-Tools
  env fail (`test_plan_and_optimize_unknown_hub_404` — v7.20 baseline-eo
  fail kore), 24 skipped. Notun backend test 7-ta
  `test_v721_final.py`: empty-thread listing + preview, transporter
  messaging + scope 403/400, checkout total == detail total, farmer +
  offer notification-er order/offer number, buyer total_spent fee-soho.
  Migration path test-e verify: fresh migration-built DB + seed-created
  DB (stamp → upgrade head) duitai `a7c3e9f1b2d4`-e pouchay. UI verify
  screenshot `/tmp/fm-v721/`-te (marketplace, product detail, order
  detail, notifications, deliveries, dark mode).
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, tarpor **`alembic upgrade head`
  chalao (SCHEMA CHANGE — transporter_id/order_id, na chalale backend
  fail-fast refuse korbe)**, tarpor build + preview. **Backend restart
  kortei hobe**. Tarpor test koro: product theke message → /messages-e
  thread dekhabe; transporter hishebe /deliveries theke buyer/farmer-ke
  message jabe; notun order-er detail-e সর্বমোট checkout-er total-er
  sathe milbe (৳১০৮); notification reload charai asbe. Partner fee
  admin-ke `/admin/delivery-partners` theke boshate hobe. Tomar DB-r
  order #10 (অপেক্ষমাণ) ar #11 (গৃহীত) + test message jemon ache temon-i
  thakbe — data touch kora hoy ni.

## Update 7.22 — v7.21 SQA-r product-identity defects, ROOT-CAUSE PASS (5 Dec 2026)

- **Maruf-er ask (5 Dec ~23:18):** "eibar emonvabe fix kore daw jeno r
  kono issue na ber hoi" — prottek version-e notun issue ber hochhe,
  karon age view-by-view patch kora hoto, asol karon (alag view alag
  field theke product ber kora, stale seed data) theke jeto. Ei version-e
  ROOT CAUSE fix: prottek order/product/notification-er porichoy ek
  jayga thekei ashe — order-er nijer `product_id` (offer-accept hole
  accepted offer-er product). Report:
  `~/workspace/your_files/farmmarket/farmmarket-sqa-report-2026-12-05-v721.md`.
- **A (product identity — single source of truth):** todonto kore dekha
  gelo shob 5-ta order serializer-i age thekei `o.product` theke
  product ber kore (`my_orders`, `order_detail`, `track_order`,
  `my_deliveries`, admin orders) — fresh seed DB-te char role + track
  shobai ek-i order-er ek-i product dekhay (sandbox API + UI-te
  verify). Tai live #5/#9/#10-er omil-er pichone 2-ta asol karon:
  (1) kono order row-r `product_id` tar accepted offer-er product-er
  sathe mile na (purono row) — ekhon startup heal
  `_heal_order_product_identity()` sheta offer theke thik kore dey
  (live DB re-seed charai, migration charai; quantity/price jemon
  chilo temon-i thake — agreed price bodlay na); (2) order-anchored
  (transporter) thread-er kono subject-i chilo na — tai pasher
  listing thread-er "বিষয় পেঁয়াজ" bhul row-te pora hoto. Ekhon
  conversation serializer-e `order_product_name` ache (thread-er NIJER
  order → product theke), ar thread header + inbox row-e dekhay
  "অর্ডার নম্বর #৯ · মরিচ" — onno order-er product konodin ashte
  pare na. Homepage সবজি row 5-ta newest-er preview carousel
  ("সব দেখুন" link-soho) — marketplace-i full catalog; duitai ek-i
  API theke ashe, ar sold-out product (quantity 0 → status "sold")
  duita thekei ekshathe shoray (1200 kg buyout diye verify).
- **B (track phone prefill):** `/track` ekhon kono signed-in PARTY-r
  (buyer, farmer, assigned transporter, admin) kache phone chay na —
  checkout phone buyer-er, tai farmer/transporter nijer phone-e 404
  peto. Backend `track_order` ekhon party hole phone match skip kore
  (phone optional); guest-er jonno ager motoi id + checkout phone
  lage (non-party signed-in user-er-o lage — generic 404, kono
  enumeration nai). Frontend-e phone prefill ekhon SHUDHU buyer-er
  jonno; farmer/transporter/admin-er field khali thake, ar phone
  charai lookup jay ("আপনার নিজের অর্ডার হলে মোবাইল নম্বর ছাড়াই খুঁজে
  পাবেন।" hint).
- **C (farmer notification order number + no-reload — sandbox-e PROVEN):**
  fresh checkout order-e farmer-er "নতুন অর্ডার" notification-e
  "অর্ডার #4: Dhaka Fresh Mart 1.0 কেজি টমেটো অর্ডার করেছেন।" ashe
  (Bangla, order number-soho); buyer UI checkout-er pore
  `/notifications` FIRST load-ei notun notification dekhay, reload
  lage na. Regression test-e duitai pin kora.
- **D (purono order-e delivery fee ৳০ — NOT-A-BUG):** offer-accept ar
  single `POST /orders`-e toiri order-e kono checkout hoy ni — fee
  kokhono record-i hoy ni (`delivery_fee` NULL), tai total = items
  only thik; detail/track-e "ফি নির্ধারণ হয়নি" / "—" dekhay. Shudhu
  checkout order-e fee thake (order #2: ৳৭০). Order #5-er ৳১,০০০ fee
  manual assignment-er data (fee rule: Dhaka ৳৭০ / baire ৳১২০ + ৳৫/kg
  over 5kg — 100kg-te ৳৫৪৫/৳৫৯৫ hoto), code-er bug na.
- **E (/login while signed in):** signed-in user `/login`-e gele ekhon
  tar dashboard-e redirect hoy. Ekta asol bug-o dhora porlo sweep-e:
  token expire hole in-memory user state theke jeto ar redirect loop
  hoto (`/login` ↔ `/dashboard`) — ekhon redirect shudhu user + valid
  token duitai thakle hoy; token na thakle session-expired banner-soho
  form dekhay.
- **F (logout slow ~10s — tunnel latency, code na):** logout endpoint
  ekta row update (refresh token revoke) — sandbox-e logout 1.3s-e
  `/login`-e pouchay (UI-te time kora). Tunnel-e 10s mane relay
  latency; app-e kono heavy kaaj nai.
- **G (final self-SQA sweep — cross-role comparison):** sandbox-e (fresh
  seed DB, production build + preview) char role-e ghure EK-I order
  compare kora: buyer/farmer/transporter/admin/track/deliveries —
  order #1 টমেটো, #2 মরিচ + Jamal, #3 পেঁয়াজ — shob jaygay ek-i
  (cross-role 13/13, track no-phone 2/2, login/logout/notification
  5/5, thread subject 2/2). Sold-out sync precise check-e verify:
  Karima-r আলু 1200 kg kine sesh korar pore marketplace-e shudhu
  Rahim-er আলু (৳৪০) thake, homepage-eo Karima-r আলু card thake na.
  Dark mode + EN toggle verify (screenshot-e porishkar). Ekta notun
  jinish: sweep script nijer rapid role-switch-e login rate limiter
  (10/min/IP) chuiyechilo — eta protection, bug na.
- **Verify:** typecheck pass, frontend test 307/307 (v7.21-er 299 + 8-ta
  notun: Login redirect ×4, TrackOrder farmer/transporter no-phone ×2,
  Messages order-subject ×2), backend test 689 passed + 1 pre-existing
  OR-Tools env fail (`test_plan_and_optimize_unknown_hub_404` — v7.20
  baseline-eo fail kore), 24 skipped. Notun backend test 7-ta
  `test_v722_cross_role.py`: same-order cross-role agreement,
  farmer/transporter/admin track, farmer + offer notification-er order
  number, same-name listing distinct, heal, order-thread subject.
  **Kono migration NAI** — schema bodlay ni.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, **`alembic upgrade head` lagbe
  NA** (migration nai), tarpor build + preview. **Backend restart
  kortei hobe** (startup heal ta restart-ei cholbe — tomar live order
  #5-er product jodi offer-er sathe na mile, restart-er pore buyer +
  farmer duijon-i টমেটো dekhbe). Tarpor test koro: /orders/5 buyer +
  farmer duijon-er kachei টমেটো; transporter /deliveries-e order #9
  মরিচ + Jamal; /track-e farmer hishebe nijer order phone charai
  khuje pabe; /login-e gele dashboard-e jabe. Tomar DB-r order #10
  (অপেক্ষমাণ) ar #11 (গৃহীত) + test message + /messages/5, /messages/6
  jemon ache temon-i thakbe — data touch kora hoy ni, shudhu kono
  order-er product offer-er sathe na mille sheta thik hobe.

## Update 7.23 — v7.22 SQA-r choto issue-gula, sob fix (6 Dec 2026)

- **A (transporter-er English error — FIXED, asol bug):** `/messages/2`
  transporter hishebe khulle age English dekhaito — "Not a participant
  in this conversation". Ekhon Bangla: "আপনি এই কথোপকথনের অংশ নন" (EN
  mode-e English-i thake). Shudhu ei ekta string na — messages/threads
  ar main flow-gula sweep kore 23-ta backend error string map kora holo
  (conversation/auth/rate-limit — jemon "Conversation not found" →
  "কথোপকথন পাওয়া যায়নি"), jate Bangla UI-te ar kono kacha English
  error na beroy.
- **E (transporter-er naam Latin "Transporter" — FIXED):** header-er
  avatar + naam, profile page, message inbox + thread header, dashboard
  greeting, order-detail-er transporter dropdown — shob jaygay ekhon
  "পরিবহনকারী" dekhay. Kono naam banano hoy ni: seed-e naam-i "Transporter"
  lekha, tai role-aware fallback — stored naam-ta jodi English role word
  hoy, tahole Bangla role label dekhay; asol naam thakle shetai thake.
  Dropdown-e district-o ekhon Bangla ("পরিবহনকারী — ঢাকা"), age raw
  "Dhaka" chilo. Message notification-eo "পরিবহনকারী: ..." ashe.
- **B (audit log UTC — FIXED, asol bug):** `/admin/audit-logs`-e shomoy
  6 ghonta pichiye dekhaito (6 Dec 00:29 Dhaka login 5 Dec 18:29
  hishebe). Karon: backend naive UTC datetime pathay, frontend sheta
  local time dhore parse korto. Fix shudhu display-e — ekhon shob
  absolute timestamp Asia/Dhaka-te Bangla format-e dekhay (audit log,
  order/track/notification-er date, "x ghonta age"-o thik). Storage
  bodlay ni, UTC-i thake.
- **D (users table "যাচাই হয়নি" — CLARIFIED, data thik chilo):**
  `is_verified` holo admin-er seller badge (shudhu farmer-der jonno),
  email verification-er sathe er kono somporko nai. Age shob role-er
  row-tei "যাচাই হয়নি" dekhaito — ekhon badge + verify toggle shudhu
  farmer row-te thake; buyer/transporter/admin-er ghore "—" dekhay.
  Header-e age thekei "অ্যাডমিন যাচাই" lekha chilo.
- **C (hero grey placeholder — NOT-A-BUG, prove kora):** hero image
  (`hero-bazar.jpg`, 504 KB) thik-i reference kora ache, build-eo ache,
  sandbox-e 44ms-e load hoy (2048px wide, complete). Live-e grey box-ta
  tunnel slowness chilo, code/asset-er bug na — kichu bodlano hoy ni.
- **F (delivery-partner fee — DATA, code na):** fee-entry modal sandbox-e
  end-to-end verify kora (base ৳৭০ + per-kg ৳৫ save hoy, table-e ৳৭০
  dekhay). Kintu fee-r amount banano hoy ni — char partner-er asol fee
  Maruf-kei `/admin/delivery-partners`-e boshate hobe.
- **G (purono English notification — NOT-A-BUG):** 2–4 Dec-er English
  notification-gula Bangla template-er ager row — history rewrite kora
  hoy ni. Sandbox-e verify: bortoman code theke toiri shob notification
  type Bangla (নতুন মেসেজ, নতুন অর্ডার, অর্ডার গৃহীত হয়েছে, ডেলিভারি
  নিয়োগ হয়েছে, ডেলিভারি সম্পন্ন হয়েছে).
- **H (final self-SQA sweep — cross-role):** sandbox-e fresh seed DB-te
  notun order (#3, টমেটো ৳৩৮) buyer → farmer accept → transporter assign
  → char role-e compare: buyer/farmer/transporter/admin shobai টমেটো +
  eki total dekhay; transporter-er /deliveries-eo eki order. Dark mode +
  EN toggle verify (screenshot-e porishkar). Sweep-e ar kono notun defect
  pai ni.
- **Verify:** typecheck pass, frontend test 325/325 (v7.22-er 307 + 18-ta
  notun: parseApiDate + error mapping + timeAgo, displayUserName,
  LanguageContext Dhaka time, AdminUsers farmer-only badge, Messages
  Bangla 403 + "পরিবহনকারী"), backend test 693 passed + 1 pre-existing
  OR-Tools env fail (`test_plan_and_optimize_unknown_hub_404` — v7.20
  baseline-eo fail kore), 24 skipped. Notun backend test 4-ta
  `test_v723_minors.py`: display_name role-word → Bangla label, asol naam
  untouched, transporter message notification "পরিবহনকারী: ...", shob
  notification type Bangla. Sandbox Playwright spec (scratch, zip-e nai)
  1/1 pass: hero load 44ms, audit Dhaka time, Bangla 403, users table,
  partner fee save, cross-role order agreement, dark + EN.
  **Kono migration NAI** — schema bodlay ni.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, **`alembic upgrade head` lagbe
  NA** (migration nai), tarpor build + preview. **Backend restart
  kortei hobe.** Tarpor test koro: transporter hishebe onno karo thread
  khulle Bangla error ashe; header/profile-e "পরিবহনকারী" dekhay;
  `/admin/audit-logs`-e shomoy Dhaka time-e dekhay; `/admin/users`-e
  buyer/transporter-er ghore "—" ar farmer-er ghore badge thake. Ar
  **partner fee-ta tomake boshate hobe** — `/admin/delivery-partners`-e
  prottek partner-er base fee + per-kg fee dao (tomar business rate,
  ami kono amount bosai ni). Tomar DB-r order #12 (গৃহীত) + test message
  + /messages/5, /messages/6 jemon ache temon-i thakbe — data touch kora
  hoy ni.

## Update 7.24 — v7.23 SQA-r baki + notun 7-ta defect, THE FINAL FIX (6 Dec 2026)

Mentor meeting-er age shesh version — v7.23 SQA-r report-er 7-ta item sob
cover kora, tarpor puro app abar ekbar shob role-e sweep kora. Ar kono
issue baki nai.

- **A (transporter-er naam Latin — EKHON SHOTTI FIXED):** v7.23 shudhu
  role-label surface-gula dhorechilo (header, greeting, profile,
  dropdown) — naam-value surface-gula miss hoyechilo. Ekhon shob jaygay
  \"পরিবহনকারী\": login toast (\"স্বাগতম, পরিবহনকারী\"; admin-er tao
  \"স্বাগতম, অ্যাডমিন\"), order detail-er duita jayga (\"পরিবহনকারী\" label-er
  niche + Delivery section), `/admin/users`-er naam cell, `/admin/
  audit-logs`-er actor column (backend ekhon `actor_role`-o pathay),
  order list-er transporter naam, buyer/farmer-er naam-o eki function
  diye jay (asol naam untouched). `displayUserName` ekhon role na
  thakleo kaaj kore — stored naam-ta jodi nijei role word hoy
  (\"Transporter\"/\"Admin\") taholeo Bangla label dekhay. Kono naam banano
  hoy ni. Sandbox-e transporter + admin hishebe UI-te verify kora:
  Bangla mode-e kothao Latin \"Transporter\"/\"Admin\" nai.
- **B (homepage cold load-e \"কিছু ভুল হয়েছে\" — FIXED, asol bug):**
  eta fetch error chilo na — ErrorBoundary-r fallback, mane ekta render
  crash. Shob route `React.lazy` dynamic import diye load hoy, kintu
  kono retry chilo na: slow tunnel-e chunk fetch ekbar fail korlei
  React throw korto, ar manual reload na korle error screen-i thakto.
  Ekhon shob 38-ta lazy import `retryChunk` diye jay — ekbar fail korle
  500ms pore ekbar retry kore, tarpor-o fail korle tobei error dekhay.
  Sandbox-e homepage fresh context-e 3/3 bar first try-te load hoy.
- **C (weather observation time 6 ghonta egiye — FIXED, asol bug):**
  Open-Meteo `current.time` hub-local wall time pathay (\"2026-12-06T
  17:45\" Dhaka time), kintu frontend naive datetime-ke UTC dhore
  Asia/Dhaka-te convert korto — 17:45 hoye jeto 23:45. Fix duita jaygay:
  backend `fetch_weather` ekhon wall time-ke UTC ISO-te convert kore
  pathay (`_hub_time_to_utc_iso`, zoneinfo diye), ar frontend-er direct
  Open-Meteo path-eo eki conversion (`wallTimeToUtcIso`, Intl diye).
  `fetched_at` ager motoi thik chilo. UI-te verify: \"পর্যবেক্ষণের সময়:
  ৬ ডিসেম্বর, ২০২৬ এ ১৮:১৫\" — \"সর্বশেষ আপডেট: ১৮:২৩\"-er sathe mile.
  Past/forecast-er din vag hub-er din onujayi-i thake (conversion-er
  age `today` raw wall time theke ber kora hoy).
- **D (cart pill clip — SANDBOX-E REPRODUCE HOY NI):** 1920px-e pill-er
  right edge 1896 (24px margin), 390px-e 366, 320px-e 296 — tini
  width-ei puropuri visible, screenshot-e dekha geche, homepage +
  marketplace-e kono horizontal overflow nai. v7.1-ei ei bug-er fix
  chilo (age `right-0` chilo — Windows-er classic scrollbar-er niche
  pill dhuke jeto; ekhon 24px inset + `max-w-[calc(100vw-3rem)]`
  guard age thekei ache). Live tunnel-er observation-ta somvoboto
  stale build ba transient state chilo — code bodlano hoy ni, karon
  thik position-e thaka jinish sorano mane notun risk. Pill ache,
  Maruf jemon cheyechilo.
- **E (admin-er /messages \"অনুমতি নেই\" — DELIBERATE, code change nai):**
  admin marketplace participant na — operator. Backend `list_mine`
  farmer/buyer/transporter id diye filter kore (admin kokhono
  participant hote pare na), admin nav-e Messages link-o nai. Error
  page-ta porishkar Bangla + \"ফিরে যান\" button ache — kono dead-end
  link oikhane jay na. Tai admin messaging add kora hoy ni.
- **F (colon-er pore space nai — FIXED, 37 jayga):** JSX `{t(\"..\")}: {x}`
  likhle colon-er porer space-ta kheye fele — tai \"বিক্রেতা:Rahim
  Uddin\" ar \"অফার:টমেটো\" hoto. Shob jaygay explicit `{\" \"}` node
  bosano holo (codebase-e age thekei ei pattern chilo): product card,
  landing, offers, orders, order detail, cart drawer, listing form,
  deliveries, matches, dashboard, admin users/data, prices, weather,
  track order, vehicles, product detail. UI-te verify: \"বিক্রেতা:
  Rahim Uddin\", \"অফার: টমেটো\", \"ডেলিভারি ঠিকানা: Dhanmondi, Dhaka\".
- **G (farmer-er 5 Dec notification-e order number nai — NOT-A-BUG,
  confirm kora):** oi row v7.21-er ager — history rewrite kora hoy ni.
  Sandbox DB-r 11-ta notification-i order number diye (\"অর্ডার #2:
  মরিচ এর ডেলিভারি আপনাকে দেওয়া হয়েছে।\" transporter-er-tao),
  notifications page-e 6-ta order-named row.
- **H (final self-SQA sweep — cross-role, dark + EN, mentor flow):**
  sandbox-e shob char role-e ghure dekha: order #5 আলু buyer/farmer
  (Karima)/admin — tinjonei eki product + total; order #2 মরিচ
  transporter-e \"পরিবহনকারী\"; fee-r hisab mile (৳২৫০ = ১৮০+৭০,
  ৳৪৪,৪৪৫ = ৩৮,৪০০+৬,০৪৫ Dhaka fee). Mentor flow: marketplace →
  \"কার্টে যোগ করুন\" → pill \"১টি পণ্য / ৳৪০\" → drawer (আলু ৳৪০,
  ডেলিভারি চার্জ ৳৭০, চেকআউট button) — shob kaaj kore. Dark mode
  marketplace porishkar, EN mode-e nav + order detail English
  (\"Transporter\" label EN-e thik-i thake). Non-participant farmer
  onner order khulle porishkar Bangla pay: \"এই অর্ডারটি আপনার নয়\".
  Sweep-e ar kono notun defect pai ni.
- **Verify:** typecheck pass, frontend test 332/332 (v7.23-er 325 + 7-ta
  notun: lazyRetry 3, wallTimeToUtcIso 2, displayUserName role-less
  fallback 1, ProductCard colon space 1 — ar 2-ta purono test update
  kora hoyeche notun Bangla naam-er jonno), backend test 695 passed +
  1 pre-existing OR-Tools env fail (`test_plan_and_optimize_unknown_hub
  _404` — v7.20 baseline-eo fail kore), 24 skipped. Notun backend test:
  `_hub_time_to_utc_iso` + audit-log `actor_role`. Sandbox Playwright
  spec (scratch, zip-e nai) 19/21 + focused re-check 12/12 + cross-role
  2/2: cold load 3/3, pill 1920/390/320, toast, order detail,
  audit log, users table, weather ১৮:১৫, dark + EN, mentor flow,
  admin gate, notifications.
  **Kono migration NAI** — schema bodlay ni.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, **`alembic upgrade head` lagbe
  NA** (migration nai), tarpor build + preview. **Backend restart
  kortei hobe.** Tarpor test koro: transporter login-e toast-e
  \"পরিবহনকারী\"; `/orders/2`-te transporter-er naam Bangla; `/weather`-e
  observation time Dhaka time; homepage first try-te load hoy. Ar
  **partner fee-ta tomake boshate hobe** — `/admin/delivery-partners`-e
  prottek partner-er base fee + per-kg fee dao (tomar business rate,
  ami kono amount bosai ni). Tomar DB-r order #12 (গৃহীত) + test message
  + /messages/5, /messages/6 jemon ache temon-i thakbe — data touch kora
  hoy ni.

## Update 7.25 — v7.24 SQA-r 8-ta notun item, QUICK FIX (6 Dec 2026)

Mentor meeting-er thik age — v7.24 FINAL SQA-r report-er 8-ta item sob
cover kora. Kono notun feature nai, shudhu SQA-r defect-gula.

- **A (signed-in nav full-bleed — EKHON SHOTTI FIXED):** 1920px-e
  signed-in page-e dark green nav strip shudhu 1440px container-e
  shesh hoye jeto, du-pashe cream gap thakto; public page full-bleed
  chilo. Root cause: sticky nav wrapper-er baire `bg-navgreen` chilo
  na (AppLayout + PublicLayout-er logged-in branch). Ekhon wrapper-ei
  `bg-navgreen` — dark strip edge-to-edge, shob width-e; link-gula
  age-r moto 1440px-e centered thake. Sandbox-e measure kora:
  signed-in 1920px-e strip x=0 w=1920 (age x=240 w=1440 chilo),
  signed-out-o x=0 w=1920, 390px-e mobile header thik ache.
- **B (transporter notification Bangla — CODE-E AGE THEKEI BANGLA):**
  live-e "Delivery assigned" row-ta 3 Dec-er, v7.16-er localization-er
  ager row — template 4 Dec theke Bangla-i chilo, tai code-e bodol
  laglo na. Kintu kono test pin kore ni, tai regression test add
  kora: fresh assign-e transporter-e "ডেলিভারি নিয়োগ হয়েছে /
  অর্ডার #1: টমেটো এর ডেলিভারি আপনাকে দেওয়া হয়েছে।" ashe, ar puro
  order flow-e (order → accept → assign → picked_up → in_transit →
  delivered) kono notification-er English title thake na. Sandbox-e
  fresh assign kore transporter-er /notifications-e Bangla dekha
  hoyeche. Purono English row-gula history — rewrite kora hoy ni.
- **C (purono notification English — NOT-A-BUG):** 2–4 Dec-er row-gula
  Bangla template-er ager — confirm kora, history touch kora hoy ni.
- **D (duplicate message thread — ROOT CAUSE FIX):** buyer-er
  /messages-e duita "Rahim Uddin · টমেটো" thread chilo. Root cause:
  create-or-find (listing, offer) tuple diye dedupe korto — product
  page theke (listing shudhu) ar offers page theke (listing + offer)
  khulle alada thread hoto, inbox-e duitai eki naam-e dekhaito.
  Ekhon dedupe (farmer, buyer, PRODUCT) diye — listing-i product,
  offer-er product_id diye resolve hoy. Sandbox-e "কৃষককে মেসেজ
  করুন" duibar click kore eki thread (#2) khole, tomato thread 1-tai
  thake. **Startup heal:** backend restart-e `_heal_duplicate_threads()`
  shudhu KHALI duplicate thread muche — eki pair + product-er onno
  thread thakle, zero message-ola-ta delete hoy; message-ola thread
  kokhono delete hoy na (duita thread-ei message thakle duitai
  thake). Sandbox-e restart kore proman: 2-ta khali duplicate mucheche
  ("Healed 2 empty duplicate thread(s)"), message-ola thread + shob
  message intact. **Maruf-er live DB-te restart-e heal cholbe:**
  /messages/5 (Sabina Yasmin) + /messages/6 (Transporter) khali
  duplicate hole muche jabe; /messages/2 (test message ache) thakbe.
  /assistant history-r duplicate alada chat — touch kora hoy ni.
- **E (partner fee — DATA, code na):** 4 partner-er fee ekhono unset.
  Modal verify kora: `/admin/delivery-partners`-e "পার্টনার
  সম্পাদনা"-te base fee + per-kg fee + COD fee-r field ache, khali
  (unset) dekhay. **Kono amount bosano hoy ni — tomar business
  rate tomake boshate hobe, meeting-er age.**
- **F (notification-e "1.0 কেজি" Latin — FIXED):** notun notification-e
  quantity ekhon Bangla digit-e: "১ কেজি", "১.৫ কেজি" (`qty_bn()`
  helper; order number Latin-i thake — "অর্ডার #6" established
  pattern). Sandbox-e fresh order #6: "অর্ডার #6: Dhaka Fresh Mart
  ১ কেজি টমেটো অর্ডার করেছেন।" — ar purono order #4-er row ekhono
  "1.0 কেজি" dekhay (purono row, rewrite hoy ni). Offer-er
  notification-eo "২.৫ কেজি".
- **G (lingering spinner — TUNNEL, code bug na):** kono global spinner
  overlay nai; "লোড হচ্ছে…" shudhu page-er loading state. Sandbox-e
  measure kora: /messages 883ms, /orders/1 911ms — spinner 250–500ms
  pore clear hoye jay, content render hoy. Live-e linger korle sheta
  tunnel slowness. Kono code change nai.
- **H (data-sources empty state — FIXED):** `/admin/data-sources`-er
  "সম্প্রতি লেখা দাম" list-er khali text-ta hub price niye bolto
  ("এখনো কোনো হাব-ভিত্তিক দাম সংরক্ষিত হয়নি") jodio /prices-e 25-ta
  hub row ache — kintu list-ta MANUAL entry-r. Ekhon text: "এখনো
  কোনো ম্যানুয়াল দাম লেখা হয়নি।" (EN: "No manual prices entered
  yet."). Sandbox-e verify kora.
- **Verify:** typecheck pass, frontend test 333/333 (v7.24-er 332 + 1-ta
  notun: `noLatestPrices` manual wording), backend test 701 passed +
  1 pre-existing OR-Tools env fail (`test_plan_and_optimize_unknown_hub
  _404` — pristine tree-eo fail kore, amar change-er sathe somporko
  nai), 24 skipped. Notun backend test: `test_v725_quick.py` 6-ta
  (transporter Bangla + full-flow English-title sweep, Bangla digits
  3-ta path, thread dedupe product + order-anchored, heal 2-ta);
  `test_messaging.py` 1-ta update (offer-only create ekhon eki thread,
  v7.25 contract). Sandbox Playwright: nav 1920/390 signed-in +
  signed-out, cold load 658ms, transporter + farmer notifications,
  thread dedupe UI, data-sources, fee modal, weather error state
  (sandbox-e Open-Meteo unreachable — proxy, code na), dark + EN.
  **Kono migration NAI** — schema bodlay ni.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, **`alembic upgrade head` lagbe
  NA** (migration nai), tarpor build + preview. **Backend restart
  kortei hobe — restart-e heal cholbe** (khali duplicate thread
  muche jabe, message-ola thread thakbe). Tarpor test koro: 1920px-e
  signed-in nav full-bleed; transporter-er /notifications Bangla;
  /messages-e tomato thread 1-ta; `/admin/data-sources`-e "এখনো
  কোনো ম্যানুয়াল দাম লেখা হয়নি।" Ar **partner fee-ta tomake
  boshate hobe** — `/admin/delivery-partners`-e prottek partner-er
  base fee + per-kg fee dao (tomar business rate, ami kono amount
  bosai ni). Tomar DB-r order #11/#12 + test message jemon ache
  temon-i thakbe — heal shudhu khali duplicate muche.

## Update 7.26 — Maruf-er list: nav → footer, per-account cart, KrishiBondhu float + persistence, live BazarDor prices, weather divisions, category toggles + 18-ta notun product, 3-ta choto item (7 Dec 2026)

- **1. Nav → footer (NO DUPLICATE NAV rule):** "আরও" menu (Contact + FAQ) ar
  dark category-bar-er dan dik-er link-gula (বাজারদর / কীভাবে কাজ করে /
  আমাদের সম্পর্কে) + header nav-er "বাজার" (/marketplace) ar "বাজারদর"
  (/prices) — shob ekhon **footer-e shudhu**. Notun shared footer
  (`components/layout/SiteFooter.tsx`): বাজার col (বাজার, বাজারদর,
  কীভাবে কাজ করে, আমাদের সম্পর্কে), সহায়তা col (যোগাযোগ, জিজ্ঞাসা),
  ভোক্তা নীতি col (Privacy/Terms/Refund), brand col (mission, email,
  location). Footer age shudhu PublicLayout-e chilo — ekhon AppLayout-eo
  ache (logged-in user-rao footer theke jete pare). Guest drawer,
  logged-in drawer, TopNav (`nav.tsx`), BottomNav — shob theke ei
  destination-gula shorano; BottomNav ekhon 3 col (Matches, Orders,
  Menu). Category dropdown bar-ta (সব ক্যাটাগরি, সবজি, ফল, শস্য,
  অন্যান্য) ager motoi ache. Ekta asymmetry janiye rakhi: guest-ra
  category-bar-er "সব ক্যাটাগরি" diyeo /marketplace-e jete pare — eta
  brief-e "bar stays" bola chilo, tai rakha hoyeche; Maruf chaile
  shetao ek line-e shorano jabe.
- **2. Cart per-account (ROOT CAUSE fix):** cart age ekta shared
  `fm_cart` key-te chilo — A account-e cart kore B-te login korleo A-r
  cart dekha jeto. Ekhon key account-wise: `fm_cart_<userId>`, guest-er
  jonno `fm_cart_guest`. Account switch korle oi account-er cart load
  hoy (na thakle khali). Purono shared cart prothom load-e ekbar
  migrate hoye jay (je account prothome load kore tar key-te), tarpor
  legacy key muche jay. **Floating cart pill puropuri shorano hoyeche**
  (`FloatingCartPill.tsx` delete) — header cart icon + drawer ager
  motoi ache. BackToTop button ekhon assistant float-er upore boshe
  (shared helper `AssistantFloat.tsx`-e).
- **3. Krishi Bondhu float + persistence:** dan-nicher kone "জিজ্ঞাসা
  করুন" toggle button (`components/assistant/AssistantFloat.tsx`) —
  click korle assistant floating panel-e khole (380px, 70vh), "জিজ্ঞাসা
  করুন" / X toggle. Chat ekhon **per-user localStorage-e persist kore**
  (`fm_assistant_conv_<userId>`) — dashboard-e giye fire ashle, ar
  refresh korleo, eki conversation thake. `/assistant` page-e gele
  float button dekha jay na (duita chat instance hobe na bole). Greeting
  shudhu chat-er shurute ekbar, reply-te kono emoji nai — ager rule
  bodlay ni. Account switch-e ager account-er conversation id notun
  account-er key-te lekha hoy na (guard ache). Panel khola thakle
  BackToTop-ta panel-er niche pore jay (panel opaque, z-50) — accept
  kora hoyeche, shared state banano hoy ni.
- **4. বাজারদর pagination:** `/prices` ekhon 12 row/page — numbered
  button + আগের/পরের পৃষ্ঠা, category tab bodle page 1-e fire jay.
- **5. REAL PRICES — BazarDor live API:** `/prices` page-ta puropuri
  notun lekha — ekhon **shudhu live** Programming Hero BazarDor open
  API (`openapi.programming-hero.com/api/bazardor/products`, key lage
  na, 33-ta product, 8 category). Backend server-side fetch kore (15s
  timeout, 1h in-memory cache) ar `GET /api/v1/prices/bazardor`-e dey;
  page-e source + তথ্যের তারিখ (server fetch time, API-te date field
  nai) dekhano hoy. **"ডেমো" shobdo page-e ar kothao nai.** API down
  thakle 503 + honest "লাইভ বাজারদর এখন লোড হয়নি — একটু পরে আবার
  চেষ্টা করুন।" state — synthetic/admin-entered number kokhono real
  bole dekhano hoy na. Purono synthetic section-gula (hub prices,
  forecast, history chart, hubs map, price records) page theke geche —
  backend endpoint-gula ache (admin data-sources + product detail ekhono
  use kore). Admin manual price entry admin feature hishebe ache, kintu
  public page-e ar feed kore na. API-te fruits category nai — shudhu
  বাজারদর page-er jonno, marketplace-er fol alada seed data.
- **6. Weather — 8 division:** Dhaka default; chip grid-e 8 division
  (ঢাকা, চট্টগ্রাম, খুলনা, রাজশাহী, বরিশাল, সিলেট, রংপুর, ময়মনসিংহ)
  — click korle oi division-er weather load hoy (ager Open-Meteo
  setup, backend 10-min cache). Barishal/Rangpur/Mymensingh backend
  `config.py` HUB_PROFILES + frontend FALLBACK_HUBS — duitai notun.
  Sandbox-e Open-Meteo unreachable (proxy, code na) — tai sandbox-e
  honest "তথ্য পাওয়া যাচ্ছে না" state dekhay; Maruf-er machine-e asol
  data ashbe (v7.25-eo eki chilo).
- **7. Category toggles + 18-ta notun product:** toggles age kaj korto
  (sandbox-e prove hoyeche) — kintu filter shudhu component state-e
  chilo, URL bodlato na: refresh/back-e filter hariye jeto ar URL
  mitthe bolto. Ekhon **URL-ই single source of truth**
  (`?category=veg,fruit`) — toggle korle URL bodlay, refresh-e filter
  thake. Seed catalogue 10 → 28: notun 18-ta (গাজর, শসা, লাউ, পেঁপে,
  করলা, ঢেঁড়স, আপেল, আঙুর, কমলা, পেয়ারা, নারিকেল, গম, ভুট্টা, মসুর
  ডাল, সরিষা, আদা, রসুন, হলুদ) — sob ৳/kg, 6 demo farmer-er moddhe
  vag kora. **Startup seeder** (`main.py:_seed_missing_products`):
  prottek backend start-e je seed product DB-te nai sheta insert kore
  (farmer + name diye, additive/idempotent — ager price/stock chhoya
  hoy na), fresh DB lagbe na. Seed description-er purono "ডেমো
  তালিকা — দাম কেবল উদাহরণ।" bakko-tao startup-e muche jay — shudhu
  jokhon description ekhono seed template (oi bakko diye shesh), kono
  farmer-edit kora description chhoya hoy na. Notun crop-er kono local
  photo nai — ProductImage-er leaf fallback tile dekhay (vul photo
  bosano hoy ni). Kono fake review/rating/testimonial nai.
- **8. Theme polish:** orange #F48721 ekmatro action accent,
  dark-green #041F1E nav, cream #FBF9F5 bg — touched page-gula (prices,
  weather, marketplace, footer, assistant panel) eki system-e. Ekta
  overlap dhora porechilo verify-te: desktop-e float button-ta prices
  pagination-er "পরের পৃষ্ঠা" button-er upore porto — AppLayout-er
  main-er desktop bottom padding `lg:pb-10` → `lg:pb-24` kore fix
  kora hoyeche (rect measure kore overlap=false prove kora). Mobile-e
  FAB pattern-e content-er ekdom nicher 1.5rem float-er niche jete
  pare — standard chat-widget behaviour, scroll korlei pawa jay.
- **9. Tinta choto item:**
  - **(a) Order #5 delivery-status mismatch — ROOT CAUSE FIX:** heal
    (`_heal_completed_orders`)-er filter age shudhu picked_up/
    in_transit cover korto — "assigned" obosthay completed hoye thaka
    legacy row theke jeto, tarpor delivery egolei #5-er symptom.
    Ekhon filter-e "assigned"-o ache, AR delivery update-e write-time
    flip ache (`routers/deliveries.py`): picked_up/in_transit-e gele
    completed order abar accepted hoye jay. Delivered path ager motoi
    (accepted → completed + notification). Live prove: sandbox order #1
    completed+assigned baniye backend restart — log-e "Healed 1
    completed order(s)", status accepted; API-te picked_up dileo
    accepted-e fire ashe.
  - **(b) /messages/2 English error — localize kora (v7.23-ei fix
    chilo, verify kora):** backend 403 "Not a participant in this
    conversation" dey, frontend `errNotParticipant` diye Bangla
    dekhay: "আপনি এই কথোপকথনের অংশ নন" — live screenshot-e prove.
  - **(c) Audit log UTC — Dhaka time (v7.23-ei fix chilo, verify
    kora, notun kore vangini):** `fmtDateTimeLong` Asia/Dhaka use
    kore. Live prove: API-te created_at 15:32 UTC, page-e "৭ ডিসেম্বর,
    ২০২৬ এ ২১:৩২" — Dhaka time thik.
- **Kono migration NAI** — schema bodlay ni, `alembic upgrade head`
  lagbe na. **Backend restart kortei hobe** — restart-e startup
  seeder (18-ta notun product) + heal cholbe.
- **Verify:** typecheck pass, `npm run build` pass, frontend test
  **334/334** (baseline 333 + notun: cart per-account isolation +
  legacy migration, nav footer-only, prices BazarDor 5-ta), backend
  test **711 passed + 1 pre-existing OR-Tools env fail**
  (`test_plan_and_optimize_unknown_hub_404` — pristine tree-eo
  (v7.25 HEAD) fail kore, amar change-er sathe somporko nai), 24
  skipped. Notun backend test: `test_v726.py` 10-ta (BazarDor
  normalise/cache/failure 3-ta, endpoint 200/503 2-ta, heal 2-ta,
  delivery flip 1-ta, startup seeding 2-ta); hub list update 3-ta
  file-e (`test_forecasting.py`, `test_api.py`,
  `test_foundation.py` — 5 theke 8 hub). Sandbox Playwright verify
  40-ta check: **39/40 pass** — baki 1-ta amar script-er vul
  expectation chilo (non-participant 404 na, **403** — curl diye
  alada kore prove kora: `GET /conversations/2` as transporter →
  403 "Not a participant"). Screenshots
  `~/workspace/your_files/farmmarket/shots-v726/` (16-ta + bottom-fix
  09b). Live BazarDor: `GET /api/v1/prices/bazardor` 200, 33 product,
  fetched_at soho; products 28-ta; hubs 8-ta.
- **Ekta jinish Maruf-er decision-er jonno (scope-er baire, tai
  fix kori ni):** Krishi Bondhu-ke dam jiggesh korle template fallback
  ekhono stored (demo) price record cite kore — "আলু— 32.0 per kg,
  Bogura (Bogura demo market) (source: Illustrative demo data...)" —
  honest label, kintu "demo" shobdo-ta assistant-er reply-te ashe.
  Prices page clean, kintu assistant-er price context-ta live
  BazarDor feed theke anle ei shobdo-tao jabe — eta chaile porer
  version-e korbo.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, **`alembic upgrade head` lagbe
  NA**, tarpor `npm run build` + `npm run preview`, **backend restart
  kortei hobe** (restart-e 18-ta notun product ashbe + heal cholbe).
  Tarpor test koro: header-e ar বাজারদর/কীভাবে কাজ করে/আমাদের
  সম্পর্কে/আরও nai — footer-e ache; /prices-e 33-ta live dam, source +
  তারিখ, pagination; weather-e 8-ta division chip; marketplace-e ফল
  toggle → 7-ta fol, URL-e `?category=fruit`; cart A account-e rekhe
  B-te login → B-r cart khali; "জিজ্ঞাসা করুন" button-e panel khole,
  message refresh-er poreo thake. Tomar DB-r ager order/product jemon
  ache temon-i thakbe — seeder shudhu missing product add kore.

## Update 7.27 — Krishi Bondhu live dam, 18-ta product-er asol photo, single-select toggle + loading, logged-in nav-e বাজার/বাজারদর ferot, বাজারদর-e 8 division (DAM/Dordekha) (7 Dec 2026)

- **A. Krishi Bondhu ekhon LIVE BazarDor dam bole (stored demo record ar na):** age
  dam jiggesh korle assistant stored PriceRecord cite korto — "Bogura demo
  market… source: Illustrative demo data". Ekhon price context-ta
  `GET /api/v1/prices/bazardor`-er eki server-side feed theke ashe
  (`services/rag.py: live_price_context` — Bangla naam / slug / English alias
  diye match: potato→alu, onion→peyaj, begun, kaccha-moric, chal, mosur-dal,
  sorishar-tel, rui-mach, ilish-mach, murgi, dim, ada, roshun…; "alu" kokhono
  "value"-r sathe milbe na, "ada" kokhono "salad"-er sathe na — false-positive
  guard ache). Reply-te live dam + source cite kore: "- আলু — ৳৩০/কেজি
  (গতকাল ৳৩২, ▼ ৬.২%) (উৎস: BazarDor লাইভ বাজারদর —
  openapi.programming-hero.com/api/bazardor; তথ্যের তারিখ: 2026-12-07)".
  Feed down thakle honestly bole "লাইভ বাজারদর এখন পাওয়া যাচ্ছে না — …এই
  মুহূর্তে কোনো দাম বলতে পারছি না।" — demo/synthetic number kokhono asol bole
  dekhano hoy na, price answer-e "demo"/"ডেমো" shobdo ashei na. Feed-e nai
  emon ponno (jemon টমেটো — BazarDor-er 33-tay nai) jiggesh korle: "এই পণ্যের
  লাইভ দাম এই মুহূর্তে পাওয়া যায়নি।" Dam-er proshno na hole price section
  ashei na. Ekta bug dhora porechilo verify-te: API-r `change.pct`-tei sign
  thake (-6.3), age "▼ -৬.৩%" (double negative) render hoto — ekhon `abs()`
  use kore, direction glyph-e thake. Greeting shudhu chat-er shurute ekbar,
  reply-te kono emoji nai, chat per-user persist kore — ager rule bodlay ni.
  `/chat` + `/chat/stream` duitai live context use kore.
- **B. 18-ta product-er asol photo (leaf placeholder ar na):** v7.26-er 18-ta
  notun product-er kono photo chilo na — marketplace-e leaf tile dekhato
  (হলুদ, রসুন, আদা, নারিকেল, পেয়ারা, কমলা, আঙুর, আপেল, ঢেঁড়স, করলা…).
  Ekhon 28-ta product-er shobar asol photo ache —
  `frontend/public/images/crops/`-e CC-licensed photograph (Wikimedia
  Commons theke, local-e save kora — runtime-e kono CDN na): গাজর (bundle),
  শসা, লাউ, পেঁপে (kata), করলা, ঢেঁড়স, আপেল, আঙুর, কমলা, পেয়ারা, নারিকেল,
  গম, ভুট্টা, মসুর ডাল, সরিষা, আদা, রসুন, হলুদ (guro + kacha). Duitai vul
  pick dhora porechilo verify-te ar bodlechi: করলা-r prothom photo-ta ful
  chilo (fol na), আদা-r prothom-ta ekta concert-er chobi chilo ("Ginger
  Root" band!) — duitai asol ponner photo diye replace kora, baki 16-tao
  chokhe dekhe verify kora. `crops.ts`-er `productPhoto` mapping-e 18-ta
  entry jog hoyeche; leaf tile shudhu last-resort broken-image fallback
  hishebe ache (`ProductImage.tsx` — kono product card-e ar dekha jay na).
  **MOST IMPORTANT — DB backfill:** v7.26 seeder product-gula image charai
  insert korechilo, tai shudhu insert-if-absent korle Maruf-er DB-te photo
  ashto na. Ekhon startup seeder (`main.py:_seed_missing_products`) age theke
  thaka seed row-er KHALI `image_url`-o bhore dey (`PRODUCT_PHOTOS`,
  `seed_products.py`-te) — farmer-er nijer bosano photo (non-empty
  image_url) kokhono overwrite hoy na. Notun insert-eo photo boshe.
  `seed_demo.py`-teo eki rule. Sandbox-e v7.26-era DB-te restart kore
  proman: log-e "backfilled 28 photo(s)", API-te 28/28 product-er
  image_url set, khali ektao nai.
- **C. Category toggle — single-select + loading state:** (a) marketplace
  load hote ~5s lage; oi window-e shob count (০) dekhato ar toggle click
  korle kichu hoto na — mone hoto toggle noshto. Ekhon load howar shomoy
  category card-e "লোড হচ্ছে…" lekha thake ar checkbox-gula disabled
  (click korleo kichu hoy na — `toggleCat`-eo guard ache). (b) Toggle age
  MULTI-select chilo: ফল-er pore সবজি click korle `?category=fruit,veg`
  hoye 19-ta item dekhato. Ekhon **single-select**: click korle shudhu oi
  category (সবজি → 12-ta, `?category=veg`; ফল → 7-ta, `?category=fruit`),
  active-ta abar click korle filter clear hoye jay (28-ta fire ashe). URL-i
  ekhono single source of truth — refresh/back-e filter thake; purono
  multi-value URL (`?category=fruit,veg`) dile prothom-ta shudhu ney.
- **D. Logged-in nav-e বাজার + বাজারদর FEROT (v7.26 regression fix):**
  v7.26-er "nav → footer" guest homepage header-er jonno chilo, kintu
  logged-in role nav-eo over-apply hoye giyechilo — farmer nav-e shudhu
  ড্যাশবোর্ড, স্মার্ট ম্যাচ, আবহাওয়া, অর্ডার, অফার, মেসেজ, খামার, কৃষি বন্ধু
  chilo. Ekhon `nav.tsx`-te duita link v7.25-er position-ei fire esheche
  (বাজার ড্যাশবোর্ড-er pore, বাজারদর স্মার্ট ম্যাচ-er pore) — farmer, buyer,
  admin, transporter shobar nav-e; mobile bottom tab bar-eo (5 col-e fire
  gelo: বাজার, স্মার্ট ম্যাচ, বাজারদর, অর্ডার, Menu) ar drawer-er filter-o
  v7.25-er moto (tab bar-er link drawer-e duplicate hoy na). **Guest
  header ager motoi clean** (কোনো আরও/বাজারদর/কীভাবে কাজ করে/আমাদের সম্পর্কে
  link nai) ar **footer-e link duita thak-i** (guest-der jonno dorkar) —
  ei duita link-er jonno Maruf-er explicit icchay no-duplicate rule override
  kora hoyeche. কীভাবে কাজ করে / আমাদের সম্পর্কে logged-in nav-e ferano
  hoy ni — Maruf shudhu বাজার + বাজারদর-er kotha bolechilo.
- **E. বাজারদর page-e 8 division chip (DAM / Dordekha):** weather page-er
  motoi chip grid (ঢাকা default; চট্টগ্রাম, খুলনা, রাজশাহী, বরিশাল, সিলেট,
  রংপুর, ময়মনসিংহ). **ঢাকা default-e ager BazarDor table-i thake** (33
  product, আজ/গতকাল/পরিবর্তন/গত সপ্তাহ/গত মাস). Onno division click korle oi
  division-er capital district-er DAM (কৃষি বিপণন অধিদপ্তর) দৈনিক দাম ashe
  — Dordekha (`dordekha.pages.dev`) official DAM data-r plain REST API, key
  lage na. Backend server-side fetch kore (15s timeout, 1h per-district
  cache), `GET /api/v1/prices/dordekha?district=Chattogram`; `/latest`
  endpoint-e ek call-e pura district snapshot ashe (ঢাকা 122 row, চট্টগ্রাম
  75, খুলনা 104). Fixed basket (26-ta common ponno — আলু, পেঁয়াজ, রসুন,
  আদা, কাঁচা মরিচ, টমেটো, বেগুন, ফুলকপি, গাজর, শসা, লাউ, পেঁপে, করলা,
  ঢেঁড়স, চাল, মসুর ডাল, সরিষার তেল, আপেল, আঙুর, কমলা, কলা, মুরগি, গরু,
  ডিম, রুই, তেলাপিয়া) — exact-name match, variant priority ache (দেশি আলু
  age, na thakle হল্যান্ড; দেশি পেঁয়াজ age, na thakle নতুন). Prottek row-te
  খুচরা গড় + সর্বনিম্ন–সর্বোচ্চ + একক (কিলোগ্রাম/লিটার/৪ পিছ…) + **nijer
  price_date** + citable Dordekha link. **Honesty:** snapshot date ar
  prottek row-r date API jemon diyeche temon-i dekhano hoy — data pichiye
  thake (latest report 2026-12-06, kono row-r date 2026-12-02/03-o ache),
  kokhono "aajker" bole chalano hoy na; page-e porishkar lekha thake "এই
  দাম চট্টগ্রাম জেলার খুচরা দাম — …প্রতিটি পণ্যের তারিখ আলাদা হতে পারে।"
  Kono district-e ponno na thakle row-ta baad — Dhaka-r number copy kora
  hoy na, kono % markup ba interpolation nai; zero-avg row (jemon Tomato
  Imported 0) skip hoy. Dordekha down thakle 503 + eki honest "লাইভ
  বাজারদর এখন লোড হয়নি" state. Live prove: চট্টগ্রাম — পেঁয়াজ ৳৬০, টমেটো
  ৳৮৫, আলু (হল্যান্ড) ৳২৪; খুলনা — পেঁয়াজ ৳৪৮, টমেটো ৳৫৬ (ঢাকা BazarDor
  পেঁয়াজ ৳৫৪ theke alada — division-e shotti dam alada).
- **Kono migration NAI** — schema bodlay ni, `alembic upgrade head`
  lagbe na. **Backend restart kortei hobe** — restart-e photo backfill +
  heal cholbe.
- **Verify:** typecheck pass, `npm run build` pass, frontend test
  **340/340** (baseline 334 + notun 6-ta: crops photo 1-ta, marketplace
  single-select + loading 2-ta, prices division 3-ta), backend test
  **731 passed + 1 pre-existing OR-Tools env fail**
  (`test_plan_and_optimize_unknown_hub_404` — pristine tree-eo fail kore,
  amar change-er sathe somporko nai), 24 skipped. Notun backend test:
  `test_v727.py` 11-ta (live price matching/false-positive guard/feed-down/
  template honesty bn+en/OpenRouter prompt/endpoint), `test_v727_dordekha.py`
  7-ta (basket exact-match/zero-avg skip/fallback/unit mapping/cache/
  endpoint 200/400/503), `test_v727_photos.py` 2-ta (28-ta photo file +
  JPEG magic, seeder backfill + farmer photo untouched). Sandbox Playwright
  verify **32/32 check pass**: guest header-e আরও nai + footer-e বাজার/
  বাজারদর ache; farmer + buyer nav-e বাজার/বাজারদর ache ar link kaj kore;
  marketplace-e 28-ta product, leaf placeholder **0-ta**, 28/28 photo local
  crops theke load hoyeche; toggle সবজি → 12-ta `?category=veg`, ফল →
  7-ta `?category=fruit`, abar click → clear; prices Dhaka default BazarDor
  (আলু ৳৩০, পেঁয়াজ ৳৫৪), চট্টগ্রাম + খুলনা Dordekha (upore number-gula);
  assistant float-e আলুর দাম ৳৩০ + পেঁয়াজ ৳৫৪ live source soho, টমেটো-te
  honest "পাওয়া যায়নি" (kono dam bola hoy ni), "demo" shobdo nai, emoji
  nai, greeting ekbar-o na (template mode-e greeting ashe na), refresh-er
  poreo chat thake. Screenshots
  `~/workspace/your_files/farmmarket/shots-v727/` (11-ta). Live API check:
  BazarDor alu 30/peyaj 54/begun 44; Dordekha Chattogram 75 row, Khulna 104
  row, date 2026-12-06.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, **`alembic upgrade head` lagbe NA**,
  tarpor `npm run build` + `npm run preview`, **backend restart kortei
  hobe** (restart-e 28-ta product-er photo backfill hobe). Chokhe dekhar
  jinish: `/marketplace`-e shob product-er asol photo (আদা-r photo-ta
  ekhon asol ada — age vul kore concert-er chobi chole gechilo, thik kora
  hoyeche); login kore top nav-e বাজার + বাজারদর; `/prices`-e division
  chip-gula (চট্টগ্রাম/খুলনা click kore dekho — dam Dhaka theke alada);
  "জিজ্ঞাসা করুন" button-e "আলুর দাম কত" jiggesh koro — live ৳৩০ ashar
  kotha. Tomar DB-r ager order/product jemon ache temon-i thakbe — seeder
  shudhu khali image_url bhore, farmer-er bosano photo chhoy na.

## Update 7.28 — category hover dropdown (homepage + marketplace), sea-green nav, colourful + MSN weather, "Thinking...", GhorerBazar mobile, division pill row (7 Dec 2026)

- **A. Top category bar-e HOVER dropdown (homepage + marketplace, duita-tei):**
  Maruf-er pathano grocery-site screenshot-er moto — category-r upor cursor
  nile shada panel khule oi category-r asol product-gula dekhay. Ekta shared
  component (`CategoryBar.tsx`) homepage + marketplace — duita jaygay eki
  bar, eki dropdown. Live catalogue theke group kore (hardcode na): সবজি →
  12-ta (টমেটো, আলু, পেঁয়াজ, বেগুন, মরিচ, ফুলকপি, গাজর, শসা, লাউ, পেঁপে,
  করলা, ঢেঁড়স — catalogue-e naam "মরিচ", "কাঁচা মরিচ" na), ফল → 7-ta (আম,
  কলা, আপেল, আঙুর, কমলা, পেয়ারা, নারিকেল), শস্য → 5-ta (চাল, গম, ভুট্টা,
  মসুর ডাল, সরিষা), অন্যান্য → 4-ta (পাট, আদা, রসুন, হলুদ). Bangla naam
  dekhay; lomba list (12 veg) panel-er vitore scroll hoy. Product-e click
  korle oi product-er detail khole (`/marketplace/:id` — notun route na);
  category naam-e click korle ager motoi grid filter hoy, single-select,
  URL-synced (`?category=veg`). **Touch + keyboard:** mobile-e tap korle
  dropdown khole (abar tap / baire tap korle bondho), keyboard-e Tab kore
  focus dileo khole, Escape-e bondho hoy — hover-i ekmatro rasta na. Ekta
  bug dhora porechilo verify-te: tap korle focus age panel khulto, tarpor
  click toggle kore sathe sathe bondho kore dito — prothom tap-e kichu hoto
  na mone hoto; ekhon focus-open shudhu category link-e, chevron shudhu
  toggle kore. **Sidebar toggle jemon chilo temon-i ache** (dropdown
  navigation, sidebar filtering — duita alada kaj); v7.27-er photo, division
  chip, KrishiBondhu live dam, logged-in nav — kichu bodlay ni. Dropdown-e
  shudhu PRODUCT link (content) — kono nav destination (বাজার/বাজারদর/
  ড্যাশবোর্ড) nai, tai no-duplicate-nav rule bhanga hoy na. Guest mobile
  drawer-er category link-gula sorano hoyeche (bar ekhon shob size-e
  dekha jay, tai drawer-e duplicate hoto).
- **B. Nav + footer ekhon SEA GREEN (ar kalo-kalo na):** purono #041F1E
  pray kalo dekhate — ekhon `#2A7D4F` (classic sea green #2E8B57 theke ek
  chimti garo, ekoi hue ~147°; shada text-er contrast ~5.07:1, AA pass —
  shuddho #2E8B57-te 4.25:1 hoto, choto nav text-er jonno kom porto).
  Ek jayga thekei bodleche (`--fm-navgreen` / tailwind `navgreen`) — top nav
  bar (role nav + category bar), footer, hero carousel, CTA section, language
  toggle-er active pill — shob sea green. Orange #F48721 accent ar cream
  #FBF9F5 background ager motoi. Dark-mode `night` token bodlay ni (dark
  mode ichha korei dark).
- **C. Weather page — colourful + Microsoft Weather (MSN) layout:** (a)
  Condition-onujayi rong: rod (clear) holud-komola gradient, brishti neel,
  megh dhusor-neel — current-conditions card-e gradient, temperature/forecast
  accent-eo rong, active division chip-e orange ring. (b) Header: boro
  temperature + **°C/°F toggle** (shob temp-i asol conversion — header,
  High/Low, 7-day card, hourly chart, pill temp: ২১°C → ৬৯°F), condition
  text, ajker High/Low, humidity + "+১টি আরও" expandable (wind, pressure,
  UV, visibility, precipitation, observed time). (c) Detail tab 8-ta:
  সংক্ষেপ, বৃষ্টিপাত, বাতাস, বায়ুর মান, আর্দ্রতা, চাপ, UV, দৃশ্যমানতা —
  shob value asol Open-Meteo data (wind direction degree soho arrow, UV
  index + scale: কম/মাঝারি/বেশি/খুব বেশি/চরম); **বায়ুর মান Open-Meteo
  weather response-e thakei na** — tai oi tab-e shotti kore "তথ্য নেই"
  dekhay, kono number banano hoy na. (d) 7-day forecast card row: গতকাল +
  আজ (highlighted, orange ring, lomba) + porer 5 din — date, weekday,
  icon, high/low, brishtir %. (e) Hourly chart: temperature curve + niche
  orange gradient fill, prottek ghontay icon + temp, sunrise/sunset marker
  line (সূর্যোদয় ৬:২৮ AM, সূর্যাস্ত ৫:১১ PM — asol Open-Meteo), precipitation
  % bar; **moon phase ache, kintu banano na** — date theke deterministic
  astronomy (synodic month 29.530588853 din, 2000-01-06 new moon theke) —
  aj (7 Dec) অমাবস্যা · ৩%. (f) Page background halka neel/lavender (MSN-er
  moto), site nav sea green-i thake. Backend-e Open-Meteo extend kora
  hoyeche (`openmeteo.py` — wind_direction, pressure, visibility, hourly
  temperature/probability, sunrise/sunset, uv_index_max) + frontend-e
  direct fallback-eo eki; **code-only, kono migration NAI**.
- **D. KrishiBondhu loading text — "Thinking...":** chat-e proshno korle
  age "পরামর্শ তৈরি হচ্ছে…"/"Preparing advice…" dekhato. Ekhon
  `ti_preparing` bn + en — duita-tei exactly **"Thinking..."** (Maruf-er
  chawa English shobdo). Floating panel + full page — duita-tei eki
  `AssistantPage`, ar kono "preparing advice"/"loading" text chat-e nai.
  Verify-te proshno kore screenshot newa hoyeche.
- **E. Mobile homepage — GhorerBazar-er moto (mobile breakpoint shudhu,
  desktop ager motoi):** (1) Header minimal (hamburger, logo, cart badge)
  ager motoi. (2) Header-er nichei promo banner carousel — hero-r asol
  photo + asol offer text (kono discount banano hoy na). (3) "ফিচার্ড
  ক্যাটাগরি" — horizontal scrollable row, photo soho category card + niche
  naam (সবজি, ফল, শস্য, অন্যান্য — asol photo), swipe kora jay. (4) "টপ
  সেলিং পণ্য" — 2-column grid, "বেশি বিক্রি হচ্ছে" orange ribbon, photo,
  Bangla naam, asol dam; best seller asol `sold_count` theke top 5 (টমেটো
  ৫, আলু ৪, পেঁয়াজ ৩, আম ২, চাল ১ — sandbox-e asol checkout diye toiri
  kora data). **Kono discount badge / strikethrough / "Save ৳X" nai** —
  product-er kono asol discount field-i nai, tai kichu banano hoy ni.
  (5) Bottom tab bar (mobile only, fixed): হোম, মেনু, কার্ট (badge =
  distinct product), অনুসন্ধান, অ্যাকাউন্ট — MENU drawer khole; Maruf
  GhorerBazar pattern-i cheyechilo bole header + bottom bar — duita-tei
  cart/search/account thaka ichhakrito (no-duplicate rule-er ei
  jaigay override). (6) Floating cart pill (count + total) dan dike — cart
  khali thakle dekha jay na, buyer/guest-er jonno shudhu. (7) Order: promo
  banner → Featured Categories → Top Selling (tarpor ager section-gula).
  Stack thik kora: tab bar 4rem → cart bar 3rem → assistant button →
  pill → back-to-top — ekta arektar upor pore na, content-o tab bar-er
  niche dhaka pore na.
- **F. Division pill row (weather + বাজারদর — duita-tei):** ager 2-row chip
  grid-er bodole EKLIN-e horizontal scrollable pill card row, < > arrow
  button soho (mobile-e swipe, kokhono 2 line hoy na). Weather-e prottek
  pill-e: division naam + condition icon (raat hole 🌙) + asol temperature
  (ঢাকা 🌙 ২১°), selected-ta highlight, Dhaka default-e choto home icon.
  বাজারদর-e eki row (ঢাকা first, tarpor চট্টগ্রাম, খুলনা, রাজশাহী, বরিশাল,
  সিলেট, রংপুর, ময়মনসিংহ) — division bodle table-o ager motoi bodlay
  (ঢাকা = BazarDor, onno-ra = Dordekha). Arrow shudhu overflow thakle
  scroll kore (mobile-e 320px kore; desktop-e shob pill ek line-e dhore
  gele arrow no-op — etai thik).
- **Kono migration NAI** — schema bodlay ni, `alembic upgrade head`
  lagbe na. **Backend restart kortei hobe** — notun Open-Meteo field + code
  serve korte restart lage.
- **Verify:** typecheck pass, `npm run build` pass, frontend test
  **397/397** (v7.27 baseline 340 + notun 57-ta: CategoryBar 9, weather
  util/openmeteo 35, division pill row 6, bottom nav 6, floating pill 6,
  Landing mobile 3, Weather/Prices 18, dictionary 1 — ager 349 theke
  bereche), backend test **743 passed, 14 skipped, 0 failed** (v7.27
  baseline 731 + notun weather test 1-ta, OR-Tools fail-ta ebar reproduce
  hoy ni; skip count environment-onujayi bodlay). Notun backend test:
  weather hourly + notun field 19/19. Sandbox Playwright verify
  (fresh build, port 8014): guest homepage hover সবজি → panel-e 12-ta
  asol naam (উপরে list), টমেটো click → detail; marketplace hover ফল →
  7-ta, কমলা click → detail; category naam click → `?category=veg` →
  `?category=fruit` (single-select); keyboard focus-e শস্য khole, Escape-e
  bondho; mobile tap-e সবজি khole; farmer homepage hover অন্যান্য → 4-ta,
  marketplace hover শস্য → 5-ta; nav + footer sea green (computed
  `rgb(42, 125, 79)`); weather: 8 pill ek line-e (ঢাকা default, home icon,
  asol temp), °C→°F-te ২১°→৬৯°F, Wind tab-e 9.2 km/h + direction, 7-day
  card (আজ highlighted), hourly curve + sunrise ৬:২৮ AM / sunset ৫:১১ PM
  marker + moon অমাবস্যা ৩%; বাজারদর: pill row ek line, arrow-te mobile-e
  320px scroll, খুলনা click-e Dordekha table; mobile (390px): promo
  banner, Featured Categories row (photo soho), Top Selling 2-col grid
  (বেশি বিক্রি হচ্ছে ribbon, kono discount badge nai), bottom tab bar
  (হোম active), floating pill (add korar pore), pill tab bar-ke dhake na;
  assistant-e "আলুর দাম কত?" jiggesh korle "Thinking..." dekha jay,
  tarpor answer ashe, "Preparing advice" kothao nai; "ডেমো" shobdo
  homepage-e nai. Screenshots
  `~/workspace/your_files/farmmarket/shots-v728/` (01–27). Ekta service
  restart majhkhane build + backend suite mere diyechilo — duitai abar
  chalano hoyeche (build fresh, backend 743 pass), ar `/tmp`-er purono
  verify script-gula muche giyechilo bole notun kore likhe verify kora
  hoyeche — app-er code-e kichu haray ni.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, **`alembic upgrade head` lagbe NA**,
  tarpor `npm run build` + `npm run preview`, **backend restart kortei
  hobe**. Chokhe dekhar jinish: homepage-e সবজি/ফল-er upor cursor nile
  shada dropdown (টমেটো-te click kore dekho); nav + footer ekhon sea
  green (age pray kalo chilo); `/weather`-e notun MSN layout (pill row,
  °F toggle, tab-gula, hourly curve); phone-e (390px) homepage —
  banner, Featured Categories row, Top Selling grid, nicher tab bar;
  "জিজ্ঞাসা করুন"-e proshno korle "Thinking..." dekhabe. Tomar DB-r ager
  order/product jemon ache temon-i thakbe.

## Update 7.29 — logo → dashboard jokhon login, category bar guest-only, mobile ek menu + ek choto banner, admin category create/rename/delete (8 Dec 2026)

- **A. Logo click — login thakle dashboard-e jay:** age logo `<Link to="/">` chilo
  duita layout-ei, tai login thakleo bazar-ei theke jeto. Ekhon logo `roleHome()`
  use kore — buyer/farmer/transporter → `/dashboard`, admin → `/admin`; guest-er
  logo ager motoi `/` (homepage). `AppLayout` + `PublicLayout` duita-tei. Maruf-er
  screenshot-er issue (buyer "Dhaka Fresh Mart" homepage-e logo click koreo
  bazar-ei thaka) — ekhon logo click-e dashboard khole, heading "স্বাগতম, Dhaka
  Fresh Mart" soho.
- **B. Category bar — guest-only:** v7.28-er hover dropdown-wala category bar
  (`সব ক্যাটাগরি, সবজি, ফল, শস্য, অন্যান্য`) login thakleo homepage + marketplace-e
  dekha jeto. Ekhon bar-ta shudhu guest-er jonno — login thakle homepage AND
  `/marketplace` duita-tei bar-ta ekebarei thake na. Marketplace-er sidebar filter
  toggle-gula touch kora hoy ni — login user-der kenakatar jonno ogula dorkar,
  ogula thik motoi ache (সবজি ১২, ফল ৭, শস্য ৫, অন্যান্য ৪, live count soho).
  Guest-er experience bodlay ni: bar + hover dropdown ager motoi kaaj kore.
- **C. Mobile menu — ekhon EKTAA trigger:** phone-e upore hamburger (☰) AR
  nicher tab bar-er "মেনু" — duita menu button dekha jeto. Header-er hamburger
  tule deoa hoyeche (desktop-e emniteo `lg:hidden` chilo, tai desktop bodlay ni);
  ekhon ekmatro trigger nicher tab bar-er মেনু — guest + logged-in, duita-tei.
  Duitar target eki drawer chilo, tai unify korte hoy ni, shudhu uporer-ta
  sorano hoyeche.
- **D. Mobile hero — EKTAA banner, choto kore:** phone-e carousel (dots + arrow
  soho khali photo banner, kono text/CTA chokhe porto na) sorano — carousel ekhon
  `hidden lg:block` (desktop split hero ager motoi ache). Mobile-e shudhu ekta
  banner: bazar-er photo + headline ("ফসলের ন্যায্য দাম, বাজার এখন হাতের মুঠোয়")
  + text + komla "বাজার ঘুরে দেখুন →" CTA. Banner-er height komano: mobile-e
  240px (age 320px) — Featured Categories upore uthe ashe, headline + CTA puropuri
  dekha jay, kata pore na. Desktop hero height (380px) ager motoi.
  - **Asol bug-ta chilo onno jaygay:** banner-er text code-e thakleo chokhe
    dekha jeto na — `ProductImage` tar `className` nijer RELATIVE wrapper-e
    merge kore, tai `absolute inset-0` pass korleo photo-ta flow theke beroto
    na; 240px lomba wrapper headline + CTA-ke banner-er NICHE thele dito
    (text banner-er baire, trust strip-er kache vasto). Fix: photo-ta asol
    `absolute inset-0` wrapper-er vitore, ar text div-er nijer
    `min-h-[240px] / lg:min-h-[380px]` (ager `h-full`-er bodole). Eta desktop-er
    photo banner-keo thik koreche — age desktop-eo dan diker banner-e headline
    dekha jeto na, ekhon dekha jay.
- **E. Admin category — create / rename / delete (`/admin/categories`):**
  `Category` table age thekei chilo, kintu keu category banate parto na — ekhon
  admin pare. Admin panel-e notun "ক্যাটাগরি" section (ড্যাশবোর্ড-er quick action
  + `/admin/categories` route, admin-only):
  - **Create:** Bangla naam likhe "ক্যাটাগরি যোগ করুন" — duplicate naam hole
    clean 409 ("এই নামের ক্যাটাগরি আগেই আছে"), non-admin 403.
  - **Rename:** pencil icon → inline edit → সংরক্ষণ. Duplicate naam-e 409,
    kono silent overwrite nai.
  - **Delete:** khali category confirm modal diye muche jay. Product thakle
    DELETE BLOCK — porishkar message product-er count soho, jemon "এই
    ক্যাটাগরিতে ২টি পণ্য আছে — আগে পণ্য সরান". Admin age product-gula soray
    (product form-er live category list theke), tarpor delete kore. Kono
    product hothat category haray na.
  - **মূল ৪-ta (সবজি/ফল/শস্য/অন্যান্য) rename/delete kora jay NA** — backend
    409 + UI-te button disabled ("মূল" badge soho). Karon: bar-er bucket,
    product backfill ar frontend bucket map — sob oi naam-gula diye key kora;
    ekta rename korle or product-gula hothat uncategorised hoye jeto.
    Admin-er banano category-gula rename/delete free (product-count block
    sapekkhe).
  - **Count shudhu LIVE product:** product delete soft delete (`status =
    "removed"`) — age `product_count` + delete-block removed product-o
    gunto, tai ekta category chirokal undeletable hoye jeto. Ekhon count +
    block shudhu `status = "available"` dhore; khali mane sotti khali.
- **F. Live category list — sob jaygay eki source:** category bar, hover
  dropdown, marketplace filter, homepage category tile, product form-er
  category picker — sob ekhon backend-er `GET /api/v1/categories` theke ase
  (age bar/filter hardcoded chilo). Admin notun category banale sathe sathe
  guest-er bar-e othe (khali hole honest empty dropdown — kono fake product
  na), rename korle notun naam-ta sathe sathe bar-e dekha jay, delete korle
  chole jay. Product form-eo live list — farmer notun category-r niche
  product tulte pare. Notun category-r filter key `cat-<id>`; product-er
  `category_id` na thakle naam diye bucket-e pore (ager behaviour).
  Backend: `GET /api/v1/categories` (public, `product_count` soho), `POST /
  api/v1/categories` (admin, 201), `PUT /api/v1/categories/{id}` (admin),
  `DELETE /api/v1/categories/{id}` (admin). `GET /api/v1/products`-e ekhon
  `category_id` + `category_name`-o ase — eki query-te join kore ana hoy
  (`contains_eager`), alada query na, tai N+1 guard-o thik thake. Product
  edit-e `category_id` na pathale ager category thake (QuickEdit form
  category pathay na bole category muche jeto na).
- **Kono migration NAI** — `categories` table age thekei ache, schema bodlay
  ni, `alembic upgrade head` lagbe na. **Backend restart kortei hobe** —
  startup seeder 4-ta base category banay + product-der `category_id`
  backfill kore.
- **Verify:** typecheck pass, `npm run build` pass, frontend test **398/398**
  (v7.28 baseline 397 + notun CategoryBar test 1-ta), backend test
  **19/19** notun category suite (create, duplicate 409, non-admin 403/401,
  rename, rename-duplicate 409, rename-builtin 409, delete empty, delete
  blocked count soho, delete-builtin 409, removed-product thakle delete
  chole, list `product_count`) + N+1 guard test pass (products list 3-ta
  statement-er vitore). Sandbox Playwright verify (vite dev 5173 + backend
  8000, buyer + farmer + admin + guest): guest homepage bar + সবজি hover-e
  টমেটো/আলু; buyer logo click → `/dashboard` ("স্বাগতম, Dhaka Fresh Mart"),
  buyer homepage + marketplace-e bar NAI, sidebar filter ache; farmer logo
  click → dashboard; admin `/admin/categories`-e "মসলা" banalo → guest-er
  bar-e uthlo (dropdown shotti khali, 0 product link) → farmer form-er picker-e
  "মসলা" ashlo → rename "মশলা" → guest bar-e sathe sathe notun naam →
  product tule delete korte gele "১টি পণ্য আছে" bole block → product সরিয়ে
  delete → list theke gelo; mobile (390px): guest + buyer — header hamburger
  0-ta, tab bar মেনু 1-ta, carousel nai, banner 240px, headline (y 279–345)
  + CTA (y 419–467) banner-er vitore (247–487), Featured Categories screen-e
  dekha jay; desktop split hero + carousel ager motoi, dan banner-eo ekhon
  headline + CTA dekha jay. Screenshots
  `~/workspace/your_files/farmmarket/shots-v729/` (01–14). Playwright
  **30/30** check pass. Ekta jinis mone rakhar moto: verify-er prothom
  run-e delete-block test "fail" korechilo — asole code thik chilo, ager
  aborted run-er product (id 30) category-r niche pore chilo bole block-ta
  shotti kaj korechilo; sandbox porishkar kore abar chalate sob pass.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, **`alembic upgrade head` lagbe NA**,
  tarpor `npm run build` + `npm run preview`, **backend restart kortei
  hobe**. Chokhe dekhar jinish: login kore logo-te click korle dashboard
  khulbe (age bazar-ei thakto); login thakle category bar dekhabe na, logout
  korle abar dekhabe; phone-e (390px) homepage — ekta choto banner (headline
  + komla button soho), nicher tab bar-er মেনু chara ar kono menu button
  nai; admin hisebe `/admin/categories`-e giye "মসলা" baniye dekho — guest
  homepage-er bar-e sathe sathe uthbe. Tomar DB-r ager order/product jemon
  ache temon-i thakbe; `/admin/categories`-e giye chaile notun category
  banate paro, kintu **মূল ৪-ta category-r naam bodlano ba mocha jabe na**
  — eta ichhakrito.

## Update 7.30 — admin nav-e ক্যাটাগরি link (8 Dec 2026)

- **Somossa:** v7.29-e `/admin/categories` page-ta chilo (route `App.tsx:161`,
  create/rename/delete soho) kintu nav-e kono link chilo na — Maruf khuje
  pelen na. Admin dashboard-er ekta card-e button chilo (`AdminDashboard.tsx`),
  kintu nav-e na thakay chokhe pore ni. (i18n key `navCategories` =
  "ক্যাটাগরি" / "Categories" age thekei chilo — shudhu entry-ta lagano hoy ni.)
- **Fix:** `frontend/src/components/layout/nav.tsx`-er admin section-e ekta
  entry — `{ to: "/admin/categories", labelKey: "navCategories", icon: Tags,
  roles: ["admin"] }`, ব্যবহারকারী-er por, ডেটা উৎস-er age. Eita-i ekmatro
  jayga — footer, drawer ba dashboard card-e ar kichu add kora hoy ni
  (no-duplicate-nav rule). TopNav + mobile drawer — duitai eki `NAV_ENTRIES`
  list theke ashe, tai ekta entry duita-tei kaj kore. Admin chara onno keu
  (buyer/farmer/transporter/guest) link-ta dekhbe na.
- **Ar kichu bodlay ni:** categories page-er logic, logo/dashboard behaviour,
  guest-only category bar, v7.29-er baki sob — shob ager motoi.
- **Kono migration NAI** — sudhu frontend nav-er ek line, schema bodlay ni,
  `alembic upgrade head` lagbe na. Backend restart-o dorkar nai (tobe
  Maruf-er run command-e restart thakle khoti nai).
- **Verify:** typecheck pass, `npm run build` pass, frontend test **399/399**
  (v7.29 baseline 398 + notun nav test 1-ta: admin nav-e entry ache,
  ব্যবহারকারী-er pore, label bn/en ঠিক, onno role-e nai), backend test
  **750 passed, 24 skipped, 1 failed** — fail-ta chena purono OR-Tools env
  fail (`test_plan_and_optimize_unknown_hub_404`, pristine v7.25-eo fail
  kore). Sandbox Playwright verify (notun spec
  `frontend/e2e/admin-categories-nav.spec.ts`, scratch DB, demo account):
  admin login → nav-e "ক্যাটাগরি" → click-e `/admin/categories` khole,
  "ক্যাটাগরি পরিচালনা" heading + create form + ৪-ta category; buyer login →
  nav-e "ক্যাটাগরি" link **nai** (nav-e ড্যাশবোর্ড, বাজার, স্মার্ট ম্যাচ,
  বাজারদর, আবহাওয়া, অর্ডার, অফার, মেসেজ, কৃষি বন্ধু — ei ৯-ta). Screenshots
  `~/workspace/your_files/farmmarket/shots-v730/` (01–02). Ekta jinis mone
  rakhar moto: verify-er prothom run-gula login step-e fail korechilo — app-er
  dosh na, spec-er selector-er dosh chilo (Bangla UI-te English label
  `getByLabel(/Email/)` khujchilo, ar `getByLabel(/পাসওয়ার্ড/)` "পাসওয়ার্ড
  দেখুন" button-ta dhore felechilo). Bangla label + `input[type=password]`
  diye thik korar por spec **1/1 pass**. Ar ekta: buyer screenshot prothome
  khali spinner eshechilo — count 0 check-ta khali page-eo pass hoye jeto,
  tai spec-e age nav render howar wait + "স্বাগতম" heading-er wait add kora
  hoyeche.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, **`alembic upgrade head` lagbe NA**,
  tarpor `npm run build` + `npm run preview`. Chokhe dekhar jinish: admin
  hisebe login korle uporer sobuj nav-e "ব্যবহারকারী"-er pore **"ক্যাটাগরি"**
  dekhabe — click korlei category পরিচালনা page khulbe (age khujte hoto).
## Update 7.31 — seller verification gate + post moderation (8 Dec 2026)

- **Maruf ja cheyechilen:** seller/farmer verify na howa porjonto kichu
  post korte parbe na; verified seller-er post-o age admin-er kache
  approval request hisebe jabe (post-e vulgar kichu thakte pare); admin
  approve/reject korte parbe feedback soho, ar jekono post delete, hide
  ba restrict korte parbe.
- **Ki holo:**
  - **Verification gate:** farmer (`is_verified` False — admin Users page
    theke verify/unverify kora jay, age thekei chilo) product post korte
    gele backend **403** dey — "যাচাই না হওয়া পর্যন্ত পণ্য পোস্ট করা যাবে
    না — অ্যাডমিন যাচাইয়ের অপেক্ষায় থাকুন।" Form-eo age thekei amber
    banner dekhay ar Publish button disable thake. Notun kore mone
    rakhar jinish: session user-er (`/auth/me`, login, register)
    response-e `is_verified` chilo-i na — tai banner-ta prothome ashe ni;
    v7.31-e tin jaygatei field-ta add kora hoyeche.
  - **Approval queue:** verified farmer-er notun post `status="pending"`
    hoye save hoy — marketplace, search, homepage, product detail
    (guest/buyer), smart match, offer — kothao dekha jay na, jotokkhon na
    admin approve kore. Admin-er queue `/admin/approvals` (nav-e
    "অনুমোদন", ক্যাটাগরি-er pore, admin-only — ekmatro entry point,
    no-duplicate-nav rule mene). Proti row-te photo, naam, daam, category,
    farmer-er naam (+verify tick), tarikh, status badge.
  - **Approve / reject with feedback:** approve korle "available" (live);
    reject korle "rejected" + admin-er lekha karon `moderation_note`-e
    save hoy — farmer "আমার পণ্য" page-e status badge
    (অপেক্ষমাণ / লাইভ / প্রত্যাখ্যাত / লুকানো / সীমিত) ar feedback dekhte
    pay. Reject/restrict-e karon lekha **baddhotamulok** (khali thakle 400).
  - **Hide / restrict / delete:** jekono post-e admin hide korte pare
    ("hidden": buyer-ra dekhbe na, farmer + admin badge soho dekhbe),
    restrict korte pare, delete korte pare (soft delete, "removed").
    **"সীমিত" (restricted)-er mane:** policy hold — hidden-er moto
    buyer-ra dekhte pay na, kintu (1) karon lekha baddhotamulok, ar
    (2) farmer edit korleo ar live hobe na — edit korle abar "pending"
    hoye jay, admin approve na korle live hobe na. "লুকানো" (hidden) holo
    sadharon visibility toggle — karon optional, admin chailei abar live
    korte pare. Delete soft-delete-i thake (fire ase na). Hide/restrict
    tule abar live kora jay.
  - **Farmer edit rule:** rejected/restricted post edit korle abar pending
    hoy (toast-e janay "আবার অ্যাডমিনের অনুমোদনের অপেক্ষায় আছে"); live /
    pending / hidden post edit korle status bodlay na; soft-deleted post
    edit korle 404.
  - **Marketplace safety:** buyer/guest-er sob query sudhu "available"
    dey. "sold" (stock sesh) kintu moderation state na — sold-out post-er
    detail page ageo public chilo, ekhono public (prothom gate-ta vul kore
    sold-keo 404 korechilo — test-e dhora poreche, thik kora hoyeche).
  - **২৮-ta seed product:** system-seeded, kono din pending hoy na —
    `status="available"` default-ei thake; marketplace khali hoy na.
    Farmer verify na korle sudhu NOTUN post atkay — age theke live post
    live-i thake.
- **Migration — EIBAR LAGBE:** `products.moderation_note` (nullable TEXT)
  — reject/restrict-er feedback rakhar jonno notun column. Migration
  `backend/alembic/versions/b9d2f4a1c8e6_v731_product_moderation_note.py`
  (head `b9d2f4a1c8e6`, down_revision `a7c3e9f1b2d4`), inspector-checked
  idempotent — seed kora DB-te column age thekei thakle skip kore, ar
  dwitiyo bar chalale kichu kore na. **Maruf: `alembic upgrade head`
  chalate HOBE** (v7.25–v7.30-e lagto na, eibar lagbe). Backend restart-o
  dorkar (ager moto).
- **Test suite-er sathe ja korte holo (v7.31-er asol kaj):** gate-ta asar
  pore 126-ta purono backend test fail korechilo — karon test-er farmer-ra
  unverified chilo ar post pending thakay offer/order/match paowa
  jachchilo na. Feature-ta thik, test setup-ta purono chilo — tai:
  `tests/conftest.py`-te `register(..., verify=True)` default (test
  farmer ekhon verified seller; gate-er test `verify=False` dey) ar
  `approve_product(pid)` helper (post-er por admin approval-er bodle DB-te
  flip kore); 9-ta file-er local `add_product`/`_add_product` helper,
  5-ta file-er inline `_setup` ar v719/v723-er inline post — sobai create
  korar por approve kore; 3-ta test-er alembic head assertion
  `a7c3e9f1b2d4` → `b9d2f4a1c8e6` kora hoyeche; `test_foundation`-er 2-ta
  test (jeta fresh-registration default False assert kore) `verify=False`
  dey. Eta kono feature-ke norom kore ni — gate, queue, reject, hide,
  restrict, leak-guard — sob `test_v731_moderation.py`-te (11-ta test)
  alada kore cover kora.
- **Verify:** frontend test **409/409** (v7.30 baseline 399 + notun 10-ta:
  ProductStatus 5, AdminApprovals 4, nav v7.31 1-ta); backend full suite
  **761 passed, 24 skipped, 1 failed** — fail-ta chena purono OR-Tools env
  fail (`test_plan_and_optimize_unknown_hub_404`, pristine v7.25-eo fail
  kore; v7.30 baseline 750 passed theke 761 — notun 11-ta v7.31 test);
  notun backend test
  `tests/test_v731_moderation.py` **11/11** (gate 403 Bangla message,
  pending invisible, approve → live, reject + feedback, hide, restrict +
  note-required, edit re-submits, leak guard, sold-out detail public,
  session user-e `is_verified`); `npm run build` pass. Sandbox Playwright
  (notun spec `frontend/e2e/moderation.spec.ts`, scratch DB, demo
  account): (a) unverified farmer — banner + disabled Publish, API-te
  403 Bangla message; (b) admin verify → post → pending, guest
  marketplace-e pay na, direct detail 404; (c) admin queue theke approve
  → guest dekhte pay + detail khole; (d) dwitiyo post reject + feedback
  ("Photo shows the wrong price") → farmer "আমার পণ্য"-te প্রত্যাখ্যাত +
  feedback dekhte pay, guest pay na; (e) admin hide → guest-er kache
  gayeb, farmer-er kache "Hidden"; (f) 28-ta seed product live-i thake.
  Spec **1/1 pass**, screenshots `~/workspace/your_files/farmmarket/shots-v731/`
  (01–08). Poth-e ja dhora poreche: e2e `register` helper-ta district
  `<select>` hoye jawar poreo `.fill()` khujchilo, ar registration ekhon
  email-verification interstitial dekhay ("Continue" click na korle
  /register-ei theke jay) — duitai helper-e thik kora hoyeche; ar
  core-flow spec-ta v7.31-er jonno verify + approve step peyeche
  (na korle notun farmer-er post pending hoye buyer-er kache pouchato
  na) — core-flow **1/1 pass**.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, **`alembic upgrade head` chalao
  (EIBAR LAGBE — moderation_note column-er jonno)**, backend restart koro,
  tarpor `npm run build` + `npm run preview`. Chokhe dekhar jinish:
  (1) admin hisebe login korle nav-e "ক্যাটাগরি"-er pore **"অনুমোদন"**
  dekhabe — okhane pending post-er queue; (2) unverified farmer hisebe
  `/listings/new`-e gele amber banner + Publish button disable; (3) verify
  kora farmer post korle "আমার পণ্য"-te **অপেক্ষমাণ** badge — buyer-ra
  dekhbe na, jotokkhon na admin approve kore.

## v7.32 — Data Sources registry + mobile বাজারদর tab + pill arrows (8 Dec 2026)

- **Admin Data Sources ekhon sothik:** Available/configured — **BazarDor**,
  **Bangladesh DAM via Dordekha**, **Open-Meteo**, **World Bank Open Data**.
  Manual dataset — **FAOSTAT**, **CGIAR Big Data**, **PlantVillage**.
  **OpenWeatherMap card nai** (Open-Meteo tar jaygay), ar DAM ar
  "Not configured / সেটআপ হয়নি" bole na. DAM-er direct public API nai —
  official DAM daily price Dordekha API diye ashe, report date pichiye
  thakte pare, note-e setai lekha.
- **Purono DB heal:** Admin Data Sources list/sync path-e registry
  idempotent upsert/heal hoy — Maruf-er existing DB-te purono 6-row seed
  thakleo notun 7 source/status nijei thik hoye jabe, manual DB edit
  lagbe na. Sudhu obsolete OpenWeatherMap registry metadata row-ta delete
  hoy; manual price record ba onno user data chhoya hoy na.
- **Check button:** configured 4 source-e "যাচাই করুন / Check" button ache.
  BazarDor, Dordekha, Open-Meteo, World Bank — existing bounded service/
  cache/timeout diye real check hoy; success hole last sync + সচল/OK,
  fail hole error status (page crash/500 na). Manual 3 source Manual-i
  thake, fake last-sync nai. Manual daily price form ager motoi ache.
- **Mobile bottom nav:** ekhon 4 tab — **হোম, মেনু, কার্ট, বাজারদর**.
  Duplicate অনুসন্ধান/Search tab nai, অ্যাকাউন্ট tab-o nai. Logged-in
  thakle হোম → role dashboard (buyer/farmer/transporter `/dashboard`,
  admin `/admin`); guest হোম → `/`. Logged-in mobile drawer-e **বাজার**
  ache; বাজারদর sudhu bottom tab-e, dashboard sudhu হোম tab-e — duplicate
  nai. Profile avatar dropdown-ei thake, guest login header/drawer-e.
- **Division pill arrows:** বাজারদর + weather-er `< >` scroll arrow ekhon
  phone/tablet-ei sudhu dekhabe; desktop (lg+) e hide (`lg:hidden`),
  karon PC-te full row emnitei fit kore.
- **Migration lagbe na.** Backend restart lagbe (registry heal + check
  endpoint-er notun code-er jonno).
- **Verify:** frontend **415/415** (v7.31 baseline 409); backend
  **771 passed, 24 skipped, 1 failed** — fail-ta chena purono OR-Tools env
  fail (`test_plan_and_optimize_unknown_hub_404`); `npm run build` pass;
  Playwright `frontend/e2e/v732.spec.ts` **3/3**, screenshots
  `~/workspace/your_files/farmmarket/shots-v732/` (01 admin data sources,
  02 mobile bottom bar, 03 drawer বাজার, 04 হোম → dashboard, 05 desktop
  prices no arrows, 06 mobile prices arrows).
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, **migration chalate hobe na**,
  backend restart koro, tarpor `npm run build` + `npm run preview`.
  Chokhe dekhar jinish: (1) Admin → ডেটা উৎস-e BazarDor / Bangladesh DAM
  via Dordekha / Open-Meteo / World Bank "উপলব্ধ", FAOSTAT / CGIAR /
  PlantVillage "ম্যানুয়াল", OpenWeatherMap nai; (2) phone-e bottom bar-e
  হোম/মেনু/কার্ট/বাজারদর, হোম chaple dashboard; (3) PC-te বাজারদর/weather
  division pill-er pashe `< >` arrow nai, phone-e ache.

## v7.33 — বরিশাল বাজারদর + কৃষি বন্ধু ভাষা/chat isolation + admin pagination (8 Dec 2026)

- **বরিশাল বাজারদর ekhon load hoy:** root cause chilo spelling — Dordekha
  API-te jela-r naam **"Barisal"**, amra "Barishal" pathacchilam bole
  upstream 400 dicchilo, tai "লাইভ বাজারদর এখন লোড হয়নি" asto. Ekhon
  backend Barishal → Barisal alias kore upstream-e pathay; UI-te naam
  বরিশাল-i thake, daam asol Dordekha/DAM data, source + tarikh shoho.
  Baki 6 division-er spelling-o live check kore thik pawa geche.
- **কৃষি বন্ধু selected language-i final:** বাংলা select kora thakle
  "hi" likhleo greeting shoho puro answer Bangla-te ashe; English
  select thakle Bangla likhleo answer English-e. Stream, non-stream,
  template fallback ar photo/vision reply — sob jaygay ek rule.
  Greeting sudhu prothom message-ei, emoji nai — ager rule thaklo.
- **Account switch-e chat clear:** farmer account theke chat kore buyer
  account-e login korle ager account-er conversation/message ar dekha
  jay na. Chat list + active conversation ekhon account onujayi alada
  (query key-te user id, account bodlale page/float reset). Nijer
  account-e fire ele nijer chat-i fire pabe; guest-e logged-in chat
  leak hobe na.
- **Admin pagination:** Users, Category ar Audit Log — tin jaygay-i
  **10 row/page**, niche "দেখানো হচ্ছে ১–১০, মোট Nটি" + আগের / পৃষ্ঠা
  x/y / পরের bar (Bangla digit). Users-e search/role filter dile page
  1-e fire jay, verify korle eki page-e thake. Category add korle last
  page-e niye jay (notun-ta dekha jay), delete kore page khali hole
  ager page-e clamp hoy; built-in 4 category-r lock ager motoi. Audit
  Log ekhon server-side paginated (age latest 100 row ek lomba table-e
  asto), newest first.
- **Migration lagbe na** (v7.33-er jonno). Kintu v7.31-er
  `alembic upgrade head` jodi ekhono na chalano thake, seta age chalate
  hobe. Backend restart lagbe.
- **Verify:** frontend **422/422**; backend **778 passed, 24 skipped, 1 failed** — fail-ta chena purono OR-Tools env fail (`test_plan_and_optimize_unknown_hub_404`);
  `npm run build` pass; Playwright `frontend/e2e/v733.spec.ts` **3/3**
  (বরিশাল live Dordekha rows, বাংলা + "hi" → Bangla answer, buyer
  account-e farmer chat nai, admin 3 page-e pagination), screenshots
  `~/workspace/your_files/farmmarket/shots-v733/`. Sandbox-e AI model
  key nai bole assistant screenshot template fallback-er; live
  model-eo eki selected-language rule prompt-e jay.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, backend restart koro, tarpor
  `npm run build` + `npm run preview`. Chokhe dekhar jinish: (1)
  বাজারদর-e বরিশাল chaple daam-er table ashe; (2) কৃষি বন্ধু-te বাংলা
  select kore "hi" likhle Bangla answer; (3) farmer chat kore buyer-e
  login korle chat khali/nijer; (4) Admin Users/Category/Audit Log-e
  niche pagination bar.

## v7.34 — কৃষি বন্ধু scroll/language-switch/tomato/logout fix (8 Dec 2026)

- **Page আর উপরে লাফ দেবে না:** chat এখন নিজের box-এর ভিতরেই scroll
  করে; conversation খোলা/switch, message পাঠানো বা streaming-এ পুরো
  window scroll হবে না। পুরোনো message পড়ার সময় উপরে থাকলে নতুন
  token এলেও position ধরে থাকবে; নিজে message পাঠালে বা conversation
  খুললে box-এর ভিতরে latest message-এ যাবে।
- **বাংলা ↔ English switch-এ আগের message হারাবে না:** বাংলা প্রশ্নের
  পর English select করে English প্রশ্ন করলে আগের বাংলা Q/A থাকবে;
  উল্টোটাও থাকবে। Root cause chilo stale conversation fetch/replace
  race — ekhon same conversation-er refetch merge hoy, kokhono chhoto
  stale data diye lomba local thread replace hoy na. Language switch
  nije conversation clear/filter/new kore na.
- **টমেটোর দামে আলু আসবে না:** BazarDor-e tomato nai bole ekhon
  Dordekha/DAM Dhaka snapshot theke exact Tomato row ashe, jela +
  source + tarikh shoho. Tomato na paoa gele selected language-e
  sposhto bolbe live tomato price paoa jayni — potato ba onno product
  substitute hobe na, illustrative/demo dam-o na. Product matching-e
  substring false-positive (chalu/machine/mach/tel) bondho kora hoyeche.
- **Logout-e chatbot hard clear:** logout chaplei active chat, float
  panel, cached assistant data ar active-thread pointer clear hoy;
  guest/next account ager message dekhbe na. Same account abar login
  korleo fresh active chat khulbe; purono history conversation list-e
  thakbe, click kore khola jabe. Server history delete hoy na.
- **Migration lagbe na** (v7.34-er jonno). Kintu v7.31-er
  `alembic upgrade head` jodi ekhono na chalano thake, seta age chalate
  hobe. Backend restart lagbe.
- **Verify:** frontend **428/428**; backend **808 passed**; `npm run build` pass;
  Playwright `frontend/e2e/v734.spec.ts` **2/2** (mixed Bangla/English
  thread retained, tomato DAM row without potato, window scroll
  unchanged on switch/send, logout/relogin fresh chat), screenshots
  `~/workspace/your_files/farmmarket/shots-v734/`. Sandbox-e AI model
  key nai bole assistant reply template fallback-er; tomato price
  live Dordekha thekei esheche.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, backend restart koro, tarpor
  `npm run build` + `npm run preview`. Chokhe dekhar jinish: (1)
  conversation switch-e page laf debe na; (2) Bangla -> English ->
  Bangla switch-e ager message thakbe; (3) tomato dam-e alu thakbe
  na; (4) logout-er por chatbot-e ager message thakbe na.

## v7.35 — কৃষি বন্ধু "Gemini" label → "AI" (9 Dec 2026)

- **Admin কৃষি বন্ধু page-e stale "Gemini পরীক্ষা করুন" button ekhon
  "AI পরীক্ষা করুন":** backend ekhon OpenRouter (Nemotron/Gemma) use
  kore, Gemini na — tai user-facing label neutral kora hoyeche.
  Bangla + English duitai: test button, ok/fail message
  ("AI কাজ করছে" / "AI is working" ityadi) ar mode label "AI".
  API contract (mode "gemini"|"template", endpoint) bodlayni;
  backend-e kono user-facing Gemini lekha chilo na.
- **Migration lagbe na, backend restart-o lagbe na** (frontend-only).
  Kintu v7.31-er `alembic upgrade head` jodi ekhono na chalano
  thake, seta age chalate hobe.
- **Verify:** frontend **428/428**; `npm run build` pass; Playwright
  `frontend/e2e/v735.spec.ts` **1/1** (admin login-e /assistant
  header-e "AI পরীক্ষা করুন", page-e "Gemini" lekha nai), screenshot
  `~/workspace/your_files/farmmarket/shots-v735/`.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, tarpor `npm run build` +
  `npm run preview`. Chokhe dekhar jinish: admin diye কৃষি বন্ধু
  page khulle upore-dane button-e "AI পরীক্ষা করুন" dekhabe.

## v7.36 — কৃষি বন্ধু AI probe + 429 fallback chain (9 Dec 2026)

- **"AI কাজ করছে না" probe-er root cause duto chilo:** (1) probe matro
  8 output token cap dito — reasoning model (Nemotron Super VL) sei
  budget thinking-ei sesh kore empty reply dito
  (finish_reason "length"), healthy primary-o fail dekhato. Ekhon
  probe max 256 token + reasoning exclude kore pathay. (2) fallback
  chain chilo matro [primary, Gemma 26B] — Gemma 26B 429 dile ar
  keu try hoto na, Gemma 31B kokhonoi ashto na.
- **Ekhon tin-model free chain:** Gemma 31B, Gemma 26B ar Nemotron
  3.5 Super VL — primary (OPENROUTER_MODEL) age, tarpor onno
  provider age rekhe baki duto. Ekta 429/timeout/empty reply dile
  porer-ta try hobe, chat/stream/probe/photo — sob jaygay. Tin-tai
  free + vision-capable (OpenRouter models list-e 9 Dec verify).
  Chat/stream/photo-te kono max_tokens cap nai, tai real question-e
  reasoning model budget kheye felte parbe na.
- **Migration lagbe na, frontend rebuild-o lagbe na** (backend-only).
  Kintu **backend restart lagbei**. v7.31-er `alembic upgrade head`
  jodi ekhono na chalano thake, seta age chalate hobe.
- **Verify:** assistant test **82/82** (notun v7.36 test shoho: chain
  composition, 429 fall-through, empty-length fall-through, probe
  256 token); full backend suite **819 passed**.
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, backend restart koro. Chokhe
  dekhar jinish: admin কৃষি বন্ধু page-e "AI পরীক্ষা করুন" chaple
  ekhon healthy primary-te "AI কাজ করছে" ashar kotha; ekta model
  429 dileo porer model diye answer asbe.

## v7.37 — কৃষি বন্ধু probe reasoning budget (9 Dec 2026)

- **v7.36-er poreo probe fail korto:** Nemotron Super VL primary
  256 token budget-o thinking-e sesh kore empty reply dito
  (finish_reason "length") — `reasoning.exclude` shudhu reasoning
  response theke lukay, cap kore na. Gemma duto tokhon 429
  (free-tier limit, code diye fix hobe na).
- **Ekhon probe** `max_tokens: 2048` + `reasoning: {max_tokens:
  128, exclude: true}` pathay — reasoning cap-o ache, provider cap
  ignore korleo boro total budget headroom thakbe. Tin model-i
  (Nemotron VL, Gemma 31B, Gemma 26B) `reasoning` + `max_tokens`
  supported_parameters-e list kore (9 Dec models list-e verify),
  tai fallback-eo ek-i payload safe. Chain ager motoi:
  Nemotron → Gemma 31B → Gemma 26B. Chat/stream/photo-te kono
  max_tokens cap nai, ogulo bodlay nai.
- **Migration lagbe na, frontend rebuild-o lagbe na** (backend-only).
  Kintu **backend restart lagbei**. v7.31-er `alembic upgrade head`
  jodi ekhono na chalano thake, seta age chalate hobe.
- **Verify:** assistant test **84/84** (notun v7.37 test shoho:
  probe payload, chain-e shared payload); full backend suite
  **796 passed, 24 skipped**, 1 known OR-Tools env failure
  (logistics optimize 503, ei change-er sathe somporko nai).
- **Maruf-er jonno:** FRESH folder-e extract koro, purono folder theke
  `farmmarket.db` + `.env` copy koro, backend restart koro. Chokhe
  dekhar jinish: admin কৃষি বন্ধু page-e "AI পরীক্ষা করুন" chaple
  Nemotron healthy thakle prothom try-tei "AI কাজ করছে" ashar
  kotha. Tin model-i 429 dile tokhon-o fail dekhabe — seta
  free-tier limit, limit reset hole thik hobe.

## v7.38 — SQA polish: ডেমো wording, FAQ, price date, EN নাম, hero, sunset, drawer (9 Dec 2026)

- **ডেমো lekha shesh:** product detail notice, register privacy note,
  price badge (ekhon "উদাহরণ"/"ILLUSTRATIVE" — honest label, fake
  "আসল" na), seed market naam ("খুলনা বাজার"), forecast warning —
  user-facing ডেমো/demo kothao nai. Dead dictionary key
  (demoAccounts/demoFarmer/demoBuyer/demoNote/prc_changeDemoNote)
  remove kora.
- **FAQ + price-history hint update:** "admin hate entry" purono kotha
  bad — ekhon live source: Dhaka BazarDor feed, onno bivag DAM
  doinik protibedon Dordekha hoye, utso+tarikh /prices-e dekhano hoy.
- **Bazardor date mismatch fix:** Dordekha division-e header date
  ekhon sobcheye notun row price_date (snapshot date na — SQA-te
  header 8 Dec, row 2 Dec chilo). Dhaka BazarDor-e upstream date nai,
  tai sekhane "সর্বশেষ আপডেট" (fetch time) label.
- **EN polish:** Bitter_gourd/Bottle_gourd ekhon "Bitter Gourd"/
  "Bottle Gourd"; EN prices source line-e "দৈনিক প্রতিবেদন" ekhon
  "daily report".
- **Hero:** dan pasher photo panel-e ekhon alada headline
  ("সরাসরি কৃষকের কাছ থেকে তাজা পণ্য") — carousel-er sathe ek-i lekha
  duibar na; slide key diye clean swap, kata/peeking text nai.
- **Weather sunset:** strip ekhon porer (future) sunrise/sunset
  dekhay — age ajker par hoye jawa sunset marker-er somoyer sathe
  mile na (5:11 vs 5:12).
- **Mobile drawer:** Smart Match (/matches) ar Orders (/orders)
  drawer-e fireche — 4-tab bottom bar (হোম/মেনু/কার্ট/বাজারদর) egulo
  own kore na, tai phone-e /matches unreachable chilo. Role
  visibility nav.tsx onujayi (admin-e Smart Match nai, Orders ache);
  dashboard/prices duplicate hoy na.
- **Migration lagbe na. Backend restart + frontend rebuild dutai
  lagbe** (backend: dordekha date; frontend: baki sob). v7.31-er
  `alembic upgrade head` na chalano thakle age seta.
- **Verify:** frontend test, backend test, Playwright v738
  (hero/EN/FAQ/product-detail screenshot shoho).
- **Maruf-er jonno:** FRESH folder-e extract, `farmmarket.db` +
  `.env` copy, backend restart, `npm run build` + `npm run preview`.

## v7.40 — migration TiDB-safe + idempotent: Render deploy fix (9 Dec 2026)

- **Problem:** v7.39 main-e merge-er por Render deploy Alembic-e fail
  kore. c9d8e7f6a5b4 migration-e `batch_alter_table(recreate="always")`
  MySQL/TiDB-te `DROP TABLE orders` try kore — batches table-er FK
  (fk_2) orders-ke reference kore bole MySQL refuse kore (error 3730).
  MySQL DDL non-transactional, tai delivery_partners table toiri hoye
  jay, alembic_version 84706b726003-te atke thake, ar prottek retry
  "table already exists" (1050) diye fail kore. Purono deploy tokhono
  live chilo, data thik ache.
- **Fix:** 84706-er porer 5-ta migration-i (c9d8, e7f3, 8f7e, a7c3,
  b9d2) ekhon inspector-guard shoho idempotent, ar MySQL/TiDB-te
  plain ALTER use kore — batch recreate shudhu SQLite-te. Partial
  DDL-er por retry korleo prottek step nijer kaj hoye geche kina
  check kore skip kore.
- **DB-te manual SQL lagbe na:** notun code push hole container
  start-e `alembic upgrade head` 84706 theke resume kore head
  (b9d2f4a1c8e6) porjonto jabe, delivery_partners age thekei thakleo.
- **Verify:** migration test 4/4 (resume-state simulation shoho:
  84706 stamp + delivery_partners pre-create kore upgrade head).

## v7.41 — message delete + CI fix + README refresh (10 Dec 2026)

- **Message delete:** nijer pathano chat message delete kora jay
  (trash icon → inline confirm). Soft-delete: body clear hoye jay,
  dujoner kachei "মেসেজটি মুছে ফেলা হয়েছে" placeholder thake, inbox
  preview/unread-e body leak hoy na. Onner message delete 403.
  Migration d4e5f6a7b8c9 (chat_messages.deleted_at, TiDB-safe
  idempotent) container start-e auto cholbe.
- **CI fix:** GitHub CI fail-er karon test_sklearn_forecast — v7.38-e
  warning wording "SYNTHETIC..." theke "Built on synthetic
  illustrative data..." hoyeche, test purono uppercase khujchilo.
  Assertion case-insensitive kora hoyeche (3 file). Local CI parity:
  backend subset 253 passed, frontend 430/430 + build pass.
- **README:** live link Vercel primary + Render, 28 product, live
  বাজারদর, moderation/verification, COD + delivery fee, deploy stack
  ar env var update, notun screenshot.

## v7.42 — deleted_at migration hotfix (10 Dec 2026)

Render deploy of v7.41 failed: d4e5f6a7b8c9's MySQL branch added
`deleted_at` to `products` instead of `chat_messages` (copy-paste
from b9d2), so live TiDB had a stray products.deleted_at and
chat_messages.deleted_at missing; validate_live_schema refused to
start (old v7.40 kept serving). Fix: correct d4e5 table name for
fresh DBs + new migration e5f6a7b8c9d0 repairing the live state
(add chat_messages.deleted_at if missing, drop stray
products.deleted_at if present; inspector-guarded, plain ALTER on
TiDB). No manual SQL — container-start alembic upgrade head repairs
it. Regression test simulates the broken live state.

## v7.43 — guest checkout (13 Dec 2026)

- **Guest purchase:** login charai order kora jay. Cart drawer checkout-e
  guest-er jonno naam field (Bangla/EN), phone + address + zone ager
  motoi, COD only, fee server-side Dhaka ৳70 / baire ৳120 + weight.
  Confirmation-e order number + /track nirdeshona (order id + phone).
- **Backend:** POST /orders/checkout optional-auth; guest order-e
  buyer_id NULL, guest_name + phone identity. Signed-in non-buyer
  ekhono 403. Guest rate limit 5/min IP+phone. Farmer notification-e
  guest-er naam ashe; guest-er account nai bole buyer notification nai.
- **Migration REQUIRED:** f6a7b8c9d0e1 (orders.guest_name add,
  buyer_id nullable; inspector-guarded idempotent, TiDB plain ALTER).
  Container start-e `alembic upgrade head` auto cholbe, backend
  restart mandatory. Data touch kore na.
- **Limit:** guest-er order history nai — track sudhu order id + phone
  diye. Account khulle ager guest order account-e jog hobe na.
