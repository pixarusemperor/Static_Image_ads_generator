# SuperAds Quality Gate

These rules are mandatory for every change merged into `Static_Image_ads_generator`
(`superads`). They exist because "it compiles" and "0 checks reported" are not
proof that a creative director can actually use the Gallery or Studio.

## 1. PR CI is hardcoded

`.github/workflows/ci.yml` runs on **every `pull_request`** and on **`push` to
`master`**, with one blocking `verify` job:

1. `npm ci`
2. `npm run typecheck`
3. `npm test`
4. `npm run build`
5. Starts the production server and runs the real user-journey E2E
   (`npm run test:e2e`)

A PR with **0 checks reported** is never mergeable. Do not merge a PR until the
`CI / verify` check is green on the exact commit being merged.

## 2. Ship through `--mode no-mistakes`

All work ships on a dedicated branch through the no-mistakes pipeline
(`--mode no-mistakes`), never by pushing directly to `master`, never by forcing
a merge, and never by manually triggering a Coolify deploy. The pipeline owns
fix rounds, CI monitoring, and opening the PR. The PR must be non-draft and
green before being reported done.

## 3. Real user-journey E2E proof is mandatory

`scripts/verify-editor-e2e.mjs` (`npm run test:e2e`) drives headless Chromium
against a live URL:

```bash
E2E_BASE_URL=http://127.0.0.1:3000 npm run test:e2e
```

- Chrome discovery order: `CHROME_PATH`, `CHROME_BIN`, the local Chrome for
  Testing fallback, then system Chrome/Chromium paths.
- The script fails on any console error, page error, or HTTP `>= 400`.
- It asserts every real user verb, not just DOM presence:
  - **a.** Gallery `/` loads 24 preset cards, first 4 cards use distinct plates,
    and the `news · foyer`-style diversity tag does not overlap the card image
    or the top-right `ACTU 237` / `CHOC 237` badge.
  - **b.** `Edit` opens Studio at **Fit** zoom with the complete `1080×1350`
    card visible inside `1440×900` (footer tag included), and waits for fonts
    and network idle to assert zero duplicate `/api/fonts` requests on cold load.
  - **c.** **Layers** → hide/show, lock/unlock, and reorder controls mutate the
    live Fabric canvas; `/api/presets/plate/` backgrounds load with `?preview=1`;
    then **Background Image** → **Replace from Assets** changes the Fabric
    background image `src` (using `?preview=1` for non-thumb plate URLs).
  - **d.** **Layers** → **Circle Inset** → **Replace from Assets** changes the
    inset image `src` and keeps its circular clip path.
  - **e.** **Layers** → **Headline Text** → changes font to `Bebas Neue`, edits
    text while preserving the `[highlight]` span (and pressing `Backspace` inside
    `#studio-text-markup` does not delete the layer), changes the highlight
    color with rendered Fabric styles updated, adds and deletes a **Red Circle**
    markup element from the **Elements** tab, checks that a `390×844` mobile
    viewport collapses sidebars so the canvas stays visible with key toolbar
    controls (`Toggle tools panel`, `Back to Gallery`, `Undo`, `Redo`,
    `Export PNG`, `Save`, `Toggle properties panel`) unclipped inside `390px`,
    and double-clicks the headline on both `390×844` mobile and `1440×900`
    desktop to confirm inline editing keeps `hiddenTextarea` pinned (`fixed`,
    `16px`, `(0,0)` on mobile) without `scrollWidth` overflow or viewport
    panning/scrolling.
  - **f.** **Dark Fade Overlay** is a smooth bottom-to-top alpha gradient with
    `selectable: false` and `evented: false`; clicking through it over the photo
    selects the background image.
  - **g.** **Save** → verifies `GET /api/studio/designs` returns at least one
    design including the newly saved ID with `canvas_json` omitted by default →
    reload → reopen the saved design from the **Designs** list → all edits
    persisted.
  - **h.** **Export PNG** downloads a valid `1080×1350` PNG.
  - **i.** Saves visual evidence to `/tmp` (or `E2E_SCREENSHOT_DIR`):
    `e2e-editor-gallery.png`, `e2e-editor-before.png`, `e2e-editor-after.png`,
    `e2e-editor-reloaded.png`, and `e2e-editor-export.png`.

## 4. Visual inspection at `1440×900` is mandatory

Before requesting review, run the built app and inspect screenshots at
`1440×900`:

- Gallery keeps the dark purple/indigo skin; cards show diverse plates; no
  overlay chips cover the rendered template badges.
- Studio opens fit-to-screen, no horizontal clipping, footer tag visible, badge
  text vertically centered in its white box, and the dark fade is smooth with
  no horizontal seam.
- Every editor action (replace image, fit mode, border, text/highlight, layers
  select/hide/lock/reorder, save/reload, export PNG) works through the real UI.

## 5. Self-review gates before no-mistakes

Before handing off to `/no-mistakes`, run the three review lenses on your diff
and fix what they find:

1. **Ponytail review** (`ponytail-review` skill): logic correctness, safety,
   load behavior, test coverage of risky paths, and no avoidable bloat.
2. **Impeccable audit** (`impeccable` skill, `reference/audit.md`):
   accessibility, performance, theming, responsive/touch behavior, and
   implementation integrity. Report P0–P3 findings and fix P0/P1 before ship.
3. **Web Interface Guidelines** (`web-design-guidelines` skill):
   icon-only buttons have `aria-label`, form controls have labels, visible
   focus states, semantic buttons, image dimensions/alt text, no
   `transition: all`, and no `outline-none` without a focus replacement.

## 6. Product boundaries that must not regress

- Keep all existing OpenDesign Studio power: multi-page, undo/redo, zoom/fit,
  duplicate, rename, shapes, alignment, drag/resize, and export.
- Keep the existing dark purple/indigo Gallery visual skin.
- Single-founder password auth (`SUPERADS_PASSWORD`) is enforced via
  `src/lib/auth.ts` and `src/middleware.ts` (safe open rollout with warning
  banner when unset; Bearer `SUPERADS_MCP_API_KEY` for MCP/headless clients;
  `/api/health` stays unauthenticated). Never hardcode secrets.
- Never trigger a manual Coolify deploy; deploys happen only through the
  existing `build-and-push.yml` workflow.
- Preserve confidential brand separation and never invent claims or copy.
