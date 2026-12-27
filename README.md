This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## LADbible 237 (4:5) template & Sandha preset pack

`ladbible-237` renders a 1080×1350 tabloid news card (top-right white 237 badge, optional top-left white-bordered mystery-oil inset defaulting to `showInset=false` / `insetImage=""`, dark bottom scrim, condensed Anton headline with `[highlight]` accents, red underline bar, italic location footer). All existing templates remain available in the UI, registry, contracts, `/api/assemble`, CLI and MCP.

The preset pack lives at `src/data/presets/sandha-ladbible-237.json` (24 ready-to-edit 4:5 ads, all news-framing badges and angles).

Drive JPEG plates are **not** committed to Git. Point `SANDHA_PLATE_DIR` at the local export folder to load the raw plates; if the env var is unset or a plate is missing, preset background plates rotate across 6 bundled public studio fixtures (`LOCAL_PLATE_FALLBACKS`) for card diversity, while missing inset or direct plate-route references fall back to `SANDHA_FALLBACK_PLATE` (`/templates/assets/subject_couple.png`).

```bash
# List available presets
npm run cli -- presets

# Render a preset through the Next.js API (server running with SANDHA_PLATE_DIR set)
SANDHA_PLATE_DIR=/path/to/drive-export/tool_generated npm run dev
npm run cli -- render --preset sandha-237-01 --output ./out/sandha-237-01.png

# Or render offline via the headless runner
SANDHA_PLATE_DIR=/path/to/drive-export/tool_generated \
  npx tsx scripts/headless-runner.ts --action render --preset sandha-237-01 --output ./out/sandha-237-01.png
```

The presets API is available at `GET /api/presets` (and `GET /api/presets?id=sandha-237-01`). `/api/assemble` also accepts `presetId` alongside or instead of `templateId`.
