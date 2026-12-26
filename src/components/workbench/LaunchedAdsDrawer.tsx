'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Flame, Image as ImageIcon, RefreshCw, Sparkles, X } from 'lucide-react';
import { readCache, writeCache } from '@/components/studio/lib/offline-store';

export interface LaunchedAdItem {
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
  metrics: {
    spendUsd: number;
    impressions: number;
    clicks: number;
    ctrPct: number;
    messagingConversations: number;
    costPerConversationUsd: number | null;
  } | null;
  winner: boolean;
  hiddenFunnel?: {
    workflow?: number | string | null;
    adsetName?: string | null;
  };
}

interface LaunchedAdsTotals {
  creativesCount: number;
  spendUsd: number;
  impressions: number;
  clicks: number;
  ctrPct: number;
  messagingConversations: number;
  avgCostPerConversationUsd: number | null;
}

interface LaunchedAdsDrawerProps {
  open: boolean;
  brand: string;
  onClose: () => void;
  onIterate: (ad: LaunchedAdItem) => void;
}

export function LaunchedAdsDrawer({ open, brand, onClose, onIterate }: LaunchedAdsDrawerProps) {
  const cacheKey = `launched-ads:${brand}`;
  const [ads, setAds] = useState<LaunchedAdItem[]>(() => readCache<{ ads: LaunchedAdItem[] }>(cacheKey, { ads: [] }).ads);
  const [totals, setTotals] = useState<LaunchedAdsTotals | null>(() =>
    readCache<{ totals: LaunchedAdsTotals | null }>(cacheKey, { totals: null }).totals
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const requestSeqRef = useRef(0);

  const load = async () => {
    const reqId = ++requestSeqRef.current;
    const reqBrand = brand;
    const reqCacheKey = cacheKey;
    if (reqBrand.toLowerCase().includes('safari')) {
      setAds([]);
      setTotals(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/launched-ads?brand=${encodeURIComponent(reqBrand)}`);
      const data = await res.json();
      if (reqId !== requestSeqRef.current) return;
      if (!res.ok) throw new Error(data.error || 'Failed to load launched ads');
      const list = Array.isArray(data.ads) ? (data.ads as LaunchedAdItem[]) : [];
      const nextTotals = (data.totals || null) as LaunchedAdsTotals | null;
      setAds(list);
      setTotals(nextTotals);
      writeCache(reqCacheKey, { ads: list, totals: nextTotals });
    } catch (err) {
      if (reqId !== requestSeqRef.current) return;
      setError(err instanceof Error ? err.message : 'Offline: showing cached launched ads');
    } finally {
      if (reqId === requestSeqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    requestSeqRef.current += 1;
    const cached = readCache<{ ads?: LaunchedAdItem[]; totals?: LaunchedAdsTotals | null }>(cacheKey, {});
    setAds(brand.toLowerCase().includes('safari') ? [] : (Array.isArray(cached.ads) ? cached.ads : []));
    setTotals(brand.toLowerCase().includes('safari') ? null : (cached.totals ?? null));
    setExpandedId(null);
    setBroken({});
    setError(null);
    setLoading(false);
  }, [cacheKey, brand]);

  useEffect(() => {
    if (!open) return;
    setBroken({});
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, brand]);

  if (!open) return null;

  const isSafari = brand.toLowerCase().includes('safari');

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close launched ads drawer"
        className="absolute inset-0 bg-black/65 backdrop-blur-sm cursor-default"
        onClick={onClose}
      />
      <aside className="relative w-full max-w-2xl h-full bg-[#120f1f] border-l border-zinc-800 shadow-2xl flex flex-col">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white tracking-wide flex items-center gap-2">
              <Flame size={15} className="text-amber-400" />
              Launched Ads (Posts 1–6)
            </h2>
            <p className="text-[11px] text-zinc-400 mt-0.5 truncate">
              {totals && totals.spendUsd > 0
                ? `$${totals.spendUsd.toFixed(2)} spend · ${totals.impressions.toLocaleString()} imp · ${totals.ctrPct.toFixed(2)}% CTR · ${totals.messagingConversations.toLocaleString()} WA convs ($${(totals.avgCostPerConversationUsd ?? 0).toFixed(4)}/conv)`
                : `${brand} · historical campaign creatives & iterate launchers`}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void load()}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
              title="Refresh launched ads"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-5 mt-3 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-3">
          {isSafari ? (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 text-center text-xs text-zinc-400">
              Safari workspace is strictly isolated (Q49). AZADI / Sandha launched ads are never shown here.
            </div>
          ) : loading && ads.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">Loading launched ads…</div>
          ) : ads.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 text-center text-xs text-zinc-400">
              No launched ads index mounted yet. Run <code className="text-zinc-200">build_index.py --sync-docker</code> to populate <code className="text-zinc-200">hub/launched-ads.json</code>.
            </div>
          ) : (
            ads.map((ad) => {
              const isExpanded = expandedId === ad.id;
              const wf = ad.hiddenFunnel?.workflow ? `Workflow ${ad.hiddenFunnel.workflow}` : (ad.priceXaf === 10000 ? 'Workflow 68' : 'Workflow 25');
              const priceText = ad.priceXaf ? `${ad.priceXaf.toLocaleString('fr-FR')}F${ad.volumeMl ? ` / ${ad.volumeMl} ml` : ''}` : ad.funnelType;
              const imgSrc = ad.thumbUrl || ad.visualUrl;
              return (
                <article
                  key={ad.id}
                  className="rounded-2xl border border-zinc-800 bg-[#171329] p-3 flex flex-col gap-3"
                >
                  <div className="flex gap-3">
                    <div className="w-24 h-28 rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 shrink-0 flex items-center justify-center">
                      {imgSrc && !broken[ad.id] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={imgSrc}
                          alt={ad.label}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                          onError={() => setBroken((prev) => ({ ...prev, [ad.id]: true }))}
                        />
                      ) : (
                        <ImageIcon size={20} className="text-zinc-600" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-white truncate">{ad.label}</span>
                        {ad.winner && (
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            Winner
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-200 border border-indigo-500/30 font-semibold">
                          Hidden Funnel: {wf}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 font-semibold">
                          {priceText}
                        </span>
                      </div>
                      {ad.metrics ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mt-0.5">
                          <div className="rounded-lg bg-black/30 px-2 py-1">
                            <p className="text-[9px] text-zinc-500">Spend</p>
                            <p className="text-[11px] font-bold text-zinc-100">${ad.metrics.spendUsd.toFixed(2)}</p>
                          </div>
                          <div className="rounded-lg bg-black/30 px-2 py-1">
                            <p className="text-[9px] text-zinc-500">Imp / CTR</p>
                            <p className="text-[11px] font-bold text-zinc-100">
                              {Math.round(ad.metrics.impressions / 1000)}k · {ad.metrics.ctrPct.toFixed(1)}%
                            </p>
                          </div>
                          <div className="rounded-lg bg-black/30 px-2 py-1">
                            <p className="text-[9px] text-zinc-500">WA Convs</p>
                            <p className="text-[11px] font-bold text-zinc-100">{ad.metrics.messagingConversations}</p>
                          </div>
                          <div className="rounded-lg bg-black/30 px-2 py-1">
                            <p className="text-[9px] text-zinc-500">$/Conv</p>
                            <p className="text-[11px] font-bold text-emerald-300">
                              {ad.metrics.costPerConversationUsd !== null
                                ? `$${ad.metrics.costPerConversationUsd.toFixed(3)}`
                                : 'n/a'}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[10px] text-zinc-500 italic">Metrics CSV not yet exported for this post.</p>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl bg-black/30 border border-zinc-800/80 p-2.5 text-[11px] text-zinc-300">
                    {ad.headline && (
                      <p className="font-bold text-amber-300 text-[10px] uppercase mb-1">{ad.headline}</p>
                    )}
                    <p className={isExpanded ? 'whitespace-pre-wrap leading-relaxed' : 'line-clamp-3 whitespace-pre-wrap leading-relaxed'}>
                      {ad.copy || ad.hook}
                    </p>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : ad.id)}
                      className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-indigo-300 hover:text-indigo-200 cursor-pointer"
                    >
                      {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      {isExpanded ? 'Collapse copy' : 'Show full copy'}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onIterate(ad);
                      onClose();
                    }}
                    className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-xs font-bold text-white transition-all cursor-pointer"
                  >
                    <Sparkles size={14} />
                    Iterate this winner
                  </button>
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
