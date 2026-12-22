interface FitBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Applies browser-side object-fit behavior to Fabric images after loadFromJSON.
 * Keeps Layer JSON v2 free of unknown natural image dimensions until runtime.
 */
export function applyStudioImageFits(canvas: {
  getObjects?: () => unknown[];
  requestRenderAll?: () => void;
}): void {
  const objects = typeof canvas.getObjects === 'function' ? canvas.getObjects() : [];
  for (const raw of objects) {
    const obj = raw as Record<string, any>;
    const box = obj.fitBox as FitBox | undefined;
    if (!box || typeof obj.getElement !== 'function') continue;
    const element = obj.getElement();
    if (!element) continue;
    const naturalWidth = element.naturalWidth || element.width || 0;
    const naturalHeight = element.naturalHeight || element.height || 0;
    if (!naturalWidth || !naturalHeight) continue;

    const mode = obj.imageFit === 'contain' ? 'contain' : 'cover';
    const scale =
      mode === 'contain'
        ? Math.min(box.width / naturalWidth, box.height / naturalHeight)
        : Math.max(box.width / naturalWidth, box.height / naturalHeight);
    const finalWidth = naturalWidth * scale;
    const finalHeight = naturalHeight * scale;
    const left = box.left + (box.width - finalWidth) / 2;
    const top = box.top + (box.height - finalHeight) / 2;

    obj.set?.({
      left,
      top,
      width: naturalWidth,
      height: naturalHeight,
      scaleX: scale,
      scaleY: scale,
      dirty: true,
    });

    if (obj.clipPath && typeof obj.clipPath.set === 'function') {
      const half = Math.min(box.width, box.height) / 2;
      obj.clipPath.set({
        left: 0,
        top: 0,
        radius: half / scale,
        dirty: true,
      });
      if (typeof obj.clipPath.setCoords === 'function') obj.clipPath.setCoords();
    }
    if (typeof obj.setCoords === 'function') obj.setCoords();
  }
  if (typeof canvas.requestRenderAll === 'function') canvas.requestRenderAll();
}
