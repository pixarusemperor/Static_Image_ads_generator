'use client';

import React, { useRef, useEffect } from 'react';
import * as fabric from 'fabric';
import { useEditor } from '../context';
import type { Page } from '../types';
import { applyStudioImageFits, normalizeStudioObjects } from '@/core/layers/fabric-fit';
import { loadCanvasFontFamilies } from '@/utils/browser-fonts';

interface PageCanvasProps {
  page: Page;
  isActive: boolean;
  width: number;
  height: number;
  onActivate: () => void;
}

export function PageCanvas({ page, isActive, width, height, onActivate }: PageCanvasProps) {
  const { registerCanvas, unregisterCanvas } = useEditor();
  const canvasElRef = useRef<HTMLCanvasElement>(null);
  const fabricRef = useRef<fabric.Canvas | null>(null);
  const onActivateRef = useRef(onActivate);

  useEffect(() => {
    onActivateRef.current = onActivate;
  }, [onActivate]);

  useEffect(() => {
    const canvasEl = canvasElRef.current;
    if (!canvasEl || fabricRef.current) return;
    let disposed = false;

    const c = new fabric.Canvas(canvasEl, {
      width,
      height,
      backgroundColor: '#ffffff',
      preserveObjectStacking: true,
      selection: true,
      controlsAboveOverlay: true,
    });

    // Retina rendering
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    c.setDimensions({ width: width * dpr, height: height * dpr }, { cssOnly: false });
    c.setDimensions({ width, height }, { cssOnly: true });
    c.setViewportTransform([dpr, 0, 0, dpr, 0, 0]);

    // Custom control styling
    const CONTROL_STYLE = {
      transparentCorners: false,
      borderColor: '#6366f1',
      borderScaleFactor: 1.5,
      padding: 6,
      cornerSize: 14,
      cornerColor: '#ffffff',
      cornerStrokeColor: '#6366f1',
      cornerStyle: 'circle' as const,
    };

    const renderCircleCorner = (
      ctx: CanvasRenderingContext2D,
      left: number,
      top: number
    ) => {
      const size = 14;
      ctx.save();
      ctx.translate(left, top);
      ctx.beginPath();
      ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const renderPillControl = (horizontal: boolean) => {
      return (
        ctx: CanvasRenderingContext2D,
        left: number,
        top: number
      ) => {
        const w = horizontal ? 28 : 8;
        const h = horizontal ? 8 : 28;
        ctx.save();
        ctx.translate(left, top);
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h / 2, w, h, 4);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#6366f1';
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };
    };

    const applyCustomControls = (obj: fabric.FabricObject) => {
      obj.set(CONTROL_STYLE);
      if (obj.controls) {
        for (const key of ['tl', 'tr', 'bl', 'br']) {
          if (obj.controls[key]) {
            obj.controls[key].render = renderCircleCorner;
            obj.controls[key].sizeX = 18;
            obj.controls[key].sizeY = 18;
          }
        }
        for (const key of ['mt', 'mb']) {
          if (obj.controls[key]) {
            obj.controls[key].render = renderPillControl(true);
            obj.controls[key].sizeX = 32;
            obj.controls[key].sizeY = 12;
          }
        }
        for (const key of ['ml', 'mr']) {
          if (obj.controls[key]) {
            obj.controls[key].render = renderPillControl(false);
            obj.controls[key].sizeX = 12;
            obj.controls[key].sizeY = 32;
          }
        }
      }
    };

    c.getObjects().forEach(applyCustomControls);
    c.on('object:added', (e) => {
      if (e.target) applyCustomControls(e.target);
    });

    if (page.canvas_json && page.canvas_json !== '{}') {
      try {
        c.loadFromJSON(JSON.parse(page.canvas_json))
          .then(() => {
            if (disposed) return;
            normalizeStudioObjects(c);
            applyStudioImageFits(c);
            c.requestRenderAll();
            void loadCanvasFontFamilies(c);
          })
          .catch(() => {
            // canvas may have been disposed while assets were still loading
          });
      } catch {
        // ignore parse error
      }
    }

    c.on('mouse:down', () => onActivateRef.current());

    // Expose the live Fabric canvas for debugging and end-to-end user-journey assertions.
    (canvasEl as unknown as { __fabricCanvas?: fabric.Canvas }).__fabricCanvas = c;
    fabricRef.current = c;
    registerCanvas(page.id, c);

    return () => {
      disposed = true;
      unregisterCanvas(page.id);
      delete (canvasEl as unknown as { __fabricCanvas?: fabric.Canvas }).__fabricCanvas;
      c.dispose();
      fabricRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle dimensions resize
  useEffect(() => {
    const c = fabricRef.current;
    if (!c) return;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    c.setDimensions({ width: width * dpr, height: height * dpr }, { cssOnly: false });
    c.setDimensions({ width, height }, { cssOnly: true });
    c.setViewportTransform([dpr, 0, 0, dpr, 0, 0]);
    c.requestRenderAll();
  }, [width, height]);

  return (
    <div
      className={`shadow-xl rounded-lg overflow-hidden bg-white transition-all ${
        isActive ? 'ring-2 ring-indigo-500 ring-offset-2' : 'hover:shadow-2xl'
      }`}
      style={{ width, height }}
    >
      <canvas ref={canvasElRef} />
    </div>
  );
}
