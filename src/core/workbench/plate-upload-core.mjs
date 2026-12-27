import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AZADI_LEAK_REGEX, SAFARI_LEAK_REGEX, safeDecode } from './diagnostics-core.mjs';

export const IMAGE_QUEUE_FILENAME = 'image-prompt-queue.json';
export const MAX_PLATE_UPLOAD_BYTES = 6 * 1024 * 1024;

export const ALLOWED_PLATE_MIMES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

function getStateDir() {
  return (process.env.SUPERADS_STATE_DIR || '').trim() || path.join(process.cwd(), 'data');
}

function getQueuePath() {
  return path.join(getStateDir(), 'designs', IMAGE_QUEUE_FILENAME);
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmp, filePath);
}

function readQueueAllStrict() {
  const filePath = getQueuePath();
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf-8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return [];
    throw err;
  }
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) {
    throw new Error(`Invalid image queue format in ${filePath}: expected JSON array`);
  }
  return parsed;
}

export function readImagePromptQueue(options = {}) {
  const items = readQueueAllStrict();
  const wantedStatus = options.status && options.status !== 'all' ? options.status : null;
  const brandFilter = options.brand ? String(options.brand) : null;
  const filterIsSafari = brandFilter ? /safari/i.test(brandFilter) : null;

  return items.filter((item) => {
    if (!item || typeof item !== 'object') return false;
    if (wantedStatus && item.status !== wantedStatus) return false;
    if (filterIsSafari !== null) {
      const itemIsSafari = /safari/i.test(String(item.brand || ''));
      if (itemIsSafari !== filterIsSafari) return false;
    }
    return true;
  });
}

export function appendImagePromptQueue(entries) {
  const existing = readQueueAllStrict();
  const now = new Date().toISOString();
  const added = [];

  for (const raw of entries) {
    const prompt = String(raw.prompt || '').trim();
    if (!prompt) continue;
    const id =
      raw.id && /^[A-Za-z0-9._-]{1,128}$/.test(raw.id)
        ? raw.id
        : `imgq-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const item = {
      id,
      brand: String(raw.brand || 'AZADI').trim() || 'AZADI',
      variantId: raw.variantId ? String(raw.variantId) : undefined,
      avatar: raw.avatar ? String(raw.avatar) : undefined,
      angle: raw.angle ? String(raw.angle) : undefined,
      scene: raw.scene ? String(raw.scene) : undefined,
      aspectRatio: '4:5',
      prompt,
      status: raw.status === 'fulfilled' ? 'fulfilled' : 'pending',
      createdAt: now,
    };
    existing.push(item);
    added.push(item);
  }

  writeJsonAtomic(getQueuePath(), existing);
  return added;
}

function assertQueueBrandMatch(items, targetId, uploaderBrand) {
  if (!uploaderBrand) return;
  const target = items.find((item) => item && item.id === targetId);
  if (!target) return;
  const uploaderIsSafari = /safari/i.test(String(uploaderBrand));
  const itemIsSafari = /safari/i.test(String(target.brand || ''));
  if (uploaderIsSafari !== itemIsSafari) {
    throw new Error(
      `Q49 violation: queue item "${targetId}" belongs to ${itemIsSafari ? 'Safari' : 'AZADI'}, cannot fulfill with ${uploaderIsSafari ? 'Safari' : 'AZADI'} plate.`
    );
  }
}

export function fulfillImagePromptQueueEntry(queueId, plateRef, uploaderBrand) {
  const targetId = String(queueId || '').trim();
  if (!targetId) return false;
  const existing = readQueueAllStrict();
  assertQueueBrandMatch(existing, targetId, uploaderBrand);
  let found = false;
  const next = existing.map((item) => {
    if (item && item.id === targetId) {
      found = true;
      return {
        ...item,
        status: 'fulfilled',
        fulfilledAt: new Date().toISOString(),
        fulfilledPlate: plateRef,
      };
    }
    return item;
  });
  if (found) {
    writeJsonAtomic(getQueuePath(), next);
  }
  return found;
}

export function sanitizeUploadedPlateFilename(filename, mimeType) {
  if (typeof filename !== 'string') return null;
  const trimmed = filename.trim();
  if (!trimmed || trimmed.startsWith('.') || trimmed.includes('\0') || trimmed.includes('..')) {
    return null;
  }
  const base = path.basename(trimmed);
  if (base !== trimmed) return null;
  const cleanStem = base
    .replace(/\.[^.]+$/, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  if (!cleanStem) return null;
  const extFromName = path.extname(base).toLowerCase();
  const allowedExt = ['.jpg', '.jpeg', '.png', '.webp'];
  const finalExt = allowedExt.includes(extFromName)
    ? extFromName
    : ALLOWED_PLATE_MIMES[mimeType] || '.jpg';
  return `${cleanStem}${finalExt}`;
}

function readStateManifestStrict() {
  const manifestPath = path.join(getStateDir(), 'hub', 'manifest.json');
  let text;
  try {
    text = fs.readFileSync(manifestPath, 'utf-8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return {
        manifestPath,
        manifest: {
          schemaVersion: '1.0',
          generatedAt: new Date().toISOString(),
          assets: [],
        },
      };
    }
    throw err;
  }
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.assets)) {
    throw new Error(`Invalid manifest.json format in ${manifestPath}`);
  }
  return {
    manifestPath,
    manifest: {
      ...parsed,
      assets: [...parsed.assets],
    },
  };
}

function writeStateManifestMerged(manifestPath, manifest, entry) {
  const existingIdx = manifest.assets.findIndex((a) => {
    if (!a) return false;
    if (entry.dockerFile) return a.dockerFile === entry.dockerFile;
    return a.id === entry.id;
  });
  if (existingIdx >= 0) {
    manifest.assets[existingIdx] = { ...manifest.assets[existingIdx], ...entry };
  } else {
    manifest.assets.push(entry);
  }
  manifest.generatedAt = new Date().toISOString();
  manifest.uniqueAssets = manifest.assets.length;
  manifest.totalFilesScanned = Math.max(Number(manifest.totalFilesScanned || 0), manifest.assets.length);
  const counts = {};
  for (const a of manifest.assets) {
    const c = String(a?.classification || 'clean-plate');
    counts[c] = (counts[c] || 0) + 1;
  }
  manifest.countsByClassification = counts;
  writeJsonAtomic(manifestPath, manifest);
  return true;
}

export function validateAndSavePlate(input) {
  const mimeType = String(input?.mimeType || '').trim().toLowerCase();
  if (!ALLOWED_PLATE_MIMES[mimeType]) {
    throw new Error(`Unsupported mimeType "${mimeType}". Allowed: image/jpeg, image/png, image/webp.`);
  }

  const brandRaw = String(input?.brand || 'AZADI').trim() || 'AZADI';
  const isSafari = /safari/i.test(brandRaw);
  const brand = isSafari ? 'Safari' : 'AZADI';

  const rawFilename = String(input?.filename || '').trim();
  const safeName = sanitizeUploadedPlateFilename(rawFilename, mimeType);
  if (!safeName) {
    throw new Error('Invalid filename. Use alphanumeric characters with .jpg, .jpeg, .png, or .webp.');
  }

  const metaCheck = safeDecode(
    `${rawFilename} ${(Array.isArray(input?.tags) ? input.tags : []).join(' ')} ${input?.angle || ''} ${input?.scene || ''} ${input?.avatar || ''}`
  );
  const azadiCheck = new RegExp(AZADI_LEAK_REGEX.source, 'i');
  const safariCheck = new RegExp(SAFARI_LEAK_REGEX.source, 'i');
  if (isSafari && azadiCheck.test(metaCheck)) {
    throw new Error('Q49 violation: AZADI/Sandha assets or tags cannot be uploaded to Safari.');
  }
  if (!isSafari && safariCheck.test(metaCheck)) {
    throw new Error('Q49 violation: Safari assets or tags cannot be uploaded to AZADI.');
  }

  const rawBase64 = String(input?.base64 || '').trim();
  if (!rawBase64) {
    throw new Error('base64 image payload is required.');
  }
  const stripped = rawBase64.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) {
    throw new Error('Decoded image buffer is empty.');
  }
  if (buffer.length > MAX_PLATE_UPLOAD_BYTES) {
    throw new Error(`Image exceeds maximum allowed size of 6 MB (${buffer.length} bytes).`);
  }

  if (input?.fulfillQueueId) {
    const queueItems = readQueueAllStrict();
    assertQueueBrandMatch(queueItems, String(input.fulfillQueueId).trim(), brand);
  }

  const md5 = crypto.createHash('md5').update(buffer).digest('hex');
  const plateDir = (process.env.SANDHA_PLATE_DIR || '').trim();
  const useFreshAgy = !isSafari && Boolean(plateDir);

  let savedPath;
  let storage;
  let storedFilename;
  let url;
  let manifestUpdated = false;

  if (useFreshAgy) {
    const { manifestPath, manifest } = readStateManifestStrict();
    const targetDir = path.join(plateDir, 'fresh_agy');
    fs.mkdirSync(targetDir, { recursive: true });
    storedFilename = safeName;
    savedPath = path.resolve(targetDir, storedFilename);
    if (!savedPath.startsWith(path.resolve(targetDir) + path.sep)) {
      throw new Error('Path traversal rejected.');
    }
    if (fs.existsSync(savedPath)) {
      const existingMd5 = crypto.createHash('md5').update(fs.readFileSync(savedPath)).digest('hex');
      if (existingMd5 !== md5) {
        const ext = path.extname(safeName);
        const stem = safeName.slice(0, safeName.length - ext.length);
        storedFilename = `${stem}_${md5.slice(0, 8)}${ext}`;
        savedPath = path.resolve(targetDir, storedFilename);
        if (!savedPath.startsWith(path.resolve(targetDir) + path.sep)) {
          throw new Error('Path traversal rejected.');
        }
      }
    }
    fs.writeFileSync(savedPath, buffer);
    storage = 'fresh_agy';
    url = `/api/presets/plate/${encodeURIComponent(storedFilename)}?dir=fresh_agy`;
    const entryId = `fresh_agy_${crypto.createHash('md5').update(`${storedFilename}:${md5}`).digest('hex').slice(0, 12)}`;
    manifestUpdated = writeStateManifestMerged(manifestPath, manifest, {
      id: entryId,
      md5,
      filename: storedFilename,
      primaryPool: input?.scene || 'fresh_agy',
      pools: [input?.scene || 'fresh_agy', ...(input?.avatar ? [String(input.avatar)] : [])],
      classification: 'fresh-agy',
      tags: Array.from(
        new Set([
          'fresh-agy',
          ...(Array.isArray(input?.tags) ? input.tags.map(String) : []),
          ...(input?.angle ? [String(input.angle)] : []),
          ...(input?.scene ? [String(input.scene)] : []),
          ...(input?.avatar ? [String(input.avatar)] : []),
        ])
      ),
      hardBlock: false,
      bytes: buffer.length,
      dockerFile: `fresh_agy/${storedFilename}`,
    });
  } else {
    const uploadsDir = path.join(getStateDir(), 'uploads');
    fs.mkdirSync(uploadsDir, { recursive: true });
    const brandSlug = isSafari ? 'safari' : 'azadi';
    storedFilename = `${brandSlug}__${Date.now()}__${safeName}`;
    savedPath = path.resolve(uploadsDir, storedFilename);
    if (!savedPath.startsWith(path.resolve(uploadsDir) + path.sep)) {
      throw new Error('Path traversal rejected.');
    }
    fs.writeFileSync(savedPath, buffer);
    storage = 'uploads';
    url = `/api/assets?file=${encodeURIComponent(storedFilename)}`;
  }

  let queueFulfilled = false;
  if (input?.fulfillQueueId) {
    queueFulfilled = fulfillImagePromptQueueEntry(input.fulfillQueueId, url, brand);
  }

  return {
    id: `fresh_agy_${crypto.createHash('md5').update(`${storedFilename}:${md5}`).digest('hex').slice(0, 12)}`,
    filename: storedFilename,
    brand,
    mimeType,
    bytes: buffer.length,
    storage,
    savedPath,
    url,
    manifestUpdated,
    queueFulfilled,
    ...(input?.fulfillQueueId ? { fulfillQueueId: input.fulfillQueueId } : {}),
  };
}
