import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getStateDir } from '@/lib/state-dir';
import { buildPlateUrl } from '@/core/presets/plate-store';

export type AssetClassification =
  | 'clean-plate'
  | 'fresh-agy'
  | 'baked-render'
  | 'launched-ad'
  | 'policy-risk'
  | 'watermark'
  | 'other-brand';

export interface HubManifestAsset {
  id: string;
  md5?: string;
  filename: string;
  primaryPool?: string;
  pools?: string[];
  classification: AssetClassification;
  tags?: string[];
  hardBlock?: boolean;
  reason?: string;
  width?: number;
  height?: number;
  bytes?: number;
  dockerFile?: string | null;
  thumbFile?: string | null;
}

export interface HubManifest {
  schemaVersion?: string;
  generatedAt?: string;
  totalFilesScanned?: number;
  uniqueAssets?: number;
  duplicatesCollapsed?: number;
  countsByClassification?: Record<string, number>;
  assets: HubManifestAsset[];
}

export interface LaunchedAdMetrics {
  spendUsd: number;
  impressions: number;
  clicks: number;
  ctrPct: number;
  inlineLinkClicks?: number;
  messagingConversations: number;
  totalMessagingConnections?: number;
  costPerConversationUsd: number | null;
  reactions?: number;
  comments?: number;
  purchases?: number;
}

export interface LaunchedAdRecord {
  id: string;
  postNumber: number | null;
  label: string;
  adName: string;
  postId?: string | null;
  publishedDate?: string | null;
  hookAngle: string;
  priceXaf: number | null;
  volumeMl: number | null;
  funnelType: string;
  headline: string;
  description: string;
  copy: string;
  hook: string;
  visualUrl: string;
  thumbUrl: string;
  dockerImage?: string | null;
  thumbFile?: string | null;
  metrics: LaunchedAdMetrics | null;
  winner: boolean;
  hiddenFunnel?: {
    workflow?: number | string | null;
    adsetName?: string | null;
    trackingCodes?: string[];
    whatsappAccessCode?: string | null;
  };
}

export interface LaunchedAdsPayload {
  source: 'hub' | 'unmounted';
  generatedAt?: string;
  totals: {
    creativesCount: number;
    spendUsd: number;
    impressions: number;
    clicks: number;
    ctrPct: number;
    messagingConversations: number;
    avgCostPerConversationUsd: number | null;
  };
  ads: LaunchedAdRecord[];
}

export interface VocHook {
  tone: string;
  funnel: string;
  angle: string;
  hook: string;
}

export interface VocDigest {
  source: 'hub' | 'unmounted';
  generatedAt?: string;
  objections: Array<{ category: string; mentions?: number; status?: string; examples?: string[] }>;
  faqCsvPairs: Array<{ id?: string; tag?: string; question: string; answer: string }>;
  customerLanguage: Array<{ type?: string; phrase: string; example?: string }>;
  adSafeHooks: VocHook[];
  topCities: Array<{ city: string; messages?: number; service?: string; region?: string }>;
}

export type ReviewStatus = 'approved' | 'revise' | 'rejected' | 'pending';

export interface ReviewEntry {
  status: ReviewStatus;
  note: string;
  updatedAt?: string;
  brand?: string;
}

export type ReviewsMap = Record<string, ReviewEntry>;

export const SEEDED_REVIEWS: ReviewsMap = {
  AD_01: { status: 'revise', note: '' },
  AD_17: { status: 'rejected', note: '' },
  AD_02: { status: 'pending', note: '' },
};

export function getHubDir(): string {
  return path.join(getStateDir(), 'hub');
}

function safeReadJson<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return null;
  }
}

function toNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function mediaUrlFromHubPath(relPath: string | null | undefined, thumb = false): string {
  if (!relPath || typeof relPath !== 'string') return '';
  const clean = relPath.replace(/^\/+/, '');
  const slashIdx = clean.indexOf('/');
  if (slashIdx === -1) {
    return buildPlateUrl(clean, { thumb });
  }
  const dir = clean.slice(0, slashIdx);
  const file = clean.slice(slashIdx + 1);
  if (dir === 'launched' || dir === 'fresh_agy' || dir === 'thumbs') {
    return buildPlateUrl(file, { dir, thumb: dir === 'thumbs' ? false : thumb });
  }
  return '';
}

export function isHubMounted(): boolean {
  const hubDir = getHubDir();
  return (
    fs.existsSync(path.join(hubDir, 'manifest.json')) ||
    fs.existsSync(path.join(hubDir, 'launched-ads.json'))
  );
}

export function readHubManifest(): HubManifest | null {
  const raw = safeReadJson<Record<string, unknown>>(path.join(getHubDir(), 'manifest.json'));
  if (!raw || !Array.isArray(raw.assets)) return null;
  const assets: HubManifestAsset[] = [];
  for (const item of raw.assets) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const filename = String(rec.filename || '').trim();
    if (!filename) continue;
    const classification = String(
      rec.classification || rec.status || 'clean-plate'
    ) as AssetClassification;
    assets.push({
      id: String(rec.id || filename),
      md5: typeof rec.md5 === 'string' ? rec.md5 : undefined,
      filename,
      primaryPool: typeof rec.primaryPool === 'string' ? rec.primaryPool : (typeof rec.primary_pool === 'string' ? rec.primary_pool : undefined),
      pools: Array.isArray(rec.pools) ? rec.pools.map(String) : undefined,
      classification,
      tags: Array.isArray(rec.tags) ? rec.tags.map(String) : undefined,
      hardBlock: Boolean(rec.hardBlock ?? rec.hard_block ?? false),
      reason: typeof rec.reason === 'string' ? rec.reason : undefined,
      width: typeof rec.width === 'number' ? rec.width : undefined,
      height: typeof rec.height === 'number' ? rec.height : undefined,
      bytes: typeof rec.bytes === 'number' ? rec.bytes : undefined,
      dockerFile: typeof rec.dockerFile === 'string' ? rec.dockerFile : (typeof rec.docker_file === 'string' ? rec.docker_file : null),
      thumbFile: typeof rec.thumbFile === 'string' ? rec.thumbFile : (typeof rec.thumb_file === 'string' ? rec.thumb_file : null),
    });
  }
  return {
    schemaVersion: typeof raw.schemaVersion === 'string' ? raw.schemaVersion : undefined,
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : undefined,
    totalFilesScanned: toNumber(raw.totalFilesScanned, assets.length),
    uniqueAssets: toNumber(raw.uniqueAssets, assets.length),
    duplicatesCollapsed: toNumber(raw.duplicatesCollapsed, 0),
    countsByClassification:
      raw.countsByClassification && typeof raw.countsByClassification === 'object'
        ? (raw.countsByClassification as Record<string, number>)
        : undefined,
    assets,
  };
}

export function readLaunchedAds(brand = 'AZADI'): LaunchedAdsPayload {
  // Q49 strict brand separation: Safari never receives AZADI/Sandha launched ads
  if (/safari/i.test(brand)) {
    return {
      source: 'unmounted',
      totals: {
        creativesCount: 0,
        spendUsd: 0,
        impressions: 0,
        clicks: 0,
        ctrPct: 0,
        messagingConversations: 0,
        avgCostPerConversationUsd: null,
      },
      ads: [],
    };
  }

  const raw = safeReadJson<Record<string, unknown>>(path.join(getHubDir(), 'launched-ads.json'));
  if (!raw || !Array.isArray(raw.ads)) {
    return {
      source: 'unmounted',
      totals: {
        creativesCount: 0,
        spendUsd: 0,
        impressions: 0,
        clicks: 0,
        ctrPct: 0,
        messagingConversations: 0,
        avgCostPerConversationUsd: null,
      },
      ads: [],
    };
  }

  const ads: LaunchedAdRecord[] = raw.ads
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((rec) => {
      const dockerImage = typeof rec.dockerImage === 'string'
        ? rec.dockerImage
        : (typeof rec.docker_image === 'string' ? rec.docker_image : null);
      const thumbFile = typeof rec.thumbFile === 'string'
        ? rec.thumbFile
        : (typeof rec.thumb_file === 'string' ? rec.thumb_file : null);
      const visualUrl = mediaUrlFromHubPath(dockerImage, false);
      const thumbUrl = mediaUrlFromHubPath(thumbFile, false) || mediaUrlFromHubPath(dockerImage, true) || visualUrl;

      const rawMetrics = rec.metrics && typeof rec.metrics === 'object' && !Array.isArray(rec.metrics)
        ? (rec.metrics as Record<string, unknown>)
        : null;

      const metrics: LaunchedAdMetrics | null = rawMetrics && Object.keys(rawMetrics).length > 0
        ? {
            spendUsd: toNumber(rawMetrics.spendUsd ?? rawMetrics.spend_usd ?? rawMetrics.spend),
            impressions: toNumber(rawMetrics.impressions),
            clicks: toNumber(rawMetrics.clicks),
            ctrPct: toNumber(rawMetrics.ctrPct ?? rawMetrics.ctr_pct ?? rawMetrics.ctr),
            inlineLinkClicks: toNumber(rawMetrics.inlineLinkClicks ?? rawMetrics.inline_link_clicks),
            messagingConversations: toNumber(rawMetrics.messagingConversations ?? rawMetrics.messaging_conversations),
            totalMessagingConnections: toNumber(rawMetrics.totalMessagingConnections ?? rawMetrics.total_messaging_connections),
            costPerConversationUsd:
              rawMetrics.costPerConversationUsd !== undefined && rawMetrics.costPerConversationUsd !== null
                ? toNumber(rawMetrics.costPerConversationUsd)
                : rawMetrics.cost_per_conversation_usd !== undefined && rawMetrics.cost_per_conversation_usd !== null
                  ? toNumber(rawMetrics.cost_per_conversation_usd)
                  : null,
            reactions: toNumber(rawMetrics.reactions),
            comments: toNumber(rawMetrics.comments),
            purchases: toNumber(rawMetrics.purchases),
          }
        : null;

      const rawFunnel = (rec.hiddenFunnel || rec.hidden_funnel) as Record<string, unknown> | undefined;
      const isWinner =
        typeof rec.winner === 'boolean'
          ? rec.winner
          : Boolean(metrics && metrics.costPerConversationUsd !== null && metrics.costPerConversationUsd <= 0.1 && metrics.messagingConversations >= 100);

      return {
        id: String(rec.id || ''),
        postNumber: typeof rec.postNumber === 'number'
          ? rec.postNumber
          : typeof rec.post_number === 'number'
            ? rec.post_number
            : null,
        label: String(rec.label || rec.adName || rec.id || ''),
        adName: String(rec.adName || rec.ad_name || ''),
        postId: typeof rec.postId === 'string' ? rec.postId : (typeof rec.post_id === 'string' ? rec.post_id : null),
        publishedDate: typeof rec.publishedDate === 'string' ? rec.publishedDate : null,
        hookAngle: String(rec.hookAngle || rec.hook_angle || 'launched'),
        priceXaf: typeof rec.priceXaf === 'number' ? rec.priceXaf : (typeof rec.price_xaf === 'number' ? rec.price_xaf : null),
        volumeMl: typeof rec.volumeMl === 'number' ? rec.volumeMl : (typeof rec.volume_ml === 'number' ? rec.volume_ml : null),
        funnelType: String(rec.funnelType || rec.funnel_type || 'consultative'),
        headline: String(rec.headline || ''),
        description: String(rec.description || ''),
        copy: String(rec.copy || rec.primaryText || ''),
        hook: String(rec.hook || ''),
        visualUrl,
        thumbUrl,
        dockerImage,
        thumbFile,
        metrics,
        winner: isWinner,
        hiddenFunnel: rawFunnel
          ? {
              workflow: (rawFunnel.workflow as number | string | null | undefined) ?? null,
              adsetName: typeof rawFunnel.adsetName === 'string' ? rawFunnel.adsetName : null,
              trackingCodes: Array.isArray(rawFunnel.trackingCodes)
                ? rawFunnel.trackingCodes.map(String)
                : [],
              whatsappAccessCode:
                typeof rawFunnel.whatsappAccessCode === 'string'
                  ? rawFunnel.whatsappAccessCode
                  : null,
            }
          : undefined,
      };
    });

  const rawTotals = (raw.totals && typeof raw.totals === 'object' ? raw.totals : {}) as Record<string, unknown>;
  return {
    source: 'hub',
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : undefined,
    totals: {
      creativesCount: toNumber(rawTotals.creativesCount ?? rawTotals.creatives_count, ads.length),
      spendUsd: toNumber(rawTotals.spendUsd ?? rawTotals.spend_usd),
      impressions: toNumber(rawTotals.impressions),
      clicks: toNumber(rawTotals.clicks),
      ctrPct: toNumber(rawTotals.ctrPct ?? rawTotals.ctr_pct),
      messagingConversations: toNumber(rawTotals.messagingConversations ?? rawTotals.messaging_conversations),
      avgCostPerConversationUsd:
        rawTotals.avgCostPerConversationUsd !== undefined && rawTotals.avgCostPerConversationUsd !== null
          ? toNumber(rawTotals.avgCostPerConversationUsd)
          : null,
    },
    ads,
  };
}

export function readVocDigest(brand = 'AZADI'): VocDigest {
  if (/safari/i.test(brand)) {
    return {
      source: 'unmounted',
      objections: [],
      faqCsvPairs: [],
      customerLanguage: [],
      adSafeHooks: [],
      topCities: [],
    };
  }

  const raw = safeReadJson<Record<string, unknown>>(path.join(getHubDir(), 'voc-digest.json'));
  if (!raw) {
    return {
      source: 'unmounted',
      objections: [],
      faqCsvPairs: [],
      customerLanguage: [],
      adSafeHooks: [],
      topCities: [],
    };
  }

  return {
    source: 'hub',
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : undefined,
    objections: Array.isArray(raw.objections) ? (raw.objections as VocDigest['objections']) : [],
    faqCsvPairs: Array.isArray(raw.faqCsvPairs) ? (raw.faqCsvPairs as VocDigest['faqCsvPairs']) : [],
    customerLanguage: Array.isArray(raw.customerLanguage)
      ? (raw.customerLanguage as VocDigest['customerLanguage'])
      : [],
    adSafeHooks: Array.isArray(raw.adSafeHooks) ? (raw.adSafeHooks as VocDigest['adSafeHooks']) : [],
    topCities: Array.isArray(raw.topCities) ? (raw.topCities as VocDigest['topCities']) : [],
  };
}

function reviewsFilePath(): string {
  return path.join(getHubDir(), 'reviews.json');
}

function normalizeReviewStatus(value: unknown): ReviewStatus {
  const s = String(value || '').toLowerCase();
  if (s === 'approved' || s === 'winner' || s === 'keep') return 'approved';
  if (s === 'revise' || s === 'needs-edit') return 'revise';
  if (s === 'rejected' || s === 'kill') return 'rejected';
  return 'pending';
}

export function readReviews(): { reviews: ReviewsMap; source: 'hub' | 'seeded' } {
  const file = reviewsFilePath();
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf-8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return { reviews: { ...SEEDED_REVIEWS }, source: 'seeded' };
    }
    throw err;
  }
  const raw = JSON.parse(text) as unknown;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`Invalid reviews.json format in ${file}`);
  }
  const normalized: ReviewsMap = {};
  for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    normalized[id] = {
      status: normalizeReviewStatus(rec.status),
      note: typeof rec.note === 'string' ? rec.note : '',
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : undefined,
      brand: typeof rec.brand === 'string' ? rec.brand : undefined,
    };
  }
  return { reviews: normalized, source: 'hub' };
}

/** Atomically updates one review entry in hub/reviews.json inside SUPERADS_STATE_DIR. */
export function upsertReview(params: {
  id: string;
  status: ReviewStatus;
  note?: string;
  brand?: string;
}): { id: string; entry: ReviewEntry; reviews: ReviewsMap } {
  const id = String(params.id || '').trim();
  if (!id) throw new Error('Review id is required');

  const hubDir = getHubDir();
  if (!fs.existsSync(hubDir)) {
    fs.mkdirSync(hubDir, { recursive: true });
  }

  const current = readReviews().reviews;
  const entry: ReviewEntry = {
    status: normalizeReviewStatus(params.status),
    note: typeof params.note === 'string' ? params.note.slice(0, 1000) : (current[id]?.note || ''),
    updatedAt: new Date().toISOString(),
    ...(params.brand ? { brand: params.brand } : current[id]?.brand ? { brand: current[id].brand } : {}),
  };

  const next: ReviewsMap = { ...current, [id]: entry };
  const target = reviewsFilePath();
  const tmp = `${target}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmp, target);

  return { id, entry, reviews: next };
}
