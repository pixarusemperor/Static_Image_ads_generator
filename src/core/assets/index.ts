import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ensureStateSubdir, getStateDir, getUploadsDir } from '@/lib/state-dir';
import {
  extractPlateFilename,
  getSandhaPlateDir,
  sanitizePlateFilename,
} from '@/core/presets/plate-store';
import { SANDHA_PRESET_PACK } from '@/core/presets/sandha-ladbible-237';
import staticPlateIndex from '@/data/assets/sandha-plates.json';

export type AssetStatus = 'clean' | 'fade-baked' | 'blocked';

export interface AssetRecord {
  id: string;
  filename: string;
  url: string;
  status: AssetStatus;
  angle: string;
  emotion: string;
  scene: string;
  reusable: boolean;
  source: 'sandha-plate' | 'preset' | 'state-index' | 'upload';
  brand: string;
  label?: string;
  headline?: string;
  available?: boolean;
}

export interface StaticPlateMeta {
  id: string;
  filename: string;
  status: AssetStatus;
  angle: string;
  emotion: string;
  scene: string;
  reusable: boolean;
}

const STATIC_INDEX = staticPlateIndex as StaticPlateMeta[];
const STATIC_BY_FILENAME = new Map(STATIC_INDEX.map((entry) => [entry.filename, entry]));
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const UNSAFE_FILENAME = 'watermarked_img_10978164665835288053.jpg';

const ANGLE_FALLBACK: Record<string, [string, string]> = {
  '01_heritage_indian_secret': ['trust', 'heritage'],
  '02_blue_pill_health': ['fear', 'health'],
  '03_eponge_mecanisme': ['curiosity', 'kitchen'],
  '04_foyer_silence_infidelite': ['anxiety', 'bedroom'],
  '05_voix_client_whatsapp': ['social-proof', 'whatsapp'],
  '06_weird_pattern_interrupt': ['shock', 'street'],
  '07_argent_statut_tombeur': ['status', 'market'],
  '08_scandale_gouvernement': ['outrage', 'institution'],
  '09_faits_divers_quartiers': ['curiosity', 'neighborhood'],
  '10_raw_broll_plates': ['neutral', 'b-roll'],
};

export function classifyPlateStatus(filename: string, bakedText = true, blocked = false): AssetStatus {
  if (blocked || filename === UNSAFE_FILENAME) return 'blocked';
  return bakedText ? 'fade-baked' : 'clean';
}

export function statusFromManifestLike(rawStatus: string, bakedText: boolean, risky = false): AssetStatus {
  if (['drop-do-not-run', 'policy-review', 'reference-blueprint'].includes(rawStatus) || risky) {
    return 'blocked';
  }
  return classifyPlateStatus('', bakedText, false);
}

function stateAssetIndexOverrides(): Record<string, Partial<AssetRecord>> {
  const file = path.join(getStateDir(), 'asset-index.json');
  if (!fs.existsSync(file)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const overrides: Record<string, Partial<AssetRecord>> = {};
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && (item.filename || item.id)) {
          overrides[item.filename || item.id] = item;
        }
      }
    } else if (parsed && typeof parsed === 'object') {
      const source = Array.isArray(parsed.assets) ? parsed.assets : null;
      if (source) {
        for (const item of source) {
          if (item && (item.filename || item.id)) overrides[item.filename || item.id] = item;
        }
      } else {
        for (const [key, value] of Object.entries(parsed)) {
          if (value && typeof value === 'object') overrides[key] = value as Partial<AssetRecord>;
        }
      }
    }
    return overrides;
  } catch {
    return {};
  }
}

function presetPlateMetadata(): AssetRecord[] {
  const records = new Map<string, AssetRecord>();
  for (const ad of SANDHA_PRESET_PACK.ads) {
    const raw = String(ad.variables.backgroundImage || '');
    const filename = extractPlateFilename(raw);
    if (!filename || records.has(filename)) continue;
    const [emotion, scene] = ANGLE_FALLBACK[ad.angle] || ['curiosity', 'news'];
    const meta = STATIC_BY_FILENAME.get(filename);
    const status: AssetStatus = meta?.status || (filename === UNSAFE_FILENAME ? 'blocked' : 'fade-baked');
    records.set(filename, {
      id: meta?.id || filename.replace(/\.[^.]+$/, ''),
      filename,
      url: `/api/presets/plate/${encodeURIComponent(filename)}`,
      status,
      angle: meta?.angle || ad.angle,
      emotion: meta?.emotion || emotion,
      scene: meta?.scene || scene,
      reusable: meta?.reusable ?? status !== 'blocked',
      source: meta ? 'sandha-plate' : 'preset',
      brand: 'AZADI',
      label: ad.label,
      headline: ad.variables.headline,
      available: fs.existsSync(path.join(getSandhaPlateDir() || '', filename)),
    });
  }
  return [...records.values()];
}

function applyOverride(record: AssetRecord, override?: Partial<AssetRecord>): AssetRecord {
  if (!override) return record;
  return {
    ...record,
    ...override,
    id: override.id || record.id,
    filename: record.filename,
    url: override.url || record.url,
    status: (override.status as AssetStatus) || record.status,
    angle: override.angle || record.angle,
    emotion: override.emotion || record.emotion,
    scene: override.scene || record.scene,
    reusable:
      typeof override.reusable === 'boolean'
        ? override.reusable
        : (override.status as AssetStatus) === 'blocked'
          ? false
          : record.reusable,
    brand: override.brand || record.brand,
    source: record.source,
  };
}

function listUploadAssets(brand?: string): AssetRecord[] {
  const uploadsDir = path.join(getStateDir(), 'uploads');
  if (!fs.existsSync(uploadsDir)) return [];
  const records: AssetRecord[] = [];
  for (const filename of fs.readdirSync(uploadsDir)) {
    if (!IMAGE_EXT.test(filename)) continue;
    const prefix = filename.split('__')[0]?.toLowerCase() || '';
    const isSafariFile = prefix.startsWith('safari');
    const isAzadiFile = prefix.startsWith('azadi');
    const inferredBrand = isSafariFile ? 'Safari' : isAzadiFile ? 'AZADI' : '';
    if (brand) {
      const requestedIsSafari = /safari/i.test(brand);
      if (requestedIsSafari && !isSafariFile) continue;
      if (!requestedIsSafari && !isAzadiFile) continue;
    }
    records.push({
      id: `upload-${filename}`,
      filename,
      url: `/api/assets?file=${encodeURIComponent(filename)}`,
      status: 'clean',
      angle: 'upload',
      emotion: 'neutral',
      scene: 'upload',
      reusable: true,
      source: 'upload',
      brand: inferredBrand || brand || 'AZADI',
      label: filename.replace(/^[a-z]+__/, ''),
      available: true,
    });
  }
  return records.sort((a, b) => b.filename.localeCompare(a.filename));
}

/**
 * Reusable asset index for one brand workspace.
 * Scans SANDHA_PLATE_DIR when present, enriches with static/manifest/preset metadata
 * and explicit asset-index.json overrides, then appends uploaded assets.
 */
export function listAssets(options: { brand?: string; status?: string } = {}): AssetRecord[] {
  const brand = (options.brand || 'AZADI').trim() || 'AZADI';
  const brandLower = brand.toLowerCase();
  const isSafari = brandLower.includes('safari');
  const overrides = stateAssetIndexOverrides();
  const records = new Map<string, AssetRecord>();

  if (!isSafari) {
    const plateDir = getSandhaPlateDir();
    const seenInDir = new Set<string>();
    if (plateDir && fs.existsSync(plateDir)) {
      try {
        for (const rawName of fs.readdirSync(plateDir)) {
          const filename = sanitizePlateFilename(rawName);
          if (!filename || !IMAGE_EXT.test(filename)) continue;
          seenInDir.add(filename);
          const meta = STATIC_BY_FILENAME.get(filename);
          const status = meta?.status || (filename === UNSAFE_FILENAME ? 'blocked' : 'fade-baked');
          const [emotion, scene] = ANGLE_FALLBACK[meta?.angle || ''] || ['curiosity', 'news'];
          records.set(filename, {
            id: meta?.id || filename.replace(/\.[^.]+$/, ''),
            filename,
            url: `/api/presets/plate/${encodeURIComponent(filename)}`,
            status,
            angle: meta?.angle || 'unclassified_plate',
            emotion: meta?.emotion || emotion,
            scene: meta?.scene || scene,
            reusable: meta?.reusable ?? status !== 'blocked',
            source: meta ? 'sandha-plate' : 'preset',
            brand: 'AZADI',
            available: true,
          });
        }
      } catch {
        // unreadable volume -> fall back to metadata below
      }
    }

    // Preset metadata keeps the drawer populated even before the Drive plate volume mounts.
    for (const presetRecord of presetPlateMetadata()) {
      if (seenInDir.has(presetRecord.filename)) continue;
      if (!records.has(presetRecord.filename)) records.set(presetRecord.filename, presetRecord);
    }
    // Full 65-plate classification stays visible for reference; available flags missing files.
    for (const meta of STATIC_INDEX) {
      if (records.has(meta.filename)) continue;
      const exists = Boolean(plateDir && fs.existsSync(path.join(plateDir, meta.filename)));
      records.set(meta.filename, {
        id: meta.id,
        filename: meta.filename,
        url: exists ? `/api/presets/plate/${encodeURIComponent(meta.filename)}` : '',
        status: meta.status,
        angle: meta.angle,
        emotion: meta.emotion,
        scene: meta.scene,
        reusable: meta.reusable,
        source: 'sandha-plate',
        brand: 'AZADI',
        available: exists,
      });
    }
  }

  for (const upload of listUploadAssets(brand)) {
    if (records.has(upload.filename)) continue;
    records.set(upload.filename, upload);
  }

  const merged = [...records.values()].map((record) => {
    const override = overrides[record.filename] || overrides[record.id];
    return applyOverride(record, override);
  });

  return merged.filter((record) => {
    if (options.status && record.status !== options.status) return false;
    return true;
  });
}

export function sanitizeUploadFilename(filename: string): string | null {
  if (typeof filename !== 'string') return null;
  const base = path.basename(filename.trim());
  if (!base || base !== filename.trim()) return null;
  if (!/^[A-Za-z0-9._-]+$/.test(base) || base.includes('..')) return null;
  return base;
}

const EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

/** Stores an uploaded image in getStateDir()/uploads so Concept uploads are reusable. */
export function saveUploadedAsset(params: {
  buffer: Buffer;
  originalName?: string;
  mimeType?: string;
  brand?: string;
}): AssetRecord {
  const original = sanitizeUploadFilename(params.originalName || 'upload.png') || 'upload.png';
  const extFromName = original.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase();
  const extFromMime = (params.mimeType || '').split('/')[1]?.toLowerCase();
  const ext = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes(extFromName || '')
    ? (extFromName as string)
    : ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes(extFromMime || '')
      ? (extFromMime as string)
      : 'png';
  const brandRaw = (params.brand || 'AZADI').trim() || 'AZADI';
  const brand = /safari/i.test(brandRaw) ? 'Safari' : 'AZADI';
  const brandSlug = brand === 'Safari' ? 'safari' : 'azadi';
  const filename = `${brandSlug}__${Date.now()}__${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const uploadsDir = ensureStateSubdir(getUploadsDir());
  fs.writeFileSync(path.join(uploadsDir, filename), params.buffer);
  return {
    id: `upload-${filename}`,
    filename,
    url: `/api/assets?file=${encodeURIComponent(filename)}`,
    status: 'clean',
    angle: 'upload',
    emotion: 'neutral',
    scene: 'upload',
    reusable: true,
    source: 'upload',
    brand,
    label: original,
    available: true,
  };
}

export function readUploadedAsset(filename: string): { buffer: Buffer; mimeType: string } | null {
  const clean = sanitizeUploadFilename(filename);
  if (!clean) return null;
  const uploadsDir = path.resolve(getUploadsDir());
  const candidate = path.resolve(uploadsDir, clean);
  if (!candidate.startsWith(uploadsDir + path.sep)) return null;
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) return null;
  const ext = clean.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase() || 'png';
  return {
    buffer: fs.readFileSync(candidate),
    mimeType: EXT_MIME[ext] || 'application/octet-stream',
  };
}
