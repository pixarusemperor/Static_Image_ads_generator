export interface FitBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type StudioImageFit = 'cover' | 'contain' | 'fill';

const STANDALONE_SHAPE_ROLES = new Set(['footer-bg', 'news-badge-bg']);

let layerIdCounter = 0;

export function createLayerId(prefix = 'layer'): string {
  layerIdCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${layerIdCounter.toString(36)}`;
}

export function ensureLayerId(raw: unknown): string {
  const obj = raw as Record<string, any>;
  if (typeof obj?.layerId === 'string' && obj.layerId.length > 0) {
    return obj.layerId;
  }
  const id = createLayerId(typeof obj?.role === 'string' && obj.role ? obj.role : 'layer');
  if (obj && typeof obj === 'object') {
    obj.layerId = id;
  }
  return id;
}

export function getHelperBaseRole(role: string): string | null {
  if (role.endsWith('-bg') && role.length > 3) return role.slice(0, -3);
  if (role.endsWith('-border') && role.length > 7) return role.slice(0, -7);
  return null;
}

export function hasExplicitHelperParent(raw: unknown): boolean {
  const obj = raw as Record<string, any>;
  return typeof obj?.helperParentId === 'string' && obj.helperParentId.length > 0;
}

/**
 * Classifies whether a Fabric object is an attached helper (-bg / -border).
 * Strictly avoids misclassifying standalone template shape roles such as
 * `footer-bg` or `news-badge-bg`.
 */
export function isHelperLayer(raw: unknown, allObjects?: unknown[]): boolean {
  const obj = raw as Record<string, any>;
  if (!obj) return false;
  if (hasExplicitHelperParent(obj)) return true;

  const role = typeof obj.role === 'string' ? obj.role : '';
  if (!role || STANDALONE_SHAPE_ROLES.has(role)) return false;

  const baseRole = getHelperBaseRole(role);
  if (!baseRole || !allObjects) return false;

  return allObjects.some((candidate) => {
    const other = candidate as Record<string, any>;
    return other && other !== obj && !hasExplicitHelperParent(other) && other.role === baseRole;
  });
}

/**
 * Binds legacy helper objects (created without helperParentId) to their exact
 * matching sibling parent instance via `layerId` / `helperParentId`.
 */
export function bindLegacyHelperParents(allObjects: unknown[]): void {
  for (let i = 0; i < allObjects.length; i += 1) {
    const obj = allObjects[i] as Record<string, any>;
    if (!obj || hasExplicitHelperParent(obj)) continue;
    const role = typeof obj.role === 'string' ? obj.role : '';
    if (!role || STANDALONE_SHAPE_ROLES.has(role)) continue;
    const baseRole = getHelperBaseRole(role);
    if (!baseRole) continue;

    // -bg helpers sit before their parent; -border helpers sit after their parent.
    let parent: Record<string, any> | undefined;
    if (role.endsWith('-bg')) {
      for (let j = i + 1; j < allObjects.length; j += 1) {
        const candidate = allObjects[j] as Record<string, any>;
        if (candidate && !hasExplicitHelperParent(candidate) && candidate.role === baseRole) {
          parent = candidate;
          break;
        }
      }
      if (!parent) {
        for (let j = i - 1; j >= 0; j -= 1) {
          const candidate = allObjects[j] as Record<string, any>;
          if (candidate && !hasExplicitHelperParent(candidate) && candidate.role === baseRole) {
            parent = candidate;
            break;
          }
        }
      }
    } else {
      for (let j = i - 1; j >= 0; j -= 1) {
        const candidate = allObjects[j] as Record<string, any>;
        if (candidate && !hasExplicitHelperParent(candidate) && candidate.role === baseRole) {
          parent = candidate;
          break;
        }
      }
      if (!parent) {
        for (let j = i + 1; j < allObjects.length; j += 1) {
          const candidate = allObjects[j] as Record<string, any>;
          if (candidate && !hasExplicitHelperParent(candidate) && candidate.role === baseRole) {
            parent = candidate;
            break;
          }
        }
      }
    }

    if (parent) {
      obj.helperParentId = ensureLayerId(parent);
    }
  }
}

/**
 * Returns helper objects attached to the given parent instance using explicit
 * `helperParentId === parent.layerId` matching (with safe legacy fallback).
 */
export function getAttachedHelpers<T = any>(parent: unknown, allObjects: T[]): T[] {
  const parentObj = parent as Record<string, any>;
  if (!parentObj) return [];
  const parentId = typeof parentObj.layerId === 'string' && parentObj.layerId.length > 0
    ? parentObj.layerId
    : null;
  if (parentId) {
    return allObjects.filter((raw) => {
      const obj = raw as Record<string, any>;
      return obj && obj !== parentObj && obj.helperParentId === parentId;
    });
  }

  const parentRole = typeof parentObj.role === 'string' ? parentObj.role : '';
  if (!parentRole) return [];
  const sameRoleParents = allObjects.filter((raw) => {
    const obj = raw as Record<string, any>;
    return obj && !hasExplicitHelperParent(obj) && obj.role === parentRole;
  });
  if (sameRoleParents.length !== 1) return [];

  return allObjects.filter((raw) => {
    const obj = raw as Record<string, any>;
    if (!obj || obj === parentObj || hasExplicitHelperParent(obj)) return false;
    const role = typeof obj.role === 'string' ? obj.role : '';
    if (!role || STANDALONE_SHAPE_ROLES.has(role)) return false;
    return role === `${parentRole}-bg` || role === `${parentRole}-border`;
  });
}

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
    if (mode === 'fill' && scaleX !== scaleY) {
      // Scale the clip per axis so the rendered mask stays a true circle matching the border.
      obj.clipPath.set({
        left: 0,
        top: 0,
        radius: half,
        scaleX: 1 / scaleX,
        scaleY: 1 / scaleY,
        dirty: true,
      });
    } else {
      obj.clipPath.set({
        left: 0,
        top: 0,
        radius: half / scale,
        scaleX: 1,
        scaleY: 1,
        dirty: true,
      });
    }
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
 * Keeps non-interactive overlays (fade, attached text backgrounds, attached inset borders)
 * from intercepting clicks and repairs legacy center-based fade gradients on load.
 */
export function normalizeStudioObjects(canvas: {
  getObjects?: () => unknown[];
  requestRenderAll?: () => void;
}): void {
  const objects = typeof canvas.getObjects === 'function' ? canvas.getObjects() : [];
  bindLegacyHelperParents(objects);

  for (const raw of objects) {
    const obj = raw as Record<string, any>;
    const role = typeof obj.role === 'string' ? obj.role : '';
    const isHelper = isHelperLayer(obj, objects);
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
