'use client';

import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  Type,
  Square,
  Circle,
  Triangle,
  Minus,
  Upload,
  Palette,
  LayoutGrid,
  Sparkles,
  Layers,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  ChevronUp,
  ChevronDown,
  FolderOpen,
  Pencil,
  Copy,
  Trash2,
  X,
} from 'lucide-react';
import { useEditor, type AdElementKind } from '../context';
import { TemplateCard } from './template-card';
import { DesignList } from './design-list';
import { compressImageForNetwork, isRetryableStatus } from '../lib/offline-store';
import { toStudioDesignWithCanvas } from '@/core/layers/to-studio-design';

type Section = 'templates' | 'layers' | 'assets' | 'shapes' | 'text' | 'images' | 'background' | 'designs';

const SECTIONS: { key: Section; icon: any; label: string }[] = [
  { key: 'templates', icon: Sparkles, label: 'Templates' },
  { key: 'layers', icon: Layers, label: 'Layers' },
  { key: 'assets', icon: FolderOpen, label: 'Assets' },
  { key: 'shapes', icon: Square, label: 'Elements' },
  { key: 'text', icon: Type, label: 'Text' },
  { key: 'images', icon: Upload, label: 'Uploads' },
  { key: 'background', icon: Palette, label: 'Bg' },
  { key: 'designs', icon: LayoutGrid, label: 'Designs' },
];

const SECTION_TITLES: Record<Section, string> = {
  templates: 'Templates & Presets',
  layers: 'Layers',
  assets: 'Assets & Plates',
  shapes: 'Elements & Markup',
  text: 'Text',
  images: 'Uploads',
  background: 'Background',
  designs: 'Designs',
};

interface StudioAssetItem {
  id: string;
  filename: string;
  url: string;
  thumbUrl?: string;
  label?: string;
  classification?: string;
  status?: string;
  flagged?: boolean;
  available?: boolean;
}

const ASSET_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'clean-plate', label: 'Clean' },
  { id: 'fresh-agy', label: 'Fresh' },
  { id: 'baked-render', label: 'Baked' },
  { id: 'launched-ad', label: 'Winners' },
  { id: 'all', label: 'All' },
];

const AD_MARKUP_ITEMS: Array<{ kind: AdElementKind; label: string; badge: string; tone: string }> = [
  { kind: 'red-circle', label: 'Red Circle', badge: '○', tone: 'text-red-600' },
  { kind: 'red-arrow', label: 'Red Arrow', badge: '↘', tone: 'text-red-600' },
  { kind: 'badge-actu', label: 'ACTU 237', badge: 'ACTU', tone: 'text-zinc-900 bg-zinc-100 px-1.5 rounded' },
  { kind: 'badge-info', label: 'INFO 237', badge: 'INFO', tone: 'text-white bg-red-600 px-1.5 rounded' },
  { kind: 'badge-alerte', label: 'ALERTE', badge: '!', tone: 'text-white bg-red-600 px-1.5 rounded' },
  { kind: 'badge-nouveau', label: 'NOUVEAU', badge: 'NEW', tone: 'text-black bg-yellow-300 px-1.5 rounded' },
  { kind: 'underline-bar', label: 'Red Bar', badge: '━', tone: 'text-red-600' },
  { kind: 'whatsapp-bubble', label: 'WA Bubble', badge: 'WA', tone: 'text-emerald-700 bg-emerald-100 px-1.5 rounded' },
  { kind: 'dark-scrim', label: 'Dark Scrim', badge: '▓', tone: 'text-zinc-800' },
];

const GRADIENT_PRESETS = [
  'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
  'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
  'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
  'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
  'linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)',
];

const BG_COLORS = [
  '#1a1a2e', '#0f172a', '#18181b', '#1e1b4b',
  '#ffffff', '#f8fafc', '#fafaf9', '#fef3c7',
  '#2563eb', '#7c3aed', '#dc2626', '#059669',
  '#0891b2', '#d97706', '#e11d48', '#4f46e5',
];

async function uploadWithOfflineFallback(
  file: File,
  brand: string
): Promise<{ url?: string; error?: string }> {
  let payloadBlob: Blob = file;
  let payloadName = file.name;
  let fallbackDataUrl: string | null = null;
  try {
    const compressed = await compressImageForNetwork(file);
    payloadBlob = compressed.blob;
    payloadName = compressed.filename;
    fallbackDataUrl = compressed.dataUrl;
  } catch {
    // Fall back to raw file
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine && fallbackDataUrl) {
    return { url: fallbackDataUrl };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const form = new FormData();
    form.append('file', payloadBlob, payloadName);
    form.append('brand', brand);
    const resp = await fetch(`/api/studio/uploads?brand=${encodeURIComponent(brand)}`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data?.url) {
      return { url: data.url };
    }
    if (!resp.ok && !isRetryableStatus(resp.status)) {
      return { error: data?.error || `Failed to upload ${file.name}` };
    }
    if (fallbackDataUrl) {
      return { url: fallbackDataUrl };
    }
    return { error: data?.error || `Failed to upload ${file.name}` };
  } catch (e) {
    if (fallbackDataUrl) {
      return { url: fallbackDataUrl };
    }
    return { error: e instanceof Error ? e.message : `Failed to upload ${file.name}` };
  } finally {
    clearTimeout(timer);
  }
}

export function LeftSidebar() {
  const {
    addText,
    addShape,
    addAdElement,
    addImage,
    setBackground,
    templates,
    loadTemplate,
    layers,
    selectLayer,
    toggleLayerVisibility,
    toggleLayerLock,
    moveLayer,
    renameLayer,
    duplicateLayer,
    deleteLayer,
    setFadeBakedRaw,
    mobileLeftOpen,
    setMobileLeftOpen,
    workbench,
  } = useEditor();
  const activeBrand = (workbench?.brand || 'AZADI').trim() || 'AZADI';
  const isSafariBrand = activeBrand.toLowerCase().includes('safari');
  const [activeSection, setActiveSection] = useState<Section | null>('templates');
  const [templateTab, setTemplateTab] = useState<'superads' | 'presets' | 'studio'>(
    workbench ? 'superads' : 'studio'
  );
  const [renamingLayerIdx, setRenamingLayerIdx] = useState<number | null>(null);
  const [renameLayerValue, setRenameLayerValue] = useState('');
  const renameSettledRef = useRef(false);
  const [studioAssets, setStudioAssets] = useState<StudioAssetItem[]>([]);
  const [studioAssetsLoading, setStudioAssetsLoading] = useState(false);
  const [launchedPresets, setLaunchedPresets] = useState<
    Array<{ id: string; label: string; templateId?: string; winner?: boolean; variables?: Record<string, unknown> }>
  >([]);
  const [assetFilter, setAssetFilter] = useState('clean-plate');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [bgUploadError, setBgUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bgFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isSafariBrand || activeSection !== 'templates') {
      if (isSafariBrand) setLaunchedPresets([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/presets?brand=${encodeURIComponent(activeBrand)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.launchedPresets)) {
          setLaunchedPresets(data.launchedPresets);
        }
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, [activeSection, activeBrand, isSafariBrand]);

  useEffect(() => {
    if (activeSection !== 'assets') return;
    let cancelled = false;
    setStudioAssetsLoading(true);
    fetch(`/api/assets?brand=${encodeURIComponent(activeBrand)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed to load assets'))))
      .then((data) => {
        if (!cancelled) {
          setStudioAssets(
            (Array.isArray(data.assets) ? data.assets : []).filter(
              (a: StudioAssetItem) => a.status !== 'blocked' && !a.flagged && a.available !== false
            )
          );
        }
      })
      .catch(() => {
        if (!cancelled) setStudioAssets([]);
      })
      .finally(() => {
        if (!cancelled) setStudioAssetsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSection, activeBrand]);

  const handleLoadWorkbenchTemplate = (templateId: string, name: string) => {
    const doc = toStudioDesignWithCanvas(templateId, {}, { name });
    loadTemplate({
      id: templateId,
      name,
      category: 'superads',
      canvas_json: doc.canvas_json,
      width: doc.width,
      height: doc.height,
      thumbnail_url: null,
      sort_order: 0,
    });
    setFadeBakedRaw(doc.fadeBaked);
    setMobileLeftOpen(false);
  };

  const handleLoadWorkbenchPreset = (preset: {
    id: string;
    label: string;
    templateId?: string;
    variables?: Record<string, unknown>;
  }) => {
    const vars = (preset.variables || {}) as Record<string, unknown>;
    const doc = toStudioDesignWithCanvas(preset.templateId || 'ladbible-237', vars, {
      name: preset.label,
      presetId: preset.id,
      fadeBaked: typeof vars.fadeBaked === 'boolean' ? vars.fadeBaked : undefined,
    });
    loadTemplate({
      id: preset.id,
      name: preset.label,
      category: 'preset',
      canvas_json: doc.canvas_json,
      width: doc.width,
      height: doc.height,
      thumbnail_url: null,
      sort_order: 0,
    });
    setFadeBakedRaw(doc.fadeBaked);
    setMobileLeftOpen(false);
  };

  const handleSectionClick = (key: Section) => {
    setActiveSection((prev) => (prev === key ? null : key));
  };

  const handleImageUpload = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setUploading(true);
      setUploadError(null);
      try {
        const failures: string[] = [];
        for (const file of Array.from(files)) {
          const result = await uploadWithOfflineFallback(file, activeBrand);
          if (result.url) addImage(result.url);
          else if (result.error) failures.push(result.error);
        }
        if (failures.length > 0) setUploadError(failures[0]);
      } catch (e) {
        setUploadError(e instanceof Error ? e.message : 'Upload failed');
      } finally {
        setUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [addImage, activeBrand]
  );

  const handleBgUpload = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setBgUploadError(null);
      try {
        const result = await uploadWithOfflineFallback(files[0], activeBrand);
        if (result.url) setBackground('image', result.url);
        else if (result.error) setBgUploadError(result.error);
      } finally {
        if (bgFileRef.current) bgFileRef.current.value = '';
      }
    },
    [setBackground, activeBrand]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      handleImageUpload(e.dataTransfer?.files ?? null);
    },
    [handleImageUpload]
  );

  const isOpen = activeSection !== null;

  const filteredAssets = studioAssets.filter((asset) => {
    if (assetFilter === 'all') return true;
    const cls = asset.classification || '';
    if (assetFilter === 'clean-plate') return cls === 'clean-plate' || cls === 'fresh-agy';
    return cls === assetFilter;
  });

  return (
    <aside
      className={`${
        mobileLeftOpen ? 'flex fixed inset-y-0 left-0 z-40 shadow-2xl' : 'hidden'
      } lg:flex lg:static lg:shadow-none flex-row shrink-0 select-none`}
    >
      {/* Icon Rail */}
      <div className="w-[64px] sm:w-[70px] bg-white border-r border-zinc-200 flex flex-col items-center pt-2 gap-1 shrink-0 z-10 overflow-y-auto">
        {SECTIONS.map((s) => {
          const Icon = s.icon;
          const isActive = activeSection === s.key;
          return (
            <button
              key={s.key}
              type="button"
              className={`flex flex-col items-center justify-center gap-1 w-[56px] h-[56px] rounded-lg bg-transparent border-none cursor-pointer transition-all ${
                isActive
                  ? 'text-indigo-600 bg-indigo-50 font-semibold'
                  : 'text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100'
              }`}
              onClick={() => handleSectionClick(s.key)}
              title={s.label}
            >
              <Icon size={20} />
              <span className="text-[10px] leading-tight">{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* Expandable Content Panel */}
      <div
        className="bg-white border-r border-zinc-200 overflow-hidden transition-all duration-200 ease-in-out"
        style={{ width: isOpen ? '240px' : '0px' }}
      >
        <div className="w-[240px] h-full flex flex-col">
          {activeSection && (
            <>
              <div className="px-4 pt-3 pb-2 shrink-0 border-b border-zinc-100 flex items-center justify-between">
                <h2 className="text-xs font-bold text-zinc-700 uppercase tracking-wider m-0">
                  {SECTION_TITLES[activeSection]}
                </h2>
                <button
                  type="button"
                  aria-label="Close tools drawer"
                  className="lg:hidden p-1 rounded text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100 bg-transparent border-none cursor-pointer"
                  onClick={() => setMobileLeftOpen(false)}
                >
                  <X size={14} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-3.5 py-3">
                {activeSection === 'templates' && (
                  <div>
                    {workbench && (
                      <div className="flex gap-1 mb-3">
                        {[
                          { id: 'superads' as const, label: `Ads (${workbench.templates.length})` },
                          ...(!isSafariBrand && workbench.presets.length > 0
                            ? [{ id: 'presets' as const, label: `Presets (${workbench.presets.length})` }]
                            : []),
                          { id: 'studio' as const, label: 'Starter' },
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setTemplateTab(tab.id)}
                            className={`flex-1 px-1.5 py-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors ${
                              templateTab === tab.id
                                ? 'bg-indigo-50 border-indigo-400 text-indigo-700'
                                : 'bg-white border-zinc-200 text-zinc-500 hover:text-zinc-800'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    )}
                    {templateTab === 'superads' && workbench ? (
                      <div className="flex flex-col gap-1.5">
                        {workbench.templates.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => handleLoadWorkbenchTemplate(t.id, t.name)}
                            className="w-full text-left px-2.5 py-2 rounded-lg border border-zinc-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 cursor-pointer transition-all"
                          >
                            <span className="block text-[11px] font-semibold text-zinc-800 truncate">{t.name}</span>
                            <span className="block text-[9px] text-zinc-400 font-mono">{t.id}</span>
                          </button>
                        ))}
                      </div>
                    ) : templateTab === 'presets' && workbench && !isSafariBrand ? (
                      <div className="flex flex-col gap-1.5">
                        {launchedPresets.length > 0 && (
                          <div className="mb-1.5 flex flex-col gap-1">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-amber-700">
                              Launched Ads ({launchedPresets.length})
                            </span>
                            {launchedPresets.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => handleLoadWorkbenchPreset(p)}
                                className="w-full text-left px-2.5 py-2 rounded-lg border border-amber-200 bg-amber-50/50 hover:border-amber-400 cursor-pointer transition-all"
                              >
                                <span className="block text-[11px] font-semibold text-zinc-800 truncate">
                                  {p.winner ? '★ ' : ''}{p.label}
                                </span>
                                <span className="block text-[9px] text-zinc-500 font-mono">
                                  {p.templateId || 'ladbible-237'} · {p.id}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                        {workbench.presets.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleLoadWorkbenchPreset(p)}
                            className="w-full text-left px-2.5 py-2 rounded-lg border border-zinc-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/40 cursor-pointer transition-all"
                          >
                            <span className="block text-[11px] font-semibold text-zinc-800 truncate">{p.label}</span>
                            <span className="block text-[9px] text-zinc-400 font-mono">{p.id}</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <>
                        <p className="text-zinc-400 text-[11px] mb-3">Click a template to load</p>
                        <div className="grid grid-cols-2 gap-2">
                          {templates.map((t) => (
                            <TemplateCard key={t.id} template={t} onClick={() => loadTemplate(t)} />
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {activeSection === 'assets' && (
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap gap-1">
                      {ASSET_FILTERS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setAssetFilter(f.id)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer ${
                            assetFilter === f.id
                              ? 'bg-indigo-50 border-indigo-400 text-indigo-700'
                              : 'bg-white border-zinc-200 text-zinc-500 hover:text-zinc-800'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    {studioAssetsLoading ? (
                      <p className="text-[11px] text-zinc-400 py-6 text-center">Loading plates…</p>
                    ) : filteredAssets.length === 0 ? (
                      <p className="text-[11px] text-zinc-400 py-6 text-center">
                        {isSafariBrand ? 'No Safari assets yet (Q49 isolated).' : 'No assets in this filter.'}
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        {filteredAssets.slice(0, 60).map((asset) => (
                          <button
                            key={asset.id}
                            type="button"
                            data-testid="studio-asset-card"
                            onClick={() => {
                              void addImage(asset.url);
                              setMobileLeftOpen(false);
                            }}
                            className="group rounded-md border border-zinc-200 bg-white overflow-hidden text-left cursor-pointer hover:border-indigo-500 transition-all p-0"
                            title={`Add ${asset.label || asset.filename}`}
                          >
                            <div className="w-full aspect-[4/5] bg-zinc-100 overflow-hidden">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={asset.thumbUrl || asset.url}
                                alt={asset.label || asset.filename}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            </div>
                            <span className="block px-1 py-0.5 text-[9px] text-zinc-600 truncate">
                              {asset.label || asset.filename}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeSection === 'layers' && (
                  <div className="flex flex-col gap-1">
                    <p className="text-zinc-400 text-[11px] mb-1">Top first · rename, hide, lock, duplicate, reorder</p>
                    {layers.length === 0 && (
                      <p className="text-zinc-400 text-[11px] text-center py-4">No layers yet</p>
                    )}
                    {layers.map((layer) => (
                      <div
                        key={`${layer.index}-${layer.role}-${layer.name}`}
                        data-testid="layer-row"
                        data-layer-role={layer.role}
                        className={`flex flex-col gap-0.5 rounded-lg border px-1.5 py-1 transition-colors ${
                          layer.active
                            ? 'border-indigo-500 bg-indigo-50'
                            : 'border-zinc-200 bg-white hover:border-zinc-300'
                        }`}
                      >
                        <div className="flex items-center gap-0.5">
                          {renamingLayerIdx === layer.index ? (
                            <input
                              type="text"
                              autoFocus
                              value={renameLayerValue}
                              onChange={(e) => setRenameLayerValue(e.target.value)}
                              onBlur={() => {
                                if (renameSettledRef.current) return;
                                renameSettledRef.current = true;
                                if (renameLayerValue.trim()) renameLayer(layer.index, renameLayerValue);
                                setRenamingLayerIdx(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  if (renameSettledRef.current) return;
                                  renameSettledRef.current = true;
                                  if (renameLayerValue.trim()) renameLayer(layer.index, renameLayerValue);
                                  setRenamingLayerIdx(null);
                                } else if (e.key === 'Escape') {
                                  renameSettledRef.current = true;
                                  setRenamingLayerIdx(null);
                                }
                              }}
                              className="flex-1 min-w-0 bg-white border border-indigo-500 rounded px-1 py-0.5 text-base lg:text-[11px] text-zinc-800 outline-none"
                            />
                          ) : (
                            <button
                              type="button"
                              aria-label={`Select ${layer.name}`}
                              disabled={layer.locked || layer.isFade || !layer.visible}
                              className="flex-1 min-w-0 text-left bg-transparent border-none cursor-pointer px-1 py-0.5 disabled:cursor-not-allowed"
                              onClick={() => selectLayer(layer.index)}
                            >
                              <span
                                className={`block truncate text-[11px] font-medium ${
                                  layer.visible ? 'text-zinc-700' : 'text-zinc-400 line-through'
                                }`}
                              >
                                {layer.name}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`${layer.visible ? 'Hide' : 'Show'} ${layer.name}`}
                            title={layer.visible ? 'Hide layer' : 'Show layer'}
                            className="p-0.5 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100"
                            onClick={() => toggleLayerVisibility(layer.index)}
                          >
                            {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                          </button>
                          <button
                            type="button"
                            aria-label={layer.isFade ? `${layer.name} is non-interactive` : `${layer.locked ? 'Unlock' : 'Lock'} ${layer.name}`}
                            title={layer.isFade ? 'Fade overlay stays non-interactive' : layer.locked ? 'Unlock layer' : 'Lock layer'}
                            disabled={layer.isFade}
                            className="p-0.5 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
                            onClick={() => toggleLayerLock(layer.index)}
                          >
                            {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
                          </button>
                          <button
                            type="button"
                            aria-label={`Bring ${layer.name} forward`}
                            title="Bring forward"
                            className="p-0.5 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50"
                            onClick={() => moveLayer(layer.index, 1)}
                          >
                            <ChevronUp size={12} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Send ${layer.name} backward`}
                            title="Send backward"
                            className="p-0.5 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50"
                            onClick={() => moveLayer(layer.index, -1)}
                          >
                            <ChevronDown size={12} />
                          </button>
                        </div>
                        <div className="flex items-center justify-end gap-1 border-t border-zinc-100 pt-0.5">
                          <button
                            type="button"
                            aria-label={`Rename ${layer.name}`}
                            title="Rename layer"
                            className="p-0.5 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-zinc-800"
                            onClick={() => {
                              renameSettledRef.current = false;
                              setRenamingLayerIdx(layer.index);
                              setRenameLayerValue(layer.name);
                            }}
                          >
                            <Pencil size={10} />
                          </button>
                          {!layer.isFade && (
                            <button
                              type="button"
                              aria-label={`Duplicate ${layer.name}`}
                              title={
                                layer.locked || !layer.visible
                                  ? 'Unlock and show layer to duplicate'
                                  : 'Duplicate layer'
                              }
                              disabled={layer.locked || !layer.visible}
                              className="p-0.5 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                              onClick={() => void duplicateLayer(layer.index)}
                            >
                              <Copy size={10} />
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Delete ${layer.name}`}
                            title={
                              layer.isFade
                                ? 'Use Dark Fade toggle to remove'
                                : layer.locked
                                  ? 'Unlock layer to delete'
                                  : 'Delete layer'
                            }
                            disabled={layer.locked || layer.isFade}
                            className="p-0.5 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                            onClick={() => deleteLayer(layer.index)}
                          >
                            <Trash2 size={10} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {activeSection === 'text' && (
                  <div className="flex flex-col gap-2">
                    <p className="text-zinc-400 text-[11px] mb-1">Click to add text</p>
                    <button
                      type="button"
                      className="w-full text-left p-3 rounded-lg bg-white border border-zinc-200 cursor-pointer transition-all hover:border-indigo-500 hover:bg-indigo-50/40 group"
                      onClick={() => addText('heading')}
                    >
                      <span className="text-lg font-bold text-zinc-900 group-hover:text-indigo-600 transition-colors block">
                        Add a heading
                      </span>
                      <span className="block text-[10px] text-zinc-400 mt-0.5">
                        Montserrat Bold, 48px
                      </span>
                    </button>
                    <button
                      type="button"
                      className="w-full text-left p-3 rounded-lg bg-white border border-zinc-200 cursor-pointer transition-all hover:border-indigo-500 hover:bg-indigo-50/40 group"
                      onClick={() => addText('subheading')}
                    >
                      <span className="text-sm font-medium text-zinc-900 group-hover:text-indigo-600 transition-colors block">
                        Add a subheading
                      </span>
                      <span className="block text-[10px] text-zinc-400 mt-0.5">
                        Inter Medium, 32px
                      </span>
                    </button>
                    <button
                      type="button"
                      className="w-full text-left p-3 rounded-lg bg-white border border-zinc-200 cursor-pointer transition-all hover:border-indigo-500 hover:bg-indigo-50/40 group"
                      onClick={() => addText('body')}
                    >
                      <span className="text-xs text-zinc-900 group-hover:text-indigo-600 transition-colors block">
                        Add body text
                      </span>
                      <span className="block text-[10px] text-zinc-400 mt-0.5">
                        Inter Regular, 18px
                      </span>
                    </button>
                  </div>
                )}

                {activeSection === 'shapes' && (
                  <div className="flex flex-col gap-4">
                    <div>
                      <p className="text-zinc-400 text-[11px] mb-2 font-medium">Ad Markup & Badges</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {AD_MARKUP_ITEMS.map((item) => (
                          <button
                            key={item.kind}
                            type="button"
                            data-testid={`add-element-${item.kind}`}
                            className="flex flex-col items-center justify-center gap-1 p-2 rounded-lg bg-white border border-zinc-200 cursor-pointer transition-all hover:border-red-400 hover:bg-red-50/40"
                            onClick={() => {
                              addAdElement(item.kind);
                              setMobileLeftOpen(false);
                            }}
                          >
                            <span className={`text-sm font-black ${item.tone}`}>{item.badge}</span>
                            <span className="text-[10px] text-zinc-600 font-medium">{item.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="text-zinc-400 text-[11px] mb-2 font-medium">Basic shapes</p>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { type: 'rect' as const, icon: Square, label: 'Rectangle' },
                          { type: 'circle' as const, icon: Circle, label: 'Circle' },
                          { type: 'triangle' as const, icon: Triangle, label: 'Triangle' },
                          { type: 'line' as const, icon: Minus, label: 'Line' },
                        ].map((s) => {
                          const Icon = s.icon;
                          return (
                            <button
                              key={s.type}
                              type="button"
                              className="flex flex-col items-center gap-1.5 p-3 rounded-lg bg-white border border-zinc-200 cursor-pointer transition-all hover:border-indigo-500 hover:bg-indigo-50/50"
                              onClick={() => addShape(s.type)}
                            >
                              <Icon size={24} className="text-zinc-600" />
                              <span className="text-[11px] text-zinc-600 font-medium">{s.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {activeSection === 'images' && (
                  <div>
                    <p className="text-zinc-400 text-[11px] mb-2">Upload images to canvas</p>
                    <div
                      className="border-2 border-dashed border-zinc-300 rounded-lg p-6 text-center cursor-pointer transition-all hover:border-indigo-500 hover:bg-indigo-50/30"
                      onClick={() => fileInputRef.current?.click()}
                      onDrop={handleDrop}
                      onDragOver={(e) => e.preventDefault()}
                    >
                      <Upload size={24} className="text-zinc-400 mx-auto mb-2" />
                      <p className="text-xs text-zinc-600 font-medium">
                        {uploading ? 'Uploading...' : 'Click or drag images here'}
                      </p>
                      <p className="text-[10px] text-zinc-400 mt-1">PNG, JPG, SVG, WebP</p>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => handleImageUpload(e.target.files)}
                    />
                    {uploadError && (
                      <p role="alert" className="mt-1.5 text-[10px] text-red-500">
                        {uploadError}
                      </p>
                    )}
                  </div>
                )}

                {activeSection === 'background' && (
                  <div>
                    <p className="text-zinc-400 text-[11px] mb-2 font-medium">Solid colors</p>
                    <div className="grid grid-cols-4 gap-1.5 mb-4">
                      {BG_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          className="w-full aspect-square rounded-md border border-zinc-300 cursor-pointer transition-all hover:scale-110 hover:border-indigo-500 shadow-sm"
                          style={{ background: c }}
                          onClick={() => setBackground('color', c)}
                        />
                      ))}
                    </div>

                    <p className="text-zinc-400 text-[11px] mb-2 font-medium">Custom color</p>
                    <input
                      type="color"
                      className="w-full h-8 rounded-md border border-zinc-300 cursor-pointer bg-transparent mb-4"
                      onChange={(e) => setBackground('color', e.target.value)}
                    />

                    <p className="text-zinc-400 text-[11px] mb-2 font-medium">Gradient presets</p>
                    <div className="grid grid-cols-3 gap-1.5 mb-4">
                      {GRADIENT_PRESETS.map((g, i) => (
                        <button
                          key={i}
                          type="button"
                          className="w-full aspect-square rounded-md border border-zinc-300 cursor-pointer transition-all hover:scale-110 hover:border-indigo-500 shadow-sm"
                          style={{ background: g }}
                          onClick={() => {
                            const match = g.match(/#[0-9a-f]{6}/gi);
                            if (match) setBackground('color', match[0]);
                          }}
                        />
                      ))}
                    </div>

                    <p className="text-zinc-400 text-[11px] mb-2 font-medium">Background image</p>
                    <button
                      type="button"
                      className="w-full p-2.5 rounded-lg bg-white border border-zinc-200 cursor-pointer text-xs text-zinc-600 font-medium hover:border-indigo-500 hover:text-indigo-600 transition-all shadow-sm"
                      onClick={() => bgFileRef.current?.click()}
                    >
                      <Upload size={14} className="inline mr-1.5" />
                      Upload background image
                    </button>
                    <input
                      ref={bgFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleBgUpload(e.target.files)}
                    />
                    {bgUploadError && (
                      <p role="alert" className="mt-1.5 text-[10px] text-red-500">
                        {bgUploadError}
                      </p>
                    )}
                  </div>
                )}

                {activeSection === 'designs' && <DesignList />}
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
