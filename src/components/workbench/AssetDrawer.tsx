'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Upload, X, RefreshCw, Plus, ShieldAlert } from 'lucide-react';
import { readCache, writeCache } from '@/components/studio/lib/offline-store';

export interface WorkbenchAsset {
  id: string;
  filename: string;
  url: string;
  thumbUrl?: string;
  status: 'clean' | 'fade-baked' | 'blocked';
  classification?: string;
  flagged?: boolean;
  flagReason?: string;
  angle: string;
  emotion: string;
  scene: string;
  reusable: boolean;
  source: string;
  brand: string;
  label?: string;
  headline?: string;
  available?: boolean;
  dir?: string;
}

interface AssetDrawerProps {
  open: boolean;
  brand: string;
  onClose: () => void;
  onAttach?: (asset: WorkbenchAsset) => void;
}

type AssetTab = 'clean-plate' | 'fresh-agy' | 'baked-render' | 'launched-ad' | 'all';

const TABS: Array<{ id: AssetTab; label: string }> = [
  { id: 'clean-plate', label: 'Clean Plates' },
  { id: 'fresh-agy', label: 'Fresh AGY' },
  { id: 'baked-render', label: 'Baked Dec 16' },
  { id: 'launched-ad', label: 'Launched Winners' },
  { id: 'all', label: 'All' },
];

const STATUS_STYLES: Record<string, string> = {
  'clean-plate': 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  'fresh-agy': 'bg-cyan-500/15 text-cyan-200 border-cyan-500/30',
  'launched-ad': 'bg-amber-500/15 text-amber-200 border-amber-500/30',
  'baked-render': 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  'policy-risk': 'bg-red-500/15 text-red-300 border-red-500/30',
  watermark: 'bg-red-500/15 text-red-300 border-red-500/30',
  'other-brand': 'bg-zinc-700/40 text-zinc-400 border-zinc-600/40',
  clean: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  'fade-baked': 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  blocked: 'bg-red-500/15 text-red-300 border-red-500/30',
};

function matchesTab(asset: WorkbenchAsset, tab: AssetTab): boolean {
  if (tab === 'all') return true;
  const cls = asset.classification || '';
  if (tab === 'clean-plate') return cls === 'clean-plate' || cls === 'fresh-agy' || (!cls && asset.status === 'clean');
  if (tab === 'fresh-agy') return cls === 'fresh-agy';
  if (tab === 'baked-render') return cls === 'baked-render' || (!cls && asset.status === 'fade-baked');
  if (tab === 'launched-ad') return cls === 'launched-ad';
  return true;
}

export function AssetDrawer({ open, brand, onClose, onAttach }: AssetDrawerProps) {
  const cacheKey = `assets:${brand}`;
  const [assets, setAssets] = useState<WorkbenchAsset[]>(() => readCache<WorkbenchAsset[]>(cacheKey, []));
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<AssetTab>('clean-plate');
  const [includeFlagged, setIncludeFlagged] = useState(false);
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const requestSeqRef = useRef(0);
  const brandEpochRef = useRef(0);

  const loadAssets = async (withFlagged = includeFlagged) => {
    const reqId = ++requestSeqRef.current;
    const reqBrand = brand;
    const reqCacheKey = cacheKey;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ brand: reqBrand });
      if (withFlagged) qs.set('includeFlagged', '1');
      const res = await fetch(`/api/assets?${qs.toString()}`);
      const data = await res.json();
      if (reqId !== requestSeqRef.current) return;
      if (!res.ok) throw new Error(data.error || 'Failed to load assets');
      const list = Array.isArray(data.assets) ? (data.assets as WorkbenchAsset[]) : [];
      setAssets(list);
      if (!withFlagged) writeCache(reqCacheKey, list);
    } catch (err) {
      if (reqId !== requestSeqRef.current) return;
      setError(err instanceof Error ? err.message : 'Offline: showing cached assets');
    } finally {
      if (reqId === requestSeqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    requestSeqRef.current += 1;
    brandEpochRef.current += 1;
    setAssets(readCache<WorkbenchAsset[]>(cacheKey, []));
    setBroken({});
    setError(null);
    setLoading(false);
    setUploading(false);
  }, [cacheKey]);

  useEffect(() => {
    if (!open) return;
    setBroken({});
    void loadAssets(includeFlagged);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, brand, includeFlagged]);

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const reqBrand = brand;
    const reqEpoch = brandEpochRef.current;
    setUploading(true);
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
      if (reqEpoch !== brandEpochRef.current) return;
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      const uploaded = Array.isArray(data.assets) ? data.assets : data.asset ? [data.asset] : [];
      setAssets((prev) => [...uploaded, ...prev]);
    } catch (err) {
      if (reqEpoch !== brandEpochRef.current) return;
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      if (reqEpoch === brandEpochRef.current) setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (!open) return null;

  const filtered = assets.filter((asset) => matchesTab(asset, tab));
  const counts: Record<AssetTab, number> = {
    'clean-plate': assets.filter((a) => matchesTab(a, 'clean-plate')).length,
    'fresh-agy': assets.filter((a) => matchesTab(a, 'fresh-agy')).length,
    'baked-render': assets.filter((a) => matchesTab(a, 'baked-render')).length,
    'launched-ad': assets.filter((a) => matchesTab(a, 'launched-ad')).length,
    all: assets.length,
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close assets drawer"
        className="absolute inset-0 bg-black/65 backdrop-blur-sm cursor-default"
        onClick={onClose}
      />
      <aside className="relative w-full max-w-2xl h-full bg-[#120f1f] border-l border-zinc-800 shadow-2xl flex flex-col">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white tracking-wide">Assets & Plates</h2>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {brand} workspace · {assets.length} visible · flagged/other-brand hidden by default
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer disabled:opacity-50"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? <RefreshCw size={13} className="animate-spin" /> : <Upload size={13} />}
              {uploading ? 'Uploading…' : 'Upload'}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => void handleUpload(e.target.files)}
            />
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="px-5 py-3 border-b border-zinc-800 flex flex-wrap items-center gap-1.5">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[36px] px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                tab === item.id
                  ? 'bg-indigo-500/20 text-indigo-200 border-indigo-500/50'
                  : 'bg-zinc-900/60 text-zinc-400 border-zinc-800 hover:text-zinc-200'
              }`}
            >
              {item.label} <span className="opacity-60">{counts[item.id]}</span>
            </button>
          ))}
          <label className="ml-auto inline-flex items-center gap-1.5 text-[10px] text-zinc-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeFlagged}
              onChange={(e) => setIncludeFlagged(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900"
            />
            Show flagged
          </label>
          <button
            type="button"
            onClick={() => void loadAssets(includeFlagged)}
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
            title="Refresh assets"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-3 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading && assets.length === 0 ? (
            <div className="text-center text-xs text-zinc-500 py-12">Loading assets…</div>
          ) : filtered.length === 0 ? (
            <div className="text-center text-xs text-zinc-500 py-12">
              No assets match this tab. Upload a new image or switch filter tabs.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {filtered.map((asset) => {
                const imgSrc = asset.thumbUrl || asset.url;
                const showImage = Boolean(imgSrc) && asset.available !== false && !broken[asset.id];
                const badgeKey = asset.classification || asset.status;
                const isBlocked = asset.status === 'blocked' || Boolean(asset.flagged);
                return (
                  <div
                    key={asset.id}
                    className={`rounded-xl border border-zinc-800 bg-zinc-900/50 overflow-hidden flex flex-col ${
                      isBlocked ? 'opacity-70 border-red-500/30' : ''
                    }`}
                  >
                    <div className="relative aspect-[4/5] bg-zinc-950 overflow-hidden">
                      {showImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={imgSrc}
                          alt={asset.filename}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                          onError={() =>
                            setBroken((prev) => ({ ...prev, [asset.id]: true }))
                          }
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-zinc-600 bg-gradient-to-br from-zinc-900 to-indigo-950/40">
                          {isBlocked ? (
                            <ShieldAlert size={20} />
                          ) : (
                            <ImageIcon size={20} />
                          )}
                          <span className="text-[9px] uppercase tracking-wide px-1 text-center">
                            {asset.available === false ? 'not synced' : 'no preview'}
                          </span>
                        </div>
                      )}
                      <span
                        className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase tracking-wide ${
                          STATUS_STYLES[badgeKey] || STATUS_STYLES[asset.status]
                        }`}
                      >
                        {badgeKey}
                      </span>
                    </div>
                    <div className="p-2 flex flex-col gap-1 flex-1">
                      <p className="text-[10px] text-zinc-200 font-medium truncate" title={asset.filename}>
                        {asset.filename}
                      </p>
                      <p className="text-[9px] text-zinc-500 truncate" title={asset.flagReason || `${asset.angle} · ${asset.scene}`}>
                        {asset.flagReason || `${asset.scene} · ${asset.emotion}`}
                      </p>
                      {onAttach && !isBlocked && (
                        <button
                          type="button"
                          onClick={() => {
                            onAttach(asset);
                            onClose();
                          }}
                          className="mt-auto min-h-[40px] w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-indigo-600/85 hover:bg-indigo-500 text-white transition-colors cursor-pointer"
                        >
                          <Plus size={12} />
                          Attach
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
