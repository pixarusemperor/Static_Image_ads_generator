'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Flame,
  FolderOpen,
  ImagePlus,
  Layers,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  WifiOff,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import {
  enqueueMutation,
  flushQueue,
  readCache,
  readQueue,
  writeCache,
} from '@/components/studio/lib/offline-store';
import type { Design, Page } from '@/components/studio/types';
import { TEMPLATE_GROUPS, TEMPLATES_REGISTRY } from '@/components/templates/template-registry';
import type { TemplateGroupId } from '@/components/templates/template-registry';
import { toFabricCanvasJson, toStudioDesign } from '@/core/layers/to-studio-design';
import { buildZipArchive, ZipEntryInput } from '@/lib/zip';
import type { BulkPrompt, ComplianceIssue } from '@/core/workbench/diversity';
import { VariantPreview } from './VariantPreview';
import type { WorkbenchAsset } from './AssetDrawer';
import type { LaunchedAdItem } from './LaunchedAdsDrawer';

// Lazy-load heavy Studio (Fabric.js) and drawers so Gallery initial JS stays tiny.
const OpenDesignStudio = dynamic(
  () => import('@/components/studio/OpenDesignStudio').then((m) => m.OpenDesignStudio),
  { ssr: false }
);
const AssetDrawer = dynamic(
  () => import('./AssetDrawer').then((m) => m.AssetDrawer),
  { ssr: false }
);
const LaunchedAdsDrawer = dynamic(
  () => import('./LaunchedAdsDrawer').then((m) => m.LaunchedAdsDrawer),
  { ssr: false }
);

const BRANDS = ['AZADI · Sandha Oil', 'Safari'] as const;
type BrandName = (typeof BRANDS)[number];
const DEFAULT_BRAND: BrandName = BRANDS[0];
const COUNT_OPTIONS = [6, 10, 12, 20] as const;

type ReviewStatus = 'approved' | 'revise' | 'rejected' | 'pending';

interface ReviewEntry {
  status: ReviewStatus;
  note: string;
  updatedAt?: string;
}

interface GalleryVariant {
  id: string;
  batchId?: string;
  brand: string;
  templateId: string;
  presetId?: string;
  name: string;
  label: string;
  angle: string;
  scene: string;
  persona: string;
  format: string;
  group?: string;
  diversityTag: string;
  plateId?: string;
  plateFilename?: string;
  plateUrl?: string;
  thumbUrl?: string;
  fadeBaked?: boolean;
  funnelConfig?: {
    workflow: 'W25' | 'W68' | 'SAFARI';
    priceLabel: string;
  };
  variables: Record<string, unknown>;
  copy: {
    headline: string;
    footerTag: string;
    primaryText: string;
    cta?: string;
    badgeText?: string;
    tone?: string;
  };
  compliance: {
    ok: boolean;
    blocked: boolean;
    issues?: ComplianceIssue[];
    warnings?: ComplianceIssue[];
    reasons: string[];
  };
  status: 'Draft' | 'Winner' | 'Blocked';
}

interface PresetSummary {
  id: string;
  label: string;
  templateId?: string;
  angle?: string;
  variables: Record<string, unknown>;
  copy?: {
    primaryText?: string;
    cta?: string;
  };
}

interface HealthInfo {
  ok: boolean;
  authConfigured: boolean;
  hubMounted: boolean;
  version?: string;
}

interface UndoAction {
  variantId: string;
  prevVariantStatus: GalleryVariant['status'];
  prevReview: ReviewEntry | undefined;
}

function shortAngle(angle: string): string {
  const cleaned = String(angle || '')
    .replace(/^\d+_/, '')
    .split('_')[0];
  return cleaned || 'news';
}

function presetToVariant(preset: PresetSummary): GalleryVariant {
  const vars = preset.variables || {};
  const templateId = preset.templateId || 'ladbible-237';
  const rawBg = String(vars.backgroundImage || '');
  const plateId = rawBg.split('/').pop()?.split('?')[0] || preset.id;
  return {
    id: `preset-${preset.id}`,
    batchId: 'sandha-presets',
    brand: DEFAULT_BRAND,
    templateId,
    presetId: preset.id,
    name: preset.label,
    label: preset.label,
    angle: preset.angle || 'preset',
    scene: 'preset',
    persona: 'sandha',
    format: 'preset',
    group: 'news-tabloid',
    diversityTag: `news · ${shortAngle(preset.angle || '')}`,
    plateId,
    plateFilename: plateId,
    plateUrl: rawBg,
    fadeBaked: true,
    funnelConfig: { workflow: 'W25', priceLabel: '50.000F' },
    variables: vars,
    copy: {
      headline: String(vars.headline || ''),
      footerTag: String(vars.footerTag || ''),
      primaryText: String(preset.copy?.primaryText || ''),
      cta: preset.copy?.cta || 'Envoyer un message',
    },
    compliance: { ok: true, blocked: false, issues: [], warnings: [], reasons: [] },
    status: 'Draft',
  };
}

function diversifyVariants(variants: GalleryVariant[]): GalleryVariant[] {
  const groups = new Map<string, GalleryVariant[]>();
  for (const variant of variants) {
    const key = variant.plateUrl || variant.plateId || variant.id;
    const group = groups.get(key);
    if (group) group.push(variant);
    else groups.set(key, [variant]);
  }
  const queues = [...groups.values()];
  const ordered: GalleryVariant[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const queue of queues) {
      const next = queue.shift();
      if (next) {
        ordered.push(next);
        added = true;
      }
    }
  }
  return ordered;
}

function toCsv(prompts: BulkPrompt[]): string {
  const escape = (value: string) => `"${String(value).replace(/"/g, '""')}"`;
  const lines = ['id,angle,scene,format,prompt'];
  for (const item of prompts) {
    lines.push([item.id, item.angle, item.scene, item.format, item.prompt].map(escape).join(','));
  }
  return lines.join('\n') + '\n';
}

function toWinnersCsv(items: GalleryVariant[], reviews: Record<string, ReviewEntry>): string {
  const escape = (value: string) => `"${String(value).replace(/"/g, '""')}"`;
  const lines = ['id,template_id,angle,scene,tone,hidden_funnel,price_label,headline,primary_text,cta,review_note,image_file'];
  for (const v of items) {
    const imageFile = `images/${v.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
    lines.push(
      [
        v.id,
        v.templateId,
        v.angle,
        v.scene,
        v.copy.tone || 'hybrid',
        v.funnelConfig?.workflow || (/safari/i.test(v.brand) ? 'SAFARI' : 'W25'),
        v.funnelConfig?.priceLabel || (/safari/i.test(v.brand) ? 'Voir offre' : '50.000F'),
        v.copy.headline.replace(/\[|\]/g, ''),
        v.copy.primaryText,
        v.copy.cta || 'Envoyer un message WhatsApp',
        reviews[v.id]?.note || '',
        imageFile,
      ]
        .map(escape)
        .join(',')
    );
  }
  return lines.join('\n') + '\n';
}

function copyText(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => undefined);
  }
  return Promise.resolve();
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function base64ToUint8Array(dataUrlOrBase64: string): Uint8Array {
  const raw = dataUrlOrBase64.replace(/^data:image\/\w+;base64,/, '');
  const binary = atob(raw);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function safeFormatCopy(variant: GalleryVariant): string {
  const headline = (variant.copy?.headline || '').replace(/\[|\]/g, '').trim();
  const body = (variant.copy?.primaryText || '').trim();
  if (!body) return headline;
  if (!headline) return body;
  return body.startsWith(headline) ? body : `${headline}\n\n${body}`;
}

export function Workbench() {
  const [brand, setBrand] = useState<BrandName>(DEFAULT_BRAND);
  const [variantsByBrand, setVariantsByBrand] = useState<Record<BrandName, GalleryVariant[]>>({
    [BRANDS[0]]: [],
    [BRANDS[1]]: [],
  });
  const [presets, setPresets] = useState<PresetSummary[]>([]);
  const [presetsLoading, setPresetsLoading] = useState(true);
  const [reviews, setReviews] = useState<Record<string, ReviewEntry>>(() =>
    readCache<Record<string, ReviewEntry>>('workbench:reviews', {})
  );
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  const [conceptText, setConceptText] = useState('');
  const [conceptImages, setConceptImages] = useState<WorkbenchAsset[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<'all' | TemplateGroupId>('all');
  const [variantCount, setVariantCount] = useState<number>(6);
  const [priceTier, setPriceTier] = useState<'mixed' | '50.000F' | '10.000F'>('mixed');
  const [winnerPresetId, setWinnerPresetId] = useState<string | undefined>(undefined);

  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'approved' | 'revise' | 'rejected' | 'blocked'>('all');
  const [templateFilter, setTemplateFilter] = useState<string>('all');
  const [angleFilter, setAngleFilter] = useState<string>('all');
  const [priceFilter, setPriceFilter] = useState<'all' | 'W25' | 'W68'>('all');
  const [feedPreviewMode, setFeedPreviewMode] = useState(false);

  const [focusedIndex, setFocusedIndex] = useState(0);
  const [reviseTargetId, setReviseTargetId] = useState<string | null>(null);
  const [reviseNote, setReviseNote] = useState('');
  const [undoStack, setUndoStack] = useState<UndoAction[]>([]);

  const [uploadingConcept, setUploadingConcept] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [assetsOpen, setAssetsOpen] = useState(false);
  const [launchedOpen, setLaunchedOpen] = useState(false);
  const [promptsOpen, setPromptsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [prompts, setPrompts] = useState<BulkPrompt[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openingStudio, setOpeningStudio] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioDesignId, setStudioDesignId] = useState<string | null>(null);
  const [studioInitialDesign, setStudioInitialDesign] = useState<(Design & { pages?: Page[] }) | null>(null);
  const [tasteSummary, setTasteSummary] = useState<{
    topKeptAngles: string[];
    topKeptTemplates: string[];
    topKilledAngles: string[];
    topKilledTemplates: string[];
  } | null>(null);
  const conceptFileRef = useRef<HTMLInputElement>(null);
  const brandEpochRef = useRef(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => setToast((prev) => (prev === message ? null : prev)), 2200);
  }, []);

  const refreshQueueCount = useCallback(() => {
    setPendingSyncCount(readQueue().length);
  }, []);

  const drainOutbox = useCallback(async () => {
    const result = await flushQueue();
    refreshQueueCount();
    if (result.flushed > 0) {
      showToast(`Synced ${result.flushed} offline update${result.flushed > 1 ? 's' : ''}`);
    }
  }, [refreshQueueCount, showToast]);

  // Monitor online/offline state & flush queued review/taste events automatically
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOffline(!navigator.onLine);
    refreshQueueCount();
    const handleOnline = () => {
      setIsOffline(false);
      void drainOutbox();
    };
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    if (navigator.onLine) void drainOutbox();
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [drainOutbox, refreshQueueCount]);

  // Load health (authConfigured + hubMounted) + idle prefetch Studio chunk
  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setHealth(data as HealthInfo);
      })
      .catch(() => undefined);
    const prefetchTimer = setTimeout(() => {
      void import('@/components/studio/OpenDesignStudio');
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(prefetchTimer);
    };
  }, []);

  // SWR load presets
  useEffect(() => {
    let cancelled = false;
    const cachedPresets = readCache<PresetSummary[]>('workbench:presets', []);
    if (cachedPresets.length > 0) {
      setPresets(cachedPresets);
      setVariantsByBrand((prev) =>
        prev[DEFAULT_BRAND].length > 0
          ? prev
          : { ...prev, [DEFAULT_BRAND]: diversifyVariants(cachedPresets.map(presetToVariant)) }
      );
      setPresetsLoading(false);
    }

    fetch('/api/presets')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`Presets API ${res.status}`))))
      .then((data) => {
        if (cancelled) return;
        const ads: PresetSummary[] = Array.isArray(data.ads) ? data.ads : [];
        const normalized = ads.map((ad) => ({
          id: ad.id,
          label: ad.label,
          templateId: ad.templateId || 'ladbible-237',
          angle: ad.angle,
          variables: ad.variables || {},
          copy: ad.copy,
        }));
        setPresets(normalized);
        writeCache('workbench:presets', normalized);
        setVariantsByBrand((prev) => {
          if (prev[DEFAULT_BRAND].length > 0 && cachedPresets.length === 0) return prev;
          const generatedOnly = prev[DEFAULT_BRAND].filter((v) => v.batchId !== 'sandha-presets');
          return {
            ...prev,
            [DEFAULT_BRAND]: [...generatedOnly, ...diversifyVariants(normalized.map(presetToVariant))],
          };
        });
      })
      .catch((err) => {
        if (!cancelled && cachedPresets.length === 0) {
          setError(err instanceof Error ? err.message : 'Failed to load presets');
        }
      })
      .finally(() => {
        if (!cancelled) setPresetsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // SWR load persistent reviews
  useEffect(() => {
    let cancelled = false;
    const reqStartedAt = Date.now();
    fetch('/api/workbench/reviews')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.reviews) return;
        const serverReviews = data.reviews as Record<string, ReviewEntry>;
        const pendingReviewIds = new Set(
          readQueue()
            .filter((item) => item.key.startsWith('review:'))
            .map((item) => item.key.slice('review:'.length))
        );
        setReviews((prev) => {
          const merged: Record<string, ReviewEntry> = { ...serverReviews };
          for (const [id, localEntry] of Object.entries(prev)) {
            if (pendingReviewIds.has(id)) {
              merged[id] = localEntry;
              continue;
            }
            const localTs = localEntry?.updatedAt ? Date.parse(localEntry.updatedAt) : NaN;
            if (Number.isFinite(localTs) && localTs > reqStartedAt) {
              merged[id] = localEntry;
              continue;
            }
            const serverEntry = serverReviews[id];
            if (!serverEntry) continue;
            const serverTs = serverEntry?.updatedAt ? Date.parse(serverEntry.updatedAt) : NaN;
            if (Number.isFinite(localTs) && (!Number.isFinite(serverTs) || localTs > serverTs)) {
              merged[id] = localEntry;
            }
          }
          writeCache('workbench:reviews', merged);
          return merged;
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const allBrandVariants = variantsByBrand[brand];

  const getReviewStatus = useCallback(
    (variant: GalleryVariant): ReviewStatus => {
      if (reviews[variant.id]?.status) return reviews[variant.id].status;
      if (variant.status === 'Winner') return 'approved';
      return 'pending';
    },
    [reviews]
  );

  const visibleVariants = useMemo(() => {
    return allBrandVariants.filter((v) => {
      const rev = getReviewStatus(v);
      const isBlocked = v.status === 'Blocked' || Boolean(v.compliance?.blocked);
      if (statusFilter === 'approved' && (isBlocked || rev !== 'approved')) return false;
      if (statusFilter === 'revise' && rev !== 'revise') return false;
      if (statusFilter === 'rejected' && rev !== 'rejected') return false;
      if (statusFilter === 'blocked' && !isBlocked) return false;
      if (statusFilter === 'draft' && (isBlocked || rev !== 'pending')) return false;
      if (templateFilter !== 'all' && v.templateId !== templateFilter) return false;
      if (angleFilter !== 'all' && v.angle !== angleFilter) return false;
      if (
        priceFilter !== 'all' &&
        (v.funnelConfig?.workflow || (/safari/i.test(v.brand) ? 'SAFARI' : 'W25')) !== priceFilter
      ) return false;
      return true;
    });
  }, [allBrandVariants, getReviewStatus, statusFilter, templateFilter, angleFilter, priceFilter]);

  const approvedVariants = useMemo(
    () =>
      allBrandVariants.filter(
        (v) => !(v.status === 'Blocked' || v.compliance?.blocked) && getReviewStatus(v) === 'approved'
      ),
    [allBrandVariants, getReviewStatus]
  );
  const blockedVariants = useMemo(
    () => allBrandVariants.filter((v) => v.status === 'Blocked' || v.compliance?.blocked),
    [allBrandVariants]
  );
  const warningVariants = useMemo(
    () => allBrandVariants.filter((v) => !v.compliance?.blocked && (v.compliance?.warnings?.length || 0) > 0),
    [allBrandVariants]
  );
  const generatedCount = useMemo(
    () => allBrandVariants.filter((v) => v.batchId !== 'sandha-presets').length,
    [allBrandVariants]
  );

  const availableTemplates = useMemo(
    () => [...new Set(allBrandVariants.map((v) => v.templateId))].sort(),
    [allBrandVariants]
  );
  const availableAngles = useMemo(
    () => [...new Set(allBrandVariants.map((v) => v.angle))].sort(),
    [allBrandVariants]
  );

  const setBrandVariants = (
    updater: (current: GalleryVariant[]) => GalleryVariant[],
    targetBrand: BrandName = brand
  ) => {
    setVariantsByBrand((prev) => ({ ...prev, [targetBrand]: updater(prev[targetBrand]) }));
  };

  const enqueueOrSend = useCallback(
    (key: string, url: string, body: Record<string, unknown>) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueMutation({ key, method: 'POST', url, body });
        refreshQueueCount();
        return;
      }
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
        })
        .catch(() => {
          enqueueMutation({ key, method: 'POST', url, body });
          refreshQueueCount();
        });
    },
    [refreshQueueCount]
  );

  const postTaste = useCallback(
    (payload: Record<string, unknown>) => {
      const fullPayload = { brand, ...payload };
      const key = `taste:${String(payload.variantId || Date.now())}:${String(payload.action || 'edit')}`;
      enqueueOrSend(key, '/api/workbench/taste', fullPayload);
    },
    [brand, enqueueOrSend]
  );

  const persistReview = useCallback(
    (variantId: string, status: ReviewStatus, note = '') => {
      const entry: ReviewEntry = { status, note, updatedAt: new Date().toISOString() };
      setReviews((prev) => {
        const next = { ...prev, [variantId]: entry };
        writeCache('workbench:reviews', next);
        return next;
      });
      enqueueOrSend(`review:${variantId}`, '/api/workbench/reviews', {
        id: variantId,
        status,
        note,
        brand,
      });
    },
    [brand, enqueueOrSend]
  );

  const handleKeep = useCallback(
    (variant: GalleryVariant) => {
      // L339-A3: ONLY hard blocks disable Keep; amber Q39/Q48 warnings are reviewable!
      if (variant.status === 'Blocked' || variant.compliance?.blocked) return;
      setUndoStack((prev) => [
        ...prev.slice(-24),
        { variantId: variant.id, prevVariantStatus: variant.status, prevReview: reviews[variant.id] },
      ]);
      setBrandVariants((current) =>
        current.map((item) =>
          item.id === variant.id ? { ...item, status: 'Winner' as const } : item
        )
      );
      persistReview(variant.id, 'approved', reviews[variant.id]?.note || '');
      postTaste({
        action: 'keep',
        variantId: variant.id,
        angle: variant.angle,
        template: variant.templateId,
        chips: [variant.diversityTag],
        note: variant.name,
      });
      showToast('Approved as Winner');
    },
    [persistReview, postTaste, reviews, showToast]
  );

  const handleOpenRevise = useCallback(
    (variant: GalleryVariant) => {
      setReviseTargetId(variant.id);
      setReviseNote(reviews[variant.id]?.note || '');
    },
    [reviews]
  );

  const handleSubmitRevise = useCallback(
    (variant: GalleryVariant) => {
      setUndoStack((prev) => [
        ...prev.slice(-24),
        { variantId: variant.id, prevVariantStatus: variant.status, prevReview: reviews[variant.id] },
      ]);
      persistReview(variant.id, 'revise', reviseNote.trim());
      postTaste({
        action: 'edit',
        variantId: variant.id,
        angle: variant.angle,
        template: variant.templateId,
        note: reviseNote.trim() || 'Marked for revision',
      });
      setReviseTargetId(null);
      setReviseNote('');
      showToast('Saved revision note');
    },
    [persistReview, postTaste, reviews, reviseNote, showToast]
  );

  const handleReject = useCallback(
    (variant: GalleryVariant) => {
      setUndoStack((prev) => [
        ...prev.slice(-24),
        { variantId: variant.id, prevVariantStatus: variant.status, prevReview: reviews[variant.id] },
      ]);
      setBrandVariants((current) =>
        current.map((item) =>
          item.id === variant.id ? { ...item, status: 'Draft' as const } : item
        )
      );
      persistReview(variant.id, 'rejected', reviews[variant.id]?.note || '');
      postTaste({
        action: 'kill',
        variantId: variant.id,
        angle: variant.angle,
        template: variant.templateId,
        chips: [variant.diversityTag],
        note: variant.name,
      });
      showToast('Rejected (Undo available)');
    },
    [persistReview, postTaste, reviews, showToast]
  );

  const handleUndo = useCallback(() => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((prev) => prev.slice(0, -1));
    setBrandVariants((current) =>
      current.map((item) =>
        item.id === last.variantId ? { ...item, status: last.prevVariantStatus } : item
      )
    );
    persistReview(
      last.variantId,
      last.prevReview?.status || 'pending',
      last.prevReview?.note || ''
    );
    showToast('Undid last triage action');
  }, [persistReview, showToast, undoStack]);

  const handleCopyVariant = useCallback(
    async (variant: GalleryVariant) => {
      await copyText(safeFormatCopy(variant));
      setCopiedId(variant.id);
      showToast('Copied ad text');
      setTimeout(() => setCopiedId((prev) => (prev === variant.id ? null : prev)), 1500);
    },
    [showToast]
  );

  // Keyboard triage: A=approve, R=revise, X=reject, Arrows=navigate, C=copy
  useEffect(() => {
    if (studioOpen || assetsOpen || launchedOpen || promptsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
      if (visibleVariants.length === 0) return;

      const idx = Math.max(0, Math.min(visibleVariants.length - 1, focusedIndex));
      const active = visibleVariants[idx];
      if (!active) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setFocusedIndex((prev) => Math.min(visibleVariants.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setFocusedIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        handleKeep(active);
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        handleOpenRevise(active);
      } else if (e.key.toLowerCase() === 'x') {
        e.preventDefault();
        handleReject(active);
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        void handleCopyVariant(active);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    assetsOpen,
    focusedIndex,
    handleCopyVariant,
    handleKeep,
    handleOpenRevise,
    handleReject,
    launchedOpen,
    promptsOpen,
    studioOpen,
    visibleVariants,
  ]);

  const handleConceptUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const reqBrand = brand;
    const reqEpoch = brandEpochRef.current;
    setUploadingConcept(true);
    setError(null);
    try {
      const formData = new FormData();
      for (const file of Array.from(files)) {
        formData.append('file', file);
      }
      formData.append('brand', reqBrand);
      const res = await fetch(`/api/assets?brand=${encodeURIComponent(reqBrand)}`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (brandEpochRef.current !== reqEpoch) return;
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      const uploaded: WorkbenchAsset[] = Array.isArray(data.assets)
        ? data.assets
        : data.asset
          ? [data.asset]
          : [];
      setConceptImages((prev) => {
        const existing = new Set(prev.map((item) => item.id));
        return [...prev, ...uploaded.filter((item) => !existing.has(item.id))];
      });
    } catch (err) {
      if (brandEpochRef.current !== reqEpoch) return;
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      if (brandEpochRef.current === reqEpoch) setUploadingConcept(false);
      if (conceptFileRef.current) conceptFileRef.current.value = '';
    }
  };

  const attachAsset = (asset: WorkbenchAsset) => {
    setConceptImages((prev) => (prev.some((item) => item.id === asset.id) ? prev : [...prev, asset]));
  };

  const switchBrand = useCallback(
    (nextBrand: BrandName) => {
      if (nextBrand === brand) return;
      brandEpochRef.current += 1;
      setBrand(nextBrand);
      setConceptText('');
      setConceptImages([]);
      setWinnerPresetId(undefined);
      setReviseTargetId(null);
      setReviseNote('');
      setUndoStack([]);
      setTasteSummary(null);
      setPrompts([]);
      setPriceFilter('all');
      setError(null);
      setFocusedIndex(0);
      setUploadingConcept(false);
      setGenerating(false);
    },
    [brand]
  );

  const handleIterateLaunchedAd = (ad: LaunchedAdItem) => {
    switchBrand(BRANDS[0]);
    const hook = (ad.hook || ad.copy || '').split('\n').slice(0, 3).join(' ').trim();
    setConceptText(`Variante inspirée de ${ad.label}: ${hook}`.slice(0, 280));
    setPriceTier(ad.priceXaf === 10000 ? '10.000F' : '50.000F');
    setWinnerPresetId(ad.id);
    setVariantCount(10);
    setSelectedGroup('all');
    showToast(`Loaded "${ad.label}" into Concept bar`);
  };

  const handleGenerate = async () => {
    if (!conceptText.trim() && conceptImages.length === 0) {
      setError('Add a concept idea or attach at least one image before generating.');
      return;
    }
    const reqBrand = brand;
    const reqEpoch = brandEpochRef.current;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch('/api/workbench/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand: reqBrand,
          conceptText: conceptText.trim(),
          imageIds: conceptImages.map((asset) => asset.id),
          count: variantCount,
          groups: selectedGroup === 'all' ? undefined : [selectedGroup],
          priceTier,
          toneMode: 'hybrid',
          sceneMix: 'mixed',
          winnerPresetId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Generation failed');
      const generated: GalleryVariant[] = (Array.isArray(data.variants) ? data.variants : []).map(
        (variant: GalleryVariant) => ({
          ...variant,
          brand: reqBrand,
          status: variant.status === 'Blocked' || variant.compliance?.blocked ? 'Blocked' : 'Draft',
        })
      );
      setBrandVariants((current) => {
        const takenIds = new Set(current.map((c) => c.id));
        const stamped = generated.map((g) => {
          if (!takenIds.has(g.id)) {
            takenIds.add(g.id);
            return g;
          }
          let n = 2;
          let nextId = `${g.id}-${n}`;
          while (takenIds.has(nextId)) {
            n += 1;
            nextId = `${g.id}-${n}`;
          }
          takenIds.add(nextId);
          return { ...g, id: nextId };
        });
        return [...stamped, ...current];
      }, reqBrand);
      if (brandEpochRef.current !== reqEpoch) return;
      setPrompts((prev) => [...(Array.isArray(data.prompts) ? data.prompts : []), ...prev]);
      if (data.tasteSteering) setTasteSummary(data.tasteSteering);
      setFocusedIndex(0);
      showToast(`Added ${generated.length} new diverse variants`);
    } catch (err) {
      if (brandEpochRef.current !== reqEpoch) return;
      setError(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      if (brandEpochRef.current === reqEpoch) setGenerating(false);
    }
  };

  const handleClearGenerated = () => {
    setBrandVariants((current) => current.filter((v) => v.batchId === 'sandha-presets'));
    setPrompts([]);
    showToast('Cleared generated batches (presets kept)');
  };

  const handleDownloadPng = async (variant: GalleryVariant) => {
    setDownloadingId(variant.id);
    setError(null);
    try {
      const res = await fetch('/api/assemble', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          templateId: variant.templateId,
          presetId: variant.presetId && variant.batchId === 'sandha-presets' ? variant.presetId : undefined,
          variables: variant.variables,
          uploadToR2: false,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.imageBase64) {
        throw new Error(data.error || 'Server PNG render failed');
      }
      const bytes = base64ToUint8Array(data.imageBase64);
      const blob = new Blob([new Uint8Array(bytes)], { type: 'image/png' });
      downloadBlob(blob, `${variant.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`);
      showToast('Downloaded PNG');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PNG download failed');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleExportWinnersZip = async () => {
    if (approvedVariants.length === 0) {
      setError('Approve at least one Winner before exporting ZIP.');
      return;
    }
    setExportingZip(true);
    setError(null);
    try {
      const entries: ZipEntryInput[] = [
        { name: 'copy.csv', data: toWinnersCsv(approvedVariants, reviews) },
        {
          name: 'meta-manifest.json',
          data: JSON.stringify(
            {
              brand,
              exportedAt: new Date().toISOString(),
              count: approvedVariants.length,
              items: approvedVariants.map((v) => ({
                id: v.id,
                templateId: v.templateId,
                angle: v.angle,
                scene: v.scene,
                tone: v.copy.tone || 'hybrid',
                hiddenFunnel:
                  v.funnelConfig ||
                  (/safari/i.test(v.brand)
                    ? { workflow: 'SAFARI', priceLabel: 'Voir offre' }
                    : { workflow: 'W25', priceLabel: '50.000F' }),
                headline: v.copy.headline.replace(/\[|\]/g, ''),
                primaryText: v.copy.primaryText,
                note: reviews[v.id]?.note || '',
                warnings: (v.compliance?.warnings || []).map((w) => w.message),
                imageFile: `images/${v.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`,
              })),
            },
            null,
            2
          ),
        },
      ];

      let renderedCount = 0;
      for (const v of approvedVariants) {
        try {
          const res = await fetch('/api/assemble', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
              templateId: v.templateId,
              presetId: v.presetId && v.batchId === 'sandha-presets' ? v.presetId : undefined,
              variables: v.variables,
              uploadToR2: false,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.imageBase64) {
              entries.push({
                name: `images/${v.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`,
                data: base64ToUint8Array(data.imageBase64),
              });
              renderedCount += 1;
            }
          }
        } catch {
          // Skip individual image if offline; manifest & CSV are still exported
        }
      }

      const zipBytes = buildZipArchive(entries);
      const blob = new Blob([new Uint8Array(zipBytes)], { type: 'application/zip' });
      const dateStamp = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `superads-winners-${dateStamp}.zip`);
      showToast(`Exported ZIP (${approvedVariants.length} ads, ${renderedCount} PNGs)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ZIP export failed');
    } finally {
      setExportingZip(false);
    }
  };

  const openStudioWithDesign = async (payload: {
    name: string;
    canvas_json: string;
    width: number;
    height: number;
  }) => {
    setOpeningStudio(true);
    setError(null);
    try {
      const res = await fetch('/api/studio/designs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to open Studio');
      setStudioInitialDesign(data as Design & { pages?: Page[] });
      setStudioDesignId(data.id);
      setStudioOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open Studio');
    } finally {
      setOpeningStudio(false);
    }
  };

  const handleEdit = async (variant: GalleryVariant) => {
    postTaste({
      action: 'edit',
      variantId: variant.id,
      angle: variant.angle,
      template: variant.templateId,
      chips: [variant.diversityTag],
      note: `Opened ${variant.name} in Studio`,
    });
    const doc = toStudioDesign(variant.templateId, variant.variables || {}, {
      name: variant.name,
      presetId: variant.presetId,
      fadeBaked: variant.fadeBaked ?? false,
    });
    await openStudioWithDesign({
      name: doc.name,
      canvas_json: toFabricCanvasJson(doc),
      width: doc.width,
      height: doc.height,
    });
  };

  const handleOpenStudio = async () => {
    const doc = toStudioDesign(
      'custom',
      { width: 1080, height: 1350, canvasBgColor: '#0f172a', layers: [] },
      { name: 'Untitled Studio Design', fadeBaked: false }
    );
    await openStudioWithDesign({
      name: doc.name,
      canvas_json: toFabricCanvasJson(doc),
      width: doc.width,
      height: doc.height,
    });
  };

  const visiblePrompts: BulkPrompt[] = useMemo(() => {
    if (prompts.length > 0) return prompts;
    const seen = new Set<string>();
    const derived: BulkPrompt[] = [];
    allBrandVariants.forEach((variant) => {
      const key = `${variant.angle}|${variant.scene}`;
      if (seen.has(key)) return;
      seen.add(key);
      derived.push({
        id: `prompt-${derived.length + 1}`,
        variantId: variant.id,
        avatar: variant.persona,
        angle: variant.angle,
        scene: variant.scene,
        format: variant.format,
        prompt:
          `Photographie 4:5 non retouchée pour ${brand}, ${variant.name}, ` +
          `angle ${variant.angle}, scene ${variant.scene}. ` +
          `Texte ref: ${(variant.copy?.headline || '').replace(/\[|\]/g, '')}. ` +
          `Lumière naturelle, ambiance Cameroun authentique, ZÉRO texte incrusté, ZÉRO logo, ZÉRO filigrane.`,
      });
    });
    return derived;
  }, [brand, prompts, allBrandVariants]);

  const handleCopyPrompt = async (item: BulkPrompt) => {
    await copyText(item.prompt);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1500);
  };

  const handleCopyAllPrompts = async () => {
    await copyText(visiblePrompts.map((item) => item.prompt).join('\n\n'));
    setCopiedId('all');
    setTimeout(() => setCopiedId((prev) => (prev === 'all' ? null : prev)), 1500);
  };

  const handleDownloadCsv = () => {
    const csv = toCsv(visiblePrompts);
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'prompts.csv');
  };

  const activeMobileVariant = visibleVariants[Math.max(0, Math.min(visibleVariants.length - 1, focusedIndex))];

  if (studioOpen && studioDesignId) {
    return (
      <div className="fixed inset-0 h-dvh w-screen overflow-hidden bg-[#F3F4F7]">
        <OpenDesignStudio
          key={studioDesignId}
          initialDesignId={studioDesignId}
          initialDesign={studioInitialDesign}
          workbench={{
            brand,
            templates: TEMPLATES_REGISTRY.map((template) => ({
              id: template.id,
              name: template.name,
            })),
            presets: brand.toLowerCase().includes('safari')
              ? []
              : presets.map((preset) => ({
                  id: preset.id,
                  label: preset.label,
                  templateId: preset.templateId,
                  variables: preset.variables,
                })),
            onBackToGallery: () => setStudioOpen(false),
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0912] text-zinc-100 pb-24 sm:pb-6">
      {health && !health.authConfigured && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-[11px] text-amber-200 flex items-center justify-center gap-2 text-center">
          <ShieldAlert size={13} className="shrink-0" />
          <span>Auth not configured — set <code className="font-mono font-semibold">SUPERADS_PASSWORD</code> in Coolify to gate access.</span>
        </div>
      )}

      <header className="sticky top-0 z-20 border-b border-indigo-500/15 bg-[#0d0b16]/95 backdrop-blur">
        <div className="mx-auto max-w-[1500px] px-4 sm:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-xs font-black text-white shadow-lg shadow-indigo-900/40 shrink-0">
              S
            </div>
            <div className="hidden md:block">
              <h1 className="text-sm font-bold tracking-wide text-white leading-none">SUPERADS</h1>
              <p className="text-[10px] text-zinc-500 mt-0.5">Creative Workbench</p>
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-[#0b0914] p-1">
              {BRANDS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => switchBrand(item)}
                  className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    brand === item
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {item === 'AZADI · Sandha Oil' ? 'AZADI' : item}
                </button>
              ))}
            </div>
            {isOffline && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] text-amber-200">
                <WifiOff size={11} /> Offline
              </span>
            )}
            {pendingSyncCount > 0 && (
              <span className="px-2 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-[10px] text-indigo-200">
                {pendingSyncCount} queued
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLaunchedOpen(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-[11px] font-semibold border border-amber-500/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 transition-all cursor-pointer"
            >
              <Flame size={14} />
              <span className="hidden sm:inline">Launched</span>
            </button>
            <button
              type="button"
              onClick={() => setAssetsOpen(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-[11px] font-semibold border border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-indigo-500/50 hover:text-white transition-all cursor-pointer"
            >
              <FolderOpen size={14} />
              <span className="hidden sm:inline">Assets</span>
            </button>
            <button
              type="button"
              onClick={() => setPromptsOpen(true)}
              className="min-h-[40px] hidden sm:inline-flex items-center gap-1.5 px-3 rounded-xl text-[11px] font-semibold border border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-indigo-500/50 hover:text-white transition-all cursor-pointer"
            >
              <FileText size={14} />
              <span>Prompts</span>
              <span className="text-[9px] text-zinc-500">{visiblePrompts.length}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportWinnersZip()}
              disabled={exportingZip || approvedVariants.length === 0}
              className="min-h-[40px] hidden md:inline-flex items-center gap-1.5 px-3 rounded-xl text-[11px] font-semibold border border-emerald-500/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title="Export approved winners ZIP (PNGs + copy.csv + meta-manifest.json)"
            >
              {exportingZip ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
              <span>Export ZIP ({approvedVariants.length})</span>
            </button>
            <button
              type="button"
              onClick={() => void handleOpenStudio()}
              disabled={openingStudio}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-all shadow-lg shadow-indigo-950/40 cursor-pointer disabled:opacity-50"
            >
              {openingStudio ? <Loader2 size={14} className="animate-spin" /> : <Layers size={14} />}
              <span className="hidden sm:inline">Open Studio</span>
              <span className="sm:hidden">Studio</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] px-4 sm:px-8 pt-5 pb-4">
        <section className="rounded-2xl border border-indigo-500/20 bg-gradient-to-br from-[#151128] to-[#0f0c1b] p-4 shadow-xl shadow-black/20">
          <div className="flex flex-col gap-3">
            <textarea
              value={conceptText}
              onChange={(e) => setConceptText(e.target.value)}
              rows={2}
              placeholder="Describe a concept, customer pain point, or click Launched → Iterate this winner..."
              className="w-full resize-none rounded-xl border border-zinc-800 bg-[#0b0914] px-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-indigo-500 leading-relaxed"
            />
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={conceptFileRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => void handleConceptUpload(e.target.files)}
              />
              <button
                type="button"
                onClick={() => conceptFileRef.current?.click()}
                disabled={uploadingConcept}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl text-[11px] font-semibold border border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:border-indigo-500/60 hover:text-white transition-all cursor-pointer disabled:opacity-50"
              >
                {uploadingConcept ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
                {uploadingConcept ? 'Uploading…' : 'Attach'}
              </button>

              <select
                aria-label="Template group"
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value as 'all' | TemplateGroupId)}
                className="min-h-[44px] rounded-xl border border-zinc-700 bg-zinc-900/80 px-3 text-[11px] font-semibold text-zinc-200 outline-none focus:border-indigo-500"
              >
                {TEMPLATE_GROUPS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>

              {brand !== 'Safari' && (
                <select
                  aria-label="Price funnel"
                  value={priceTier}
                  onChange={(e) => setPriceTier(e.target.value as 'mixed' | '50.000F' | '10.000F')}
                  className="min-h-[44px] rounded-xl border border-zinc-700 bg-zinc-900/80 px-3 text-[11px] font-semibold text-zinc-200 outline-none focus:border-indigo-500"
                >
                  <option value="mixed">Split: W25 + W68</option>
                  <option value="50.000F">W25 · 50.000F</option>
                  <option value="10.000F">W68 · 10.000F / 30 ml</option>
                </select>
              )}

              <select
                aria-label="Variant count"
                value={variantCount}
                onChange={(e) => setVariantCount(Number(e.target.value))}
                className="min-h-[44px] rounded-xl border border-zinc-700 bg-zinc-900/80 px-3 text-[11px] font-semibold text-zinc-200 outline-none focus:border-indigo-500"
              >
                {COUNT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt} variants
                  </option>
                ))}
              </select>

              {conceptImages.map((image) => (
                <span
                  key={image.id}
                  className="inline-flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-lg border border-indigo-500/30 bg-indigo-500/10 text-[10px] text-indigo-200"
                >
                  {image.thumbUrl || image.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={image.thumbUrl || image.url}
                      alt={image.filename}
                      className="w-6 h-6 rounded object-cover"
                    />
                  ) : null}
                  <span className="max-w-[110px] truncate">{image.label || image.filename}</span>
                  <button
                    type="button"
                    onClick={() => setConceptImages((prev) => prev.filter((item) => item.id !== image.id))}
                    className="p-0.5 rounded hover:bg-indigo-500/20 cursor-pointer"
                    title="Remove image"
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}

              <div className="ml-auto flex items-center gap-2">
                {presetsLoading && (
                  <span className="text-[10px] text-zinc-500 inline-flex items-center gap-1">
                    <RefreshCw size={11} className="animate-spin" /> loading…
                  </span>
                )}
                {generatedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearGenerated}
                    className="min-h-[44px] inline-flex items-center gap-1 px-3 rounded-xl text-[11px] font-semibold border border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:text-white cursor-pointer"
                    title="Clear generated batches"
                  >
                    <Trash2 size={13} />
                    <span className="hidden sm:inline">Clear ({generatedCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  disabled={generating}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-xl text-xs font-bold bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white transition-all shadow-lg shadow-indigo-950/40 cursor-pointer disabled:opacity-50"
                >
                  {generating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  {generating ? 'Generating…' : `Generate ${variantCount}`}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-300">
              <ShieldAlert size={13} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </section>

        {/* Filters & Triage Toolbar */}
        <div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="text-sm font-bold text-zinc-100 mr-1">{brand}</h2>
            {(['all', 'draft', 'approved', 'revise', 'rejected', 'blocked'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`min-h-[34px] px-2.5 rounded-full text-[10px] font-semibold border transition-colors cursor-pointer capitalize ${
                  statusFilter === status
                    ? 'bg-indigo-500/20 text-indigo-200 border-indigo-500/50'
                    : 'bg-zinc-900/60 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                }`}
              >
                {status === 'all' ? `All (${allBrandVariants.length})` : status === 'approved' ? `Winners (${approvedVariants.length})` : status === 'blocked' ? `Blocked (${blockedVariants.length})` : status}
              </button>
            ))}
            {warningVariants.length > 0 && (
              <span className="text-[10px] text-amber-300 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5">
                {warningVariants.length} amber warnings
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Filter by template"
              value={templateFilter}
              onChange={(e) => setTemplateFilter(e.target.value)}
              className="min-h-[34px] rounded-lg border border-zinc-800 bg-zinc-900/70 px-2 text-[10px] text-zinc-300 outline-none"
            >
              <option value="all">All templates</option>
              {availableTemplates.map((id) => (
                <option key={id} value={id}>{id}</option>
              ))}
            </select>
            <select
              aria-label="Filter by angle"
              value={angleFilter}
              onChange={(e) => setAngleFilter(e.target.value)}
              className="min-h-[34px] rounded-lg border border-zinc-800 bg-zinc-900/70 px-2 text-[10px] text-zinc-300 outline-none"
            >
              <option value="all">All angles</option>
              {availableAngles.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
            {brand !== 'Safari' && (
              <select
                aria-label="Filter by funnel"
                value={priceFilter}
                onChange={(e) => setPriceFilter(e.target.value as 'all' | 'W25' | 'W68')}
                className="min-h-[34px] rounded-lg border border-zinc-800 bg-zinc-900/70 px-2 text-[10px] text-zinc-300 outline-none"
              >
                <option value="all">All funnels</option>
                <option value="W25">W25 · 50.000F</option>
                <option value="W68">W68 · 10.000F</option>
              </select>
            )}
            <button
              type="button"
              onClick={() => setFeedPreviewMode((prev) => !prev)}
              className={`min-h-[34px] inline-flex items-center gap-1 px-2.5 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                feedPreviewMode
                  ? 'border-indigo-500/50 bg-indigo-500/20 text-indigo-200'
                  : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-zinc-200'
              }`}
              title="Toggle 3-line mobile Facebook feed preview"
            >
              <Smartphone size={12} />
              FB Feed
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              className="min-h-[34px] inline-flex items-center gap-1 px-2.5 rounded-lg border border-zinc-800 bg-zinc-900/70 text-[10px] font-semibold text-zinc-300 hover:text-white disabled:opacity-35 cursor-pointer"
              title="Undo last triage decision"
            >
              <Undo2 size={12} />
              Undo
            </button>
          </div>
        </div>

        {visibleVariants.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 bg-[#100d1b] py-20 px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center mx-auto mb-4 text-indigo-300">
              <Sparkles size={20} />
            </div>
            <p className="text-sm font-semibold text-zinc-200">
              {brand === 'Safari' ? 'Safari workspace is isolated' : 'No variants match current filters'}
            </p>
            <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
              {brand === 'Safari'
                ? 'Sandha plates and AZADI copy never cross into Safari. Write a Safari concept or attach Safari assets, then generate variants.'
                : 'Adjust filters above or generate a new diverse batch across all 12 templates.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-5">
            {visibleVariants.map((variant, idx) => {
              const isBlocked = variant.status === 'Blocked' || Boolean(variant.compliance?.blocked);
              const warnings = variant.compliance?.warnings || [];
              const hasWarnings = !isBlocked && warnings.length > 0;
              const revStatus = getReviewStatus(variant);
              const isWinner = revStatus === 'approved' || variant.status === 'Winner';
              const isRevise = revStatus === 'revise';
              const isRejected = revStatus === 'rejected';
              const isFocused = idx === focusedIndex;
              const isRevisingThis = reviseTargetId === variant.id;
              const funnelLabel =
                variant.funnelConfig?.workflow === 'SAFARI'
                  ? 'Safari · Voir offre'
                  : variant.funnelConfig?.workflow === 'W68'
                    ? 'W68 · 10.000F'
                    : 'W25 · 50.000F';

              return (
                <article
                  key={variant.id}
                  data-variant-id={variant.id}
                  onClick={() => setFocusedIndex(idx)}
                  className={`rounded-2xl border bg-[#12101d] overflow-hidden flex flex-col transition-all ${
                    isBlocked
                      ? 'border-red-500/45'
                      : isWinner
                        ? 'border-emerald-500/65 shadow-xl shadow-emerald-950/25'
                        : isRevise
                          ? 'border-amber-500/50'
                          : isRejected
                            ? 'border-zinc-700/60 opacity-65'
                            : isFocused
                              ? 'border-indigo-500/70'
                              : 'border-zinc-800 hover:border-indigo-500/40'
                  }`}
                >
                  <div className="relative" data-testid="variant-preview">
                    <VariantPreview
                      templateId={variant.templateId}
                      variables={variant.variables}
                      thumbUrl={variant.thumbUrl}
                    />
                  </div>

                  <div className="p-3 flex flex-col gap-2 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100 truncate" title={variant.name}>
                          {variant.name}
                        </p>
                        <p className="text-[10px] text-zinc-500 truncate">
                          {variant.angle}
                          {variant.scene && variant.scene !== 'preset' ? ` · ${variant.scene}` : ''}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wide border shrink-0 ${
                          isBlocked
                            ? 'bg-red-600/20 text-red-300 border-red-500/40'
                            : isWinner
                              ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                              : isRevise
                                ? 'bg-amber-600/20 text-amber-200 border-amber-500/40'
                                : isRejected
                                  ? 'bg-zinc-700/40 text-zinc-400 border-zinc-600/40'
                                  : 'bg-black/40 text-zinc-400 border-white/10'
                        }`}
                      >
                        {isBlocked ? 'Blocked' : isWinner ? 'Winner' : isRevise ? 'Revise' : isRejected ? 'Rejected' : 'Draft'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      {!isBlocked ? (
                        <span
                          data-testid="diversity-tag"
                          className="px-2 py-0.5 rounded-full text-[9px] font-semibold bg-zinc-900 text-zinc-300 border border-white/10 truncate"
                        >
                          {variant.diversityTag}
                        </span>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-1 shrink-0">
                        <span
                          className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-200 border border-indigo-500/25"
                          title="Hidden funnel routing metadata (never placed inside ad copy)"
                        >
                          {funnelLabel}
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                          {variant.templateId}
                        </span>
                      </div>
                    </div>

                    {feedPreviewMode && (
                      <div className="rounded-lg border border-zinc-800 bg-black/40 px-2.5 py-2 text-[11px] text-zinc-300">
                        <p className="font-semibold text-white text-[10px] mb-0.5">{brand} · Sponsorisé</p>
                        <p className="line-clamp-3 leading-snug whitespace-pre-wrap">{safeFormatCopy(variant)}</p>
                      </div>
                    )}

                    {isBlocked && (
                      <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1.5 text-[10px] text-red-300 leading-snug">
                        {(variant.compliance?.reasons || ['Hard compliance block']).slice(0, 2).map((reason) => (
                          <p key={reason}>{reason}</p>
                        ))}
                      </div>
                    )}

                    {hasWarnings && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-[10px] text-amber-200 leading-snug">
                        {warnings.slice(0, 2).map((w) => (
                          <p key={`${w.code}-${w.match || w.message}`}>{w.message}</p>
                        ))}
                      </div>
                    )}

                    {reviews[variant.id]?.note && !isRevisingThis && (
                      <p className="text-[10px] text-amber-200/90 italic bg-amber-500/5 border border-amber-500/20 rounded-md px-2 py-1">
                        Note: {reviews[variant.id].note}
                      </p>
                    )}

                    {isRevisingThis && (
                      <div className="flex flex-col gap-1.5">
                        <input
                          type="text"
                          value={reviseNote}
                          onChange={(e) => setReviseNote(e.target.value)}
                          placeholder="Revision note..."
                          className="min-h-[38px] w-full rounded-lg border border-amber-500/40 bg-black/50 px-2.5 text-[11px] text-white outline-none"
                          onClick={(e) => e.stopPropagation()}
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSubmitRevise(variant);
                            }}
                            className="min-h-[36px] flex-1 rounded-lg bg-amber-500/25 border border-amber-500/40 text-[10px] font-bold text-amber-200 cursor-pointer"
                          >
                            Save Note
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReviseTargetId(null);
                            }}
                            className="min-h-[36px] px-2.5 rounded-lg bg-zinc-800 text-[10px] text-zinc-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="mt-auto grid grid-cols-4 gap-1 pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleKeep(variant);
                        }}
                        disabled={isBlocked}
                        className={`min-h-[42px] px-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                          isWinner
                            ? 'bg-emerald-600 text-white'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 hover:bg-emerald-500/25'
                        }`}
                        title={isBlocked ? 'Hard block: fix tracking code, Q49 leak, or flagged plate' : 'Keep as Winner (A)'}
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenRevise(variant);
                        }}
                        className="min-h-[42px] px-1.5 rounded-lg text-[10px] font-bold bg-amber-500/10 text-amber-200 border border-amber-500/25 hover:bg-amber-500/20 transition-all cursor-pointer inline-flex items-center justify-center gap-0.5"
                        title="Revise + Note (R)"
                      >
                        <MessageSquare size={11} />
                        Revise
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleReject(variant);
                        }}
                        className="min-h-[42px] px-1.5 rounded-lg text-[10px] font-bold bg-red-500/10 text-red-300 border border-red-500/20 hover:bg-red-500/20 transition-all cursor-pointer"
                        title="Reject (X)"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleEdit(variant);
                        }}
                        className="min-h-[42px] px-1.5 rounded-lg text-[10px] font-bold bg-indigo-500/15 text-indigo-200 border border-indigo-500/30 hover:bg-indigo-500/25 transition-all cursor-pointer"
                        title="Edit in OpenDesign Studio"
                      >
                        Edit
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleCopyVariant(variant);
                        }}
                        className="min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/60 text-[10px] font-medium text-zinc-300 hover:text-white cursor-pointer"
                      >
                        <Copy size={11} />
                        {copiedId === variant.id ? 'Copied' : 'Copy Text'}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDownloadPng(variant);
                        }}
                        disabled={downloadingId === variant.id}
                        className="min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/60 text-[10px] font-medium text-zinc-300 hover:text-white cursor-pointer disabled:opacity-40"
                      >
                        {downloadingId === variant.id ? <Loader2 size={11} className="animate-spin" /> : <Download size={11} />}
                        PNG
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <footer className="pt-8 pb-6">
          <button
            type="button"
            onClick={() => setDetailsOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
          >
            {detailsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            Details
          </button>
          {detailsOpen && (
            <div className="mt-2 rounded-xl border border-zinc-800 bg-[#100d1b] px-4 py-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-[11px] text-zinc-400">
              <div>
                <p className="font-semibold text-zinc-200 mb-1">System & Auth</p>
                <p>Workspace: <span className="text-zinc-100">{brand}</span></p>
                <p>Auth gate: <span className={health?.authConfigured ? 'text-emerald-300' : 'text-amber-300'}>{health?.authConfigured ? 'Configured (HTTP-only cookie)' : 'Unconfigured (set SUPERADS_PASSWORD)'}</span></p>
                <p>Hub mounted: <span className={health?.hubMounted ? 'text-emerald-300' : 'text-amber-300'}>{health?.hubMounted ? 'Synced' : 'Fallback mode'}</span></p>
                <p>Offline outbox: <span className="text-zinc-100">{pendingSyncCount} pending</span></p>
              </div>
              <div>
                <p className="font-semibold text-zinc-200 mb-1">Compliance Legend (L339-A3)</p>
                <p><span className="text-amber-300 font-semibold">Amber Warning:</span> Q39/Q48 claims, em-dash, unapproved price (founder can still Keep).</p>
                <p><span className="text-red-300 font-semibold">Hard Block:</span> Tracking codes (XC03T/XD45G/XCF34CV), Q49 cross-brand leak, flagged watermark/policy-risk plate.</p>
                <p className="mt-1 text-zinc-500">Keyboard: A=Keep · R=Revise · X=Reject · ←/→=Nav · C=Copy</p>
              </div>
              <div>
                <p className="font-semibold text-zinc-200 mb-1">Templates (12) & Taste Steering</p>
                <p>Groups: News (3) · Social (3) · Offer (2) · Direct (2) · Flyer/Custom (2)</p>
                <p>Kept angles: <span className="text-emerald-300">{tasteSummary?.topKeptAngles.join(', ') || 'none yet'}</span></p>
                <p>Killed angles: <span className="text-red-300">{tasteSummary?.topKilledAngles.join(', ') || 'none yet'}</span></p>
              </div>
            </div>
          )}
        </footer>
      </main>

      {/* Mobile Sticky Thumb Triage Bar */}
      {activeMobileVariant && (
        <div
          className="sm:hidden fixed bottom-0 inset-x-0 z-30 border-t border-zinc-800 bg-[#0d0b16]/95 backdrop-blur px-3 pt-2 flex items-center gap-1.5"
          style={{ paddingBottom: 'max(0.6rem, env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            onClick={() => setFocusedIndex((p) => Math.max(0, p - 1))}
            className="min-h-[46px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-200"
            aria-label="Previous card"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            disabled={activeMobileVariant.status === 'Blocked' || Boolean(activeMobileVariant.compliance?.blocked)}
            onClick={() => handleKeep(activeMobileVariant)}
            className="min-h-[46px] flex-1 rounded-xl bg-emerald-600 text-xs font-bold text-white disabled:opacity-35"
          >
            Keep
          </button>
          <button
            type="button"
            onClick={() => handleOpenRevise(activeMobileVariant)}
            className="min-h-[46px] flex-1 rounded-xl bg-amber-500/20 border border-amber-500/40 text-xs font-bold text-amber-200"
          >
            Revise
          </button>
          <button
            type="button"
            onClick={() => handleReject(activeMobileVariant)}
            className="min-h-[46px] flex-1 rounded-xl bg-red-500/20 border border-red-500/40 text-xs font-bold text-red-200"
          >
            Reject
          </button>
          <button
            type="button"
            onClick={() => setFocusedIndex((p) => Math.min(visibleVariants.length - 1, p + 1))}
            className="min-h-[46px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-200"
            aria-label="Next card"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      )}

      <LaunchedAdsDrawer
        open={launchedOpen}
        brand={brand}
        onClose={() => setLaunchedOpen(false)}
        onIterate={handleIterateLaunchedAd}
      />

      <AssetDrawer
        open={assetsOpen}
        brand={brand}
        onClose={() => setAssetsOpen(false)}
        onAttach={attachAsset}
      />

      {promptsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl border border-zinc-800 bg-[#120f1f] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">Bulk Image Prompts</h2>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  {visiblePrompts.length} copy-ready prompts · textless 4:5 Cameroonian raw plates
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyAllPrompts()}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 rounded-lg text-[11px] font-semibold border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white cursor-pointer"
                >
                  <Copy size={12} />
                  {copiedId === 'all' ? 'Copied' : 'Copy all'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                >
                  <Download size={12} />
                  prompts.csv
                </button>
                <button
                  type="button"
                  onClick={() => setPromptsOpen(false)}
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
                  title="Close"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-3">
              {visiblePrompts.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-10">
                  Generate a concept batch first, or keep preset variants to derive prompts.
                </p>
              ) : (
                visiblePrompts.map((item, index) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-semibold">
                          #{index + 1}
                        </span>
                        <span className="font-semibold text-zinc-300">{item.angle}</span>
                        <span>·</span>
                        <span>{item.scene}</span>
                        <span>·</span>
                        <span>{item.format}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyPrompt(item)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold border border-zinc-700 bg-zinc-950/60 text-zinc-300 hover:text-white cursor-pointer"
                      >
                        <Copy size={11} />
                        {copiedId === item.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-[11px] leading-relaxed text-zinc-300 whitespace-pre-wrap select-text">
                      {item.prompt}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-16 sm:bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-full border border-indigo-500/40 bg-[#151128] px-4 py-2 text-xs font-semibold text-indigo-100 shadow-2xl">
          {toast}
        </div>
      )}

      {openingStudio && (
        <div className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-[#151128] px-4 py-2.5 text-xs font-semibold text-indigo-200 shadow-2xl">
          <Loader2 size={14} className="animate-spin" />
          Opening Studio…
        </div>
      )}
    </div>
  );
}
