import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ensureStateSubdir, getStateDir, getUploadsDir } from '@/lib/state-dir';
import {
  buildPlateUrl,
  extractPlateFilename,
  getSandhaPlateDir,
  sanitizePlateFilename,
} from '@/core/presets/plate-store';
import { SANDHA_PRESET_PACK } from '@/core/presets/sandha-ladbible-237';
import { readHubManifest } from '@/core/hub';
import type { AssetClassification } from '@/core/hub';
import staticPlateIndex from '@/data/assets/sandha-plates.json';

export type AssetStatus = 'clean' | 'fade-baked' | 'blocked';

export interface AssetRecord {
  id: string;
  filename: string;
  url: string;
  thumbUrl?: string;
  status: AssetStatus;
  classification: AssetClassification;
  flagged?: boolean;
  flagReason?: string;
  angle: string;
  emotion: string;
  scene: string;
  reusable: boolean;
  source: 'sandha-plate' | 'preset' | 'state-index' | 'hub-manifest' | 'upload';
  brand: string;
  label?: string;
  headline?: string;
  available?: boolean;
  tags?: string[];
  dir?: '' | 'launched' | 'fresh_agy';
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
const FLAGGED_CLASSIFICATIONS = new Set<AssetClassification>([
  'policy-risk',
  'watermark',
  'other-brand',
]);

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

function legacyStatusFromClassification(classification: AssetClassification, hardBlock = false): AssetStatus {
  if (hardBlock || FLAGGED_CLASSIFICATIONS.has(classification)) return 'blocked';
  if (classification === 'clean-plate' || classification === 'fresh-agy') return 'clean';
  return 'fade-baked';
}

function defaultClassificationFromStatus(status: AssetStatus): AssetClassification {
  if (status === 'blocked') return 'policy-risk';
  if (status === 'clean') return 'clean-plate';
  return 'baked-render';
}

function urlsFromHubEntry(dockerFile?: string | null, thumbFile?: string | null): {
  url: string;
  thumbUrl: string;
  dir: '' | 'launched' | 'fresh_agy';
} {
  let url = '';
  let dir: '' | 'launched' | 'fresh_agy' = '';
  if (dockerFile) {
    const clean = dockerFile.replace(/^\/+/, '');
    const slashIdx = clean.indexOf('/');
    if (slashIdx === -1) {
      url = buildPlateUrl(clean, { thumb: false });
      dir = '';
    } else {
      const prefix = clean.slice(0, slashIdx);
      const name = clean.slice(slashIdx + 1);
      if (prefix === 'launched' || prefix === 'fresh_agy') {
        dir = prefix;
        url = buildPlateUrl(name, { dir: prefix, thumb: false });
      }
    }
  }
  let thumbUrl = '';
  if (thumbFile) {
    const cleanThumb = thumbFile.replace(/^\/+/, '');
    if (cleanThumb.startsWith('thumbs/')) {
      thumbUrl = buildPlateUrl(cleanThumb.slice('thumbs/'.length), { dir: 'thumbs', thumb: false });
    } else {
      thumbUrl = buildPlateUrl(cleanThumb, { thumb: true });
    }
  } else if (url) {
    const clean = (dockerFile || '').replace(/^\/+/, '');
    const slashIdx = clean.indexOf('/');
    if (slashIdx === -1) thumbUrl = buildPlateUrl(clean, { thumb: true });
    else thumbUrl = buildPlateUrl(clean.slice(slashIdx + 1), { dir, thumb: true });
  }
  return { url, thumbUrl, dir };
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
    const classification = defaultClassificationFromStatus(status);
    records.set(filename, {
      id: meta?.id || filename.replace(/\.[^.]+$/, ''),
      filename,
      url: buildPlateUrl(filename, { thumb: false }),
      thumbUrl: buildPlateUrl(filename, { thumb: true }),
      status,
      classification,
      flagged: status === 'blocked',
      angle: meta?.angle || ad.angle,
      emotion: meta?.emotion || emotion,
      scene: meta?.scene || scene,
      reusable: meta?.reusable ?? status !== 'blocked',
      source: meta ? 'sandha-plate' : 'preset',
      brand: 'AZADI',
      label: ad.label,
      headline: ad.variables.headline,
      available: fs.existsSync(path.join(getSandhaPlateDir() || '', filename)),
      dir: '',
    });
  }
  return [...records.values()];
}

function applyOverride(record: AssetRecord, override?: Partial<AssetRecord>): AssetRecord {
  if (!override) return record;
  const status = (override.status as AssetStatus) || record.status;
  const classification = override.classification || record.classification || defaultClassificationFromStatus(status);
  const flagged = Boolean(
    override.flagged ?? record.flagged ?? (status === 'blocked' || FLAGGED_CLASSIFICATIONS.has(classification))
  );
  return {
    ...record,
    ...override,
    id: override.id || record.id,
    filename: record.filename,
    url: override.url || record.url,
    thumbUrl: override.thumbUrl || record.thumbUrl,
    status,
    classification,
    flagged,
    angle: override.angle || record.angle,
    emotion: override.emotion || record.emotion,
    scene: override.scene || record.scene,
    reusable:
      typeof override.reusable === 'boolean'
        ? override.reusable
        : status === 'blocked'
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
    const url = `/api/assets?file=${encodeURIComponent(filename)}`;
    records.push({
      id: `upload-${filename}`,
      filename,
      url,
      thumbUrl: url,
      status: 'clean',
      classification: 'clean-plate',
      flagged: false,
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

function scanPlateSubdir(
  plateDir: string,
  subdir: '' | 'fresh_agy' | 'launched',
  records: Map<string, AssetRecord>,
  seenKeys: Set<string>,
  suppressedKeys: Set<string>
) {
  const targetDir = subdir ? path.join(plateDir, subdir) : plateDir;
  if (!fs.existsSync(targetDir)) return;
  try {
    for (const rawName of fs.readdirSync(targetDir)) {
      const filename = sanitizePlateFilename(rawName);
      if (!filename || !IMAGE_EXT.test(filename)) continue;
      const key = subdir ? `${subdir}/${filename}` : filename;
      seenKeys.add(key);
      if (records.has(key) || suppressedKeys.has(key)) continue;
      const meta = subdir === '' ? STATIC_BY_FILENAME.get(filename) : undefined;
      const classification: AssetClassification =
        subdir === 'fresh_agy'
          ? 'fresh-agy'
          : subdir === 'launched'
            ? 'launched-ad'
            : meta
              ? defaultClassificationFromStatus(meta.status)
              : filename === UNSAFE_FILENAME
                ? 'policy-risk'
                : 'baked-render';
      const status: AssetStatus = meta?.status || legacyStatusFromClassification(classification);
      const [emotion, scene] = ANGLE_FALLBACK[meta?.angle || ''] || [
        subdir === 'fresh_agy' ? 'authentic' : 'curiosity',
        subdir === 'fresh_agy' ? 'scene' : subdir === 'launched' ? 'launched' : 'news',
      ];
      records.set(key, {
        id: meta?.id || key.replace(/\.[^.]+$/, ''),
        filename,
        url: buildPlateUrl(filename, { dir: subdir, thumb: false }),
        thumbUrl: buildPlateUrl(filename, { dir: subdir, thumb: true }),
        status,
        classification,
        flagged: status === 'blocked' || FLAGGED_CLASSIFICATIONS.has(classification),
        angle: meta?.angle || (subdir === 'fresh_agy' ? 'fresh_agy' : subdir === 'launched' ? 'launched_winner' : 'unclassified_plate'),
        emotion: meta?.emotion || emotion,
        scene: meta?.scene || scene,
        reusable: meta?.reusable ?? status !== 'blocked',
        source: meta ? 'sandha-plate' : 'preset',
        brand: 'AZADI',
        available: true,
        dir: subdir,
      });
    }
  } catch {
    // unreadable directory
  }
}

export interface ListAssetsOptions {
  brand?: string;
  status?: string;
  classification?: string;
  includeFlagged?: boolean;
}

/**
 * Reusable asset index for one brand workspace.
 * Merges SANDHA_PLATE_DIR (root, fresh_agy, launched), hub/manifest.json,
 * static 65-plate classification, preset metadata, asset-index.json overrides,
 * and uploaded assets. Hides watermark/policy-risk/other-brand items by default.
 */
export function listAssets(options: ListAssetsOptions = {}): AssetRecord[] {
  const brand = (options.brand || 'AZADI').trim() || 'AZADI';
  const isSafari = brand.toLowerCase().includes('safari');
  const includeFlagged = Boolean(options.includeFlagged);
  const overrides = stateAssetIndexOverrides();
  const records = new Map<string, AssetRecord>();
  const seenMd5 = new Set<string>();

  if (!isSafari) {
    const plateDir = getSandhaPlateDir();
    const seenKeys = new Set<string>();
    const suppressedKeys = new Set<string>();

    // 1. Merge hub/manifest.json first for authoritative deduped classifications
    const hubManifest = readHubManifest();
    if (hubManifest) {
      for (const entry of hubManifest.assets) {
        const key = entry.dockerFile ? entry.dockerFile.replace(/^\/+/, '') : entry.filename;
        if (entry.md5) {
          if (seenMd5.has(entry.md5)) {
            seenKeys.add(key);
            suppressedKeys.add(key);
            continue;
          }
          seenMd5.add(entry.md5);
        }
        const { url, thumbUrl, dir } = urlsFromHubEntry(entry.dockerFile, entry.thumbFile);
        const isFlagged =
          Boolean(entry.hardBlock) ||
          FLAGGED_CLASSIFICATIONS.has(entry.classification) ||
          Boolean(entry.tags?.some((t) => /branded-bottle|watermark|nudity/i.test(t)));
        const status = legacyStatusFromClassification(entry.classification, isFlagged);
        const fileExists = Boolean(
          entry.dockerFile && plateDir && fs.existsSync(path.join(plateDir, entry.dockerFile))
        );
        const thumbExists = Boolean(
          entry.thumbFile && plateDir && fs.existsSync(path.join(plateDir, entry.thumbFile))
        );

        records.set(key, {
          id: entry.id,
          filename: entry.filename,
          url: url || thumbUrl,
          thumbUrl: thumbUrl || url,
          status,
          classification: entry.classification,
          flagged: isFlagged,
          flagReason: entry.reason,
          angle: entry.primaryPool || entry.classification,
          emotion: entry.classification === 'fresh-agy' ? 'authentic' : entry.classification === 'launched-ad' ? 'proven' : 'curiosity',
          scene: entry.primaryPool || 'hub',
          reusable: !isFlagged && (entry.classification === 'clean-plate' || entry.classification === 'fresh-agy' || entry.classification === 'launched-ad'),
          source: 'hub-manifest',
          brand: 'AZADI',
          available: fileExists || thumbExists || (!plateDir && Boolean(url || thumbUrl)),
          tags: entry.tags,
          dir,
        });
      }
    }

    // 2. Scan live SANDHA_PLATE_DIR (root + fresh_agy + launched)
    if (plateDir && fs.existsSync(plateDir)) {
      scanPlateSubdir(plateDir, 'fresh_agy', records, seenKeys, suppressedKeys);
      scanPlateSubdir(plateDir, 'launched', records, seenKeys, suppressedKeys);
      scanPlateSubdir(plateDir, '', records, seenKeys, suppressedKeys);
    }

    // 3. Preset metadata keeps the drawer populated even before Docker volume mounts
    for (const presetRecord of presetPlateMetadata()) {
      if (
        seenKeys.has(presetRecord.filename) ||
        records.has(presetRecord.filename) ||
        suppressedKeys.has(presetRecord.filename)
      ) continue;
      records.set(presetRecord.filename, presetRecord);
    }

    // 4. Full 65-plate static classification
    for (const meta of STATIC_INDEX) {
      if (records.has(meta.filename) || suppressedKeys.has(meta.filename)) continue;
      const exists = Boolean(plateDir && fs.existsSync(path.join(plateDir, meta.filename)));
      const classification = defaultClassificationFromStatus(meta.status);
      records.set(meta.filename, {
        id: meta.id,
        filename: meta.filename,
        url: exists ? buildPlateUrl(meta.filename, { thumb: false }) : '',
        thumbUrl: exists ? buildPlateUrl(meta.filename, { thumb: true }) : '',
        status: meta.status,
        classification,
        flagged: meta.status === 'blocked',
        angle: meta.angle,
        emotion: meta.emotion,
        scene: meta.scene,
        reusable: meta.reusable,
        source: 'sandha-plate',
        brand: 'AZADI',
        available: exists,
        dir: '',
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

  // Dedupe by filename if both a static entry and hub entry share the exact basename
  const deduped = new Map<string, AssetRecord>();
  for (const record of merged) {
    const existing = deduped.get(record.filename);
    if (!existing) {
      deduped.set(record.filename, record);
    } else if (existing.source !== 'hub-manifest' && record.source === 'hub-manifest') {
      deduped.set(record.filename, { ...existing, ...record, available: existing.available || record.available });
    } else if (existing.source !== 'upload' && record.source === 'upload') {
      deduped.set(record.filename, record);
    }
  }

  return [...deduped.values()].filter((record) => {
    const isFlagged = Boolean(record.flagged) || record.status === 'blocked' || FLAGGED_CLASSIFICATIONS.has(record.classification);
    if (!includeFlagged && options.status !== 'blocked' && isFlagged) return false;
    if (options.status && record.status !== options.status) return false;
    if (options.classification && record.classification !== options.classification) return false;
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
  const url = `/api/assets?file=${encodeURIComponent(filename)}`;
  return {
    id: `upload-${filename}`,
    filename,
    url,
    thumbUrl: url,
    status: 'clean',
    classification: 'clean-plate',
    flagged: false,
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
