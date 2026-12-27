/**
 * Pure Studio helper utilities (zero DOM/Fabric dependency so Node tests exercise them directly).
 */

/**
 * Normalizes CSS color strings (#rgb, #rrggbb, rgb(r,g,b), rgba(r,g,b,a)) to lowercase `#rrggbb`
 * suitable for HTML `<input type="color">`.
 */
export function normalizeHexColor(value: unknown, fallback = '#000000'): string {
  if (typeof value !== 'string') return fallback;
  const raw = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
  const shortHex = raw.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
  if (shortHex) {
    return `#${shortHex[1]}${shortHex[1]}${shortHex[2]}${shortHex[2]}${shortHex[3]}${shortHex[3]}`.toLowerCase();
  }
  const rgb = raw.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgb) {
    const toByte = (n: string) =>
      Math.max(0, Math.min(255, Math.round(Number(n))))
        .toString(16)
        .padStart(2, '0');
    return `#${toByte(rgb[1])}${toByte(rgb[2])}${toByte(rgb[3])}`;
  }
  return fallback;
}

/**
 * Returns true when a keyboard event originates from a text entry control
 * so canvas shortcuts (Delete, Backspace, Undo, Redo, Arrow nudge, Duplicate)
 * never hijack typing inside sidebar inputs or textareas.
 */
export function isEditableKeyboardTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  };
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (typeof el.getAttribute === 'function' && el.getAttribute('contenteditable') === 'true') {
    return true;
  }
  return false;
}

/**
 * Transforms text case while keeping `[highlight]` bracket delimiters intact.
 */
export function transformTextCase(
  rawText: string,
  mode: 'upper' | 'lower' | 'title'
): string {
  const source = typeof rawText === 'string' ? rawText : '';
  if (mode === 'upper') return source.toLocaleUpperCase('fr-FR');
  if (mode === 'lower') return source.toLocaleLowerCase('fr-FR');
  return source
    .toLocaleLowerCase('fr-FR')
    .replace(/(^|[\s\[(\-·])(\p{L})/gu, (_m, sep: string, ch: string) => `${sep}${ch.toLocaleUpperCase('fr-FR')}`);
}

/**
 * Computes the exact Fabric `toDataURL` multiplier so exported PNGs always match
 * the logical design dimensions (e.g. 1080×1350) regardless of DPR or viewport zoom.
 */
export function computeExportMultiplier(
  targetWidth: number,
  canvasLogicalWidth: number
): number {
  const safeTarget = Number.isFinite(targetWidth) && targetWidth > 0 ? targetWidth : 1080;
  const safeCanvas =
    Number.isFinite(canvasLogicalWidth) && canvasLogicalWidth > 0 ? canvasLogicalWidth : safeTarget;
  return safeTarget / safeCanvas;
}

/**
 * Computes fit-to-viewport zoom scale across both axes with responsive padding.
 */
export function computeFitScale(
  containerWidth: number,
  containerHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  padding?: number
): number {
  const pad =
    typeof padding === 'number'
      ? padding
      : containerWidth < 640
        ? 24
        : containerWidth < 1024
          ? 48
          : 96;
  const availW = Math.max(containerWidth - pad, 100);
  const availH = Math.max(containerHeight - pad, 100);
  const cw = canvasWidth > 0 ? canvasWidth : 1080;
  const ch = canvasHeight > 0 ? canvasHeight : 1080;
  return Math.min(availW / cw, availH / ch, 1);
}

const PLATE_ROUTE_PREFIX = '/api/presets/plate/';

/**
 * Rewrites `/api/presets/plate/...` URLs to request the crisp 1080px WebP editing preview (`?preview=1`).
 * Leaves external URLs, data URLs, uploads, and `dir=thumbs` URLs untouched.
 * Safe for both client bundles and server code (zero Node built-ins).
 */
export function withPlatePreviewParam(url: string): string {
  if (typeof url !== 'string' || !url.startsWith(PLATE_ROUTE_PREFIX)) return url;
  const [pathname, rawQuery = ''] = url.split('?');
  const params = new URLSearchParams(rawQuery);
  if (params.get('dir') === 'thumbs') return url;
  params.delete('thumb');
  params.set('preview', '1');
  return `${pathname}?${params.toString()}`;
}

export interface FabricTextareaLike {
  style?: {
    position?: string;
    top?: string;
    left?: string;
    width?: string;
    height?: string;
    fontSize?: string;
    padding?: string;
    paddingTop?: string;
    margin?: string;
    border?: string;
    opacity?: string;
    pointerEvents?: string;
    zIndex?: string;
  };
  focus?: (options?: FocusOptions) => void;
}

export interface FabricTextObjectLike {
  type?: string;
  hiddenTextarea?: FabricTextareaLike | null;
  _calcTextareaPosition?: () => { left: string; top: string; fontSize: string };
  initHiddenTextarea?: () => void;
  __hiddenTextareaGuarded?: boolean;
}

/**
 * Pins Fabric v6's off-canvas `hiddenTextarea` to viewport `(0, 0)` with `font-size: 16px`
 * and `focus({ preventScroll: true })`.
 *
 * Without this guard, Fabric appends `<textarea>` to `document.body` using unscaled
 * 1080x1350 coordinates (ignoring CSS `transform: scale(zoom)`), which blows out
 * `documentElement.scrollWidth` and pans the viewport into a solid `#0b0912` void
 * whenever a user double-clicks a text layer (worst on mobile 390x844, also clips
 * the desktop toolbar at 1440x900).
 */
export function guardFabricHiddenTextarea(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object') return false;
  const target = obj as FabricTextObjectLike;
  const type = String(target.type || '').toLowerCase();
  const isText =
    type === 'textbox' ||
    type === 'i-text' ||
    type === 'itext' ||
    typeof target.initHiddenTextarea === 'function';
  if (!isText) return false;

  const pinElement = (el: FabricTextareaLike | null | undefined) => {
    if (!el || typeof el !== 'object') return;
    if (el.style) {
      el.style.position = 'fixed';
      el.style.top = '0px';
      el.style.left = '0px';
      el.style.width = '1px';
      el.style.height = '1px';
      el.style.fontSize = '16px';
      el.style.padding = '0px';
      el.style.paddingTop = '0px';
      el.style.margin = '0px';
      el.style.border = '0px';
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
      el.style.zIndex = '-999';
    }
    if (typeof el.focus === 'function' && !(el as { __preventScrollPatched?: boolean }).__preventScrollPatched) {
      const origFocus = el.focus.bind(el);
      (el as { __preventScrollPatched?: boolean }).__preventScrollPatched = true;
      el.focus = (options?: FocusOptions) => {
        try {
          origFocus({ ...(options || {}), preventScroll: true });
        } catch {
          origFocus();
        }
      };
    }
  };

  if (!target.__hiddenTextareaGuarded) {
    target.__hiddenTextareaGuarded = true;
    target._calcTextareaPosition = () => ({ left: '0px', top: '0px', fontSize: '16px' });

    if (typeof target.initHiddenTextarea === 'function') {
      const origInit = target.initHiddenTextarea.bind(target);
      target.initHiddenTextarea = () => {
        origInit();
        pinElement(target.hiddenTextarea);
      };
    }
  }

  pinElement(target.hiddenTextarea);
  return true;
}
