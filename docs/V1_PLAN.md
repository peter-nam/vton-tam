# trainamodel.ai — V1 Plan

> **Status:** Locked & build-ready (2026-06-03). Single source of truth for the V1 build.
> All product decisions resolved. The only deliberately deferred item is the render-engine A/B (§11.5), decided at build time on real output.

---

## 1. What V1 is

A **web app** where you upload one photo of yourself, clip clothing items from across the internet into a personal **wardrobe**, and **mix & match** them into outfits rendered on your own photo — a virtual fitting room for the whole internet.

**Positioning:** an unapologetic **wrapper** over fal.ai's virtual try-on models, competing on **UX + connectivity**, monetized via **affiliate links + credits**. Not a moat play — a useful, shippable product. The durable edge (later) is connectivity (the extension, retailer coverage) + the user's saved wardrobe as a switching cost.

**Brand:** `trainamodel.ai` reads two ways — *"train to be a model"* (V1: style yourself) and *"train a model"* (V2: gen-AI base images of yourself). V1 is the first meaning.

---

## 2. Scope

### In scope (V1)
- Email magic-link + Google auth.
- One saved **model photo** per user.
- **Wardrobe**: save garment items (image, store URL, name, price, colorway, size) via paste-a-URL (parsed) or image upload.
- **Outfit builder**: pick top / bottom / outerwear from the wardrobe; render on your model.
- **Try-on** via FASHN; layered looks via additive/sequential calls.
- **Mix & match**: swap a slot; cached renders are instant + free.
- **Looks gallery**: save named outfits; "buy this look" (affiliate links).
- **Credits** (freemium): a new render costs a credit; cached views are free.

### Out of scope (deferred — but don't architect them out)
- **Chrome extension** (V2 surface) — build the backend so it can plug in cleanly.
- **Accessories** (hats/glasses/scarves — Tier 2, via FLUX Kontext); **fine jewelry/rings** (AR, much later).
- **"Items you already own"** mixing.
- **Shuffle / auto-suggest** combinations; side-by-side compare.
- **Sponsored retailer ranking**.
- **"Studio"** base-image generation (LoRA / zero-shot) — V2.
- **Underwear/lingerie** (moderation/consent-gated; later).

---

## 3. Core user flows

1. **Onboard** → sign up → upload a clear, full-body **model photo** (with capture guidance + a rights/consent attestation).
2. **Add item** → paste product URL → we parse image/name/price/variants → you confirm the image + pick colorway/size → saved to wardrobe (with affiliate-wrapped URL). Image upload is the fallback.
3. **Build a look** → choose top / bottom / outerwear from the wardrobe → render on your model.
4. **Mix & match** → swap any slot → instant if cached, else one render.
5. **Save & buy** → name the look; "buy this look" opens affiliate links for its items.

---

## 4. Architecture

- **Next.js (App Router, TypeScript)** on Vercel; server actions + route handlers.
- **Supabase**: Postgres (data), Auth (sessions), Storage (photos, item images, renders). **RLS** for per-user isolation.
- **fal.ai** via `@fal-ai/client`, **server-side only** (`FAL_KEY` never reaches the browser). All try-on calls route through our server so we can enforce ownership, spend credits, and cache.
- **UI:** Tailwind + shadcn/ui.
- **Render flow:** client → server action (check credits + cache) → on cache miss, call FASHN → copy the result into Supabase Storage → write a `renders` row → return a signed URL.

---

## 5. Data model (Postgres + RLS)

- `profiles` — `id ↔ auth.users`, `display_name`, `model_photo_path`, `credits_balance`, `created_at`.
- `wardrobe_items` — `id`, `user_id`, `category` [`top`|`bottom`|`outerwear`], `image_path`, `source_url`, `affiliate_url`, `store`, `product_name`, `price`, `currency`, `colorway`, `size`, `created_at`.
- `looks` — `id`, `user_id`, `name`, `created_at`.
- `look_items` — `look_id`, `wardrobe_item_id`, `slot` (the combination).
- `renders` — `id`, `user_id`, `model_photo_path`, `item_set_hash`, `seed`, `image_path`, `created_at`. **Unique** on (`user_id`, `model_photo_path`, `item_set_hash`, `seed`) — this is the cache. `item_set_hash` = hash of the ordered list of `wardrobe_item_id`s. A saved look has **no image of its own** — its preview is the cached render whose `item_set_hash` matches the look's items.
- `credit_ledger` — `id`, `user_id`, `delta`, `reason`, `created_at` (append-only).
- **Storage buckets** (private, signed URLs): `model-photos/`, `item-images/`, `renders/`, keyed by `{user_id}/…`.
- **RLS:** every table scoped to `auth.uid() = user_id`.

---

## 6. Try-on, layering & caching

- **Engine:** FASHN `fal-ai/fashn/tryon/v1.6` (clothing) as the default, with the FLUX-Klein multi-garment call as the M3–M4 A/B (per §11.5). FASHN is purpose-built for additive layering + styling intent ("open jacket over tee").
- **Order:** base photo → bottom → top (or one multi-garment call) → outerwear.
- **Caching (core principle):** key = hash of (`model_photo` + ordered item-set + `seed`). Cache hit → instant, free. Miss → one FASHN call per added layer (or one multi-garment call), then cache. Optionally cache **intermediate layers** for cheap incremental swaps.
- **Consistency:** results must stay stable across swaps so users can compare combos. Mechanism: fixed `seed` per user/session + lean on FASHN's "change only some pieces, preserve the rest" behavior (re-apply just the changed garment over the current image). *Note: FASHN gives no literal pixel-mask API — "region-lock" = its preserve-unchanged behavior, not a mask. **Validate during build** how much it actually preserves across sequential swaps; if identity/background drifts, add a face-restore/re-anchor pass as a fallback.*
- **Cost/latency:** ~**$0.075** per render call; a 3-piece look ≈ $0.15–0.23 + a few seconds. Caching + multi-garment calls keep both sane.
- **Quality expectations (surface in UI):** it's a *look* preview, not a fit/size predictor; patterns and jeans are weaker; best on upper-body. Optional finishing upscale at the end (not per step).

---

## 7. Item ingestion (V1)

- **Primary — "paste a link, we do the rest":** server fetches the URL and extracts via Open Graph (`og:image`) + schema.org `Product` JSON-LD: image(s), name, price, and color/size options *when exposed*.
- **Confirm step (read-back) — required:** after parsing, show a pre-filled, fully editable **review card** so the user confirms or fixes what we found *before* it's saved. This human-in-the-loop is what makes imperfect parsing safe — it keeps junk out of the wardrobe and prevents feeding the wrong image to try-on. The card:
    - **Garment image picker** — present *all* product images found on the page (pre-select our best guess); user picks the one to try on. Grabbing the wrong image (logo, lifestyle shot, a different outfit) is the **#1 failure mode**, so this is the most important field.
    - **Colorway** — dropdown of parsed options, pre-selected from the URL's variant when present.
    - **Size** — dropdown of parsed sizes.
    - **Category** (top/bottom/outerwear) — auto-detected, confirmable; drives the try-on slot + layering order.
    - **Name, store, price** — shown, editable.
    - Unparsed fields show blank for manual entry (never block). Then **"Add to wardrobe."**
    - *Reused by the V2 extension* — identical card, fed better data (live page + the user's actual selected variant).
- **Fallback — upload an image** (works on 100% of sites; goes through the same confirm card).
- **On save, copy the chosen image into our Storage** (`item-images/`) rather than hotlinking — retailer image URLs rot, change, or block hotlinking, and FASHN needs a stable image URL.
- **Size is captured for ordering only** — it does **not** change the try-on render (FASHN doesn't simulate fit). Make that clear in the UI.
- **Honest limits:** structured-data variant extraction is hit-or-miss (many SPAs load variants via JS). V1 often nails image/name/price but may need a manual color/size pick.
- **Why NOT iframe-embed-and-read:** major retailers block framing (`X-Frame-Options` / CSP `frame-ancestors`), and even when framed, the same-origin policy blocks reading a cross-origin iframe's DOM/selections. Not viable in a web app.
- **The zero-typing "read their live selection" experience = the extension (V2):** a content script runs inside the real retailer page and reads URL + selected color/size + price directly. This is why ingestion gets dramatically better in V2.
- **Affiliate:** earning comes from the **wrapped outbound link** (network click cookie), not the variant; color/size are for the user's record + an accurate "buy this look."

---

## 8. Monetization

- **Credits (freemium), day 1:** ~10–15 free renders to start (tunable), then **credit packs** (no subscription in V1). Cached views are always free. Usage gating is mandatory — free users cost real money.
- **Credit unit (✅ decided): 1 credit = 1 finished look-image delivered** — a simple 1:1 for the user, regardless of how many internal FASHN calls a layered look takes (we absorb the 2–3 calls). Cached re-views and cache-hit swaps are free. **Pricing implication:** price credit packs so one credit comfortably covers an *average* multi-call look's COGS (a 3-piece look ≈ $0.15–0.23), **not** a single $0.075 call — otherwise layered looks lose money.
- **Failed/bad renders don't consume a credit** — only a successfully delivered image is charged (record any refund in `credit_ledger`).
- **Affiliate, day 1:** wrap product URLs (Skimlinks/Sovrn auto-affiliate). "Buy this look" = multiple affiliate links per conversion.
- **Later hooks (build the data model to allow):** sponsored item ranking in suggestions; B2B white-label widget for retailers.

---

## 9. Tech stack & services

- **Frontend/back:** Next.js (App Router, TS), Tailwind, shadcn/ui — on Vercel.
- **Platform:** Supabase (Postgres, Auth, Storage).
- **AI:** fal.ai `@fal-ai/client`, `fal-ai/fashn/tryon/v1.6`.
- **Affiliate:** Skimlinks/Sovrn (integrate when monetizing).
- **Env vars:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server), `FAL_KEY` (server).

---

## 10. Milestones (each independently verifiable)

- **M0 — Foundation:** Next.js + Tailwind/shadcn + Supabase + auth + protected routes. *Verify: sign in → empty dashboard.*
- **M1 — Model photo:** upload + store + display your model photo (+ consent attestation). *Verify: photo persists, shown on dashboard.*
- **M2 — Wardrobe ingestion:** paste URL → parse → **read-back confirm card** (pick image, confirm color/size/category/price) → save item; upload fallback. *Verify: pasting a real store URL shows a read-back card with the parsed image(s)/variant/price; correcting a wrong image and confirming saves a clean item to the wardrobe.*
- **M3 — Single-item try-on:** render one garment on the model via FASHN; store + show. **Add a simple per-user/day call cap now** (before the full credit system in M6) so dev/testing can't burn fal $. *Verify: a real garment renders on your photo.*
- **M4 — Outfit builder + layering + cache:** build top/bottom/outerwear; swap slots; caching + region-lock. *Verify: a 3-piece look renders; swapping a cached combo is instant; the person stays consistent across swaps.*
- **M5 — Looks + buy:** save named looks; "buy this look" affiliate links. *Verify: save a look, reopen instantly, click through an affiliate-wrapped link.*
- **M6 — Credits + polish:** credit ledger, free-tier gate, error/empty/loading states. *Verify: a new render decrements credits; a cached view doesn't; the gate blocks past the limit.*

---

## 11. Decisions (resolved 2026-06-03)

1. **Auth:** ✅ Email magic link + Google OAuth (Supabase Auth).
2. **Model photo:** ✅ Single photo per user in V1 (multiple → later / V2 Studio).
3. **Monetization model:** ✅ Free trial (~10–15 renders, tunable) → **credit packs**; 1 new render = 1 credit, cached views always free. No subscription in V1.
4. **Affiliate:** ✅ Auto-affiliate network (Skimlinks/Sovrn) — wrap outbound links, zero per-merchant setup.
5. **Render engine — OPEN (build-time test):** default to FASHN `v1.6` sequential/additive; A/B the FLUX-Klein multi-garment call (person+top+bottom → 1) for the top+bottom case during M3–M4 and pick on quality/cost.

---

## 12. Risks & mitigations

- **Extraction fragility** (SPAs, anti-bot) → manual upload fallback; extension content-script later.
- **Try-on quality** (patterns/jeans/accessories) → set expectations in UI; finishing upscale; steer toward upper-body.
- **Drift across swaps** → seed-lock + region-lock + caching.
- **Cost runaway** → credits, caching, per-user limits.
- **Latency** → low-res preview + cached results.
- **Legal/consent** → it's the user's own photo; attestation at upload; no third-party faces in V1.
- **Retailer ToS** → user-initiated personal use; affiliate relationships align incentives.

---

## Appendix — deferred roadmap (for context, not V1)

- **V1.x:** Tier-2 accessories (Kontext), "items you already own," shuffle/suggest, side-by-side compare, per-retailer extraction adapters (colorways/price).
- **V2 — Extension:** Chrome side-panel (`chrome.sidePanel`, MV3); content-script reads live page + selections; one-click "try this on me" anywhere; Web Store = distribution.
- **V2 — Studio:** generate custom base images of yourself (pose/style/background) via zero-shot identity model (start) and trained LoRA (premium tier), paired with pose control (ControlNet) + background; feeds the same try-on/wardrobe pipeline. This is the domain's "train a model" meaning.
- **Scale:** sponsored retailer ranking; B2B white-label.

> Detailed decision history & the "why" behind these choices lives in Claude's project memory (`project_lora_saas.md`, `fal_ai_integration_notes.md`).
