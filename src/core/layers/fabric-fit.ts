export interface FitBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type StudioImageFit = 'cover' | 'contain' | 'fill';

export interface TransformSnapshot {
  left: number;
  top: number;
  scaleX: number;
  scaleY: number;
  angle: number;
  centerX: number;
  centerY: number;
}

function parseOrigin(value: unknown, centerKeyword: string, endKeyword: string): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value === centerKeyword) return 0.5;
  if (value === endKeyword) return 1;
  return 0;
}

export function getObjectCenter(raw: unknown): { x: number; y: number } {
  const obj = raw as Record<string, any>;
  if (typeof obj?.getCenterPoint === 'function') {
    const pt = obj.getCenterPoint();
    if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
      return { x: pt.x, y: pt.y };
    }
  }
  const left = Number(obj?.left) || 0;
  const top = Number(obj?.top) || 0;
  const width = Number(obj?.width) || (Number(obj?.radius) ? Number(obj.radius) * 2 : 0);
  const height = Number(obj?.height) || (Number(obj?.radius) ? Number(obj.radius) * 2 : 0);
  const scaleX = Number(obj?.scaleX) || 1;
  const scaleY = Number(obj?.scaleY) || 1;
  const angleRad = ((Number(obj?.angle) || 0) * Math.PI) / 180;
  const ox = (0.5 - parseOrigin(obj?.originX, 'center', 'right')) * width * scaleX;
  const oy = (0.5 - parseOrigin(obj?.originY, 'center', 'bottom')) * height * scaleY;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  return {
    x: left + ox * cos - oy * sin,
    y: top + ox * sin + oy * cos,
  };
}

export function readTransformSnapshot(raw: unknown): TransformSnapshot {
  const obj = raw as Record<string, any>;
  const center = getObjectCenter(obj);
  return {
    left: Number(obj?.left) || 0,
    top: Number(obj?.top) || 0,
    scaleX: Number(obj?.scaleX) || 1,
    scaleY: Number(obj?.scaleY) || 1,
    angle: Number(obj?.angle) || 0,
    centerX: center.x,
    centerY: center.y,
  };
}

export function syncParentTransform(
  rawParent: unknown,
  prev: TransformSnapshot,
  rawHelpers: unknown[]
): TransformSnapshot {
  const parent = rawParent as Record<string, any>;
  const next = readTransformSnapshot(parent);

  const sx = prev.scaleX ? next.scaleX / prev.scaleX : 1;
  const sy = prev.scaleY ? next.scaleY / prev.scaleY : 1;
  const dAngle = next.angle - prev.angle;

  const moved =
    Math.abs(next.centerX - prev.centerX) > 0.001 ||
    Math.abs(next.centerY - prev.centerY) > 0.001;
  const scaled = Math.abs(sx - 1) > 0.0001 || Math.abs(sy - 1) > 0.0001;
  const rotated = Math.abs(dAngle) > 0.001;

  if (!moved && !scaled && !rotated) {
    return next;
  }

  const prevRad = (prev.angle * Math.PI) / 180;
  const nextRad = (next.angle * Math.PI) / 180;
  const pCos = Math.cos(-prevRad);
  const pSin = Math.sin(-prevRad);
  const nCos = Math.cos(nextRad);
  const nSin = Math.sin(nextRad);

  const mapPoint = (px: number, py: number) => {
    const vx = px - prev.centerX;
    const vy = py - prev.centerY;
    const lx = (vx * pCos - vy * pSin) * sx;
    const ly = (vx * pSin + vy * pCos) * sy;
    return {
      x: next.centerX + lx * nCos - ly * nSin,
      y: next.centerY + lx * nSin + ly * nCos,
    };
  };

  if (parent.fitBox) {
    const box = parent.fitBox as FitBox;
    const newBoxCenter = mapPoint(box.left + box.width / 2, box.top + box.height / 2);
    const newW = Math.max(1, box.width * sx);
    const newH = Math.max(1, box.height * sy);
    parent.fitBox = {
      left: newBoxCenter.x - newW / 2,
      top: newBoxCenter.y - newH / 2,
      width: newW,
      height: newH,
    };
  }

  const clip = parent.clipPath as Record<string, any> | undefined;
  const hasCircularClip = Boolean(
    clip &&
      typeof clip.set === 'function' &&
      (clip.type === 'circle' || typeof clip.radius === 'number')
  );
  if (hasCircularClip && parent.fitBox && next.scaleX && next.scaleY) {
    const box = parent.fitBox as FitBox;
    const half = Math.min(box.width, box.height) / 2;
    const absSx = Math.abs(next.scaleX);
    const absSy = Math.abs(next.scaleY);
    if (Math.abs(absSx - absSy) > 0.0001) {
      clip!.set({
        left: 0,
        top: 0,
        radius: half,
        scaleX: 1 / absSx,
        scaleY: 1 / absSy,
        dirty: true,
      });
    } else {
      clip!.set({
        left: 0,
        top: 0,
        radius: half / absSx,
        scaleX: 1,
        scaleY: 1,
        dirty: true,
      });
    }
    if (typeof clip!.setCoords === 'function') clip!.setCoords();
  }

  for (const rawHelper of rawHelpers) {
    const helper = rawHelper as Record<string, any>;
    if (!helper) continue;
    const hPrevCenter = getObjectCenter(helper);
    const hTargetCenter = mapPoint(hPrevCenter.x, hPrevCenter.y);
    const hRole = typeof helper.role === 'string' ? helper.role : '';
    const nextAngle = (Number(helper.angle) || 0) + dAngle;

    if (hRole.endsWith('-border') && hasCircularClip && parent.fitBox) {
      const box = parent.fitBox as FitBox;
      const half = Math.min(box.width, box.height) / 2;
      const baseRadius =
        Number(helper.radius) ||
        Math.min(Number(helper.width) || 0, Number(helper.height) || 0) / 2 ||
        half;
      const borderScale = half / Math.max(1, baseRadius);
      helper.set?.({
        scaleX: borderScale,
        scaleY: borderScale,
        angle: nextAngle,
      });
    } else {
      helper.set?.({
        scaleX: (Number(helper.scaleX) || 1) * sx,
        scaleY: (Number(helper.scaleY) || 1) * sy,
        angle: nextAngle,
      });
    }

    const hCurCenter = getObjectCenter(helper);
    helper.set?.({
      left: (Number(helper.left) || 0) + (hTargetCenter.x - hCurCenter.x),
      top: (Number(helper.top) || 0) + (hTargetCenter.y - hCurCenter.y),
    });
    if (typeof helper.setCoords === 'function') helper.setCoords();
  }

  return next;
}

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
