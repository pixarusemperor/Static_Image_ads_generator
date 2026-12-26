'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import * as fabric from 'fabric';
import type { Template } from '../types';
import type { AdElementKind, EditorLayer } from '../context';
import { loadBrowserFontFamily, loadCanvasFontFamilies } from '@/utils/browser-fonts';
import {
  computeExportMultiplier,
  isEditableKeyboardTarget,
  withPlatePreviewParam,
} from '@/core/layers/studio-utils';
import {
  applyImageFitToObject,
  applyStudioImageFits,
  bindLegacyHelperParents,
  createLayerId,
  ensureLayerId,
  getAttachedHelpers,
  isHelperLayer,
  normalizeStudioObjects,
  readTransformSnapshot,
  StudioImageFit,
  syncParentTransform,
  TransformSnapshot,
} from '@/core/layers/fabric-fit';
import { fabricTextToMarkup, parseHighlightForFabric } from '@/core/layers/text';

(fabric.FabricObject as unknown as { customProperties: string[] }).customProperties = [
  'role',
  'name',
  'layerId',
  'helperParentId',
  'fitBox',
  'imageFit',
  'rawText',
  'highlightColor',
  'locked',
  'borderColor',
  'borderWidth',
  'imageBrightness',
  'imageContrast',
  'imageSaturation',
];

function isTextObject(obj: fabric.FabricObject | undefined | null): obj is fabric.Textbox | fabric.IText {
  return Boolean(obj && (obj instanceof fabric.Textbox || obj instanceof fabric.IText));
}

function syncTextMarkup(obj: fabric.FabricObject | undefined | null): void {
  if (!isTextObject(obj)) return;
  const objAny = obj as any;
  const restored = fabricTextToMarkup(
    String(objAny.text || ''),
    objAny.styles,
    objAny.highlightColor || '#E50914'
  );
  objAny.rawText = restored.rawText;
  objAny.highlightColor = restored.highlightColor;
}

const MAX_HISTORY = 50;

const TEXT_PRESETS = {
  heading: { text: 'Add a heading', fontSize: 48, fontWeight: '700', fontFamily: 'Montserrat' },
  subheading: { text: 'Add a subheading', fontSize: 32, fontWeight: '500', fontFamily: 'Inter' },
  body: { text: 'Add body text', fontSize: 18, fontWeight: '400', fontFamily: 'Inter' },
} as const;

const SHAPE_DEFAULTS = {
  fill: '#6366f1',
  stroke: '',
  strokeWidth: 0,
  opacity: 1,
};

interface CanvasHistory {
  entries: string[];
  index: number;
}

function isLayerLocked(obj: fabric.FabricObject): boolean {
  const objAny = obj as any;
  return objAny.locked === true || obj.selectable === false || obj.evented === false;
}

function buildLayers(canvas: fabric.Canvas | null): EditorLayer[] {
  if (!canvas) return [];
  const objects = canvas.getObjects();
  bindLegacyHelperParents(objects);
  const activeObject = canvas.getActiveObject() ?? null;
  return objects
    .map((obj, index) => {
      const objAny = obj as any;
      const role = typeof objAny.role === 'string' ? objAny.role : '';
      if (isHelperLayer(obj, objects)) return null;
      return {
        index,
        name: String(objAny.name || role || obj.type || 'Layer'),
        role,
        type: String(obj.type || 'object'),
        visible: obj.visible !== false,
        locked: isLayerLocked(obj),
        isFade: role === 'fade-baked',
        active: obj === activeObject,
      };
    })
    .filter((layer): layer is EditorLayer => Boolean(layer))
    .reverse();
}

interface CanvasLoadTask {
  canvas: fabric.Canvas;
  parsed: unknown;
  options?: {
    applyImageFits?: boolean;
    resetHistory?: boolean;
    historyIndex?: number;
    onLoaded?: () => void;
  };
  seq: number;
}

export function useCanvasState() {
  const canvasMapRef = useRef<Map<string, fabric.Canvas>>(new Map());
  const historyMapRef = useRef<Map<string, CanvasHistory>>(new Map());
  const [activeCanvasId, setActiveCanvasId] = useState<string | null>(null);
  const activeCanvasIdRef = useRef<string | null>(null);
  const [selectedObject, setSelectedObject] = useState<fabric.FabricObject | null>(null);
  const [canvasWidth, setCanvasWidth] = useState(1080);
  const [canvasHeight, setCanvasHeight] = useState(1080);
  const [zoom, setZoom] = useState(0.58);
  const [fitScale, setFitScale] = useState(0.58);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [fadeBaked, setFadeBaked] = useState(false);
  const [fadeOpacity, setFadeOpacityState] = useState(1);
  const [canvasLoading, setCanvasLoading] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [layers, setLayers] = useState<EditorLayer[]>([]);
  const isRestoringRef = useRef<Set<string>>(new Set());
  const canvasLoadSeqRef = useRef<Map<string, number>>(new Map());
  const activeCanvasLoadsRef = useRef<Set<string>>(new Set());
  const pendingCanvasLoadsRef = useRef<Map<string, CanvasLoadTask>>(new Map());
  const committedHistoryIndexRef = useRef<Map<string, number>>(new Map());
  const transformSnapshotsRef = useRef<WeakMap<object, TransformSnapshot>>(new WeakMap());
  const sliderHistoryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSliderHistoryPageRef = useRef<string | null>(null);

  // Helper to get the active canvas
  const getActiveCanvas = useCallback((): fabric.Canvas | null => {
    const id = activeCanvasIdRef.current;
    if (!id) return null;
    return canvasMapRef.current.get(id) ?? null;
  }, []);

  const bumpLayers = useCallback(() => {
    const id = activeCanvasIdRef.current;
    setLayers(buildLayers(id ? canvasMapRef.current.get(id) ?? null : null));
  }, []);

  const syncFadeBaked = useCallback((canvas: fabric.Canvas | null) => {
    const fadeObj = canvas?.getObjects().find((obj) => (obj as any).role === 'fade-baked');
    setFadeBaked(Boolean(fadeObj));
    setFadeOpacityState(fadeObj ? (typeof fadeObj.opacity === 'number' ? fadeObj.opacity : 1) : 1);
  }, []);

  const captureObjectSnapshot = useCallback((obj: fabric.FabricObject | undefined | null) => {
    if (!obj) return;
    transformSnapshotsRef.current.set(obj, readTransformSnapshot(obj));
  }, []);

  const captureCanvasSnapshots = useCallback((canvas: fabric.Canvas) => {
    canvas.getObjects().forEach((obj) => {
      transformSnapshotsRef.current.set(obj, readTransformSnapshot(obj));
    });
  }, []);

  const syncTransformDerivedState = useCallback(
    (canvas: fabric.Canvas, target: fabric.FabricObject | undefined) => {
      if (!target) return;
      const objects = canvas.getObjects();
      bindLegacyHelperParents(objects);
      const prev = transformSnapshotsRef.current.get(target);
      if (!prev) {
        transformSnapshotsRef.current.set(target, readTransformSnapshot(target));
        return;
      }

      const helpers = getAttachedHelpers(target, objects);
      const next = syncParentTransform(target, prev, helpers);
      for (const helper of helpers) {
        transformSnapshotsRef.current.set(helper, readTransformSnapshot(helper));
      }
      transformSnapshotsRef.current.set(target, next);
    },
    []
  );

  // Update undo/redo state for active canvas
  const updateUndoRedoState = useCallback((pageId: string) => {
    if (pageId !== activeCanvasIdRef.current) return;
    const hist = historyMapRef.current.get(pageId);
    if (!hist) {
      setCanUndo(false);
      setCanRedo(false);
      return;
    }
    setCanUndo(hist.index > 0);
    setCanRedo(hist.index < hist.entries.length - 1);
  }, []);

  const clearPendingSliderHistory = useCallback((pageId?: string) => {
    if (!sliderHistoryTimerRef.current) return;
    if (!pageId || pendingSliderHistoryPageRef.current === pageId) {
      clearTimeout(sliderHistoryTimerRef.current);
      sliderHistoryTimerRef.current = null;
      pendingSliderHistoryPageRef.current = null;
    }
  }, []);

  const saveHistory = useCallback((pageId: string) => {
    clearPendingSliderHistory(pageId);
    if (isRestoringRef.current.has(pageId)) return;
    const canvas = canvasMapRef.current.get(pageId);
    if (!canvas) return;
    const json = JSON.stringify(canvas.toJSON());
    let hist = historyMapRef.current.get(pageId);
    if (!hist) {
      hist = { entries: [], index: -1 };
      historyMapRef.current.set(pageId, hist);
    }
    // Truncate forward history
    hist.entries = hist.entries.slice(0, hist.index + 1);
    hist.entries.push(json);
    if (hist.entries.length > MAX_HISTORY) {
      hist.entries.shift();
    } else {
      hist.index = hist.entries.length - 1;
    }
    committedHistoryIndexRef.current.set(pageId, hist.index);
    updateUndoRedoState(pageId);
  }, [clearPendingSliderHistory, updateUndoRedoState]);

  const scheduleHistorySave = useCallback(
    (pageId: string) => {
      if (pendingSliderHistoryPageRef.current && pendingSliderHistoryPageRef.current !== pageId) {
        saveHistory(pendingSliderHistoryPageRef.current);
      }
      clearPendingSliderHistory();
      pendingSliderHistoryPageRef.current = pageId;
      sliderHistoryTimerRef.current = setTimeout(() => {
        sliderHistoryTimerRef.current = null;
        const targetPageId = pendingSliderHistoryPageRef.current;
        pendingSliderHistoryPageRef.current = null;
        if (targetPageId) saveHistory(targetPageId);
      }, 250);
    },
    [clearPendingSliderHistory, saveHistory]
  );

  useEffect(() => {
    return () => {
      clearPendingSliderHistory();
    };
  }, [clearPendingSliderHistory]);

  const runInHistoryTransaction = useCallback(
    (pageId: string, canvas: fabric.Canvas, fn: () => void) => {
      const wasRestoring = isRestoringRef.current.has(pageId);
      isRestoringRef.current.add(pageId);
      try {
        fn();
      } finally {
        if (!wasRestoring) isRestoringRef.current.delete(pageId);
      }
      canvas.requestRenderAll();
      if (!wasRestoring) {
        saveHistory(pageId);
        bumpLayers();
      }
    },
    [saveHistory, bumpLayers]
  );

  const seedInitialHistory = useCallback(
    (pageId: string, canvas: fabric.Canvas) => {
      if (canvasMapRef.current.get(pageId) !== canvas) return;
      if (historyMapRef.current.has(pageId)) return;
      captureCanvasSnapshots(canvas);
      const json = JSON.stringify(canvas.toJSON());
      historyMapRef.current.set(pageId, { entries: [json], index: 0 });
      committedHistoryIndexRef.current.set(pageId, 0);
      updateUndoRedoState(pageId);
      if (activeCanvasIdRef.current === pageId) {
        syncFadeBaked(canvas);
        bumpLayers();
      }
    },
    [captureCanvasSnapshots, updateUndoRedoState, syncFadeBaked, bumpLayers]
  );

  const runCanvasLoad = useCallback(
    (
      pageId: string,
      canvas: fabric.Canvas,
      json: string,
      options?: {
        applyImageFits?: boolean;
        resetHistory?: boolean;
        historyIndex?: number;
        onLoaded?: () => void;
      }
    ): boolean => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch {
        return false;
      }

      const seq = (canvasLoadSeqRef.current.get(pageId) ?? 0) + 1;
      canvasLoadSeqRef.current.set(pageId, seq);
      if (options?.resetHistory) {
        clearPendingSliderHistory(pageId);
      }
      isRestoringRef.current.add(pageId);
      if (activeCanvasIdRef.current === pageId) setCanvasLoading(true);

      if (activeCanvasLoadsRef.current.has(pageId)) {
        pendingCanvasLoadsRef.current.set(pageId, { canvas, parsed, options, seq });
        return true;
      }

      const start = (task: CanvasLoadTask) => {
        activeCanvasLoadsRef.current.add(pageId);
        const advancePending = (): boolean => {
          const pending = pendingCanvasLoadsRef.current.get(pageId);
          if (!pending) return false;
          pendingCanvasLoadsRef.current.delete(pageId);
          if (
            canvasLoadSeqRef.current.get(pageId) === pending.seq &&
            canvasMapRef.current.get(pageId) === pending.canvas
          ) {
            start(pending);
          }
          return true;
        };

        task.canvas
          .loadFromJSON(task.parsed as Record<string, unknown>)
          .then(() => {
            if (canvasMapRef.current.get(pageId) !== task.canvas) return;
            activeCanvasLoadsRef.current.delete(pageId);
            if (!task.options?.resetHistory && pendingCanvasLoadsRef.current.has(pageId)) {
              if (typeof task.options?.historyIndex === 'number') {
                const hist = historyMapRef.current.get(pageId);
                if (
                  hist &&
                  task.options.historyIndex >= 0 &&
                  task.options.historyIndex < hist.entries.length
                ) {
                  committedHistoryIndexRef.current.set(pageId, task.options.historyIndex);
                }
              }
              if (advancePending()) return;
            }
            if (!task.options?.resetHistory && canvasLoadSeqRef.current.get(pageId) !== task.seq) {
              return;
            }
            normalizeStudioObjects(task.canvas);
            if (task.options?.applyImageFits) {
              applyStudioImageFits(task.canvas);
            }
            captureCanvasSnapshots(task.canvas);
            task.options?.onLoaded?.();
            if (task.options?.resetHistory) {
              historyMapRef.current.set(pageId, {
                entries: [JSON.stringify(task.canvas.toJSON())],
                index: 0,
              });
              committedHistoryIndexRef.current.set(pageId, 0);
              const pending = pendingCanvasLoadsRef.current.get(pageId);
              if (pending && typeof pending.options?.historyIndex === 'number') {
                pendingCanvasLoadsRef.current.delete(pageId);
              } else if (advancePending()) {
                return;
              }
            } else if (typeof task.options?.historyIndex === 'number') {
              const hist = historyMapRef.current.get(pageId);
              if (
                hist &&
                task.options.historyIndex >= 0 &&
                task.options.historyIndex < hist.entries.length
              ) {
                hist.index = task.options.historyIndex;
                committedHistoryIndexRef.current.set(pageId, task.options.historyIndex);
              }
            }
            task.canvas.requestRenderAll();
            isRestoringRef.current.delete(pageId);
            updateUndoRedoState(pageId);
            if (activeCanvasIdRef.current === pageId) {
              setCanvasLoading(false);
              syncFadeBaked(task.canvas);
            }
            bumpLayers();
            void loadCanvasFontFamilies(task.canvas);
          })
          .catch(() => {
            if (canvasMapRef.current.get(pageId) !== task.canvas) return;
            activeCanvasLoadsRef.current.delete(pageId);
            if (advancePending()) return;
            if (canvasLoadSeqRef.current.get(pageId) !== task.seq) return;
            isRestoringRef.current.delete(pageId);
            if (activeCanvasIdRef.current === pageId) setCanvasLoading(false);
            const hist = historyMapRef.current.get(pageId);
            if (task.options?.resetHistory && !hist) {
              seedInitialHistory(pageId, task.canvas);
              return;
            }
            const committed = committedHistoryIndexRef.current.get(pageId);
            if (hist && typeof committed === 'number' && committed >= 0 && committed < hist.entries.length) {
              hist.index = committed;
            }
            updateUndoRedoState(pageId);
            if (activeCanvasIdRef.current === pageId) {
              syncFadeBaked(task.canvas);
              bumpLayers();
            }
          });
      };

      start({ canvas, parsed, options, seq });
      return true;
    },
    [captureCanvasSnapshots, syncFadeBaked, updateUndoRedoState, bumpLayers, seedInitialHistory]
  );

  const registerCanvas = useCallback((pageId: string, canvas: fabric.Canvas, initialJson?: string) => {
    canvasMapRef.current.set(pageId, canvas);

    // Selection events
    canvas.on('selection:created', (e) => {
      if (activeCanvasIdRef.current === pageId) {
        const selected = e.selected?.[0] ?? null;
        if (selected) ensureLayerId(selected);
        captureObjectSnapshot(selected);
        setSelectedObject(selected);
        bumpLayers();
      }
    });
    canvas.on('selection:updated', (e) => {
      if (activeCanvasIdRef.current === pageId) {
        const selected = e.selected?.[0] ?? null;
        if (selected) ensureLayerId(selected);
        captureObjectSnapshot(selected);
        setSelectedObject(selected);
        bumpLayers();
      }
    });
    canvas.on('selection:cleared', () => {
      if (activeCanvasIdRef.current === pageId) {
        setSelectedObject(null);
        bumpLayers();
      }
    });

    // Transform & helper sync events
    canvas.on('object:moving', (e) => {
      syncTransformDerivedState(canvas, e.target);
    });
    canvas.on('object:scaling', (e) => {
      syncTransformDerivedState(canvas, e.target);
    });
    canvas.on('object:rotating', (e) => {
      syncTransformDerivedState(canvas, e.target);
    });

    // Text inline edit sync events
    canvas.on('text:changed', (e) => {
      syncTextMarkup(e.target);
      captureObjectSnapshot(e.target);
      if (activeCanvasIdRef.current === pageId && e.target && canvas.getActiveObject() === e.target) {
        setSelectedObject(
          Object.assign(Object.create(Object.getPrototypeOf(e.target)), e.target) as fabric.FabricObject
        );
      }
    });
    canvas.on('text:editing:exited', (e) => {
      syncTextMarkup(e.target);
      captureObjectSnapshot(e.target);
      saveHistory(pageId);
      if (activeCanvasIdRef.current === pageId && e.target && canvas.getActiveObject() === e.target) {
        setSelectedObject(
          Object.assign(Object.create(Object.getPrototypeOf(e.target)), e.target) as fabric.FabricObject
        );
      }
      bumpLayers();
    });

    // History events
    canvas.on('object:added', (e) => {
      captureObjectSnapshot(e.target);
      saveHistory(pageId);
      bumpLayers();
    });
    canvas.on('object:modified', (e) => {
      syncTransformDerivedState(canvas, e.target);
      syncTextMarkup(e.target);
      saveHistory(pageId);
      bumpLayers();
    });
    canvas.on('object:removed', () => {
      saveHistory(pageId);
      bumpLayers();
    });

    if (initialJson && initialJson !== '{}') {
      const started = runCanvasLoad(pageId, canvas, initialJson, {
        applyImageFits: true,
        resetHistory: true,
      });
      if (!started) {
        seedInitialHistory(pageId, canvas);
      }
    } else {
      seedInitialHistory(pageId, canvas);
    }
  }, [captureObjectSnapshot, syncTransformDerivedState, saveHistory, bumpLayers, runCanvasLoad, seedInitialHistory]);

  const unregisterCanvas = useCallback((pageId: string) => {
    clearPendingSliderHistory(pageId);
    canvasMapRef.current.delete(pageId);
    historyMapRef.current.delete(pageId);
    committedHistoryIndexRef.current.delete(pageId);
    canvasLoadSeqRef.current.delete(pageId);
    activeCanvasLoadsRef.current.delete(pageId);
    pendingCanvasLoadsRef.current.delete(pageId);
    isRestoringRef.current.delete(pageId);
  }, [clearPendingSliderHistory]);

  const setActiveCanvas = useCallback((pageId: string) => {
    const prevId = activeCanvasIdRef.current;
    if (prevId === pageId) return;

    // Clear selection on previous canvas
    if (prevId) {
      const prevCanvas = canvasMapRef.current.get(prevId);
      if (prevCanvas) {
        prevCanvas.discardActiveObject();
        prevCanvas.requestRenderAll();
      }
    }

    activeCanvasIdRef.current = pageId;
    setActiveCanvasId(pageId);
    setSelectedObject(null);
    setCanvasLoading(activeCanvasLoadsRef.current.has(pageId));
    syncFadeBaked(canvasMapRef.current.get(pageId) ?? null);
    updateUndoRedoState(pageId);
    bumpLayers();
  }, [syncFadeBaked, updateUndoRedoState, bumpLayers]);

  // ── Text ────────────────────────────────────────────────────────────

  const addText = useCallback(
    (preset: 'heading' | 'subheading' | 'body') => {
      const canvas = getActiveCanvas();
      if (!canvas) return;
      const cfg = TEXT_PRESETS[preset];
      const text = new fabric.Textbox(cfg.text, {
        left: canvasWidth / 2 - 200,
        top: canvasHeight / 2 - 30,
        width: 400,
        fontSize: cfg.fontSize,
        fontWeight: cfg.fontWeight,
        fontFamily: cfg.fontFamily,
        fill: '#ffffff',
        textAlign: 'center',
        editable: true,
      });
      void loadBrowserFontFamily(cfg.fontFamily).then(() => {
        text.set({ dirty: true });
        if (typeof text.initDimensions === 'function') text.initDimensions();
        text.setCoords();
        canvas.requestRenderAll();
      });
      canvas.add(text);
      canvas.setActiveObject(text);
      canvas.requestRenderAll();
    },
    [getActiveCanvas, canvasWidth, canvasHeight]
  );

  // ── Shapes ──────────────────────────────────────────────────────────

  const addShape = useCallback(
    (type: 'rect' | 'circle' | 'line' | 'triangle') => {
      const canvas = getActiveCanvas();
      if (!canvas) return;
      let obj: fabric.FabricObject;
      const cx = canvasWidth / 2;
      const cy = canvasHeight / 2;

      switch (type) {
        case 'rect':
          obj = new fabric.Rect({
            left: cx - 75,
            top: cy - 75,
            width: 150,
            height: 150,
            rx: 8,
            ry: 8,
            ...SHAPE_DEFAULTS,
          });
          break;
        case 'circle':
          obj = new fabric.Circle({
            left: cx - 60,
            top: cy - 60,
            radius: 60,
            ...SHAPE_DEFAULTS,
          });
          break;
        case 'triangle':
          obj = new fabric.Triangle({
            left: cx - 60,
            top: cy - 60,
            width: 120,
            height: 120,
            ...SHAPE_DEFAULTS,
          });
          break;
        case 'line':
          obj = new fabric.Line([cx - 100, cy, cx + 100, cy], {
            stroke: '#6366f1',
            strokeWidth: 3,
            fill: '',
          });
          break;
        default:
          return;
      }
      canvas.add(obj);
      canvas.setActiveObject(obj);
      canvas.requestRenderAll();
    },
    [getActiveCanvas, canvasWidth, canvasHeight]
  );

  // ── Images ──────────────────────────────────────────────────────────

  const addImage = useCallback(
    async (rawUrl: string) => {
      const canvas = getActiveCanvas();
      if (!canvas) return;
      const url = withPlatePreviewParam(rawUrl);
      try {
        const img = await fabric.FabricImage.fromURL(url, { crossOrigin: 'anonymous' });
        const scale = Math.min(
          (canvasWidth * 0.6) / (img.width || 1),
          (canvasHeight * 0.6) / (img.height || 1),
          1
        );
        const w = Math.round((img.width || 0) * scale);
        const h = Math.round((img.height || 0) * scale);
        img.set({
          left: canvasWidth / 2 - w / 2,
          top: canvasHeight / 2 - h / 2,
          scaleX: scale,
          scaleY: scale,
          role: 'image',
          name: 'Image',
          layerId: createLayerId('image'),
          imageFit: 'cover',
          fitBox: {
            left: canvasWidth / 2 - w / 2,
            top: canvasHeight / 2 - h / 2,
            width: Math.max(1, w),
            height: Math.max(1, h),
          },
        } as any);
        canvas.add(img);
        canvas.setActiveObject(img);
        canvas.requestRenderAll();
      } catch (e) {
        console.error('Failed to load image:', e);
      }
    },
    [getActiveCanvas, canvasWidth, canvasHeight]
  );

  // ── Meta Ad Markup Elements ─────────────────────────────────────────

  const addFadeOverlay = useCallback((initialOpacity = 1) => {
    const canvas = getActiveCanvas();
    const pageId = activeCanvasIdRef.current;
    if (!canvas || !pageId) return;
    if (canvas.getObjects().some((obj) => (obj as any).role === 'fade-baked')) return;
    const fadeHeight = Math.round(canvasHeight * 0.55);
    const clampedOpacity = Math.max(0, Math.min(1, initialOpacity));
    const rect = new fabric.Rect({
      left: 0,
      top: canvasHeight - fadeHeight,
      width: canvasWidth,
      height: fadeHeight,
      opacity: clampedOpacity,
      selectable: false,
      evented: false,
      fill: new fabric.Gradient({
        type: 'linear',
        gradientUnits: 'pixels',
        coords: { x1: 0, y1: fadeHeight, x2: 0, y2: 0 },
        colorStops: [
          { offset: 0, color: '#000000', opacity: 0.98 },
          { offset: 0.38, color: '#000000', opacity: 0.92 },
          { offset: 0.68, color: '#000000', opacity: 0.58 },
          { offset: 1, color: '#000000', opacity: 0 },
        ],
      }),
    });
    (rect as any).role = 'fade-baked';
    (rect as any).name = 'Dark Fade Overlay';
    (rect as any).locked = true;
    runInHistoryTransaction(pageId, canvas, () => {
      canvas.add(rect);
      const objects = canvas.getObjects();
      if (objects.length > 1 && typeof (canvas as any).moveObjectTo === 'function') {
        (canvas as any).moveObjectTo(rect, Math.min(1, objects.length - 1));
      }
    });
    setFadeBaked(true);
    setFadeOpacityState(clampedOpacity);
  }, [getActiveCanvas, canvasWidth, canvasHeight, runInHistoryTransaction]);

  const addAdElement = useCallback(
    (kind: AdElementKind) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      if (!canvas || !pageId) return;
      const cx = canvasWidth / 2;
      const cy = canvasHeight / 2;

      if (kind === 'dark-scrim') {
        addFadeOverlay(1);
        return;
      }

      if (kind === 'red-circle') {
        // Hand-drawn slightly irregular red marker ring for pattern-interrupt callouts.
        const circle = new fabric.Path(
          'M 120 12 C 195 2, 244 48, 238 118 C 232 188, 178 232, 108 228 C 36 224, -2 174, 8 106 C 18 38, 68 8, 134 18',
          {
            left: cx - 125,
            top: cy - 120,
            fill: 'transparent',
            stroke: '#E50914',
            strokeWidth: 10,
            strokeLineCap: 'round',
            strokeLineJoin: 'round',
            role: 'markup-circle',
            name: 'Red Circle',
            layerId: createLayerId('markup-circle'),
          } as any
        );
        canvas.add(circle);
        canvas.setActiveObject(circle);
        canvas.requestRenderAll();
        return;
      }

      if (kind === 'red-arrow') {
        const arrow = new fabric.Path(
          'M 10 20 C 90 10, 150 55, 195 135 M 195 135 L 198 85 M 195 135 L 148 128',
          {
            left: cx - 105,
            top: cy - 80,
            fill: 'transparent',
            stroke: '#E50914',
            strokeWidth: 11,
            strokeLineCap: 'round',
            strokeLineJoin: 'round',
            role: 'markup-arrow',
            name: 'Red Arrow',
            layerId: createLayerId('markup-arrow'),
          } as any
        );
        canvas.add(arrow);
        canvas.setActiveObject(arrow);
        canvas.requestRenderAll();
        return;
      }

      if (kind === 'underline-bar') {
        const bar = new fabric.Rect({
          left: Math.round(canvasWidth * 0.08),
          top: Math.round(cy + 120),
          width: Math.round(canvasWidth * 0.84),
          height: 10,
          rx: 5,
          ry: 5,
          fill: '#E50914',
          role: 'underline-bar',
          name: 'Red Underline Bar',
          layerId: createLayerId('underline-bar'),
        } as any);
        canvas.add(bar);
        canvas.setActiveObject(bar);
        canvas.requestRenderAll();
        return;
      }

      if (kind === 'whatsapp-bubble') {
        const parentId = createLayerId('wa-bubble');
        const bubbleW = 540;
        const bubbleH = 128;
        const left = cx - bubbleW / 2;
        const top = cy - bubbleH / 2;
        const bg = new fabric.Rect({
          left,
          top,
          width: bubbleW,
          height: bubbleH,
          rx: 22,
          ry: 22,
          fill: '#DCF8C6',
          stroke: '#B7E19D',
          strokeWidth: 2,
          selectable: false,
          evented: false,
          role: 'wa-bubble-bg',
          name: 'WhatsApp Bubble BG',
          helperParentId: parentId,
        } as any);
        const text = new fabric.Textbox('Bonjour, je confirme ma commande à Douala ✓✓', {
          left: left + 26,
          top: top + bubbleH / 2,
          width: bubbleW - 52,
          originY: 'center',
          fontSize: 28,
          fontFamily: 'Inter',
          fontWeight: '600',
          fill: '#111B21',
          textAlign: 'left',
          editable: true,
          role: 'wa-bubble',
          name: 'WhatsApp Bubble',
          layerId: parentId,
          rawText: 'Bonjour, je confirme ma commande à Douala ✓✓',
        } as any);
        runInHistoryTransaction(pageId, canvas, () => {
          canvas.add(bg);
          canvas.add(text);
          captureObjectSnapshot(bg);
          captureObjectSnapshot(text);
          canvas.setActiveObject(text);
          setSelectedObject(text);
        });
        return;
      }

      // Pill badges: ACTU 237, INFO 237, ALERTE, NOUVEAU
      const badgeMap: Record<
        'badge-actu' | 'badge-info' | 'badge-alerte' | 'badge-nouveau',
        { label: string; bg: string; color: string }
      > = {
        'badge-actu': { label: 'ACTU 237', bg: '#FFFFFF', color: '#000000' },
        'badge-info': { label: 'INFO 237', bg: '#E50914', color: '#FFFFFF' },
        'badge-alerte': { label: 'ALERTE', bg: '#E50914', color: '#FFFFFF' },
        'badge-nouveau': { label: 'NOUVEAU', bg: '#FFE600', color: '#000000' },
      };
      const cfg = badgeMap[kind];
      const parentId = createLayerId('badge');
      const bw = 270;
      const bh = 78;
      const left = canvasWidth - bw - 56;
      const top = 56;
      const bg = new fabric.Rect({
        left,
        top,
        width: bw,
        height: bh,
        rx: 8,
        ry: 8,
        fill: cfg.bg,
        selectable: false,
        evented: false,
        role: `${kind}-bg`,
        name: `${cfg.label} Background`,
        helperParentId: parentId,
      } as any);
      const label = new fabric.Textbox(cfg.label, {
        left,
        top: top + bh / 2,
        width: bw,
        originY: 'center',
        fontFamily: 'Anton',
        fontWeight: 'normal',
        fontSize: 40,
        fill: cfg.color,
        textAlign: 'center',
        editable: true,
        role: kind,
        name: `Badge ${cfg.label}`,
        layerId: parentId,
        rawText: cfg.label,
      } as any);
      void loadBrowserFontFamily('Anton').then(() => {
        label.set({ dirty: true });
        if (typeof label.initDimensions === 'function') label.initDimensions();
        label.setCoords();
        canvas.requestRenderAll();
      });
      runInHistoryTransaction(pageId, canvas, () => {
        canvas.add(bg);
        canvas.add(label);
        captureObjectSnapshot(bg);
        captureObjectSnapshot(label);
        canvas.setActiveObject(label);
        setSelectedObject(label);
      });
    },
    [getActiveCanvas, canvasWidth, canvasHeight, addFadeOverlay, captureObjectSnapshot, runInHistoryTransaction]
  );

  // ── Background ──────────────────────────────────────────────────────

  const setBackground = useCallback(
    (type: 'color' | 'gradient' | 'image', value: string) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      if (!canvas || !pageId) return;
      if (type === 'color' || type === 'gradient') {
        canvas.backgroundColor = value;
        canvas.requestRenderAll();
        saveHistory(pageId);
      } else if (type === 'image') {
        fabric.FabricImage.fromURL(value, { crossOrigin: 'anonymous' }).then((img) => {
          const scaleX = canvasWidth / (img.width || 1);
          const scaleY = canvasHeight / (img.height || 1);
          img.set({ left: 0, top: 0, scaleX, scaleY, selectable: false, evented: false });
          const objects = canvas.getObjects();
          const bgObj = objects.find((o) => (o as any)._isBgImage);
          if (bgObj) canvas.remove(bgObj);
          (img as any)._isBgImage = true;
          canvas.add(img);
          canvas.sendObjectToBack(img);
          canvas.requestRenderAll();
          saveHistory(pageId);
        });
      }
    },
    [getActiveCanvas, canvasWidth, canvasHeight, saveHistory]
  );

  // ── Object manipulation ─────────────────────────────────────────────

  const updateSelectedObject = useCallback(
    (props: Record<string, unknown>) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const active = canvas?.getActiveObject();
      if (!canvas || !active || !pageId) return;
      active.set(props as Partial<fabric.FabricObject>);
      if ('opacity' in props) {
        const objects = canvas.getObjects();
        bindLegacyHelperParents(objects);
        for (const helper of getAttachedHelpers(active, objects)) {
          helper.set({ opacity: props.opacity } as any);
        }
      }
      captureObjectSnapshot(active);
      canvas.requestRenderAll();
      saveHistory(pageId);
      const clone = Object.assign(
        Object.create(Object.getPrototypeOf(active)),
        active
      ) as fabric.FabricObject;
      setSelectedObject(clone);
      bumpLayers();
    },
    [getActiveCanvas, captureObjectSnapshot, saveHistory, bumpLayers]
  );

  const deleteSelected = useCallback(() => {
    const canvas = getActiveCanvas();
    const pageId = activeCanvasIdRef.current;
    if (!canvas || !pageId) return;
    const active = canvas.getActiveObjects();
    if (active.length === 0) return;
    const objects = canvas.getObjects();
    bindLegacyHelperParents(objects);
    const toRemove = new Set<fabric.FabricObject>();
    for (const obj of active) {
      toRemove.add(obj);
      for (const helper of getAttachedHelpers(obj, objects)) {
        toRemove.add(helper);
      }
    }
    runInHistoryTransaction(pageId, canvas, () => {
      toRemove.forEach((obj) => canvas.remove(obj));
      canvas.discardActiveObject();
      setSelectedObject(null);
    });
  }, [getActiveCanvas, runInHistoryTransaction]);

  const duplicateSelected = useCallback(async () => {
    const canvas = getActiveCanvas();
    const pageId = activeCanvasIdRef.current;
    const active = canvas?.getActiveObject();
    if (!canvas || !pageId || !active) return;

    const objects = canvas.getObjects();
    bindLegacyHelperParents(objects);
    const parentIndex = objects.indexOf(active);
    const helpers = getAttachedHelpers(active, objects);
    const parentId = createLayerId(typeof (active as any).role === 'string' ? (active as any).role : 'layer');

    const beforeHelpers: fabric.FabricObject[] = [];
    const afterHelpers: fabric.FabricObject[] = [];
    for (const helper of helpers) {
      const hIdx = objects.indexOf(helper);
      const clonedHelper = await helper.clone();
      const hAny = clonedHelper as any;
      hAny.helperParentId = parentId;
      clonedHelper.set({
        left: (helper.left || 0) + 20,
        top: (helper.top || 0) + 20,
        selectable: false,
        evented: false,
      } as any);
      if (hIdx >= 0 && parentIndex >= 0 && hIdx < parentIndex) {
        beforeHelpers.push(clonedHelper);
      } else {
        afterHelpers.push(clonedHelper);
      }
    }

    const clonedParent = await active.clone();
    const pAny = clonedParent as any;
    const origAny = active as any;
    pAny.layerId = parentId;
    pAny.left = (active.left || 0) + 20;
    pAny.top = (active.top || 0) + 20;
    if (origAny.fitBox) {
      pAny.fitBox = {
        ...origAny.fitBox,
        left: origAny.fitBox.left + 20,
        top: origAny.fitBox.top + 20,
      };
    }

    if (activeCanvasIdRef.current !== pageId || canvasMapRef.current.get(pageId) !== canvas) return;

    runInHistoryTransaction(pageId, canvas, () => {
      for (const h of beforeHelpers) {
        canvas.add(h);
      }
      canvas.add(clonedParent);
      for (const h of afterHelpers) {
        canvas.add(h);
      }
      captureObjectSnapshot(clonedParent);
      beforeHelpers.forEach(captureObjectSnapshot);
      afterHelpers.forEach(captureObjectSnapshot);
      canvas.setActiveObject(clonedParent);
      setSelectedObject(clonedParent);
    });
  }, [getActiveCanvas, captureObjectSnapshot, runInHistoryTransaction]);

  // ── Image replacement / fit / border ───────────────────────────────

  const replaceSelectedImage = useCallback(
    async (rawUrl: string) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const current = canvas?.getActiveObject() as fabric.FabricImage | undefined;
      if (!canvas || !pageId || !current || !(current instanceof fabric.FabricImage) || !rawUrl) return;
      const url = withPlatePreviewParam(rawUrl);
      try {
        const next = await fabric.FabricImage.fromURL(url, { crossOrigin: 'anonymous' });
        if (
          activeCanvasIdRef.current !== pageId ||
          canvasMapRef.current.get(pageId) !== canvas ||
          canvas.getActiveObject() !== current
        ) {
          return;
        }
        const currentAny = current as any;
        const parentLayerId = ensureLayerId(current);
        const fitBox = currentAny.fitBox || {
          left: current.left || 0,
          top: current.top || 0,
          width: Math.max(1, Math.round((current.width || 1) * (current.scaleX || 1))),
          height: Math.max(1, Math.round((current.height || 1) * (current.scaleY || 1))),
        };
        const mode: StudioImageFit =
          currentAny.imageFit === 'contain' ? 'contain' : currentAny.imageFit === 'fill' ? 'fill' : 'cover';
        const index = canvas.getObjects().indexOf(current);
        const hadClip = Boolean(current.clipPath);
        next.set({
          left: fitBox.left,
          top: fitBox.top,
          opacity: current.opacity ?? 1,
          flipX: current.flipX,
          flipY: current.flipY,
          angle: current.angle || 0,
          visible: current.visible !== false,
          role: currentAny.role,
          name: currentAny.name,
          layerId: parentLayerId,
          imageFit: mode,
          fitBox: { ...fitBox },
          locked: currentAny.locked || false,
          borderColor: currentAny.borderColor,
          borderWidth: currentAny.borderWidth,
        } as any);
        if (hadClip) {
          next.clipPath = new fabric.Circle({
            left: 0,
            top: 0,
            radius: Math.min(fitBox.width, fitBox.height) / 2,
            originX: 'center',
            originY: 'center',
          });
        }
        applyImageFitToObject(next, fitBox, mode);
        runInHistoryTransaction(pageId, canvas, () => {
          canvas.remove(current);
          canvas.add(next);
          if (index >= 0) {
            canvas.moveObjectTo(next, Math.min(index, canvas.getObjects().length - 1));
          }
          captureObjectSnapshot(next);
          canvas.setActiveObject(next);
          setSelectedObject(next);
        });
      } catch (e) {
        console.error('Failed to replace image:', e);
        throw e;
      }
    },
    [getActiveCanvas, captureObjectSnapshot, runInHistoryTransaction]
  );

  const setSelectedImageFit = useCallback(
    (mode: StudioImageFit) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const active = canvas?.getActiveObject() as fabric.FabricImage | undefined;
      if (!canvas || !pageId || !active || !(active instanceof fabric.FabricImage)) return;
      const fitBox = (active as any).fitBox || {
        left: active.left || 0,
        top: active.top || 0,
        width: Math.max(1, Math.round((active.width || 1) * (active.scaleX || 1))),
        height: Math.max(1, Math.round((active.height || 1) * (active.scaleY || 1))),
      };
      applyImageFitToObject(active, fitBox, mode);
      captureObjectSnapshot(active);
      updateSelectedObject({ imageFit: mode, fitBox });
      canvas.requestRenderAll();
    },
    [getActiveCanvas, captureObjectSnapshot, updateSelectedObject]
  );

  const setSelectedImageBorder = useCallback(
    (props: { color?: string; width?: number }) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const active = canvas?.getActiveObject() as fabric.FabricObject | undefined;
      if (!canvas || !pageId || !active) return;
      const activeAny = active as any;
      const role = typeof activeAny.role === 'string' ? activeAny.role : 'image';
      const objects = canvas.getObjects();
      bindLegacyHelperParents(objects);
      const helpers = getAttachedHelpers(active, objects);
      let border = helpers.find((obj) => String((obj as any).role || '').endsWith('-border')) as
        | fabric.FabricObject
        | undefined;
      const currentBorder = border as any;
      const nextColor = props.color ?? activeAny.borderColor ?? currentBorder?.stroke ?? '#FFFFFF';
      const nextWidth = props.width ?? activeAny.borderWidth ?? currentBorder?.strokeWidth ?? 0;

      runInHistoryTransaction(pageId, canvas, () => {
        if (border) {
          border.set({ stroke: nextColor, strokeWidth: nextWidth } as any);
        } else if (active.clipPath) {
          const parentId = ensureLayerId(active);
          const fitBox = activeAny.fitBox || {
            left: active.left || 0,
            top: active.top || 0,
            width: Math.max(1, Math.round((active.width || 1) * (active.scaleX || 1))),
            height: Math.max(1, Math.round((active.height || 1) * (active.scaleY || 1))),
          };
          border = new fabric.Circle({
            left: fitBox.left,
            top: fitBox.top,
            width: fitBox.width,
            height: fitBox.height,
            radius: Math.min(fitBox.width, fitBox.height) / 2,
            fill: 'transparent',
            stroke: nextColor,
            strokeWidth: nextWidth,
            selectable: false,
            evented: false,
            role: `${role}-border`,
            name: `${activeAny.name || 'Inset'} Border`,
            helperParentId: parentId,
          } as any);
          canvas.add(border);
          const imageIndex = canvas.getObjects().indexOf(active);
          if (imageIndex >= 0) {
            canvas.moveObjectTo(border, Math.min(imageIndex + 1, canvas.getObjects().length - 1));
          }
          captureObjectSnapshot(border);
        }
        active.set({ borderColor: nextColor, borderWidth: nextWidth } as any);
        setSelectedObject(
          Object.assign(Object.create(Object.getPrototypeOf(active)), active) as fabric.FabricObject
        );
      });
    },
    [getActiveCanvas, captureObjectSnapshot, runInHistoryTransaction]
  );

  const toggleSelectedImageCircleMask = useCallback(() => {
    const canvas = getActiveCanvas();
    const pageId = activeCanvasIdRef.current;
    const active = canvas?.getActiveObject() as fabric.FabricImage | undefined;
    if (!canvas || !pageId || !active || !(active instanceof fabric.FabricImage)) return;
    const activeAny = active as any;
    const fitBox = activeAny.fitBox || {
      left: active.left || 0,
      top: active.top || 0,
      width: Math.max(1, Math.round((active.width || 1) * (active.scaleX || 1))),
      height: Math.max(1, Math.round((active.height || 1) * (active.scaleY || 1))),
    };
    const mode: StudioImageFit =
      activeAny.imageFit === 'contain' ? 'contain' : activeAny.imageFit === 'fill' ? 'fill' : 'cover';
    const objects = canvas.getObjects();
    bindLegacyHelperParents(objects);
    const helpers = getAttachedHelpers(active, objects);
    const borders = helpers.filter((obj) => String((obj as any).role || '').endsWith('-border'));

    runInHistoryTransaction(pageId, canvas, () => {
      if (active.clipPath) {
        active.clipPath = undefined;
        borders.forEach((b) => canvas.remove(b));
        active.set({ borderWidth: 0, dirty: true } as any);
      } else {
        const size = Math.min(fitBox.width, fitBox.height);
        const cx = fitBox.left + fitBox.width / 2;
        const cy = fitBox.top + fitBox.height / 2;
        const circleBox = { left: cx - size / 2, top: cy - size / 2, width: size, height: size };
        activeAny.fitBox = circleBox;
        active.clipPath = new fabric.Circle({
          left: 0,
          top: 0,
          radius: size / 2,
          originX: 'center',
          originY: 'center',
        });
        applyImageFitToObject(active, circleBox, mode);
        const parentId = ensureLayerId(active);
        const role = typeof activeAny.role === 'string' && activeAny.role ? activeAny.role : 'image';
        const border = new fabric.Circle({
          left: circleBox.left,
          top: circleBox.top,
          width: size,
          height: size,
          radius: size / 2,
          fill: 'transparent',
          stroke: '#FFFFFF',
          strokeWidth: 8,
          selectable: false,
          evented: false,
          role: `${role}-border`,
          name: `${activeAny.name || 'Image'} Border`,
          helperParentId: parentId,
        } as any);
        canvas.add(border);
        const idx = canvas.getObjects().indexOf(active);
        if (idx >= 0) canvas.moveObjectTo(border, Math.min(idx + 1, canvas.getObjects().length - 1));
        active.set({ borderColor: '#FFFFFF', borderWidth: 8 } as any);
        captureObjectSnapshot(border);
      }
      captureObjectSnapshot(active);
      setSelectedObject(
        Object.assign(Object.create(Object.getPrototypeOf(active)), active) as fabric.FabricObject
      );
    });
  }, [getActiveCanvas, captureObjectSnapshot, runInHistoryTransaction]);

  const setSelectedImageFilters = useCallback(
    (next: { brightness?: number; contrast?: number; saturation?: number }) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const active = canvas?.getActiveObject() as fabric.FabricImage | undefined;
      if (!canvas || !pageId || !active || !(active instanceof fabric.FabricImage)) return;
      const activeAny = active as any;
      const brightness = next.brightness ?? Number(activeAny.imageBrightness ?? 0);
      const contrast = next.contrast ?? Number(activeAny.imageContrast ?? 0);
      const saturation = next.saturation ?? Number(activeAny.imageSaturation ?? 0);

      const filtersList: NonNullable<fabric.FabricImage['filters']> = [];
      if (brightness !== 0) filtersList.push(new fabric.filters.Brightness({ brightness }));
      if (contrast !== 0) filtersList.push(new fabric.filters.Contrast({ contrast }));
      if (saturation !== 0) filtersList.push(new fabric.filters.Saturation({ saturation }));

      const prevFilters = active.filters;
      active.filters = filtersList;
      try {
        active.applyFilters();
      } catch (err) {
        active.filters = prevFilters;
        const msg =
          err instanceof Error && /tainted|security/i.test(err.message)
            ? 'Image filters blocked by a cross-origin image without CORS headers. Replace the image from Assets or upload it.'
            : err instanceof Error
              ? `Image filter error: ${err.message}`
              : 'Failed to apply image filters';
        setExportError(msg);
        return;
      }
      setExportError(null);
      activeAny.imageBrightness = brightness;
      activeAny.imageContrast = contrast;
      activeAny.imageSaturation = saturation;
      canvas.requestRenderAll();
      scheduleHistorySave(pageId);
      setSelectedObject(
        Object.assign(Object.create(Object.getPrototypeOf(active)), active) as fabric.FabricObject
      );
    },
    [getActiveCanvas, scheduleHistorySave]
  );

  // ── Alignment ──────────────────────────────────────────────────────

  const alignSelected = useCallback(
    (alignment: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom') => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const active = canvas?.getActiveObject();
      if (!canvas || !pageId || !active) return;
      const prev = readTransformSnapshot(active);
      const rect = active.getBoundingRect();
      let dx = 0;
      let dy = 0;
      const pad = 40;
      if (alignment === 'left') dx = pad - rect.left;
      if (alignment === 'center-h') dx = canvasWidth / 2 - (rect.left + rect.width / 2);
      if (alignment === 'right') dx = canvasWidth - pad - (rect.left + rect.width);
      if (alignment === 'top') dy = pad - rect.top;
      if (alignment === 'center-v') dy = canvasHeight / 2 - (rect.top + rect.height / 2);
      if (alignment === 'bottom') dy = canvasHeight - pad - (rect.top + rect.height);
      if (dx === 0 && dy === 0) return;

      active.set({ left: (active.left || 0) + dx, top: (active.top || 0) + dy });
      active.setCoords();
      const objects = canvas.getObjects();
      bindLegacyHelperParents(objects);
      const helpers = getAttachedHelpers(active, objects);
      syncParentTransform(active, prev, helpers);
      captureObjectSnapshot(active);
      helpers.forEach(captureObjectSnapshot);
      canvas.requestRenderAll();
      saveHistory(pageId);
      setSelectedObject(
        Object.assign(Object.create(Object.getPrototypeOf(active)), active) as fabric.FabricObject
      );
      bumpLayers();
    },
    [getActiveCanvas, canvasWidth, canvasHeight, captureObjectSnapshot, saveHistory, bumpLayers]
  );

  // ── Text markup ────────────────────────────────────────────────────

  const updateSelectedText = useCallback(
    (rawText: string, highlightColorOverride?: string) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const active = canvas?.getActiveObject() as fabric.FabricObject | undefined;
      if (!canvas || !pageId || !active) return;
      if (!(active instanceof fabric.Textbox || active instanceof fabric.IText)) return;
      const activeAny = active as any;
      const highlightColor = highlightColorOverride || activeAny.highlightColor || '#E50914';
      const parsed = parseHighlightForFabric(rawText, highlightColor);
      active.set({
        text: parsed.text,
        styles: parsed.styles,
        dirty: true,
      } as any);
      activeAny.rawText = rawText;
      activeAny.highlightColor = highlightColor;
      if (typeof activeAny.initDimensions === 'function') activeAny.initDimensions();
      active.setCoords();
      captureObjectSnapshot(active);
      canvas.requestRenderAll();
      saveHistory(pageId);
      setSelectedObject(
        Object.assign(Object.create(Object.getPrototypeOf(active)), active) as fabric.FabricObject
      );
      bumpLayers();
    },
    [getActiveCanvas, captureObjectSnapshot, saveHistory, bumpLayers]
  );

  // ── Layers ─────────────────────────────────────────────────────────

  const layerObjects = useCallback((): fabric.FabricObject[] => {
    const canvas = getActiveCanvas();
    return canvas ? canvas.getObjects() : [];
  }, [getActiveCanvas]);

  const selectLayer = useCallback(
    (index: number) => {
      const canvas = getActiveCanvas();
      const obj = layerObjects()[index];
      if (
        !canvas ||
        !obj ||
        obj.visible === false ||
        isLayerLocked(obj) ||
        (obj as any).role === 'fade-baked'
      ) {
        return;
      }
      ensureLayerId(obj);
      canvas.setActiveObject(obj);
      setSelectedObject(obj);
      canvas.requestRenderAll();
      bumpLayers();
    },
    [getActiveCanvas, layerObjects, bumpLayers]
  );

  const toggleLayerVisibility = useCallback(
    (index: number) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const objects = layerObjects();
      const obj = objects[index];
      if (!canvas || !pageId || !obj) return;
      bindLegacyHelperParents(objects);
      const nextVisible = obj.visible === false;
      obj.set({ visible: nextVisible } as any);
      for (const helper of getAttachedHelpers(obj, objects)) {
        helper.set({ visible: nextVisible } as any);
      }
      if (!nextVisible && canvas.getActiveObject() === obj) {
        canvas.discardActiveObject();
        setSelectedObject(null);
      }
      canvas.requestRenderAll();
      saveHistory(pageId);
      bumpLayers();
    },
    [getActiveCanvas, layerObjects, saveHistory, bumpLayers]
  );

  const toggleLayerLock = useCallback(
    (index: number) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const obj = layerObjects()[index];
      if (!canvas || !pageId || !obj) return;
      if ((obj as any).role === 'fade-baked') return;
      const currentlyLocked = isLayerLocked(obj);
      const nextLocked = !currentlyLocked;
      obj.set({
        selectable: !nextLocked,
        evented: !nextLocked,
        hoverCursor: nextLocked ? 'default' : 'move',
      } as any);
      (obj as any).locked = nextLocked;
      if (nextLocked && canvas.getActiveObject() === obj) {
        canvas.discardActiveObject();
        setSelectedObject(null);
      }
      canvas.requestRenderAll();
      saveHistory(pageId);
      bumpLayers();
    },
    [getActiveCanvas, layerObjects, saveHistory, bumpLayers]
  );

  const moveLayer = useCallback(
    (index: number, direction: 1 | -1) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const objects = layerObjects();
      const obj = objects[index];
      if (!canvas || !pageId || !obj) return;
      bindLegacyHelperParents(objects);

      // Build logical layer groups (each non-helper plus its attached helpers) in stack order
      const groups: fabric.FabricObject[][] = [];
      const assigned = new Set<fabric.FabricObject>();
      for (const item of objects) {
        if (assigned.has(item) || isHelperLayer(item, objects)) continue;
        const members = [item, ...getAttachedHelpers(item, objects)];
        const memberSet = new Set(members);
        const ordered = objects.filter((o) => memberSet.has(o));
        ordered.forEach((o) => assigned.add(o));
        groups.push(ordered);
      }
      // Preserve any orphaned helper in place
      for (const item of objects) {
        if (!assigned.has(item)) {
          assigned.add(item);
          groups.push([item]);
        }
      }

      const groupPos = groups.findIndex((g) => g.includes(obj));
      const targetGroupPos = groupPos + direction;
      if (groupPos < 0 || targetGroupPos < 0 || targetGroupPos >= groups.length) return;

      const reorderedGroups = [...groups];
      const [movedGroup] = reorderedGroups.splice(groupPos, 1);
      reorderedGroups.splice(targetGroupPos, 0, movedGroup);
      const nextOrder = reorderedGroups.flat();

      runInHistoryTransaction(pageId, canvas, () => {
        nextOrder.forEach((item, targetIdx) => {
          canvas.moveObjectTo(item, targetIdx);
        });
      });
    },
    [getActiveCanvas, layerObjects, runInHistoryTransaction]
  );

  const renameLayer = useCallback(
    (index: number, name: string) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const obj = layerObjects()[index];
      const trimmed = name.trim();
      if (!canvas || !pageId || !obj || !trimmed || trimmed === String((obj as any).name || '')) {
        return;
      }
      (obj as any).name = trimmed;
      saveHistory(pageId);
      bumpLayers();
    },
    [getActiveCanvas, layerObjects, saveHistory, bumpLayers]
  );

  const duplicateLayer = useCallback(
    async (index: number) => {
      const canvas = getActiveCanvas();
      const obj = layerObjects()[index];
      if (
        !canvas ||
        !obj ||
        obj.visible === false ||
        isLayerLocked(obj) ||
        (obj as any).role === 'fade-baked'
      ) {
        return;
      }
      canvas.setActiveObject(obj);
      setSelectedObject(obj);
      await duplicateSelected();
    },
    [getActiveCanvas, layerObjects, duplicateSelected]
  );

  const deleteLayer = useCallback(
    (index: number) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const objects = layerObjects();
      const obj = objects[index];
      if (!canvas || !pageId || !obj || isLayerLocked(obj) || (obj as any).role === 'fade-baked') {
        return;
      }
      bindLegacyHelperParents(objects);
      const toRemove = new Set<fabric.FabricObject>([obj, ...getAttachedHelpers(obj, objects)]);
      runInHistoryTransaction(pageId, canvas, () => {
        toRemove.forEach((item) => canvas.remove(item));
        if (canvas.getActiveObject() === obj) {
          canvas.discardActiveObject();
          setSelectedObject(null);
        }
      });
    },
    [getActiveCanvas, layerObjects, runInHistoryTransaction]
  );

  // ── Undo / Redo ─────────────────────────────────────────────────────

  const restoreFromHistory = useCallback(
    (index: number) => {
      const pageId = activeCanvasIdRef.current;
      const canvas = getActiveCanvas();
      if (!canvas || !pageId) return;
      const hist = historyMapRef.current.get(pageId);
      if (!hist || index < 0 || index >= hist.entries.length) return;
      clearPendingSliderHistory(pageId);
      if (runCanvasLoad(pageId, canvas, hist.entries[index], { historyIndex: index })) {
        hist.index = index;
      }
    },
    [clearPendingSliderHistory, getActiveCanvas, runCanvasLoad]
  );

  const undo = useCallback(() => {
    const pageId = activeCanvasIdRef.current;
    if (!pageId) return;
    const hist = historyMapRef.current.get(pageId);
    if (!hist) return;
    restoreFromHistory(hist.index - 1);
  }, [restoreFromHistory]);

  const redo = useCallback(() => {
    const pageId = activeCanvasIdRef.current;
    if (!pageId) return;
    const hist = historyMapRef.current.get(pageId);
    if (!hist) return;
    restoreFromHistory(hist.index + 1);
  }, [restoreFromHistory]);

  // ── Canvas size ─────────────────────────────────────────────────────

  const setCanvasSize = useCallback(
    (width: number, height: number) => {
      setCanvasWidth(width);
      setCanvasHeight(height);
      for (const canvas of canvasMapRef.current.values()) {
        canvas.setDimensions({ width, height });
        canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
        canvas.requestRenderAll();
      }
    },
    []
  );

  // ── Zoom ────────────────────────────────────────────────────────────

  const zoomToFit = useCallback(() => {
    setZoom(fitScale);
  }, [fitScale]);

  const zoomIn = useCallback(() => {
    setZoom((z) => Math.min(z * 1.2, 3));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((z) => Math.max(z / 1.2, 0.05));
  }, []);

  // ── Baked-text dark bottom fade overlay ────────────────────────────

  const setFadeOpacity = useCallback(
    (opacity: number) => {
      const clamped = Math.max(0, Math.min(1, opacity));
      setFadeOpacityState(clamped);
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      if (!canvas || !pageId) return;
      const existing = canvas.getObjects().filter((obj) => (obj as any).role === 'fade-baked');
      if (existing.length === 0) return;
      existing.forEach((obj) => obj.set({ opacity: clamped }));
      canvas.requestRenderAll();
      scheduleHistorySave(pageId);
    },
    [getActiveCanvas, scheduleHistorySave]
  );

  const toggleFadeBaked = useCallback(() => {
    const canvas = getActiveCanvas();
    const pageId = activeCanvasIdRef.current;
    if (!canvas || !pageId) return;
    const existing = canvas.getObjects().filter((obj) => (obj as any).role === 'fade-baked');
    if (existing.length > 0) {
      runInHistoryTransaction(pageId, canvas, () => {
        existing.forEach((obj) => canvas.remove(obj));
      });
      setFadeBaked(false);
      return;
    }
    addFadeOverlay(1);
  }, [getActiveCanvas, addFadeOverlay, runInHistoryTransaction]);

  const setFadeBakedRaw = useCallback((value: boolean) => {
    setFadeBaked(value);
  }, []);

  // ── Export ──────────────────────────────────────────────────────────

  const exportPNG = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    setExportError(null);
    const run = async () => {
      let activeObj: fabric.FabricObject | undefined;
      try {
        if (typeof document !== 'undefined' && document.fonts?.ready) {
          await document.fonts.ready;
        }
        activeObj = canvas.getActiveObject() ?? undefined;
        canvas.discardActiveObject();
        canvas.renderAll();

        const multiplier = computeExportMultiplier(canvasWidth, canvas.getWidth());
        const dataURL = canvas.toDataURL({
          format: 'png',
          multiplier,
          quality: 1,
        });

        const link = document.createElement('a');
        link.download = `superads-${canvasWidth}x${canvasHeight}.png`;
        link.href = dataURL;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } catch (err) {
        const msg =
          err instanceof Error && /tainted|security/i.test(err.message)
            ? 'Export blocked by a cross-origin image without CORS headers. Replace the image from Assets or upload it.'
            : err instanceof Error
              ? err.message
              : 'PNG export failed';
        setExportError(msg);
      } finally {
        if (activeObj) {
          canvas.setActiveObject(activeObj);
          canvas.requestRenderAll();
        }
      }
    };
    void run();
  }, [getActiveCanvas, canvasWidth, canvasHeight]);

  // ── Serialization ───────────────────────────────────────────────────

  const getCanvasJSON = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return '{}';
    return JSON.stringify(canvas.toJSON());
  }, [getActiveCanvas]);

  const getCanvasJSONForPage = useCallback((pageId: string) => {
    const canvas = canvasMapRef.current.get(pageId);
    if (!canvas) return '{}';
    return JSON.stringify(canvas.toJSON());
  }, []);

  const loadTemplate = useCallback(
    (template: Template) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      if (canvas && pageId) {
        runCanvasLoad(pageId, canvas, template.canvas_json, {
          applyImageFits: true,
          resetHistory: true,
          onLoaded: () => setCanvasSize(template.width, template.height),
        });
        return;
      }
      setCanvasSize(template.width, template.height);
    },
    [getActiveCanvas, runCanvasLoad, setCanvasSize]
  );

  // ── Keyboard shortcuts ──────────────────────────────────────────────

  function isTextEditing(): boolean {
    const canvas = getActiveCanvas();
    if (!canvas) return false;
    const obj = canvas.getActiveObject();
    return (obj instanceof fabric.Textbox || obj instanceof fabric.IText) && (obj as any).isEditing === true;
  }

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Never hijack typing inside sidebar inputs, textareas, selects, or inline Fabric text editing.
      if (
        isEditableKeyboardTarget(e.target) ||
        isEditableKeyboardTarget(typeof document !== 'undefined' ? document.activeElement : null) ||
        isTextEditing()
      ) {
        return;
      }

      const meta = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (meta && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((meta && key === 'z' && e.shiftKey) || (meta && key === 'y')) {
        e.preventDefault();
        redo();
      } else if (meta && key === 'd') {
        e.preventDefault();
        void duplicateSelected();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelected();
      } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        const canvas = getActiveCanvas();
        const pageId = activeCanvasIdRef.current;
        const active = canvas?.getActiveObject();
        if (!canvas || !pageId || !active) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const prev = readTransformSnapshot(active);
        active.set({ left: (active.left || 0) + dx, top: (active.top || 0) + dy });
        active.setCoords();
        const objects = canvas.getObjects();
        bindLegacyHelperParents(objects);
        const helpers = getAttachedHelpers(active, objects);
        syncParentTransform(active, prev, helpers);
        captureObjectSnapshot(active);
        helpers.forEach(captureObjectSnapshot);
        canvas.requestRenderAll();
        saveHistory(pageId);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [undo, redo, deleteSelected, duplicateSelected, getActiveCanvas, captureObjectSnapshot, saveHistory]);

  return {
    registerCanvas,
    unregisterCanvas,
    setActiveCanvas,
    activeCanvasId,
    canvasMap: canvasMapRef,
    get canvas() {
      return getActiveCanvas();
    },
    canvasLoading,
    exportError,
    selectedObject,
    layers,
    canvasWidth,
    canvasHeight,
    zoom,
    setZoomRaw: setZoom,
    fitScale,
    setFitScale,
    addText,
    addShape,
    addAdElement,
    addImage,
    setBackground,
    updateSelectedObject,
    replaceSelectedImage,
    setSelectedImageFit,
    setSelectedImageBorder,
    toggleSelectedImageCircleMask,
    setSelectedImageFilters,
    updateSelectedText,
    alignSelected,
    selectLayer,
    toggleLayerVisibility,
    toggleLayerLock,
    moveLayer,
    renameLayer,
    duplicateLayer,
    deleteLayer,
    duplicateSelected,
    deleteSelected,
    undo,
    redo,
    canUndo,
    canRedo,
    setCanvasSize,
    zoomToFit,
    zoomIn,
    zoomOut,
    exportPNG,
    getCanvasJSON,
    getCanvasJSONForPage,
    loadTemplate,
    fadeBaked,
    fadeOpacity,
    setFadeBakedRaw,
    setFadeOpacity,
    toggleFadeBaked,
  };
}
