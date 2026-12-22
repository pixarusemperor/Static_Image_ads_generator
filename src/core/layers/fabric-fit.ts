interface FitBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type StudioImageFit = 'cover' | 'contain' | 'fill';

/**
 * Applies browser-side object-fit behavior to one Fabric image.
 * Keeps Layer JSON v2 free of unknown natural image dimensions until runtime.
 */
export function applyImageFitToObject(
  raw: unknown,
  box: FitBox,
  mode: StudioImageFit = 'cover'
): void {
  const obj = raw as Record<string, any>;
  if (!obj || typeof obj.getElement !== 'function') return;
  const element = obj.getElement();
  if (!element) return;
  const naturalWidth = element.naturalWidth || element.width || 0;
  const naturalHeight = element.naturalHeight || element.height || 0;
  if (!naturalWidth || !naturalHeight) return;

  let scaleX: number;
  let scaleY: number;
  let left: number;
  let top: number;
  let scale: number;
  if (mode === 'fill') {
    scaleX = box.width / naturalWidth;
    scaleY = box.height / naturalHeight;
    left = box.left;
    top = box.top;
    scale = scaleX;
  } else {
    scale =
      mode === 'contain'
        ? Math.min(box.width / naturalWidth, box.height / naturalHeight)
        : Math.max(box.width / naturalWidth, box.height / naturalHeight);
    scaleX = scale;
    scaleY = scale;
    const finalWidth = naturalWidth * scale;
    const finalHeight = naturalHeight * scale;
    left = box.left + (box.width - finalWidth) / 2;
    top = box.top + (box.height - finalHeight) / 2;
  }

  obj.set?.({
    left,
    top,
    width: naturalWidth,
    height: naturalHeight,
    scaleX,
    scaleY,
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

/**
 * Applies browser-side object-fit behavior to Fabric images after loadFromJSON.
 */
export function applyStudioImageFits(canvas: {
  getObjects?: () => unknown[];
  requestRenderAll?: () => void;
}): void {
  const objects = typeof canvas.getObjects === 'function' ? canvas.getObjects() : [];
  for (const raw of objects) {
    const obj = raw as Record<string, any>;
    const box = obj.fitBox as FitBox | undefined;
    if (!box) continue;
    applyImageFitToObject(obj, box, obj.imageFit === 'contain' ? 'contain' : obj.imageFit === 'fill' ? 'fill' : 'cover');
  }
  if (typeof canvas.requestRenderAll === 'function') canvas.requestRenderAll();
}

/**
 * Keeps non-interactive overlays (fade, text backgrounds, inset borders) from
 * intercepting clicks and repairs legacy center-based fade gradients on load.
 */
export function normalizeStudioObjects(canvas: {
  getObjects?: () => unknown[];
  requestRenderAll?: () => void;
}): void {
  const objects = typeof canvas.getObjects === 'function' ? canvas.getObjects() : [];
  for (const raw of objects) {
    const obj = raw as Record<string, any>;
    const role = typeof obj.role === 'string' ? obj.role : '';
    const isHelper = role.endsWith('-bg') || role.endsWith('-border');
    if (role === 'fade-baked') {
      obj.set?.({ selectable: false, evented: false, hoverCursor: 'default', locked: true });
      const fill = obj.fill;
      if (fill && typeof fill === 'object' && fill.type === 'linear' && fill.coords) {
        const height = Number(obj.height) || 0;
        if (fill.coords.y1 !== height || fill.coords.y2 !== 0) {
          fill.coords = { ...fill.coords, x1: 0, y1: height, x2: 0, y2: 0 };
        }
      }
      continue;
    }
    if (isHelper) {
      obj.set?.({ selectable: false, evented: false, hoverCursor: 'default' });
      continue;
    }
    if (obj.locked === true) {
      obj.set?.({ selectable: false, evented: false, hoverCursor: 'default' });
    } else if (obj.locked === false) {
      obj.set?.({ selectable: true, evented: true });
    }
  }
  if (typeof canvas.requestRenderAll === 'function') canvas.requestRenderAll();
}
