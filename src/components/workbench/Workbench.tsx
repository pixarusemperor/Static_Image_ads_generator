'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  FolderOpen,
  ImagePlus,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { OpenDesignStudio } from '@/components/studio/OpenDesignStudio';
import { TEMPLATES_REGISTRY } from '@/components/templates/template-registry';
import { toFabricCanvasJson, toStudioDesign } from '@/core/layers/to-studio-design';
import { VariantPreview } from './VariantPreview';
import { AssetDrawer, WorkbenchAsset } from './AssetDrawer';
import type { BulkPrompt } from '@/core/workbench/diversity';

const BRANDS = ['AZADI · Sandha Oil', 'Safari'] as const;
type BrandName = (typeof BRANDS)[number];
const DEFAULT_BRAND: BrandName = BRANDS[0];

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
  diversityTag: string;
  plateId?: string;
  plateFilename?: string;
  plateUrl?: string;
  fadeBaked?: boolean;
  variables: Record<string, unknown>;
  copy: {
    headline: string;
    footerTag: string;
    primaryText: string;
    cta?: string;
    badgeText?: string;
  };
  compliance: {
    ok: boolean;
    blocked: boolean;
    issues?: unknown[];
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
  const plateId = rawBg.split('/').pop() || preset.id;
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
    diversityTag: `news · ${shortAngle(preset.angle || '')}`,
    plateId,
    plateFilename: plateId,
    plateUrl: rawBg,
    fadeBaked: true,
    variables: vars,
    copy: {
      headline: String(vars.headline || ''),
      footerTag: String(vars.footerTag || ''),
      primaryText: String(preset.copy?.primaryText || ''),
      cta: preset.copy?.cta || 'Envoyer un message',
    },
    compliance: { ok: true, blocked: false, issues: [], reasons: [] },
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

function copyText(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => undefined);
  }
  return Promise.resolve();
}

export function Workbench() {
  const [brand, setBrand] = useState<BrandName>(DEFAULT_BRAND);
  const [variantsByBrand, setVariantsByBrand] = useState<Record<BrandName, GalleryVariant[]>>({
    [BRANDS[0]]: [],
    [BRANDS[1]]: [],
  });
  const [presets, setPresets] = useState<PresetSummary[]>([]);
  const [presetsLoading, setPresetsLoading] = useState(true);
  const [conceptText, setConceptText] = useState('');
  const [conceptImages, setConceptImages] = useState<WorkbenchAsset[]>([]);
  const [uploadingConcept, setUploadingConcept] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [promptsOpen, setPromptsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [prompts, setPrompts] = useState<BulkPrompt[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openingStudio, setOpeningStudio] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioDesignId, setStudioDesignId] = useState<string | null>(null);
  const conceptFileRef = useRef<HTMLInputElement>(null);

  const variants = variantsByBrand[brand];
  const winners = variants.filter((variant) => variant.status === 'Winner');
  const blocked = variants.filter(
    (variant) => variant.status === 'Blocked' || variant.compliance?.blocked
  );

  useEffect(() => {
    let cancelled = false;
    fetch('/api/presets')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`Presets API ${res.status}`))))
      .then((data) => {
        if (cancelled) return;
        const ads: PresetSummary[] = Array.isArray(data.ads) ? data.ads : [];
        setPresets(
          ads.map((ad) => ({
            id: ad.id,
            label: ad.label,
            templateId: ad.templateId || 'ladbible-237',
            angle: ad.angle,
            variables: ad.variables || {},
            copy: ad.copy,
          }))
        );
        setVariantsByBrand((prev) => {
          if (prev[DEFAULT_BRAND].length > 0) return prev;
          return { ...prev, [DEFAULT_BRAND]: diversifyVariants(ads.map(presetToVariant)) };
        });
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load presets');
      })
      .finally(() => {
        if (!cancelled) setPresetsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setBrandVariants = (
    updater: (current: GalleryVariant[]) => GalleryVariant[],
    targetBrand: BrandName = brand
  ) => {
    setVariantsByBrand((prev) => ({ ...prev, [targetBrand]: updater(prev[targetBrand]) }));
  };

  const postTaste = (payload: Record<string, unknown>) => {
    void fetch('/api/workbench/taste', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand, ...payload }),
    }).catch(() => undefined);
  };

  const handleConceptUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingConcept(true);
    setError(null);
    try {
      const formData = new FormData();
      for (const file of Array.from(files)) {
        formData.append('file', file);
      }
      formData.append('brand', brand);
      const res = await fetch(`/api/assets?brand=${encodeURIComponent(brand)}`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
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
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingConcept(false);
      if (conceptFileRef.current) conceptFileRef.current.value = '';
    }
  };

  const attachAsset = (asset: WorkbenchAsset) => {
    setConceptImages((prev) => (prev.some((item) => item.id === asset.id) ? prev : [...prev, asset]));
  };

  const handleGenerate = async () => {
    if (!conceptText.trim() && conceptImages.length === 0) {
      setError('Add a concept idea or attach at least one image before generating.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch('/api/workbench/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand,
          conceptText: conceptText.trim(),
          imageIds: conceptImages.map((asset) => asset.id),
          count: 6,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Generation failed');
      const generated: GalleryVariant[] = (Array.isArray(data.variants) ? data.variants : []).map(
        (variant: GalleryVariant) => ({
          ...variant,
          brand,
          status: variant.status === 'Blocked' || variant.compliance?.blocked ? 'Blocked' : 'Draft',
        })
      );
      setBrandVariants(() => generated);
      setPrompts(Array.isArray(data.prompts) ? data.prompts : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const handleKeep = (variant: GalleryVariant) => {
    if (variant.status === 'Blocked' || variant.compliance?.blocked) return;
    setBrandVariants((current) =>
      current.map((item) =>
        item.id === variant.id ? { ...item, status: 'Winner' as const } : item
      )
    );
    postTaste({
      action: 'keep',
      variantId: variant.id,
      angle: variant.angle,
      template: variant.templateId,
      chips: [variant.diversityTag],
      note: variant.name,
    });
  };

  const handleKill = (variant: GalleryVariant) => {
    setBrandVariants((current) => current.filter((item) => item.id !== variant.id));
    postTaste({
      action: 'kill',
      variantId: variant.id,
      angle: variant.angle,
      template: variant.templateId,
      chips: [variant.diversityTag],
      note: variant.name,
    });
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
      fadeBaked: variant.fadeBaked ?? true,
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
    variants.forEach((variant) => {
      const key = `${variant.angle}|${variant.scene}`;
      if (seen.has(key)) return;
      seen.add(key);
      derived.push({
        id: `prompt-${derived.length + 1}`,
        angle: variant.angle,
        scene: variant.scene,
        format: variant.format,
        prompt:
          `Photographie publicitaire 4:5 ultra realiste pour ${brand}, ${variant.name}, ` +
          `angle ${variant.angle}, scene ${variant.scene}. ` +
          `Texte de reference: ${(variant.copy?.headline || '').replace(/\[|\]/g, '')}. ` +
          `Lumiere naturelle, ambiance Cameroun authentique, sans texte incruste, sans logo, sans filigrane, ` +
          `zone basse sombre pour titre ulterieur.`,
      });
    });
    return derived;
  }, [brand, prompts, variants]);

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
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'prompts.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  if (studioOpen && studioDesignId) {
    return (
      <div className="h-screen w-full overflow-hidden bg-[#F3F4F7]">
        <OpenDesignStudio
          key={studioDesignId}
          initialDesignId={studioDesignId}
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
    <div className="min-h-screen bg-[#0b0912] text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-indigo-500/15 bg-[#0d0b16]/95 backdrop-blur">
        <div className="mx-auto max-w-[1500px] px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-xs font-black text-white shadow-lg shadow-indigo-900/40 shrink-0">
              S
            </div>
            <div className="hidden sm:block">
              <h1 className="text-sm font-bold tracking-wide text-white leading-none">SUPERADS</h1>
              <p className="text-[10px] text-zinc-500 mt-0.5">Creative Workbench</p>
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-[#0b0914] p-1 ml-1">
              {BRANDS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setBrand(item);
                    setPrompts([]);
                    setError(null);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    brand === item
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAssetsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-semibold border border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-indigo-500/50 hover:text-white transition-all cursor-pointer"
            >
              <FolderOpen size={14} />
              <span className="hidden sm:inline">Assets</span>
            </button>
            <button
              type="button"
              onClick={() => setPromptsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-semibold border border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-indigo-500/50 hover:text-white transition-all cursor-pointer"
            >
              <FileText size={14} />
              <span className="hidden sm:inline">Bulk Prompts</span>
              <span className="text-[9px] text-zinc-500">{visiblePrompts.length}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleOpenStudio()}
              disabled={openingStudio}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-all shadow-lg shadow-indigo-950/40 cursor-pointer disabled:opacity-50"
            >
              {openingStudio ? <Loader2 size={14} className="animate-spin" /> : <Layers size={14} />}
              Open Studio
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] px-5 sm:px-8 pt-6 pb-4">
        <section className="rounded-2xl border border-indigo-500/20 bg-gradient-to-br from-[#151128] to-[#0f0c1b] p-4 shadow-xl shadow-black/20">
          <div className="flex flex-col gap-3">
            <textarea
              value={conceptText}
              onChange={(e) => setConceptText(e.target.value)}
              rows={2}
              placeholder="Describe a concept, pain point, customer story or paste long copy..."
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
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-semibold border border-zinc-700 bg-zinc-900/70 text-zinc-300 hover:border-indigo-500/60 hover:text-white transition-all cursor-pointer disabled:opacity-50"
              >
                {uploadingConcept ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <ImagePlus size={14} />
                )}
                {uploadingConcept ? 'Uploading…' : 'Attach images'}
              </button>

              {conceptImages.map((image) => (
                <span
                  key={image.id}
                  className="inline-flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-lg border border-indigo-500/30 bg-indigo-500/10 text-[10px] text-indigo-200"
                >
                  {image.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={image.url}
                      alt={image.filename}
                      className="w-6 h-6 rounded object-cover"
                    />
                  ) : null}
                  <span className="max-w-[110px] truncate">{image.label || image.filename}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setConceptImages((prev) => prev.filter((item) => item.id !== image.id))
                    }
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
                    <RefreshCw size={11} className="animate-spin" /> loading presets…
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  disabled={generating}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white transition-all shadow-lg shadow-indigo-950/40 cursor-pointer disabled:opacity-50"
                >
                  {generating ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Sparkles size={14} />
                  )}
                  {generating ? 'Generating…' : 'Generate 6 Variants'}
                </button>
              </div>
            </div>
          </div>
          {error && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-300">
              <ShieldAlert size={13} />
              <span>{error}</span>
            </div>
          )}
        </section>

        <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-zinc-100">{brand}</h2>
            <span className="text-[10px] text-zinc-500 rounded-full border border-zinc-800 bg-zinc-900/50 px-2 py-0.5">
              {variants.length} variants
            </span>
            {winners.length > 0 && (
              <span className="text-[10px] text-indigo-300 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5">
                {winners.length} winners
              </span>
            )}
            {blocked.length > 0 && (
              <span className="text-[10px] text-red-300 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5">
                {blocked.length} blocked
              </span>
            )}
          </div>
          <span className="text-[10px] text-zinc-600">
            Keep / Kill / Edit cards · 4x4 diversity matrix · deterministic compliance gate
          </span>
        </div>

        {variants.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 bg-[#100d1b] py-20 px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center mx-auto mb-4 text-indigo-300">
              <Sparkles size={20} />
            </div>
            <p className="text-sm font-semibold text-zinc-200">
              {brand === 'Safari'
                ? 'Safari workspace is isolated'
                : 'Start with a concept'}
            </p>
            <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto">
              {brand === 'Safari'
                ? 'Sandha plates and AZADI copy never cross into Safari. Write a Safari concept or attach Safari assets, then generate 6 variants.'
                : 'Describe an ad idea above or attach images, then generate six diverse variants across the 4x4 creative matrix.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-5">
            {variants.map((variant) => {
              const isBlocked = variant.status === 'Blocked' || variant.compliance?.blocked;
              const isWinner = variant.status === 'Winner';
              return (
                <article
                  key={variant.id}
                  data-variant-id={variant.id}
                  className={`rounded-2xl border bg-[#12101d] overflow-hidden flex flex-col transition-all ${
                    isBlocked
                      ? 'border-red-500/40'
                      : isWinner
                        ? 'border-indigo-500/70 shadow-xl shadow-indigo-950/30'
                        : 'border-zinc-800 hover:border-indigo-500/40'
                  }`}
                >
                  <div className="relative" data-testid="variant-preview">
                    <VariantPreview templateId={variant.templateId} variables={variant.variables} />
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
                              ? 'bg-indigo-600/25 text-indigo-200 border-indigo-400/40'
                              : 'bg-black/40 text-zinc-400 border-white/10'
                        }`}
                      >
                        {isBlocked ? 'Blocked' : isWinner ? 'Winner' : 'Draft'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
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
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 shrink-0">
                        {variant.templateId}
                      </span>
                    </div>

                    {isBlocked && (
                      <div className="rounded-lg border border-red-500/25 bg-red-500/10 px-2 py-1.5 text-[10px] text-red-300 leading-snug">
                        {(variant.compliance?.reasons || ['Compliance gate blocked this variant']).slice(0, 2).map((reason) => (
                          <p key={reason}>{reason}</p>
                        ))}
                      </div>
                    )}

                    {isWinner && (
                      <div className="rounded-lg border border-indigo-500/25 bg-indigo-500/10 px-2 py-1 text-[10px] text-indigo-200">
                        Winner · ready for export handoff
                      </div>
                    )}

                    <div className="mt-auto grid grid-cols-3 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleKeep(variant)}
                        disabled={isBlocked}
                        className={`px-2 py-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                          isWinner
                            ? 'bg-indigo-600 text-white'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 hover:bg-emerald-500/25'
                        }`}
                        title={isBlocked ? 'Fix blocked copy before keeping' : 'Keep as Winner'}
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        onClick={() => handleKill(variant)}
                        className="px-2 py-1.5 rounded-lg text-[10px] font-bold bg-red-500/10 text-red-300 border border-red-500/20 hover:bg-red-500/20 transition-all cursor-pointer"
                        title="Kill variant"
                      >
                        Kill
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleEdit(variant)}
                        className="px-2 py-1.5 rounded-lg text-[10px] font-bold bg-indigo-500/15 text-indigo-200 border border-indigo-500/30 hover:bg-indigo-500/25 transition-all cursor-pointer"
                        title="Edit in OpenDesign Studio"
                      >
                        Edit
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
            <div className="mt-2 rounded-xl border border-zinc-800 bg-[#100d1b] px-4 py-3 flex flex-wrap gap-x-6 gap-y-1.5 text-[11px] text-zinc-500">
              <span>
                Workspace: <span className="text-zinc-200 font-medium">{brand}</span>
              </span>
              <span>
                Variants: <span className="text-zinc-200 font-medium">{variants.length}</span>
              </span>
              <span>
                Winners: <span className="text-indigo-300 font-medium">{winners.length}</span>
              </span>
              <span>
                Blocked: <span className="text-red-300 font-medium">{blocked.length}</span>
              </span>
              <span>
                Theme: <span className="text-zinc-200 font-medium">dark indigo (Slice 1)</span>
              </span>
              <span>
                Bulk prompts: <span className="text-zinc-200 font-medium">{visiblePrompts.length}</span>
              </span>
            </div>
          )}
        </footer>
      </main>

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
                  {visiblePrompts.length} copy-ready prompts · Gemini Spark / external free generation
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyAllPrompts()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                >
                  <Copy size={12} />
                  {copiedId === 'all' ? 'Copied' : 'Copy all'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer"
                >
                  <Download size={12} />
                  prompts.csv
                </button>
                <button
                  type="button"
                  onClick={() => setPromptsOpen(false)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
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
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold border border-zinc-700 bg-zinc-950/60 text-zinc-300 hover:text-white transition-colors cursor-pointer"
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

      {openingStudio && (
        <div className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-[#151128] px-4 py-2.5 text-xs font-semibold text-indigo-200 shadow-2xl">
          <Loader2 size={14} className="animate-spin" />
          Opening Studio…
        </div>
      )}
    </div>
  );
}
