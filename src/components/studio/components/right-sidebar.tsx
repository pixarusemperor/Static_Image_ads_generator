'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  FlipHorizontal,
  FlipVertical,
  Trash2,
  Copy,
  Upload,
  Circle,
  X,
  RotateCcw,
} from 'lucide-react';
import * as fabric from 'fabric';
import { useEditor } from '../context';
import { FONT_FAMILIES } from '@/core/layers/font-catalog';
import { loadBrowserFontFamily } from '@/utils/browser-fonts';
import { fabricTextToMarkup, hasHighlightSyntax, parseHighlightForFabric } from '@/core/layers/text';
import { getAttachedHelpers } from '@/core/layers/fabric-fit';
import { normalizeHexColor, transformTextCase } from '@/core/layers/studio-utils';

interface AssetOption {
  url: string;
  label: string;
  source: string;
}

export function RightSidebar() {
  const {
    selectedObject,
    updateSelectedObject,
    replaceSelectedImage,
    setSelectedImageFit,
    setSelectedImageBorder,
    toggleSelectedImageCircleMask,
    setSelectedImageFilters,
    updateSelectedText,
    alignSelected,
    duplicateSelected,
    deleteSelected,
    activeCanvasId,
    canvas,
    setBackground,
    canvasWidth,
    canvasHeight,
    fadeBaked,
    fadeOpacity,
    toggleFadeBaked,
    setFadeOpacity,
    mobileRightOpen,
    setMobileRightOpen,
    workbench,
  } = useEditor();

  const activeBrand = (workbench?.brand || 'AZADI').trim() || 'AZADI';
  const isSafariBrand = activeBrand.toLowerCase().includes('safari');

  const [assetPickerOpen, setAssetPickerOpen] = useState(false);
  const [assetOptions, setAssetOptions] = useState<AssetOption[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [imageUploading, setImageUploading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [highlightHexDraft, setHighlightHexDraft] = useState('#E50914');
  const [textFillHexDraft, setTextFillHexDraft] = useState('#ffffff');
  const [shapeFillHexDraft, setShapeFillHexDraft] = useState('#6366f1');
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const fontRequestSeqRef = useRef(0);
  const imageRequestSeqRef = useRef(0);
  const uploadRequestSeqRef = useRef(0);
  const latestSelectionRef = useRef({ canvas, activeCanvasId });
  latestSelectionRef.current = { canvas, activeCanvasId };

  const captureTarget = () => ({
    canvas,
    pageId: activeCanvasId,
    object: canvas?.getActiveObject() ?? null,
  });

  const isCurrentTarget = (target: {
    canvas: fabric.Canvas | null;
    pageId: string | null;
    object: fabric.FabricObject | null;
  }) =>
    Boolean(
      target.canvas &&
        target.object &&
        latestSelectionRef.current.canvas === target.canvas &&
        latestSelectionRef.current.activeCanvasId === target.pageId &&
        target.canvas.getActiveObject() === target.object
    );

  const selectedRole = selectedObject ? String((selectedObject as any).role || '') : '';
  const selectedLayerId = selectedObject ? String((selectedObject as any).layerId || '') : '';

  useEffect(() => {
    fontRequestSeqRef.current += 1;
    imageRequestSeqRef.current += 1;
    uploadRequestSeqRef.current += 1;
    setAssetPickerOpen(false);
    setAssetOptions([]);
    setAssetsLoading(false);
    setUrlInput('');
    setImageError(null);
    setImageUploading(false);
  }, [selectedLayerId, selectedRole, selectedObject?.type, activeBrand]);

  useEffect(() => {
    if (!assetPickerOpen) return;
    let cancelled = false;
    setAssetsLoading(true);
    (async () => {
      try {
        const [presetsRes, assetsRes] = await Promise.all([
          isSafariBrand ? Promise.resolve(null) : fetch('/api/presets'),
          fetch(`/api/assets?brand=${encodeURIComponent(activeBrand)}`),
        ]);
        const options: AssetOption[] = [];
        const seen = new Set<string>();
        const addOption = (url: unknown, label: string, source: string) => {
          if (typeof url !== 'string' || !url || seen.has(url)) return;
          seen.add(url);
          options.push({ url, label, source });
        };
        if (presetsRes && presetsRes.ok) {
          const data = await presetsRes.json();
          for (const ad of data.ads || []) {
            const vars = ad.variables || {};
            addOption(vars.backgroundImage, `${ad.label} · plate`, 'Preset plate');
            addOption(vars.insetImage, `${ad.label} · inset`, 'Preset inset');
          }
        }
        if (assetsRes.ok) {
          const data = await assetsRes.json();
          for (const asset of data.assets || []) {
            if (asset.status === 'blocked' || asset.available === false) continue;
            addOption(asset.url, asset.label || asset.filename, 'Asset');
          }
        }
        if (!cancelled) setAssetOptions(options);
      } catch (e) {
        if (!cancelled) setImageError(e instanceof Error ? e.message : 'Failed to load assets');
      } finally {
        if (!cancelled) setAssetsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [assetPickerOpen, activeBrand, isSafariBrand]);

  const applyReplacementUrl = async (
    url: string,
    options?: { clearUrl?: boolean; closePicker?: boolean }
  ) => {
    const trimmed = url.trim();
    if (!trimmed) return;
    const target = captureTarget();
    if (!target.canvas || !target.object) return;
    const reqId = ++imageRequestSeqRef.current;
    setImageError(null);
    try {
      await replaceSelectedImage(trimmed);
      if (imageRequestSeqRef.current !== reqId || !isCurrentTarget(target)) return;
      if (options?.clearUrl) setUrlInput('');
      if (options?.closePicker) {
        setAssetPickerOpen(false);
        setAssetOptions([]);
        setAssetsLoading(false);
      }
    } catch (e) {
      if (imageRequestSeqRef.current !== reqId || !isCurrentTarget(target)) return;
      setImageError(e instanceof Error ? e.message : 'Failed to load image');
    }
  };

  const handleImageUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const target = captureTarget();
    if (!target.canvas || !target.object) return;
    const reqId = ++imageRequestSeqRef.current;
    const uploadId = ++uploadRequestSeqRef.current;
    setImageUploading(true);
    setImageError(null);
    try {
      const form = new FormData();
      form.append('file', files[0]);
      form.append('brand', activeBrand);
      const resp = await fetch(`/api/studio/uploads?brand=${encodeURIComponent(activeBrand)}`, {
        method: 'POST',
        body: form,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.url) throw new Error(data?.error || 'Upload failed');
      if (imageRequestSeqRef.current !== reqId || !isCurrentTarget(target)) return;
      await replaceSelectedImage(data.url);
    } catch (e) {
      if (imageRequestSeqRef.current === reqId && isCurrentTarget(target)) {
        setImageError(e instanceof Error ? e.message : 'Upload failed');
      }
    } finally {
      if (uploadRequestSeqRef.current === uploadId) {
        setImageUploading(false);
        if (uploadInputRef.current) uploadInputRef.current.value = '';
      }
    }
  };

  const isText = selectedObject instanceof fabric.Textbox || selectedObject instanceof fabric.IText;
  const isImage = selectedObject instanceof fabric.FabricImage;
  const isShape = selectedObject && !isText && !isImage;

  const activeTextObj = isText ? (selectedObject as any) : null;
  const activeTextInfo = activeTextObj
    ? (() => {
        const plainText = String(activeTextObj.text || '');
        const fallbackColor = activeTextObj.highlightColor || '#E50914';
        if (typeof activeTextObj.rawText === 'string') {
          const parsedRaw = parseHighlightForFabric(activeTextObj.rawText, fallbackColor);
          if (parsedRaw.text === plainText) {
            return {
              rawText: activeTextObj.rawText,
              highlightColor: fallbackColor,
            };
          }
        }
        return fabricTextToMarkup(plainText, activeTextObj.styles, fallbackColor);
      })()
    : { rawText: '', highlightColor: '#E50914' };
  const activeHighlightColor = normalizeHexColor(activeTextInfo.highlightColor, '#e50914');
  const activeTextFillHex = isText
    ? normalizeHexColor((selectedObject as any).fill, '#ffffff')
    : '#ffffff';
  const activeShapeFillHex = isShape
    ? normalizeHexColor(selectedObject.fill, '#6366f1')
    : '#6366f1';

  useEffect(() => {
    setHighlightHexDraft(activeHighlightColor);
  }, [selectedObject, activeHighlightColor]);

  useEffect(() => {
    setTextFillHexDraft(activeTextFillHex);
  }, [selectedObject, activeTextFillHex]);

  useEffect(() => {
    setShapeFillHexDraft(activeShapeFillHex);
  }, [selectedObject, activeShapeFillHex]);

  if (!selectedObject) {
    return (
      <aside
        className={`${
          mobileRightOpen ? 'flex fixed inset-y-0 right-0 z-40 shadow-2xl' : 'hidden'
        } lg:flex lg:static lg:shadow-none w-[280px] bg-white border-l border-zinc-200 flex-col shrink-0 select-none overflow-y-auto`}
      >
        <div className="p-4 border-b border-zinc-200 flex items-center justify-between">
          <h2 className="text-xs font-bold text-zinc-500 uppercase tracking-wider">Canvas</h2>
          <button
            type="button"
            aria-label="Close properties panel"
            className="lg:hidden p-1 rounded text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100 bg-transparent border-none cursor-pointer"
            onClick={() => setMobileRightOpen(false)}
          >
            <X size={14} />
          </button>
        </div>
        <div className="p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-zinc-400">Dimensions</span>
            <span className="text-[11px] text-zinc-600 font-mono font-semibold">
              {canvasWidth} &times; {canvasHeight}
            </span>
          </div>
          <div>
            <label className="text-[11px] text-zinc-400 font-medium block mb-1">Background color</label>
            <input
              type="color"
              aria-label="Canvas background color"
              className="w-full h-8 rounded-md border border-zinc-300 cursor-pointer bg-transparent"
              onChange={(e) => setBackground('color', e.target.value)}
            />
          </div>
          <div className="border-t border-zinc-100 pt-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] text-zinc-500 font-medium">Dark Bottom Fade</label>
              <button
                type="button"
                onClick={toggleFadeBaked}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                  fadeBaked
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-zinc-600 border-zinc-300 hover:border-zinc-400'
                }`}
              >
                {fadeBaked ? 'On' : 'Off'}
              </button>
            </div>
            {fadeBaked && (
              <div>
                <label className="text-[10px] text-zinc-400 flex justify-between mb-1">
                  Scrim opacity
                  <span className="font-mono text-zinc-600">{Math.round(fadeOpacity * 100)}%</span>
                </label>
                <input
                  type="range"
                  aria-label="Dark fade scrim opacity"
                  min="0"
                  max="1"
                  step="0.05"
                  className="w-full accent-indigo-600"
                  value={fadeOpacity}
                  onChange={(e) => setFadeOpacity(parseFloat(e.target.value))}
                />
              </div>
            )}
          </div>
        </div>
      </aside>
    );
  }

  const textObj = activeTextObj;
  const textInfo = activeTextInfo;
  const highlightColor = activeHighlightColor;
  const showHighlight =
    isText &&
    (hasHighlightSyntax(textInfo.rawText) || Object.keys(textObj?.styles || {}).length > 0);

  const imageAny = isImage ? (selectedObject as any) : null;
  const borderObj =
    isImage && canvas
      ? (getAttachedHelpers(selectedObject, canvas.getObjects()).find((obj) =>
          String((obj as any).role || '').endsWith('-border')
        ) as any)
      : null;
  const hasCircularCrop = isImage && Boolean(imageAny?.clipPath || borderObj);
  const imageBorderColor =
    typeof borderObj?.stroke === 'string'
      ? borderObj.stroke
      : typeof imageAny?.borderColor === 'string'
        ? imageAny.borderColor
        : '#FFFFFF';
  const imageBorderWidth = Number(borderObj?.strokeWidth ?? imageAny?.borderWidth ?? 9) || 0;
  const imageFitMode =
    imageAny?.imageFit === 'contain' ? 'contain' : imageAny?.imageFit === 'fill' ? 'fill' : 'cover';

  const isGradientShape =
    isShape && typeof selectedObject.fill === 'object' && selectedObject.fill !== null;

  return (
    <aside
      className={`${
        mobileRightOpen ? 'flex fixed inset-y-0 right-0 z-40 shadow-2xl' : 'hidden'
      } lg:flex lg:static lg:shadow-none w-[280px] bg-white border-l border-zinc-200 flex-col shrink-0 overflow-y-auto select-none`}
    >
      {/* Header */}
      <div className="p-4 border-b border-zinc-200 flex items-center justify-between">
        <h2 className="text-xs font-bold text-zinc-600 uppercase tracking-wider">
          {isText ? 'Text Properties' : isImage ? 'Image Properties' : 'Shape Properties'}
        </h2>
        <div className="flex gap-1">
          <button
            type="button"
            className="p-1 rounded text-zinc-400 bg-transparent border-none cursor-pointer hover:text-zinc-800 hover:bg-zinc-100 transition-all"
            aria-label="Duplicate object"
            onClick={() => {
              void duplicateSelected();
            }}
            title="Duplicate"
          >
            <Copy size={14} />
          </button>
          <button
            type="button"
            className="p-1 rounded text-zinc-400 bg-transparent border-none cursor-pointer hover:text-red-500 hover:bg-red-50 transition-all"
            aria-label="Delete object"
            onClick={deleteSelected}
            title="Delete"
          >
            <Trash2 size={14} />
          </button>
          <button
            type="button"
            aria-label="Close properties panel"
            className="lg:hidden p-1 rounded text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100 bg-transparent border-none cursor-pointer"
            onClick={() => setMobileRightOpen(false)}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="p-4 flex flex-col gap-4">
        {/* ── Text properties ───────────────────────────────────────── */}
        {isText && (
          <>
            {/* Editable text with [highlight] markup */}
            <div>
              <label
                htmlFor="studio-text-markup"
                className="text-[11px] text-zinc-400 mb-1 block font-medium"
              >
                Text · wrap words in [brackets] to highlight
              </label>
              <textarea
                id="studio-text-markup"
                aria-label="Edit text with highlight spans"
                rows={3}
                className="w-full resize-y bg-white border border-zinc-300 rounded-md text-base lg:text-xs text-zinc-700 px-2 py-1.5 outline-none focus:border-indigo-500 leading-snug"
                value={textInfo.rawText}
                onChange={(e) => updateSelectedText(e.target.value, highlightColor)}
              />
            </div>

            {showHighlight && (
              <div>
                <label className="text-[11px] text-zinc-400 mb-1 block font-medium">
                  Highlight color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Highlight color"
                    className="w-8 h-8 rounded border border-zinc-300 cursor-pointer bg-transparent shrink-0"
                    value={highlightColor}
                    onChange={(e) => updateSelectedText(textInfo.rawText, e.target.value)}
                  />
                  <input
                    type="text"
                    aria-label="Highlight color hex"
                    className="flex-1 min-w-0 bg-white border border-zinc-300 rounded-md text-base lg:text-xs text-zinc-700 px-2 py-1.5 outline-none focus:border-indigo-500 font-mono"
                    value={highlightHexDraft}
                    onChange={(e) => {
                      const next = e.target.value;
                      setHighlightHexDraft(next);
                      if (/^#[0-9a-f]{6}$/i.test(next)) {
                        updateSelectedText(textInfo.rawText, next);
                      }
                    }}
                    onBlur={() => {
                      if (!/^#[0-9a-f]{6}$/i.test(highlightHexDraft)) {
                        setHighlightHexDraft(highlightColor);
                      }
                    }}
                  />
                </div>
              </div>
            )}

            {/* Font family */}
            <div>
              <label
                htmlFor="studio-font-family"
                className="text-[11px] text-zinc-400 mb-1 block font-medium"
              >
                Font family
              </label>
              <select
                id="studio-font-family"
                aria-label="Font family"
                className="w-full bg-white border border-zinc-300 rounded-md text-base lg:text-xs text-zinc-700 px-2 py-1.5 outline-none cursor-pointer focus:border-indigo-500"
                value={(selectedObject as any).fontFamily || 'Inter'}
                onChange={(e) => {
                  const family = e.target.value;
                  const target = captureTarget();
                  if (!target.canvas || !target.object) return;
                  const reqId = ++fontRequestSeqRef.current;
                  void loadBrowserFontFamily(family).then(() => {
                    if (fontRequestSeqRef.current !== reqId || !isCurrentTarget(target)) return;
                    const active = target.canvas!.getActiveObject();
                    if (active && typeof (active as unknown as { initDimensions?: () => void }).initDimensions === 'function') {
                      (active as unknown as { set: (props: Record<string, unknown>) => void }).set({
                        fontFamily: family,
                        dirty: true,
                      });
                      (active as unknown as { initDimensions: () => void }).initDimensions();
                      active.setCoords();
                    }
                    updateSelectedObject({ fontFamily: family });
                    target.canvas!.requestRenderAll();
                  });
                }}
              >
                {FONT_FAMILIES.map((f) => (
                  <option key={f} value={f} style={{ fontFamily: f }}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            {/* Font size */}
            <div>
              <label
                htmlFor="studio-font-size"
                className="text-[11px] text-zinc-400 mb-1 block font-medium"
              >
                Font size
              </label>
              <input
                id="studio-font-size"
                type="number"
                className="w-full bg-white border border-zinc-300 rounded-md text-base lg:text-xs text-zinc-700 px-2 py-1.5 outline-none focus:border-indigo-500"
                value={(selectedObject as any).fontSize || 18}
                onChange={(e) =>
                  updateSelectedObject({
                    fontSize: parseInt(e.target.value, 10) || 18,
                  })
                }
              />
            </div>

            {/* Bold / Italic / Underline */}
            <div>
              <label className="text-[11px] text-zinc-400 mb-1 block font-medium">Style</label>
              <div className="flex gap-1">
                <button
                  type="button"
                  aria-label="Bold"
                  className={`p-1.5 rounded-md border cursor-pointer transition-all ${
                    (selectedObject as any).fontWeight === '700' ||
                    (selectedObject as any).fontWeight === 'bold'
                      ? 'bg-indigo-50 border-indigo-500 text-indigo-600'
                      : 'bg-transparent border-zinc-300 text-zinc-400 hover:text-zinc-800'
                  }`}
                  onClick={() =>
                    updateSelectedObject({
                      fontWeight:
                        (selectedObject as any).fontWeight === '700' ||
                        (selectedObject as any).fontWeight === 'bold'
                          ? '400'
                          : '700',
                    })
                  }
                >
                  <Bold size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Italic"
                  className={`p-1.5 rounded-md border cursor-pointer transition-all ${
                    (selectedObject as any).fontStyle === 'italic'
                      ? 'bg-indigo-50 border-indigo-500 text-indigo-600'
                      : 'bg-transparent border-zinc-300 text-zinc-400 hover:text-zinc-800'
                  }`}
                  onClick={() =>
                    updateSelectedObject({
                      fontStyle:
                        (selectedObject as any).fontStyle === 'italic' ? 'normal' : 'italic',
                    })
                  }
                >
                  <Italic size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Underline"
                  className={`p-1.5 rounded-md border cursor-pointer transition-all ${
                    (selectedObject as any).underline
                      ? 'bg-indigo-50 border-indigo-500 text-indigo-600'
                      : 'bg-transparent border-zinc-300 text-zinc-400 hover:text-zinc-800'
                  }`}
                  onClick={() =>
                    updateSelectedObject({ underline: !(selectedObject as any).underline })
                  }
                >
                  <Underline size={14} />
                </button>
              </div>
            </div>

            {/* Text alignment */}
            <div>
              <label className="text-[11px] text-zinc-400 mb-1 block font-medium">Alignment & Case</label>
              <div className="flex flex-wrap gap-1">
                {[
                  { align: 'left', icon: AlignLeft },
                  { align: 'center', icon: AlignCenter },
                  { align: 'right', icon: AlignRight },
                  { align: 'justify', icon: AlignJustify },
                ].map(({ align, icon: Icon }) => (
                  <button
                    key={align}
                    type="button"
                    aria-label={`Align ${align}`}
                    className={`p-1.5 rounded-md border cursor-pointer transition-all ${
                      (selectedObject as any).textAlign === align
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-600'
                        : 'bg-transparent border-zinc-300 text-zinc-400 hover:text-zinc-800'
                    }`}
                    onClick={() => updateSelectedObject({ textAlign: align })}
                  >
                    <Icon size={14} />
                  </button>
                ))}
                {(
                  [
                    { mode: 'upper' as const, label: 'AA', title: 'UPPERCASE' },
                    { mode: 'lower' as const, label: 'aa', title: 'lowercase' },
                    { mode: 'title' as const, label: 'Aa', title: 'Title Case' },
                  ]
                ).map((item) => (
                  <button
                    key={item.mode}
                    type="button"
                    aria-label={item.title}
                    title={item.title}
                    className="px-1.5 py-1 rounded-md border border-zinc-300 bg-transparent text-[10px] font-bold text-zinc-500 hover:text-indigo-600 hover:border-indigo-400 cursor-pointer"
                    onClick={() =>
                      updateSelectedText(transformTextCase(textInfo.rawText, item.mode), highlightColor)
                    }
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Text color */}
            <div>
              <label className="text-[11px] text-zinc-400 mb-1 block font-medium">Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Text color"
                  className="w-8 h-8 rounded border border-zinc-300 cursor-pointer bg-transparent shrink-0"
                  value={normalizeHexColor((selectedObject as any).fill, '#ffffff')}
                  onChange={(e) => updateSelectedObject({ fill: e.target.value })}
                />
                <input
                  type="text"
                  aria-label="Text color hex"
                  className="flex-1 min-w-0 bg-white border border-zinc-300 rounded-md text-base lg:text-xs text-zinc-700 px-2 py-1.5 outline-none focus:border-indigo-500 font-mono"
                  value={textFillHexDraft}
                  onChange={(e) => {
                    const next = e.target.value;
                    setTextFillHexDraft(next);
                    if (/^#[0-9a-f]{6}$/i.test(next)) {
                      updateSelectedObject({ fill: next });
                    }
                  }}
                  onBlur={() => {
                    if (!/^#[0-9a-f]{6}$/i.test(textFillHexDraft)) {
                      setTextFillHexDraft(activeTextFillHex);
                    }
                  }}
                />
              </div>
            </div>

            {/* Text stroke / outline */}
            <div>
              <label className="text-[11px] text-zinc-400 mb-1 block font-medium">Outline / Stroke</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Text stroke color"
                  className="w-8 h-8 rounded border border-zinc-300 cursor-pointer bg-transparent shrink-0"
                  value={normalizeHexColor((selectedObject as any).stroke, '#000000')}
                  onChange={(e) => updateSelectedObject({ stroke: e.target.value })}
                />
                <input
                  type="number"
                  aria-label="Text stroke width"
                  min={0}
                  max={20}
                  className="w-20 bg-white border border-zinc-300 rounded-md text-base lg:text-xs text-zinc-700 px-2 py-1.5 outline-none focus:border-indigo-500"
                  value={Number((selectedObject as any).strokeWidth || 0)}
                  onChange={(e) =>
                    updateSelectedObject({
                      strokeWidth: Math.max(0, parseInt(e.target.value, 10) || 0),
                      stroke: (selectedObject as any).stroke || '#000000',
                    })
                  }
                />
                <span className="text-[10px] text-zinc-400">px</span>
              </div>
            </div>

            {/* Drop shadow & text background box */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] text-zinc-400 font-medium">Drop Shadow</label>
                <button
                  type="button"
                  aria-label="Toggle text shadow"
                  onClick={() => {
                    const hasShadow = Boolean((selectedObject as any).shadow);
                    updateSelectedObject({
                      shadow: hasShadow
                        ? null
                        : new fabric.Shadow({ color: 'rgba(0,0,0,0.85)', blur: 14, offsetX: 0, offsetY: 4 }),
                    });
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                    (selectedObject as any).shadow
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-zinc-600 border-zinc-300'
                  }`}
                >
                  {(selectedObject as any).shadow ? 'On' : 'Off'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] text-zinc-400 font-medium">Highlight Box</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="Text box background color"
                    className="w-7 h-7 rounded border border-zinc-300 cursor-pointer bg-transparent"
                    value={normalizeHexColor((selectedObject as any).textBackgroundColor, '#000000')}
                    onChange={(e) => updateSelectedObject({ textBackgroundColor: e.target.value })}
                  />
                  <button
                    type="button"
                    aria-label="Toggle text box background"
                    onClick={() => {
                      const hasBg = Boolean((selectedObject as any).textBackgroundColor);
                      updateSelectedObject({ textBackgroundColor: hasBg ? '' : '#000000' });
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                      (selectedObject as any).textBackgroundColor
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-zinc-600 border-zinc-300'
                    }`}
                  >
                    {(selectedObject as any).textBackgroundColor ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            </div>

            {/* Line height */}
            <div>
              <label className="text-[11px] text-zinc-400 mb-1 flex justify-between font-medium">
                Line height
                <span className="text-zinc-600 font-mono">
                  {((selectedObject as any).lineHeight || 1.2).toFixed(1)}
                </span>
              </label>
              <input
                type="range"
                min="0.8"
                max="3"
                step="0.1"
                className="w-full accent-indigo-600"
                value={(selectedObject as any).lineHeight || 1.2}
                onChange={(e) =>
                  updateSelectedObject({
                    lineHeight: parseFloat(e.target.value),
                  })
                }
              />
            </div>

            {/* Letter spacing */}
            <div>
              <label className="text-[11px] text-zinc-400 mb-1 flex justify-between font-medium">
                Letter spacing
                <span className="text-zinc-600 font-mono">
                  {(selectedObject as any).charSpacing || 0}
                </span>
              </label>
              <input
                type="range"
                min="-200"
                max="800"
                step="10"
                className="w-full accent-indigo-600"
                value={(selectedObject as any).charSpacing || 0}
                onChange={(e) =>
                  updateSelectedObject({
                    charSpacing: parseInt(e.target.value, 10),
                  })
                }
              />
            </div>
          </>
        )}

        {/* ── Shape properties ──────────────────────────────────────── */}
        {isShape && (
          <>
            {/* Fill color (gradient overlays stay read-only) */}
            {isGradientShape ? (
              <div>
                <label className="text-[11px] text-zinc-400 mb-1 block font-medium">Fill</label>
                <div className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-[11px] text-zinc-600">
                  Vertical dark gradient
                </div>
              </div>
            ) : (
              <div>
                <label className="text-[11px] text-zinc-400 mb-1 block font-medium">Fill color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Fill color"
                    className="w-8 h-8 rounded border border-zinc-300 cursor-pointer bg-transparent shrink-0"
                    value={normalizeHexColor(selectedObject.fill, '#6366f1')}
                    onChange={(e) => updateSelectedObject({ fill: e.target.value })}
                  />
                  <input
                    type="text"
                    aria-label="Fill color hex"
                    className="flex-1 min-w-0 bg-white border border-zinc-300 rounded-md text-base lg:text-xs text-zinc-700 px-2 py-1.5 outline-none focus:border-indigo-500 font-mono"
                    value={shapeFillHexDraft}
                    onChange={(e) => {
                      const next = e.target.value;
                      setShapeFillHexDraft(next);
                      if (/^#[0-9a-f]{6}$/i.test(next)) {
                        updateSelectedObject({ fill: next });
                      }
                    }}
                    onBlur={() => {
                      if (!/^#[0-9a-f]{6}$/i.test(shapeFillHexDraft)) {
                        setShapeFillHexDraft(activeShapeFillHex);
                      }
                    }}
                  />
                </div>
              </div>
            )}

            {/* Stroke */}
            <div>
              <label className="text-[11px] text-zinc-400 mb-1 block font-medium">Stroke</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Stroke color"
                  className="w-8 h-8 rounded border border-zinc-300 cursor-pointer bg-transparent shrink-0"
                  value={normalizeHexColor(selectedObject.stroke, '#000000')}
                  onChange={(e) => updateSelectedObject({ stroke: e.target.value })}
                />
                <input
                  type="number"
                  className="w-20 bg-white border border-zinc-300 rounded-md text-base lg:text-xs text-zinc-700 px-2 py-1.5 outline-none focus:border-indigo-500"
                  value={selectedObject.strokeWidth || 0}
                  min={0}
                  placeholder="Width"
                  onChange={(e) =>
                    updateSelectedObject({
                      strokeWidth: parseInt(e.target.value, 10) || 0,
                    })
                  }
                />
              </div>
            </div>

            {/* Border radius (for rect) */}
            {selectedObject instanceof fabric.Rect && (
              <div>
                <label className="text-[11px] text-zinc-400 mb-1 flex justify-between font-medium">
                  Border radius
                  <span className="text-zinc-600 font-mono">
                    {(selectedObject as any).rx || 0}px
                  </span>
                </label>
                <input
                  type="range"
                  min="0"
                  max="100"
                  className="w-full accent-indigo-600"
                  value={(selectedObject as any).rx || 0}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    updateSelectedObject({ rx: val, ry: val });
                  }}
                />
              </div>
            )}
          </>
        )}

        {/* ── Image properties ──────────────────────────────────────── */}
        {isImage && (
          <>
            <div>
              <label className="text-[11px] text-zinc-400 mb-1 block font-medium">
                Replace image
              </label>
              <button
                type="button"
                className="w-full p-2 rounded-md text-xs font-semibold border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-all cursor-pointer"
                onClick={() => {
                  if (assetPickerOpen) {
                    setAssetPickerOpen(false);
                    setAssetOptions([]);
                    setAssetsLoading(false);
                  } else {
                    setAssetOptions([]);
                    setAssetsLoading(true);
                    setAssetPickerOpen(true);
                  }
                }}
              >
                {assetPickerOpen ? 'Close Assets' : 'Replace from Assets'}
              </button>

              {assetPickerOpen && (
                <div className="mt-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2">
                  {assetsLoading ? (
                    <p className="text-[11px] text-zinc-500 py-3 text-center">Loading assets…</p>
                  ) : assetOptions.length === 0 ? (
                    <p className="text-[11px] text-zinc-500 py-3 text-center">
                      No assets available. Upload an image or paste a URL.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-0.5">
                      {assetOptions.map((option) => (
                        <button
                          key={option.url}
                          type="button"
                          data-testid="asset-option"
                          data-asset-url={option.url}
                          aria-label={`Use ${option.label}`}
                          className="group rounded-md border border-zinc-200 bg-white overflow-hidden text-left cursor-pointer hover:border-indigo-500 transition-all"
                          onClick={() => {
                            void applyReplacementUrl(option.url, { closePicker: true });
                          }}
                        >
                          <div className="w-full aspect-[4/5] bg-zinc-100 overflow-hidden">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={option.url}
                              alt={option.label}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                          </div>
                          <span className="block px-1.5 py-1 text-[9px] text-zinc-600 truncate">
                            {option.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="mt-2 flex gap-1.5">
                <button
                  type="button"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 p-2 rounded-md text-xs font-medium border border-zinc-300 bg-white text-zinc-700 hover:border-indigo-500 hover:text-indigo-600 transition-all cursor-pointer disabled:opacity-50"
                  onClick={() => uploadInputRef.current?.click()}
                  disabled={imageUploading}
                >
                  <Upload size={13} />
                  {imageUploading ? 'Uploading…' : 'Upload'}
                </button>
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  aria-label="Upload replacement image"
                  onChange={(e) => void handleImageUpload(e.target.files)}
                />
              </div>

              <div className="mt-2 flex gap-1.5">
                <input
                  type="url"
                  aria-label="Image URL"
                  placeholder="Paste image URL…"
                  className="flex-1 min-w-0 bg-white border border-zinc-300 rounded-md text-base lg:text-[11px] text-zinc-700 px-2 py-1.5 outline-none focus:border-indigo-500"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && urlInput.trim()) {
                      void applyReplacementUrl(urlInput, { clearUrl: true });
                    }
                  }}
                />
                <button
                  type="button"
                  className="px-2 py-1.5 rounded-md text-[11px] font-semibold border border-zinc-300 bg-white text-zinc-700 hover:border-indigo-500 hover:text-indigo-600 cursor-pointer"
                  onClick={() => {
                    if (!urlInput.trim()) return;
                    void applyReplacementUrl(urlInput, { clearUrl: true });
                  }}
                >
                  Use URL
                </button>
              </div>
              {imageError && <p className="mt-1 text-[10px] text-red-500">{imageError}</p>}
            </div>

            {/* Fit modes */}
            <div>
              <label className="text-[11px] text-zinc-400 mb-1 block font-medium">Fit</label>
              <div className="grid grid-cols-3 gap-1">
                {[
                  { value: 'cover' as const, label: 'Cover', title: 'Cover — fill the frame and crop' },
                  { value: 'contain' as const, label: 'Fit', title: 'Fit — contain the whole image' },
                  { value: 'fill' as const, label: 'Stretch', title: 'Stretch — fill and distort' },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    title={option.title}
                    aria-pressed={imageFitMode === option.value}
                    className={`p-1.5 rounded-md text-[11px] font-medium border cursor-pointer transition-all ${
                      imageFitMode === option.value
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-600'
                        : 'bg-transparent border-zinc-300 text-zinc-500 hover:text-zinc-800'
                    }`}
                    onClick={() => setSelectedImageFit(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Circular mask toggle */}
            <div className="flex items-center justify-between">
              <label className="text-[11px] text-zinc-400 font-medium">Circle Mask</label>
              <button
                type="button"
                aria-label="Toggle circle mask"
                onClick={toggleSelectedImageCircleMask}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-all ${
                  hasCircularCrop
                    ? 'bg-indigo-50 border-indigo-500 text-indigo-600'
                    : 'bg-white border-zinc-300 text-zinc-600 hover:border-indigo-400'
                }`}
              >
                <Circle size={12} />
                {hasCircularCrop ? 'Circle On' : 'Make Circle'}
              </button>
            </div>

            {/* Image Filters */}
            <div className="flex flex-col gap-2 border-t border-zinc-100 pt-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] text-zinc-400 font-medium">Color Adjustments</label>
                <button
                  type="button"
                  aria-label="Reset image filters"
                  onClick={() => setSelectedImageFilters({ brightness: 0, contrast: 0, saturation: 0 })}
                  className="inline-flex items-center gap-0.5 text-[10px] text-zinc-400 hover:text-indigo-600 bg-transparent border-none cursor-pointer"
                >
                  <RotateCcw size={10} />
                  Reset
                </button>
              </div>
              <label className="text-[10px] text-zinc-400 flex justify-between">
                Brightness
                <span className="font-mono text-zinc-600">
                  {Math.round(Number(imageAny?.imageBrightness ?? 0) * 100)}%
                </span>
              </label>
              <input
                type="range"
                aria-label="Image brightness"
                min="-0.5"
                max="0.5"
                step="0.05"
                className="w-full accent-indigo-600"
                value={Number(imageAny?.imageBrightness ?? 0)}
                onChange={(e) => setSelectedImageFilters({ brightness: parseFloat(e.target.value) })}
              />
              <label className="text-[10px] text-zinc-400 flex justify-between">
                Contrast
                <span className="font-mono text-zinc-600">
                  {Math.round(Number(imageAny?.imageContrast ?? 0) * 100)}%
                </span>
              </label>
              <input
                type="range"
                aria-label="Image contrast"
                min="-0.5"
                max="0.5"
                step="0.05"
                className="w-full accent-indigo-600"
                value={Number(imageAny?.imageContrast ?? 0)}
                onChange={(e) => setSelectedImageFilters({ contrast: parseFloat(e.target.value) })}
              />
              <label className="text-[10px] text-zinc-400 flex justify-between">
                Saturation
                <span className="font-mono text-zinc-600">
                  {Math.round(Number(imageAny?.imageSaturation ?? 0) * 100)}%
                </span>
              </label>
              <input
                type="range"
                aria-label="Image saturation"
                min="-1"
                max="1"
                step="0.05"
                className="w-full accent-indigo-600"
                value={Number(imageAny?.imageSaturation ?? 0)}
                onChange={(e) => setSelectedImageFilters({ saturation: parseFloat(e.target.value) })}
              />
            </div>

            {/* Circular border controls */}
            {hasCircularCrop && (
              <div>
                <label className="text-[11px] text-zinc-400 mb-1 block font-medium">
                  Circular border
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Border color"
                    className="w-8 h-8 rounded border border-zinc-300 cursor-pointer bg-transparent shrink-0"
                    value={normalizeHexColor(imageBorderColor, '#ffffff')}
                    onChange={(e) => setSelectedImageBorder({ color: e.target.value })}
                  />
                  <input
                    type="number"
                    aria-label="Border width"
                    min={0}
                    max={40}
                    className="w-20 bg-white border border-zinc-300 rounded-md text-base lg:text-xs text-zinc-700 px-2 py-1.5 outline-none focus:border-indigo-500"
                    value={imageBorderWidth}
                    onChange={(e) =>
                      setSelectedImageBorder({ width: Math.max(0, parseInt(e.target.value, 10) || 0) })
                    }
                  />
                  <span className="text-[10px] text-zinc-400">px</span>
                </div>
              </div>
            )}

            {/* Flip */}
            <div>
              <label className="text-[11px] text-zinc-400 mb-1 block font-medium">Flip</label>
              <div className="flex gap-1">
                <button
                  type="button"
                  aria-label="Flip horizontal"
                  className={`p-1.5 rounded-md border cursor-pointer transition-all ${
                    selectedObject.flipX
                      ? 'bg-indigo-50 border-indigo-500 text-indigo-600'
                      : 'bg-transparent border-zinc-300 text-zinc-400 hover:text-zinc-800'
                  }`}
                  onClick={() => updateSelectedObject({ flipX: !selectedObject.flipX })}
                  title="Flip Horizontal"
                >
                  <FlipHorizontal size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Flip vertical"
                  className={`p-1.5 rounded-md border cursor-pointer transition-all ${
                    selectedObject.flipY
                      ? 'bg-indigo-50 border-indigo-500 text-indigo-600'
                      : 'bg-transparent border-zinc-300 text-zinc-400 hover:text-zinc-800'
                  }`}
                  onClick={() => updateSelectedObject({ flipY: !selectedObject.flipY })}
                  title="Flip Vertical"
                >
                  <FlipVertical size={14} />
                </button>
              </div>
            </div>
          </>
        )}

        {/* ── Common: Align on Canvas ──────────────────────────────── */}
        <div>
          <label className="text-[11px] text-zinc-400 mb-1 block font-medium">Align to Canvas</label>
          <div className="grid grid-cols-6 gap-1">
            {(
              [
                { id: 'left' as const, label: 'L', title: 'Align left' },
                { id: 'center-h' as const, label: 'CH', title: 'Center horizontally' },
                { id: 'right' as const, label: 'R', title: 'Align right' },
                { id: 'top' as const, label: 'T', title: 'Align top' },
                { id: 'center-v' as const, label: 'CV', title: 'Center vertically' },
                { id: 'bottom' as const, label: 'B', title: 'Align bottom' },
              ]
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                aria-label={btn.title}
                title={btn.title}
                onClick={() => alignSelected(btn.id)}
                className="py-1 rounded border border-zinc-200 bg-zinc-50 hover:border-indigo-400 hover:bg-indigo-50 text-[10px] font-bold text-zinc-600 cursor-pointer"
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── Common: Opacity ───────────────────────────────────────── */}
        <div>
          <label className="text-[11px] text-zinc-400 mb-1 flex justify-between font-medium">
            Opacity
            <span className="text-zinc-600 font-mono">
              {Math.round((selectedObject.opacity ?? 1) * 100)}%
            </span>
          </label>
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            className="w-full accent-indigo-600"
            value={selectedObject.opacity ?? 1}
            onChange={(e) =>
              updateSelectedObject({
                opacity: parseFloat(e.target.value),
              })
            }
          />
        </div>
      </div>
    </aside>
  );
}
