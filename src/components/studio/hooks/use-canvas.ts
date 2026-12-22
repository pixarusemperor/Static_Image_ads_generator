'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import * as fabric from 'fabric';
import type { Template } from '../types';
import type { EditorLayer } from '../context';
import { loadBrowserFontFamily, loadCanvasFontFamilies } from '@/utils/browser-fonts';
import {
  applyImageFitToObject,
  applyStudioImageFits,
  normalizeStudioObjects,
  StudioImageFit,
} from '@/core/layers/fabric-fit';
import { parseHighlightForFabric } from '@/core/layers/text';

(fabric.FabricObject as unknown as { customProperties: string[] }).customProperties = [
  'role',
  'name',
  'fitBox',
  'imageFit',
  'rawText',
  'highlightColor',
  'locked',
  'borderColor',
  'borderWidth',
];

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

function isHelperLayer(obj: fabric.FabricObject): boolean {
  const role = typeof (obj as any).role === 'string' ? (obj as any).role : '';
  return role.endsWith('-bg') || role.endsWith('-border');
}

function buildLayers(canvas: fabric.Canvas | null): EditorLayer[] {
  if (!canvas) return [];
  const activeObject = canvas.getActiveObject() ?? null;
  return canvas
    .getObjects()
    .map((obj, index) => {
      const objAny = obj as any;
      const role = typeof objAny.role === 'string' ? objAny.role : '';
      if (role.endsWith('-bg') || role.endsWith('-border')) return null;
      return {
        index,
        name: String(objAny.name || role || obj.type || 'Layer'),
        role,
        type: String(obj.type || 'object'),
        visible: obj.visible !== false,
        locked: objAny.locked === true || obj.selectable === false || obj.evented === false,
        isFade: role === 'fade-baked',
        active: obj === activeObject,
      };
    })
    .filter((layer): layer is EditorLayer => Boolean(layer))
    .reverse();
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
  const [layers, setLayers] = useState<EditorLayer[]>([]);
  const isRestoringRef = useRef<Set<string>>(new Set());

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

  const saveHistory = useCallback((pageId: string) => {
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
    updateUndoRedoState(pageId);
  }, [updateUndoRedoState]);

  const registerCanvas = useCallback((pageId: string, canvas: fabric.Canvas) => {
    canvasMapRef.current.set(pageId, canvas);

    // Selection events
    canvas.on('selection:created', (e) => {
      if (activeCanvasIdRef.current === pageId) {
        setSelectedObject(e.selected?.[0] ?? null);
        bumpLayers();
      }
    });
    canvas.on('selection:updated', (e) => {
      if (activeCanvasIdRef.current === pageId) {
        setSelectedObject(e.selected?.[0] ?? null);
        bumpLayers();
      }
    });
    canvas.on('selection:cleared', () => {
      if (activeCanvasIdRef.current === pageId) {
        setSelectedObject(null);
        bumpLayers();
      }
    });

    // History events
    canvas.on('object:added', () => {
      saveHistory(pageId);
      bumpLayers();
    });
    canvas.on('object:modified', () => {
      saveHistory(pageId);
      bumpLayers();
    });
    canvas.on('object:removed', () => {
      saveHistory(pageId);
      bumpLayers();
    });

    // Initial history snapshot
    setTimeout(() => {
      const json = JSON.stringify(canvas.toJSON());
      historyMapRef.current.set(pageId, { entries: [json], index: 0 });
      updateUndoRedoState(pageId);
      if (activeCanvasIdRef.current === pageId) bumpLayers();
    }, 100);
  }, [saveHistory, updateUndoRedoState, bumpLayers]);

  const unregisterCanvas = useCallback((pageId: string) => {
    canvasMapRef.current.delete(pageId);
    historyMapRef.current.delete(pageId);
  }, []);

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
    updateUndoRedoState(pageId);
    bumpLayers();
  }, [updateUndoRedoState, bumpLayers]);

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
      void loadBrowserFontFamily(cfg.fontFamily).then(() => canvas.requestRenderAll());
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
    async (url: string) => {
      const canvas = getActiveCanvas();
      if (!canvas) return;
      try {
        const img = await fabric.FabricImage.fromURL(url, { crossOrigin: 'anonymous' });
        const scale = Math.min(
          (canvasWidth * 0.6) / (img.width || 1),
          (canvasHeight * 0.6) / (img.height || 1),
          1
        );
        img.set({
          left: canvasWidth / 2 - ((img.width || 0) * scale) / 2,
          top: canvasHeight / 2 - ((img.height || 0) * scale) / 2,
          scaleX: scale,
          scaleY: scale,
        });
        canvas.add(img);
        canvas.setActiveObject(img);
        canvas.requestRenderAll();
      } catch (e) {
        console.error('Failed to load image:', e);
      }
    },
    [getActiveCanvas, canvasWidth, canvasHeight]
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
      canvas.requestRenderAll();
      saveHistory(pageId);
      const clone = Object.assign(
        Object.create(Object.getPrototypeOf(active)),
        active
      ) as fabric.FabricObject;
      setSelectedObject(clone);
      bumpLayers();
    },
    [getActiveCanvas, saveHistory, bumpLayers]
  );

  const deleteSelected = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    const active = canvas.getActiveObjects();
    if (active.length === 0) return;
    active.forEach((obj) => canvas.remove(obj));
    canvas.discardActiveObject();
    canvas.requestRenderAll();
  }, [getActiveCanvas]);

  // ── Image replacement / fit / border ───────────────────────────────

  const replaceSelectedImage = useCallback(
    async (url: string) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const current = canvas?.getActiveObject() as fabric.FabricImage | undefined;
      if (!canvas || !pageId || !current || !(current instanceof fabric.FabricImage) || !url) return;
      try {
        const next = await fabric.FabricImage.fromURL(url, { crossOrigin: 'anonymous' });
        const currentAny = current as any;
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
        isRestoringRef.current.add(pageId);
        canvas.remove(current);
        canvas.add(next);
        if (index >= 0) {
          canvas.moveObjectTo(next, Math.min(index, canvas.getObjects().length - 1));
        }
        isRestoringRef.current.delete(pageId);
        canvas.setActiveObject(next);
        setSelectedObject(next);
        canvas.requestRenderAll();
        saveHistory(pageId);
        bumpLayers();
      } catch (e) {
        console.error('Failed to replace image:', e);
      }
    },
    [getActiveCanvas, saveHistory, bumpLayers]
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
      updateSelectedObject({ imageFit: mode, fitBox });
      canvas.requestRenderAll();
    },
    [getActiveCanvas, updateSelectedObject]
  );

  const setSelectedImageBorder = useCallback(
    (props: { color?: string; width?: number }) => {
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      const active = canvas?.getActiveObject() as fabric.FabricObject | undefined;
      if (!canvas || !pageId || !active) return;
      const activeAny = active as any;
      const role = typeof activeAny.role === 'string' ? activeAny.role : '';
      const objects = canvas.getObjects();
      let border = objects.find((obj) => (obj as any).role === `${role}-border`) as fabric.FabricObject | undefined;
      const currentBorder = border as any;
      const nextColor = props.color ?? activeAny.borderColor ?? currentBorder?.stroke ?? '#FFFFFF';
      const nextWidth = props.width ?? activeAny.borderWidth ?? currentBorder?.strokeWidth ?? 0;
      if (border) {
        border.set({ stroke: nextColor, strokeWidth: nextWidth } as any);
      } else if (active.clipPath) {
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
        } as any);
        canvas.add(border);
        const imageIndex = canvas.getObjects().indexOf(active);
        if (imageIndex >= 0) canvas.moveObjectTo(border, Math.min(imageIndex + 1, canvas.getObjects().length - 1));
      }
      updateSelectedObject({ borderColor: nextColor, borderWidth: nextWidth });
      canvas.requestRenderAll();
      bumpLayers();
    },
    [getActiveCanvas, updateSelectedObject, bumpLayers]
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
      canvas.requestRenderAll();
      saveHistory(pageId);
      setSelectedObject(
        Object.assign(Object.create(Object.getPrototypeOf(active)), active) as fabric.FabricObject
      );
      bumpLayers();
    },
    [getActiveCanvas, saveHistory, bumpLayers]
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
      if (!canvas || !obj || obj.visible === false) return;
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
      const nextVisible = obj.visible === false;
      const role = typeof (obj as any).role === 'string' ? (obj as any).role : '';
      obj.set({ visible: nextVisible } as any);
      objects.forEach((other) => {
        const otherRole = typeof (other as any).role === 'string' ? (other as any).role : '';
        if (role && (otherRole === `${role}-bg` || otherRole === `${role}-border`)) {
          other.set({ visible: nextVisible } as any);
        }
      });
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
      const currentlyLocked = (obj as any).locked === true || obj.selectable === false || obj.evented === false;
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
      const visibleIndices = objects
        .map((item, idx) => (isHelperLayer(item) ? -1 : idx))
        .filter((idx) => idx >= 0);
      const pos = visibleIndices.indexOf(index);
      const targetPos = pos + direction;
      if (pos < 0 || targetPos < 0 || targetPos >= visibleIndices.length) return;
      const targetIndex = visibleIndices[targetPos];
      canvas.moveObjectTo(obj, targetIndex);
      canvas.requestRenderAll();
      saveHistory(pageId);
      bumpLayers();
    },
    [getActiveCanvas, layerObjects, saveHistory, bumpLayers]
  );

  // ── Undo / Redo ─────────────────────────────────────────────────────

  const restoreFromHistory = useCallback(
    (index: number) => {
      const pageId = activeCanvasIdRef.current;
      const canvas = getActiveCanvas();
      if (!canvas || !pageId) return;
      const hist = historyMapRef.current.get(pageId);
      if (!hist || index < 0 || index >= hist.entries.length) return;
      isRestoringRef.current.add(pageId);
      hist.index = index;
      const json = hist.entries[index];
      canvas.loadFromJSON(JSON.parse(json))
        .then(() => {
          normalizeStudioObjects(canvas);
          canvas.requestRenderAll();
          isRestoringRef.current.delete(pageId);
          updateUndoRedoState(pageId);
          bumpLayers();
          void loadCanvasFontFamilies(canvas);
        })
        .catch(() => {
          isRestoringRef.current.delete(pageId);
        });
    },
    [getActiveCanvas, updateUndoRedoState, bumpLayers]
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
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      for (const canvas of canvasMapRef.current.values()) {
        canvas.setDimensions({ width: width * dpr, height: height * dpr }, { cssOnly: false });
        canvas.setDimensions({ width, height }, { cssOnly: true });
        canvas.setViewportTransform([dpr, 0, 0, dpr, 0, 0]);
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

  const addFadeOverlay = useCallback(() => {
    const canvas = getActiveCanvas();
    const pageId = activeCanvasIdRef.current;
    if (!canvas || !pageId) return;
    if (canvas.getObjects().some((obj) => (obj as any).role === 'fade-baked')) return;
    const fadeHeight = Math.round(canvasHeight * 0.55);
    const rect = new fabric.Rect({
      left: 0,
      top: canvasHeight - fadeHeight,
      width: canvasWidth,
      height: fadeHeight,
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
    canvas.add(rect);
    const objects = canvas.getObjects();
    if (objects.length > 1 && typeof (canvas as any).moveObjectTo === 'function') {
      (canvas as any).moveObjectTo(rect, Math.min(1, objects.length - 1));
    }
    canvas.requestRenderAll();
  }, [getActiveCanvas, canvasWidth, canvasHeight]);

  const toggleFadeBaked = useCallback(() => {
    const canvas = getActiveCanvas();
    const pageId = activeCanvasIdRef.current;
    if (!canvas || !pageId) return;
    const existing = canvas.getObjects().filter((obj) => (obj as any).role === 'fade-baked');
    if (existing.length > 0) {
      existing.forEach((obj) => canvas.remove(obj));
      setFadeBaked(false);
      canvas.requestRenderAll();
      return;
    }
    addFadeOverlay();
    setFadeBaked(true);
  }, [getActiveCanvas, addFadeOverlay]);

  const setFadeBakedRaw = useCallback((value: boolean) => {
    setFadeBaked(value);
  }, []);

  // ── Export ──────────────────────────────────────────────────────────

  const exportPNG = useCallback(() => {
    const canvas = getActiveCanvas();
    if (!canvas) return;
    const activeObj = canvas.getActiveObject();
    canvas.discardActiveObject();
    canvas.requestRenderAll();

    const dataURL = canvas.toDataURL({
      format: 'png',
      multiplier: 1 / (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1),
      quality: 1,
    });

    const link = document.createElement('a');
    link.download = 'design.png';
    link.href = dataURL;
    link.click();

    if (activeObj) {
      canvas.setActiveObject(activeObj);
      canvas.requestRenderAll();
    }
  }, [getActiveCanvas]);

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
      setCanvasWidth(template.width);
      setCanvasHeight(template.height);
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      for (const canvas of canvasMapRef.current.values()) {
        canvas.setDimensions(
          { width: template.width * dpr, height: template.height * dpr },
          { cssOnly: false }
        );
        canvas.setDimensions({ width: template.width, height: template.height }, { cssOnly: true });
        canvas.setViewportTransform([dpr, 0, 0, dpr, 0, 0]);
      }
      const canvas = getActiveCanvas();
      const pageId = activeCanvasIdRef.current;
      if (canvas && pageId) {
        isRestoringRef.current.add(pageId);
        canvas.loadFromJSON(JSON.parse(template.canvas_json))
          .then(() => {
            normalizeStudioObjects(canvas);
            applyStudioImageFits(canvas);
            canvas.requestRenderAll();
            isRestoringRef.current.delete(pageId);
            historyMapRef.current.set(pageId, {
              entries: [JSON.stringify(canvas.toJSON())],
              index: 0,
            });
            updateUndoRedoState(pageId);
            bumpLayers();
            void loadCanvasFontFamilies(canvas);
          })
          .catch(() => {
            isRestoringRef.current.delete(pageId);
          });
      }
    },
    [getActiveCanvas, updateUndoRedoState, bumpLayers]
  );

  // ── Keyboard shortcuts ──────────────────────────────────────────────

  function isTextEditing(): boolean {
    const canvas = getActiveCanvas();
    if (!canvas) return false;
    const obj = canvas.getActiveObject();
    return obj instanceof fabric.Textbox && (obj as any).isEditing === true;
  }

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (meta && e.key === 'z' && e.shiftKey) {
        e.preventDefault();
        redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !isTextEditing()) {
        e.preventDefault();
        deleteSelected();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [undo, redo, deleteSelected]);

  return {
    registerCanvas,
    unregisterCanvas,
    setActiveCanvas,
    activeCanvasId,
    canvasMap: canvasMapRef,
    get canvas() {
      return getActiveCanvas();
    },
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
    addImage,
    setBackground,
    updateSelectedObject,
    replaceSelectedImage,
    setSelectedImageFit,
    setSelectedImageBorder,
    updateSelectedText,
    selectLayer,
    toggleLayerVisibility,
    toggleLayerLock,
    moveLayer,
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
    setFadeBakedRaw,
    toggleFadeBaked,
  };
}
