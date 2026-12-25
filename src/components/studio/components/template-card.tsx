'use client';

import React, { useState, useEffect, useRef } from 'react';
import * as fabric from 'fabric';
import type { Template } from '../types';
import { readCache, writeCache } from '../lib/offline-store';

// Process-wide in-memory cache so navigating back from editor is instant
const memoryPreviewCache = new Map<string, string>();

interface Props {
  template: Template;
  onClick: () => void;
}

function hashString(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function getPreviewCacheKey(template: Template): string {
  return `tpl-preview:${template.id}:${template.width}x${template.height}:${template.canvas_json.length}:${hashString(template.canvas_json)}`;
}

function getCachedPreview(cacheKey: string): string | null {
  const mem = memoryPreviewCache.get(cacheKey);
  if (mem) return mem;
  const stored = readCache<string | null>(cacheKey, null);
  if (stored) memoryPreviewCache.set(cacheKey, stored);
  return stored;
}

export function TemplateCard({ template, onClick }: Props) {
  const cacheKey = getPreviewCacheKey(template);
  const [previewState, setPreviewState] = useState<{ key: string; url: string | null }>(() => ({
    key: cacheKey,
    url: getCachedPreview(cacheKey),
  }));
  const preview = previewState.key === cacheKey ? previewState.url : getCachedPreview(cacheKey);
  const [visible, setVisible] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  // Defer Fabric StaticCanvas preview rendering until card nears viewport
  useEffect(() => {
    if (preview) return;
    const el = btnRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [preview]);

  useEffect(() => {
    if (!visible || preview) return;

    const el = document.createElement('canvas');
    const tempCanvas = new fabric.StaticCanvas(el, {
      width: template.width,
      height: template.height,
    });

    let cancelled = false;
    try {
      const parsed = JSON.parse(template.canvas_json);
      tempCanvas
        .loadFromJSON(parsed)
        .then(() => {
          if (cancelled) return;
          tempCanvas.renderAll();
          const targetPx = 320;
          const multiplier = Math.min(targetPx / template.width, targetPx / template.height, 1);
          // WebP is ~5-10x smaller in localStorage than PNG
          const dataUrl = tempCanvas.toDataURL({
            format: 'webp',
            quality: 0.72,
            multiplier,
          });
          memoryPreviewCache.set(cacheKey, dataUrl);
          writeCache(cacheKey, dataUrl);
          setPreviewState({ key: cacheKey, url: dataUrl });
        })
        .catch(() => {
          // Non-fatal preview error
        })
        .finally(() => {
          tempCanvas.dispose();
        });
    } catch {
      tempCanvas.dispose();
    }

    return () => {
      cancelled = true;
    };
  }, [visible, preview, template, cacheKey]);

  return (
    <button
      ref={btnRef}
      type="button"
      className="group relative bg-white border border-zinc-200 rounded-lg overflow-hidden cursor-pointer transition-colors hover:border-indigo-500 hover:shadow-lg hover:shadow-indigo-500/10 p-0 text-left"
      onClick={onClick}
    >
      <div
        className="w-full flex items-center justify-center bg-zinc-50 overflow-hidden"
        style={{ aspectRatio: `${template.width} / ${template.height}` }}
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview}
            alt={template.name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-contain"
          />
        ) : (
          <span className="text-zinc-400 text-[10px] font-medium">Loading…</span>
        )}
      </div>
      <div className="px-2 py-1.5 border-t border-zinc-200">
        <span className="text-[10px] text-zinc-700 font-medium truncate block">
          {template.name}
        </span>
        <span className="text-[9px] text-zinc-400">
          {template.width}&times;{template.height}
        </span>
      </div>
    </button>
  );
}
