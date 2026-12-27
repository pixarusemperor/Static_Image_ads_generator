import type { CanvasLayer } from '@/components/templates/CustomTemplate';
import { defaultTemplatesData } from '@/components/templates/template-defaults';
import { templatesDimensions, TemplateId } from '@/components/templates';
import { parseHighlightForFabric, hasHighlightSyntax } from './text';
import { withPlatePreviewParam } from './studio-utils';

export interface StudioDesignDocument {
  name: string;
  templateId: string;
  presetId?: string;
  width: number;
  height: number;
  canvasBgColor: string;
  backgroundImage?: string;
  fadeBaked: boolean;
  layers: CanvasLayer[];
}

export interface ToStudioOptions {
  name?: string;
  presetId?: string;
  fadeBaked?: boolean;
}

export const FADE_GRADIENT =
  'linear-gradient(to top, rgba(0, 0, 0, 0.98) 0%, rgba(0, 0, 0, 0.92) 38%, rgba(0, 0, 0, 0.58) 68%, rgba(0, 0, 0, 0) 100%)';

const DEFAULT_FADE_TEMPLATES = new Set([
  'ladbible-237',
  '2-a',
  'hd-breaking-news',
  'hd-native-alert',
  '3-a',
  '3-b',
  'hd-red-circle',
]);

function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return fallback;
}

function asBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (value.toLowerCase() === 'false') return false;
    if (value.toLowerCase() === 'true') return true;
  }
  return fallback;
}

function headlineFontSizeFor(text: string): number {
  const plain = text.replace(/\[|\]/g, '').trim();
  if (plain.length <= 58) return 76;
  if (plain.length <= 82) return 68;
  if (plain.length <= 106) return 60;
  return 54;
}

export function toStudioDesign(
  templateId: string,
  incomingVariables: Record<string, unknown> = {},
  options: ToStudioOptions = {}
): StudioDesignDocument {
  const defaults = (defaultTemplatesData as Record<string, Record<string, unknown>>)[templateId] || {};
  const variables: Record<string, unknown> = { ...defaults, ...(incomingVariables || {}) };
  const dims = templatesDimensions[templateId as TemplateId] || { width: 1080, height: 1080 };
  const width = Number(variables.width) || dims.width;
  const height = Number(variables.height) || dims.height;

  const defaultFade = DEFAULT_FADE_TEMPLATES.has(templateId);
  const fadeBaked =
    typeof options.fadeBaked === 'boolean'
      ? options.fadeBaked
      : typeof variables.fadeBaked === 'boolean'
        ? variables.fadeBaked
        : defaultFade;

  const bgColor = asString(
    templateId === '5-a'
      ? variables.backgroundColor
      : templateId === 'custom'
        ? variables.canvasBgColor
        : templateId === '1-a' || templateId === '1-b' || templateId === '4-a'
          ? undefined
          : '#000000',
    templateId === '1-a' || templateId === '4-a'
      ? '#FFFFFF'
      : templateId === '1-b'
        ? '#FFE600'
        : templateId === 'custom'
          ? '#0f172a'
          : '#000000'
  );

  const layers: CanvasLayer[] = [];
  let idCounter = 0;
  const nextId = (role: string) => `${templateId}-${role}-${++idCounter}`;
  const add = (layer: Omit<CanvasLayer, 'id'> & { id?: string }) => {
    layers.push({ ...layer, id: layer.id || nextId(layer.role || layer.type) });
  };

  const addBackgroundImage = (url: string, name = 'Background Image') => {
    if (!url) return;
    add({
      type: 'image',
      role: 'background',
      name,
      left: 0,
      top: 0,
      width,
      height,
      zIndex: 0,
      imageUrl: url,
      objectFit: 'cover',
    });
  };

  const addImage = (
    role: string,
    name: string,
    imageUrl: string | undefined,
    left: number,
    top: number,
    w: number,
    h: number,
    zIndex: number,
    extra: Partial<CanvasLayer> = {}
  ) => {
    if (!imageUrl) return;
    add({
      type: 'image',
      role,
      name,
      left,
      top,
      width: w,
      height: h,
      zIndex,
      imageUrl,
      objectFit: 'cover',
      ...extra,
    });
  };

  const addShape = (
    role: string,
    name: string,
    left: number,
    top: number,
    w: number,
    h: number,
    zIndex: number,
    extra: Partial<CanvasLayer> = {}
  ) => {
    add({
      type: 'shape',
      shapeType: 'rect',
      role,
      name,
      left,
      top,
      width: w,
      height: h,
      zIndex,
      backgroundColor: '#000000',
      ...extra,
    });
  };

  const addText = (
    role: string,
    name: string,
    text: string | undefined,
    left: number,
    top: number,
    w: number,
    h: number,
    zIndex: number,
    extra: Partial<CanvasLayer> = {}
  ) => {
    add({
      type: 'text',
      role,
      name,
      left,
      top,
      width: w,
      height: h,
      zIndex,
      text: text || '',
      color: '#FFFFFF',
      fontSize: 32,
      fontFamily: 'Inter',
      fontWeight: 'bold',
      textAlign: 'left',
      ...extra,
    });
  };

  // ── 1-A: Dual-Banner Product Flyer ────────────────────────────────────
  if (templateId === '1-a') {
    addShape('banner-1', 'Top Qualification Banner', 0, 0, 1080, 100, 10, { backgroundColor: '#000000' });
    addText('headerLine1', 'Top Banner Text', asString(variables.headerLine1), 20, 20, 1040, 60, 11, {
      fontSize: 44,
      textAlign: 'center',
      textTransform: 'uppercase',
    });
    addShape('banner-2', 'Hook Banner', 0, 100, 1080, 110, 12, { backgroundColor: '#E50914' });
    addText('headerLine2', 'Hook Banner Text', asString(variables.headerLine2), 20, 125, 1040, 64, 13, {
      fontSize: 52,
      textAlign: 'center',
      textTransform: 'uppercase',
    });
    addImage('subjectImage', 'Subject / Pain Portrait', asString(variables.subjectImage), 80, 240, 520, 620, 14, { borderRadius: 30 });
    addImage('productImage', '3D Product Mockup', asString(variables.productImage), 660, 300, 330, 460, 15, { objectFit: 'contain' });
    addText('priceBadgeText', 'Price Badge', asString(variables.priceBadgeText), 650, 780, 350, 72, 16, {
      fontSize: 38,
      color: '#000000',
      textAlign: 'center',
      textBackgroundColor: '#FFE600',
      borderRadius: 15,
    });
    addShape('footer-bg-1', 'Footer Banner 1', 0, 930, 540, 150, 17, { backgroundColor: '#E50914' });
    addShape('footer-bg-2', 'Footer Banner 2', 540, 930, 540, 150, 17, { backgroundColor: '#000000' });
    addText('footerLine1', 'Footer Reassurance 1', asString(variables.footerLine1), 24, 955, 492, 100, 18, {
      fontSize: 34,
      textAlign: 'center',
      textTransform: 'uppercase',
    });
    addText('footerLine2', 'Footer Reassurance 2', asString(variables.footerLine2), 564, 955, 492, 100, 18, {
      fontSize: 34,
      textAlign: 'center',
      textTransform: 'uppercase',
    });
  }

  // ── 1-B: Split Copy Product Flyer ─────────────────────────────────────
  else if (templateId === '1-b') {
    addImage('topBackgroundImage', 'Top Background', asString(variables.topBackgroundImage), 0, 0, 1080, 500, 5);
    addImage('productImage', 'Product Mockup', asString(variables.productImage), 780, 380, 230, 330, 12, { objectFit: 'cover' });
    addText('title', 'Main Title', asString(variables.title), 50, 530, 700, 130, 15, {
      fontSize: 56,
      color: '#000000',
      textTransform: 'uppercase',
    });
    addText('subtitle', 'Subtitle', asString(variables.subtitle), 50, 665, 700, 60, 15, {
      fontSize: 38,
      color: '#E50914',
      textTransform: 'uppercase',
    });
    addText('bodyParagraph', 'Body Copy', asString(variables.bodyParagraph), 50, 735, 650, 160, 15, {
      fontSize: 26,
      fontWeight: 'normal',
      color: '#111827',
      lineHeight: 1.35,
    });
    addText('priceBadgeText', 'Price Badge', asString(variables.priceBadgeText), 740, 740, 310, 64, 16, {
      fontSize: 26,
      textAlign: 'center',
      textBackgroundColor: '#00875A',
      borderRadius: 32,
    });
    addShape('footer-bg', 'Red Footer Bar', 0, 960, 1080, 120, 17, { backgroundColor: '#E50914' });
    addText('footerText', 'Footer Text', asString(variables.footerText), 40, 990, 1000, 60, 18, {
      fontSize: 36,
      textAlign: 'center',
      textTransform: 'uppercase',
    });
  }

  // ── 2-A: Publisher Content Card ───────────────────────────────────────
  else if (templateId === '2-a') {
    addBackgroundImage(asString(variables.backgroundImage));
    if (fadeBaked) {
      addShape('fade-baked', 'Baked-Text Dark Fade', 0, height - 450, width, 450, 4, {
        gradient:
          'linear-gradient(to top, rgba(0, 0, 0, 0.95) 0%, rgba(0, 0, 0, 0.6) 60%, rgba(0, 0, 0, 0) 100%)',
      });
    }
    addImage('logoUrl', 'Brand Logo', asString(variables.logoUrl), 50, 50, 180, 50, 10, { objectFit: 'contain' });
    if (!asString(variables.logoUrl)) {
      addShape('news-badge-bg', 'NEWS Badge', 50, 50, 112, 42, 10, { backgroundColor: '#000000', borderRadius: 4 });
      addText('news-badge', 'NEWS', 'NEWS', 50, 50, 112, 42, 11, { fontSize: 20, textAlign: 'center' });
    }
    const hasAvatar = asBool(variables.hasAvatar, false) || Boolean(asString(variables.avatarUrl));
    if (hasAvatar) {
      addImage('avatarUrl', 'Avatar Circle Inset', asString(variables.avatarUrl), 840, 540, 160, 160, 12, {
        shapeType: 'circle',
        borderRadius: 80,
        borderColor: '#FFFFFF',
        borderWidth: 6,
      });
    }
    addText('headline', 'Highlighted Headline', asString(variables.headline), 80, height - 360, 920, 280, 20, {
      fontSize: 48,
      textAlign: 'center',
      lineHeight: 1.2,
      highlightColor: asString(variables.highlightColor, '#E50914'),
    });
  }

  // ── 3-A: Native Social Promo ──────────────────────────────────────────
  else if (templateId === '3-a') {
    addBackgroundImage(asString(variables.backgroundImage));
    if (fadeBaked) {
      addShape('fade-baked', 'Baked-Text Dark Fade', 0, height - 420, width, 420, 4, { gradient: FADE_GRADIENT });
    }
    addImage('productImage', 'Circular Product Inset', asString(variables.productImage), 80, 80, 240, 240, 12, {
      shapeType: 'circle',
      borderRadius: 120,
      borderColor: '#FFE600',
      borderWidth: 8,
    });
    addText('badgeText', 'Exclusive Badge', asString(variables.badgeText), 720, 50, 310, 58, 15, {
      fontSize: 24,
      textAlign: 'center',
      textBackgroundColor: '#E50914',
      borderRadius: 8,
      textTransform: 'uppercase',
    });
    addText('headline', 'Promo Headline', asString(variables.headline), 50, height - 240, 980, 160, 20, {
      fontSize: 42,
      textAlign: 'center',
      lineHeight: 1.3,
      textBackgroundColor: 'rgba(0, 0, 0, 0.85)',
      borderRadius: 16,
      textTransform: 'uppercase',
    });
  }

  // ── 3-B: Native Social Post Card ──────────────────────────────────────
  else if (templateId === '3-b') {
    addBackgroundImage(asString(variables.backgroundImage));
    addShape('post-card', 'White Social Post Card', 140, 340, 800, 500, 10, { backgroundColor: '#FFFFFF', borderRadius: 24 });
    addImage('postAvatar', 'Author Avatar', asString(variables.postAvatar), 180, 380, 80, 80, 12, {
      shapeType: 'circle',
      borderRadius: 40,
    });
    addText('postAuthor', 'Author Name', asString(variables.postAuthor), 280, 382, 520, 38, 13, {
      fontSize: 28,
      color: '#0F1419',
    });
    addText('postHandle', 'Author Handle', asString(variables.postHandle), 280, 422, 520, 30, 13, {
      fontSize: 22,
      fontWeight: 'normal',
      color: '#536471',
    });
    addShape('post-divider', 'Post Divider', 180, 625, 720, 2, 13, { backgroundColor: '#EFF3F4' });
    addText('postContent', 'Post Body', asString(variables.postContent), 180, 500, 720, 170, 14, {
      fontSize: 32,
      fontWeight: 'normal',
      color: '#0F1419',
      lineHeight: 1.4,
    });
    addText('postStats', 'Engagement Stats', asString(variables.postStats), 180, 760, 700, 36, 15, {
      fontSize: 20,
      color: '#536471',
    });
  }

  // ── 4-A: Recruitment Flyer ────────────────────────────────────────────
  else if (templateId === '4-a') {
    addText('headerTitle', 'Recruitment Header', asString(variables.headerTitle), 20, 36, 1040, 70, 15, {
      fontSize: 56,
      color: '#E50914',
      textAlign: 'center',
      textTransform: 'uppercase',
      letterSpacing: 1,
    });
    addShape('header-line', 'Header Underline', 0, 136, 1080, 4, 16, { backgroundColor: '#E50914' });
    addImage('bodyImage', 'Corporate Body Image', asString(variables.bodyImage), 80, 180, 920, 600, 12, { borderRadius: 16 });
    addImage('flagBadgeUrl', 'Flag Badge', asString(variables.flagBadgeUrl), 110, 210, 120, 80, 14, { borderRadius: 4 });
    addText('footerSalary', 'Salary Breakdown', asString(variables.footerSalary), 80, 805, 920, 70, 18, {
      fontSize: 44,
      color: '#000000',
      textAlign: 'center',
      textTransform: 'uppercase',
    });
    addText('footerCommissions', 'Commissions', asString(variables.footerCommissions), 80, 880, 920, 60, 18, {
      fontSize: 38,
      color: '#E50914',
      textAlign: 'center',
      textTransform: 'uppercase',
    });
  }

  // ── 5-A: Typographic Flyer ────────────────────────────────────────────
  else if (templateId === '5-a') {
    addText('title', 'Main Title', asString(variables.title), 100, height * 0.25, 880, 200, 10, {
      fontSize: 72,
      textAlign: 'center',
      lineHeight: 1.2,
      textTransform: 'uppercase',
    });
    addText('subtitle', 'Subtitle', asString(variables.subtitle), 100, height * 0.45, 880, 160, 10, {
      fontSize: 44,
      fontWeight: 'normal',
      textAlign: 'center',
      lineHeight: 1.4,
    });
    addText('emoji', 'Corner Emoji', asString(variables.emoji), 80, height - 240, 920, 170, 12, {
      fontSize: 120,
      fontWeight: 'normal',
      textAlign: 'center',
    });
  }

  // ── custom: pass through Layer JSON v2 ────────────────────────────────
  else if (templateId === 'custom') {
    const rawLayers = Array.isArray(variables.layers) ? (variables.layers as CanvasLayer[]) : [];
    rawLayers.forEach((layer) => {
      if (layer && typeof layer === 'object') {
        layers.push({ ...layer, fontFamily: layer.fontFamily || 'Inter' });
      }
    });
  }

  // ── HD-1: Red Circle & Jitter Arrow ───────────────────────────────────
  else if (templateId === 'hd-red-circle') {
    addImage('subjectImage', 'Subject Photo', asString(variables.subjectImage), 0, 0, width, height, 0);
    if (fadeBaked) {
      addShape('fade-baked', 'Dark Fade Overlay', 0, height - 480, width, 480, 4, { gradient: FADE_GRADIENT });
    }
    const circlePos = (variables.circlePos as { cx?: number; cy?: number; r?: number }) || {};
    const cx = Number(circlePos.cx) || 780;
    const cy = Number(circlePos.cy) || 360;
    const r = Number(circlePos.r) || 130;
    addImage('mysteryImage', 'Mystery Inset', asString(variables.mysteryImage), cx - r, cy - r, r * 2, r * 2, 12, {
      shapeType: 'circle',
      borderRadius: r,
      borderColor: '#E50914',
      borderWidth: 8,
    });
    addText('headlineWhite', 'White Headline', asString(variables.headlineWhite), 60, 720, 960, 110, 18, {
      fontSize: 64,
      fontFamily: 'Anton',
      fontWeight: 'normal',
      textAlign: 'left',
      textTransform: 'uppercase',
    });
    addText('headlineYellow', 'Yellow Headline', asString(variables.headlineYellow), 60, 830, 960, 160, 18, {
      fontSize: 58,
      fontFamily: 'Anton',
      fontWeight: 'normal',
      color: '#FFE600',
      textTransform: 'uppercase',
    });
    addText('footerReassurance', 'Footer Reassurance', asString(variables.footerReassurance), 60, height - 110, 960, 50, 20, {
      fontSize: 22,
      fontWeight: 'normal',
      fontStyle: 'italic',
      color: '#A3A3A3',
    });
  }

  // ── HD-2: Tabloid Breaking News Card ──────────────────────────────────
  else if (templateId === 'hd-breaking-news') {
    addBackgroundImage(asString(variables.backgroundImage));
    if (fadeBaked) {
      addShape('fade-baked', 'Baked-Text Dark Fade', 0, height - 620, width, 620, 4, { gradient: FADE_GRADIENT });
    }
    addText('alertBadgeText', 'Breaking Alert Badge', asString(variables.alertBadgeText), 50, 50, 300, 56, 14, {
      fontSize: 22,
      textAlign: 'center',
      textBackgroundColor: '#E50914',
      borderRadius: 28,
      letterSpacing: 2,
      textTransform: 'uppercase',
    });
    addShape('news-card', 'Lower-Third News Card', 50, height - 350, width - 100, 300, 16, {
      backgroundColor: '#0D0D0D',
      borderRadius: 16,
      borderColor: 'rgba(255,255,255,0.16)',
      borderWidth: 1,
    });
    addText('sourceText', 'Source Ticker', asString(variables.sourceText), 82, height - 320, width - 164, 36, 18, {
      fontSize: 20,
      color: '#E50914',
      textTransform: 'uppercase',
      letterSpacing: 2,
    });
    addText('headline', 'News Headline', asString(variables.headline), 82, height - 275, width - 164, 150, 19, {
      fontSize: 42,
      lineHeight: 1.15,
      textTransform: 'uppercase',
      highlightColor: '#E50914',
    });
    addText('subtitle', 'News Subtitle', asString(variables.subtitle), 82, height - 115, width - 164, 64, 18, {
      fontSize: 22,
      fontWeight: 'normal',
      color: '#D4D4D8',
      lineHeight: 1.3,
    });
  }

  // ── HD-3: Native SMS / Notification Overlay ───────────────────────────
  else if (templateId === 'hd-native-alert') {
    addBackgroundImage(asString(variables.backgroundImage));
    if (fadeBaked) {
      addShape('fade-baked', 'Baked-Text Dark Fade', 0, height - 300, width, 300, 4, {
        gradient: 'linear-gradient(to top, rgba(0, 0, 0, 0.7) 0%, rgba(0, 0, 0, 0) 100%)',
      });
    }
    addShape('alert-shadow', 'Alert Shadow', 64, 76, width - 128, 260, 9, {
      backgroundColor: 'rgba(0, 0, 0, 0.35)',
      borderRadius: 30,
    });
    addShape('alert-card', 'iOS Alert Card', 60, 70, width - 120, 260, 10, {
      backgroundColor: 'rgba(255, 255, 255, 0.95)',
      borderRadius: 30,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      borderWidth: 1.5,
    });
    addText('senderName', 'Sender Name', asString(variables.senderName), 120, 105, 480, 40, 13, {
      fontSize: 26,
      color: '#111827',
    });
    addText('timestamp', 'Timestamp', asString(variables.timestamp), 660, 110, 300, 30, 13, {
      fontSize: 18,
      fontWeight: 'normal',
      color: '#6B7280',
      textAlign: 'right',
    });
    addText('messageText', 'Message Text', asString(variables.messageText), 120, 165, 840, 120, 14, {
      fontSize: 26,
      fontWeight: 'normal',
      color: '#111827',
      lineHeight: 1.35,
    });
    addText('calloutBadge', 'Proof Badge', asString(variables.calloutBadge), 120, height - 230, 420, 50, 18, {
      fontSize: 24,
      textAlign: 'center',
      textBackgroundColor: '#059669',
      borderRadius: 25,
      textTransform: 'uppercase',
    });
    addText('bottomNotice', 'Bottom Notice', asString(variables.bottomNotice), 120, height - 130, 840, 50, 18, {
      fontSize: 22,
      fontWeight: 'normal',
      color: '#E5E7EB',
    });
  }

  // ── LADbible 237: 4:5 Tabloid News Card ───────────────────────────────
  else if (templateId === 'ladbible-237') {
    addBackgroundImage(asString(variables.backgroundImage), 'Background Image');
    if (fadeBaked) {
      addShape('fade-baked', 'Dark Fade Overlay', 0, height - 800, width, 800, 4, { gradient: FADE_GRADIENT });
    }
    const accent = asString(variables.accentColor, asString(variables.highlightColor, '#E50914'));
    const underlineColor = asString(variables.underlineColor, '#E50914');
    const showInset = asBool(variables.showInset, false);
    const insetUrl = asString(variables.insetImage).trim();
    if (showInset && insetUrl.length > 0) {
      addImage('insetImage', 'Circle Inset', insetUrl, 56, 56, 260, 260, 12, {
        shapeType: 'circle',
        borderRadius: 130,
        borderColor: '#FFFFFF',
        borderWidth: 9,
      });
    }
    addText('badgeText', 'News Badge', asString(variables.badgeText), 756, 56, 268, 84, 14, {
      fontFamily: 'Anton',
      fontWeight: 'normal',
      fontSize: 42,
      color: '#000000',
      textAlign: 'center',
      textBackgroundColor: '#FFFFFF',
      borderRadius: 4,
      textTransform: 'uppercase',
    });
    const headline = asString(variables.headline);
    const headlineSize = headlineFontSizeFor(headline);
    addText('headline', 'Headline Text', headline, 56, height - 526, 968, 360, 20, {
      fontFamily: 'Anton',
      fontWeight: 'normal',
      fontSize: headlineSize,
      color: '#FFFFFF',
      textAlign: 'left',
      lineHeight: 1.08,
      highlightColor: accent,
      textTransform: 'uppercase',
    });
    addShape('underline-bar', 'Underline Bar', 56, height - 146, 968, 8, 21, {
      backgroundColor: underlineColor,
    });
    addText('footerTag', 'Footer Tag', asString(variables.footerTag), 56, height - 90, 968, 40, 22, {
      fontFamily: 'Inter',
      fontWeight: 'bold',
      fontStyle: 'italic',
      fontSize: 30,
      color: '#F3F4F6',
      letterSpacing: 1.2,
      textTransform: 'uppercase',
      textAlign: 'left',
    });
  }

  // Fallback for unknown/dynamic templates: use supplied layers or a clean text card.
  else {
    if (Array.isArray(variables.layers)) {
      for (const layer of variables.layers as CanvasLayer[]) {
        if (layer && typeof layer === 'object') layers.push(layer);
      }
    }
    if (layers.length === 0) {
      addText('title', 'Title', asString(variables.headline) || asString(variables.title) || 'SUPERADS', 80, 200, 920, 220, 10, {
        fontFamily: 'Anton',
        fontWeight: 'normal',
        fontSize: 64,
        textAlign: 'center',
        lineHeight: 1.1,
        textTransform: 'uppercase',
      });
    }
  }

  // Keep base layers first; sort by zIndex ascending.
  const sorted = [...layers]
    .map((layer, index) => ({ layer, index }))
    .sort((a, b) => (a.layer.zIndex ?? 0) - (b.layer.zIndex ?? 0) || a.index - b.index)
    .map(({ layer }) => layer);

  const backgroundLayer = sorted.find((layer) => layer.role === 'background' && layer.type === 'image');
  return {
    name: options.name || `SuperAds · ${templateId}`,
    templateId,
    presetId: options.presetId,
    width,
    height,
    canvasBgColor: bgColor,
    backgroundImage: backgroundLayer?.imageUrl,
    fadeBaked,
    layers: sorted,
  };
}

function gradientFillFromCss(css: string, objectHeight: number) {
  // Fabric v6 pixel gradients use coordinates relative to the object's top-left corner.
  const stops: Array<{ offset: number; color: string; opacity: number }> = [];
  const regex = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)\s*([\d.]+)%/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(css)) !== null) {
    const r = Math.round(Number(match[1])).toString(16).padStart(2, '0');
    const g = Math.round(Number(match[2])).toString(16).padStart(2, '0');
    const b = Math.round(Number(match[3])).toString(16).padStart(2, '0');
    stops.push({
      offset: Number(match[5]) / 100,
      color: `#${r}${g}${b}`,
      opacity: match[4] !== undefined ? Number(match[4]) : 1,
    });
  }
  if (stops.length === 0) {
    stops.push({ offset: 0, color: '#000000', opacity: 0.95 }, { offset: 1, color: '#000000', opacity: 0 });
  }
  const toTop = /to top/i.test(css);
  return {
    type: 'linear',
    gradientUnits: 'pixels',
    coords: toTop
      ? { x1: 0, y1: objectHeight, x2: 0, y2: 0 }
      : { x1: 0, y1: 0, x2: 0, y2: objectHeight },
    colorStops: stops,
    offsetX: 0,
    offsetY: 0,
  };
}

/** Serializes a StudioDesignDocument into Fabric v6-compatible canvas JSON. */
export function toFabricCanvasJson(document: Pick<StudioDesignDocument, 'width' | 'height' | 'canvasBgColor' | 'layers'>): string {
  const objects: Record<string, unknown>[] = [];
  const sorted = [...(document.layers || [])].sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));

  for (const layer of sorted) {
    if (!layer) continue;
    const opacity = typeof layer.opacity === 'number' ? Math.max(0, Math.min(1, layer.opacity)) : 1;

    if (layer.type === 'shape') {
      const isCircle = layer.shapeType === 'circle';
      const fill = layer.gradient ? gradientFillFromCss(layer.gradient, layer.height) : layer.backgroundColor || '#000000';
      const base: Record<string, unknown> = {
        type: isCircle ? 'circle' : 'rect',
        left: layer.left,
        top: layer.top,
        width: layer.width,
        height: layer.height,
        fill,
        opacity,
        role: layer.role,
        name: layer.name,
      };
      if (layer.role === 'fade-baked') {
        base.selectable = false;
        base.evented = false;
        base.hoverCursor = 'default';
        base.locked = true;
      }
      if (isCircle) {
        base.radius = layer.width / 2;
      }
      if (layer.borderRadius && !isCircle) {
        base.rx = layer.borderRadius;
        base.ry = layer.borderRadius;
      }
      if (layer.borderWidth) {
        base.stroke = layer.borderColor || '#FFFFFF';
        base.strokeWidth = layer.borderWidth;
      }
      objects.push(base);
      continue;
    }

    if (layer.type === 'image') {
      if (!layer.imageUrl) continue;
      const parentLayerId = `${layer.role || 'image'}-${objects.length}`;
      const imageObj: Record<string, unknown> = {
        type: 'image',
        src: withPlatePreviewParam(layer.imageUrl),
        left: layer.left,
        top: layer.top,
        width: layer.width,
        height: layer.height,
        scaleX: 1,
        scaleY: 1,
        opacity,
        role: layer.role,
        name: layer.name,
        layerId: parentLayerId,
        imageFit: layer.objectFit || 'cover',
        fitBox: {
          left: layer.left,
          top: layer.top,
          width: layer.width,
          height: layer.height,
        },
      };
      if (layer.shapeType === 'circle') {
        imageObj.clipPath = {
          type: 'circle',
          radius: Math.min(layer.width, layer.height) / 2,
          originX: 'center',
          originY: 'center',
        };
      }
      objects.push(imageObj);
      if (layer.shapeType === 'circle' && layer.borderWidth) {
        objects.push({
          type: 'circle',
          left: layer.left,
          top: layer.top,
          width: layer.width,
          height: layer.height,
          radius: layer.width / 2,
          fill: 'transparent',
          stroke: layer.borderColor || '#FFFFFF',
          strokeWidth: layer.borderWidth,
          selectable: false,
          evented: false,
          role: `${layer.role || 'image'}-border`,
          name: `${layer.name || 'Inset'} Border`,
          helperParentId: parentLayerId,
        });
      }
      continue;
    }

    if (layer.type === 'text') {
      const hasBg = Boolean(layer.textBackgroundColor && layer.textBackgroundColor !== 'transparent');
      const parentLayerId = `${layer.role || 'text'}-${objects.length}`;
      if (hasBg) {
        objects.push({
          type: 'rect',
          left: layer.left,
          top: layer.top,
          width: layer.width,
          height: layer.height,
          fill: layer.textBackgroundColor,
          rx: layer.borderRadius || 0,
          ry: layer.borderRadius || 0,
          opacity,
          selectable: false,
          evented: false,
          role: `${layer.role || 'text'}-bg`,
          name: `${layer.name || 'Text'} Background`,
          helperParentId: parentLayerId,
        });
      }
      const highlightColor = layer.highlightColor || '#E50914';
      const sourceText = layer.text || '';
      const rawText =
        layer.textTransform === 'uppercase'
          ? sourceText.toUpperCase()
          : layer.textTransform === 'lowercase'
            ? sourceText.toLowerCase()
            : sourceText;
      const parsed = hasHighlightSyntax(rawText)
        ? parseHighlightForFabric(rawText, highlightColor)
        : { text: rawText, styles: {} };

      const textObj: Record<string, unknown> = {
        type: 'textbox',
        left: layer.left,
        top: layer.top,
        width: layer.width,
        text: parsed.text,
        fontSize: layer.fontSize || 32,
        fontFamily: layer.fontFamily || 'Inter',
        fontWeight: layer.fontWeight || 'normal',
        fontStyle: layer.fontStyle || 'normal',
        fill: layer.color || '#FFFFFF',
        textAlign: layer.textAlign || 'left',
        lineHeight: layer.lineHeight ? Number(layer.lineHeight) : 1.2,
        opacity,
        styles: parsed.styles,
        editable: true,
        role: layer.role,
        name: layer.name,
        layerId: parentLayerId,
        rawText,
        highlightColor,
      };
      if (layer.letterSpacing) {
        textObj.charSpacing = Number(layer.letterSpacing) * 10;
      }
      if (layer.textBackgroundColor && layer.textBackgroundColor !== 'transparent') {
        // Textbox alignment is horizontal only; anchor the text's vertical center to the badge box.
        textObj.originY = 'center';
        textObj.top = layer.top + layer.height / 2;
      }
      objects.push(textObj);
    }
  }

  return JSON.stringify({
    version: '6.0.0',
    background: document.canvasBgColor || '#000000',
    objects,
  });
}

export function toStudioDesignWithCanvas(
  templateId: string,
  variables: Record<string, unknown> = {},
  options: ToStudioOptions = {}
): StudioDesignDocument & { canvas_json: string } {
  const doc = toStudioDesign(templateId, variables, options);
  return { ...doc, canvas_json: toFabricCanvasJson(doc) };
}
