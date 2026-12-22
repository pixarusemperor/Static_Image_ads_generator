'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Upload, X, RefreshCw, Plus, ShieldAlert } from 'lucide-react';

export interface WorkbenchAsset {
  id: string;
  filename: string;
  url: string;
  status: 'clean' | 'fade-baked' | 'blocked';
  angle: string;
  emotion: string;
  scene: string;
  reusable: boolean;
  source: string;
  brand: string;
  label?: string;
  headline?: string;
  available?: boolean;
}

interface AssetDrawerProps {
  open: boolean;
  brand: string;
  onClose: () => void;
  onAttach?: (asset: WorkbenchAsset) => void;
}

const FILTERS: Array<{ id: 'all' | WorkbenchAsset['status']; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'clean', label: 'Clean' },
  { id: 'fade-baked', label: 'Fade baked' },
  { id: 'blocked', label: 'Blocked' },
];

const STATUS_STYLES: Record<WorkbenchAsset['status'], string> = {
  clean: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  'fade-baked': 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  blocked: 'bg-red-500/15 text-red-300 border-red-500/30',
};

export function AssetDrawer({ open, brand, onClose, onAttach }: AssetDrawerProps) {
  const [assets, setAssets] = useState<WorkbenchAsset[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | WorkbenchAsset['status']>('all');
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadAssets = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/assets?brand=${encodeURIComponent(brand)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load assets');
      setAssets(Array.isArray(data.assets) ? data.assets : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load assets');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      setBroken({});
      void loadAssets();
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, brand]);

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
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
      const uploaded = Array.isArray(data.assets) ? data.assets : data.asset ? [data.asset] : [];
      setAssets((prev) => [...uploaded, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (!open) return null;

  const filtered = filter === 'all' ? assets : assets.filter((asset) => asset.status === filter);
  const counts = {
    all: assets.length,
    clean: assets.filter((a) => a.status === 'clean').length,
    'fade-baked': assets.filter((a) => a.status === 'fade-baked').length,
    blocked: assets.filter((a) => a.status === 'blocked').length,
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close assets drawer"
        className="absolute inset-0 bg-black/65 backdrop-blur-sm cursor-default"
        onClick={onClose}
      />
      <aside className="relative w-full max-w-xl h-full bg-[#120f1f] border-l border-zinc-800 shadow-2xl flex flex-col">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white tracking-wide">Assets</h2>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              {brand} workspace · {assets.length} reusable & classified plates
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer disabled:opacity-50"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? <RefreshCw size={13} className="animate-spin" /> : <Upload size={13} />}
              {uploading ? 'Uploading…' : 'Upload image'}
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
              className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
              title="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="px-5 py-3 border-b border-zinc-800 flex flex-wrap items-center gap-1.5">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                filter === item.id
                  ? 'bg-indigo-500/20 text-indigo-200 border-indigo-500/50'
                  : 'bg-zinc-900/60 text-zinc-400 border-zinc-800 hover:text-zinc-200'
              }`}
            >
              {item.label} <span className="opacity-60">{counts[item.id]}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => void loadAssets()}
            className="ml-auto p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
            title="Refresh assets"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {error && (
          <div className="mx-5 mt-3 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-300">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading && assets.length === 0 ? (
            <div className="text-center text-xs text-zinc-500 py-12">Loading assets…</div>
          ) : filtered.length === 0 ? (
            <div className="text-center text-xs text-zinc-500 py-12">
              No assets match this filter. Upload a new image to reuse it in Concepts.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {filtered.map((asset) => {
                const showImage = Boolean(asset.url) && asset.available !== false && !broken[asset.id];
                return (
                  <div
                    key={asset.id}
                    className={`rounded-xl border border-zinc-800 bg-zinc-900/50 overflow-hidden flex flex-col ${
                      asset.status === 'blocked' ? 'opacity-70' : ''
                    }`}
                  >
                    <div className="relative aspect-[4/5] bg-zinc-950 overflow-hidden">
                      {showImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={asset.url}
                          alt={asset.filename}
                          loading="lazy"
                          className="w-full h-full object-cover"
                          onError={() =>
                            setBroken((prev) => ({ ...prev, [asset.id]: true }))
                          }
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-zinc-600 bg-gradient-to-br from-zinc-900 to-indigo-950/40">
                          {asset.status === 'blocked' ? (
                            <ShieldAlert size={20} />
                          ) : (
                            <ImageIcon size={20} />
                          )}
                          <span className="text-[9px] uppercase tracking-wide">
                            {asset.available === false ? 'plate not mounted' : 'no preview'}
                          </span>
                        </div>
                      )}
                      <span
                        className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded border text-[9px] font-semibold uppercase tracking-wide ${
                          STATUS_STYLES[asset.status]
                        }`}
                      >
                        {asset.status}
                      </span>
                    </div>
                    <div className="p-2 flex flex-col gap-1 flex-1">
                      <p className="text-[10px] text-zinc-300 font-medium truncate" title={asset.filename}>
                        {asset.filename}
                      </p>
                      <p className="text-[9px] text-zinc-500 truncate" title={`${asset.angle} · ${asset.scene} · ${asset.emotion}`}>
                        {asset.scene} · {asset.emotion}
                      </p>
                      <p className="text-[8px] text-zinc-600 truncate" title={asset.angle}>
                        {asset.angle}
                      </p>
                      <p className="text-[8px] text-zinc-600">
                        {asset.reusable ? 'reusable' : 'do not reuse'}
                      </p>
                      {onAttach && asset.status !== 'blocked' && (
                        <button
                          type="button"
                          onClick={() => {
                            onAttach(asset);
                            onClose();
                          }}
                          className="mt-1 w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-indigo-600/80 hover:bg-indigo-500 text-white transition-colors cursor-pointer"
                        >
                          <Plus size={11} />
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
