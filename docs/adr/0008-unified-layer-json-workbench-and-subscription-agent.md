# 0008. Unified Layer-JSON Workbench, Persistent State & Subscription Agent Queue

- **Date:** 2026-12-22
- **Status:** Accepted (supersedes `0002-react-konva-canvas-editor.md` and `0005-ai-chat-state-modification.md`)
- **Project:** `Static_Image_ads_generator` (`https://superads.orizongroup.online`)

## Context

The deployed `superads` app has three disconnected editors (`Ad Generator` hardcoded React/Satori templates with only 3 fonts and no positioning; `OpenDesign Studio` using ephemeral `/app/data/designs`; and an uncommitted `/flow` prototype outside `master`). Live code inspection during `/grill-with-docs` also exposed six concrete gaps:

1. No authentication on `https://superads.orizongroup.online/`.
2. `opencode` CLI lives on the VPS host, not inside the `node:20-alpine` Docker container.
3. Saved designs in `/app/data/designs` are wiped on every container redeploy.
4. `CustomTemplate.tsx:65` hardcodes `fontFamily: 'Inter'` and lacks gradients, inline highlight spans, and text-stroke needed for `ladbible-237` parity.
5. Generating full-res 1080×1350 PNGs (~2.3 MB each) for every batch variant burns scarce VPS disk (~97% full).
6. Existing `docs/adr/0001`–`0007` already occupy the ADR sequence; there is no `GLOSSARY.md`.

## Decision

1. **Single Founder Session Auth (Q1):** Gate `https://superads.orizongroup.online/` with founder password/session login (`HTTP-only` cookie from env credentials). Every unauthenticated `/api/*` request returns `401`.
2. **One Shared Persistent Volume (Q2):** Mount `/data/superads-state/` into the container, storing `designs/`, `assets/`, `queue.sqlite`, `uploads/`, and `sandha-plates/`. This prevents deploy wipes and lets the host-side OpenCode/DeepSeek worker claim jobs directly from `queue.sqlite` with zero Docker socket or credentials inside the container.
3. **Layer-JSON v2 as Single Source of Truth (Q3):** Upgrade the Layer Document schema with per-layer `fontFamily` (expanded SIL OFL TTF pack), `linear-gradient` fills, inline `[highlight]` spans, `textStroke`, borders/shadows, and full x/y/w/h/z-order. Compile all 12 templates (including `ladbible-237`) and all 24 Sandha presets into Layer-JSON v2 so browser editing and headless Satori export match 100%. Supersedes `0002-react-konva-canvas-editor.md`.
4. **Deterministic 0-Token Compliance Gate (Q5):** Run every generated or edited Variant through a deterministic compliance linter (unverified medical/cure claims, cross-brand leaks, em-dashes, unapproved prices). Keep flagged variants visible with a red `Blocked` chip and 1-click fix so unsafe copy cannot be silently exported.
5. **Concept-to-Variant Matrix & Safe Subscription Agent Queue (D3, D6–D9):**
   - Concept/ad idea → combine available templates + indexed assets/components + copy angles → multiple Draft Variants in a batch grid → Select / Deselect → Refine & Iterate.
   - Durable local action queue (`Pending → Claimed → Running → Done | Failed/Retry`) drained by a host OpenCode/DeepSeek CLI worker (zero API-key requirement, zero tokens while idle), pushing live updates via SSE with worker heartbeat pill and Retry.
   - Ultra-compact TOON/JSON patch protocol (`adId`, `templateId`, `changedPins`, `chips`, `targetLayerKeys`, `selectedVariantIds`, `deselectedVariantIds`, `note` — never full chat history or raw base64 images).
   - Safe visual edits and new Drafts auto-apply reversibly (Undo/Redo); overwriting a `Winner` or spending paid image-gen credits requires 1-click Approve. Supersedes `0005-ai-chat-state-modification.md`.
6. **Recipe-First Storage & Disk Survival (Q7):** Store ~3 KB Layer-JSON recipes permanently. Render lightweight live HTML/WebP previews in the batch grid. Rasterize full 1080×1350 PNGs only on explicit Export/Winner download, and prune unstarred draft preview/PNG caches after 7 days.
7. **Canonical ADR Sequence & Glossary (Q6):** Adopt this file as `docs/adr/0008-unified-layer-json-workbench-and-subscription-agent.md` in Slice 1 PR alongside root `GLOSSARY.md`.
8. **Skill-Guided Design & Lavish Gate:** Apply `ui-ux-pro-max` and `frontend-design` skills; approve the clickable Lavish plan (`https://vps-brain.tail4360c1.ts.net:10000/session/c596a71caee39ea1`) before dispatching implementation PRs.

## Round 2 Decisions (Locked 2026-12-22)

- **Q4 — Baked-Text Protection:** Automatically apply a dark bottom fade (`>=0.52` height) when reusing any of the 58 baked-text Drive photos; hard-block the 3 branded/anti-pattern photos and 1 unsafe/nudity plate from cold auto-generation.
- **Q8 — Brand Workspace Isolation (Canon Q49):** Every Concept, Asset, Campaign Batch, Winner, and Taste Log belongs to an explicit `Brand Workspace` (`AZADI`, `Safari`, future products) so assets and copy rules never cross-contaminate.
- **Q10 — Winners Export Handoff (Canon Law 3):** Day-1 export produces a downloadable **Winners ZIP** (`1080×1350` PNGs + `copy.csv` + `meta-manifest.json`) for manual human review/upload to Meta/WaStat.
- **Q12 — Uncommitted `/flow` Code:** Copy the reusable `/flow` pieces cleanly onto a new branch from `master`; leave `/root/Static_Image_ads_generator` untouched until merged.

## Finalized Decisions (Round 2 + Simplification Pass — Locked 2026-12-22)

- **Q9 — Lazy On-Demand Font Cache:** Keep only the 3 tiny core TTFs inside Docker + lazily fetch and cache any French-accented Google Font TTF into `/data/superads-state/fonts/` on first use (0 MB Docker bloat, works in both browser and Satori).
- **Q11 — 20/80 Taste Loop:** Single append-only `/data/superads-state/taste.jsonl` (`{brand, action: keep|kill|edit, angle, template, font, chips[], note}`); inject only top 5 approved + top 5 killed into the worker prompt (zero embeddings, ~15 lines of code).
- **UX Direction — Concept A (Two Calm Screens, Full Studio Power):**
  1. **Gallery:** Brand switcher + Concept input bar + clean 4:5 grid (`Keep` / `Kill` / `Edit`) + bottom bar (`Refine Selected (N)` / `Export Winners`). Assets live in a clean slide-over drawer.
  2. **Full OpenDesign Studio:** Preserve **100%** of existing OpenDesign Studio tools (multi-page, undo/redo, zoom/fit, duplicate, rename, layers, shapes, alignment) + lazy font picker + all 12 templates & 24 Sandha presets loaded natively + **one collapsible `Pin / Ask` drawer** on the right.
- **Progressive Disclosure (`impeccable` Distill Rule):** Hide all developer internals (`Layer JSON`, queue payloads, SSE logs, compliance regex) behind a collapsed **`Details`** button; main chrome shows only simple human pills (`Listening` / `Queued` / `Done` / `Blocked`).
- **Engineering Discipline:** `ponytail` installed globally for minimal 20/80 code; `graphify` installed for AST repo mapping when auditing complex modules.
- **Full OpenDesign Studio Preservation (Zero Stripping):** Never replace `src/components/studio/` with a simplified form/mockup. Preserve 100% of existing Studio features (`toolbar.tsx`, `left-sidebar.tsx`, `right-sidebar.tsx`, `pages-bar.tsx`, `canvas-area.tsx`, `page-canvas.tsx`, `ImportTemplateModal.tsx`) and extend it natively with lazy fonts, Layer-JSON v2 template/preset loading, baked-text fade toggle, inline `[highlight]` spans, and one collapsible `Pin & Ask` drawer.
- **Multi-Input Concept Bar:** Concept generation accepts **one or multiple images**, **one or multiple videos** (extract keyframes/stills via `ffmpeg` on the host worker + index as reusable assets, optional transcript hooks), **and/or long text** (advertorial, WhatsApp transcript, customer voice, swipe file).
- **4×4 Creative Diversity Matrix & Anti-Sameness Gate (YouTube + Meta Andromeda):**
  - Pull competing unmerged speaker playbooks from our `1,764` distilled micro-teachings (`data/static-ad-flywheel-chatgpt-audit/PLAYBOOK.md`: `Dreamerce`, `adswithsimon`, `Fraser Cottrell`, `Blue Sense`, `Manny Ko`, `Alex Cooper`, `Hyper-Dopamine`).
  - Enforce 4 orthogonal axes per batch (**Format × Persona/POV × Environment/Context × Angle/Hook**) so Meta Andromeda does not collapse ads into one Entity ID.
  - Deterministic 0-token pre-gate before showing a batch: reject duplicate `(templateId, plateId, personaTag, sceneTag, angleTag)` genomes (default cap: 1 card per plate, max 2 per template per batch).

## Consequences

> **Slice 1 scope note (2026-12-22):** Single founder password auth (`SUPERADS_PASSWORD`) is deferred to Slice 2 so AGY CLI and OpenCode keep working immediately, and the existing dark purple/indigo visual skin is kept for Slice 1 (neutral canvas chrome can be revisited later).

- Zero deploy wipes of saved designs/drafts; zero unauthenticated exposure of the VPS agent subscription.
- ~98% lower disk growth per batch.
- Clean superseding chain (`0002`, `0005` → `0008`) and unambiguous shared terminology in `GLOSSARY.md`.
