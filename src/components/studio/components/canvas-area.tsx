'use client';

import React, { useRef, useEffect, useState } from 'react';
import { Plus, Copy, Trash2 } from 'lucide-react';
import { useEditor } from '../context';
import { PageCanvas } from './page-canvas';
import { computeFitScale } from '@/core/layers/studio-utils';

export function CanvasArea() {
  const {
    pages,
    activePageId,
    setActiveCanvas,
    canvasWidth,
    canvasHeight,
    canvasLoading,
    exportError,
    zoom,
    setZoomRaw,
    setFitScale,
    addPage,
    duplicatePage,
    deletePage,
    renamePage,
  } = useEditor();

  const wrapperRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const zoomRef = useRef(zoom);
  const fitScaleRef = useRef(0.58);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const renameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const fit = computeFitScale(wrapper.clientWidth, wrapper.clientHeight, canvasWidth, canvasHeight);
    fitScaleRef.current = fit;
    zoomRef.current = fit;
    setFitScale(fit);
    setZoomRaw(fit);
  }, [canvasWidth, canvasHeight, setFitScale, setZoomRaw]);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const obs = new ResizeObserver(() => {
      const fit = computeFitScale(wrapper.clientWidth, wrapper.clientHeight, canvasWidth, canvasHeight);
      const prevFit = fitScaleRef.current;
      fitScaleRef.current = fit;
      setFitScale(fit);
      if (Math.abs(zoomRef.current - prevFit) < 0.02) {
        zoomRef.current = fit;
        setZoomRaw(fit);
      }
    });
    obs.observe(wrapper);
    return () => obs.disconnect();
  }, [canvasWidth, canvasHeight, setFitScale, setZoomRaw]);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const handler = (e: WheelEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      const prevZoom = zoomRef.current;
      const factor = e.deltaY > 0 ? 0.95 : 1.05;
      const newZoom = Math.min(Math.max(prevZoom * factor, 0.05), 3);

      const rect = wrapper.getBoundingClientRect();
      const mouseX = e.clientX - rect.left + wrapper.scrollLeft;
      const mouseY = e.clientY - rect.top + wrapper.scrollTop;

      const scale = newZoom / prevZoom;
      wrapper.scrollLeft = mouseX * scale - (e.clientX - rect.left);
      wrapper.scrollTop = mouseY * scale - (e.clientY - rect.top);

      setZoomRaw(newZoom);
    };
    wrapper.addEventListener('wheel', handler, { passive: false });
    return () => wrapper.removeEventListener('wheel', handler);
  }, [setZoomRaw]);

  // Auto-activate first page if none active
  useEffect(() => {
    if (!activePageId && pages.length > 0) {
      setActiveCanvas(pages[0].id);
    }
  }, [pages, activePageId, setActiveCanvas]);

  // Auto-focus rename input
  useEffect(() => {
    if (renamingId && renameRef.current) {
      renameRef.current.focus();
      renameRef.current.select();
    }
  }, [renamingId]);

  const startRename = (pageId: string, currentTitle: string) => {
    setRenamingId(pageId);
    setRenameValue(currentTitle);
  };

  const finishRename = () => {
    if (renamingId && renameValue.trim()) {
      renamePage(renamingId, renameValue.trim());
    }
    setRenamingId(null);
  };

  const inverseScale = 1 / zoom;

  return (
    <div
      ref={wrapperRef}
      className="relative flex-1 overflow-auto select-none"
      style={{ background: '#E8EAEF' }}
    >
      {exportError && (
        <div
          role="alert"
          className="sticky top-2 z-20 mx-auto max-w-md px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 shadow-sm text-center"
        >
          {exportError}
        </div>
      )}
      {canvasLoading && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#E8EAEF]/70 backdrop-blur-[1px]">
          <div className="inline-flex items-center gap-2 rounded-xl bg-white border border-zinc-200 px-3.5 py-2 shadow-md text-xs font-medium text-zinc-700">
            <span className="w-3.5 h-3.5 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
            Loading canvas…
          </div>
        </div>
      )}
      <div
        style={{
          width: Math.max((canvasWidth + 80) * zoom, wrapperRef.current?.clientWidth ?? 0),
          minHeight: '100%',
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        <div
          className="flex flex-col items-center"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'center top',
            padding: '40px 40px 80px',
          }}
        >
          {pages.map((page) => (
            <div
              key={page.id}
              className="mb-10"
              data-page-id={page.id}
              ref={(el) => {
                if (el) pageRefs.current.set(page.id, el);
              }}
            >
              {/* Page header */}
              <div
                style={{
                  height: 32 * inverseScale,
                  marginBottom: 4 * inverseScale,
                }}
              >
                <div
                  className="group/header flex items-center justify-between py-1.5"
                  style={{
                    transform: `scale(${inverseScale})`,
                    transformOrigin: 'left top',
                    width: canvasWidth * zoom,
                    height: 32,
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    {renamingId === page.id ? (
                      <input
                        ref={renameRef}
                        className="text-base lg:text-[11px] text-zinc-700 bg-white border border-indigo-500 rounded px-1.5 py-0.5 outline-none font-medium"
                        style={{ width: 140 }}
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onBlur={finishRename}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') finishRename();
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                      />
                    ) : (
                      <span
                        className="text-[11px] text-zinc-500 font-medium cursor-pointer hover:text-zinc-700 transition-colors"
                        onClick={() => startRename(page.id, page.title)}
                      >
                        {page.title}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      className="p-1 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50 transition-all"
                      onClick={() => addPage(page.id)}
                      title="Add page below"
                    >
                      <Plus size={14} />
                    </button>
                    <button
                      type="button"
                      className="p-1 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50 transition-all"
                      onClick={() => duplicatePage(page.id)}
                      title="Duplicate page"
                    >
                      <Copy size={14} />
                    </button>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        className="p-1 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-red-500 hover:bg-red-50 transition-all"
                        onClick={() => deletePage(page.id)}
                        title="Delete page"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Canvas element */}
              <PageCanvas
                page={page}
                isActive={page.id === activePageId}
                width={canvasWidth}
                height={canvasHeight}
                onActivate={() => setActiveCanvas(page.id)}
              />
            </div>
          ))}

          {/* Add page button */}
          <div style={{ height: 40 * inverseScale }}>
            <div
              style={{
                transform: `scale(${inverseScale})`,
                transformOrigin: 'center top',
                height: 40,
              }}
            >
              <button
                type="button"
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg border-2 border-dashed border-zinc-300 bg-white/70 hover:bg-white cursor-pointer text-xs text-zinc-600 font-medium transition-all hover:border-indigo-500 hover:text-indigo-600 shadow-sm"
                onClick={() => addPage()}
              >
                <Plus size={14} />
                Add page
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
