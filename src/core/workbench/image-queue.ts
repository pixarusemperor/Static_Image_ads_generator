import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureStateSubdir, getDesignsDir, getStateDir, getUploadsDir } from '../../lib/state-dir.ts';

export const IMAGE_QUEUE_FILENAME = 'image-prompt-queue.json';
export const MAX_PLATE_UPLOAD_BYTES = 6 * 1024 * 1024; // 6 MB

export const ALLOWED_PLATE_MIMES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export interface ImagePromptQueueItem {
  id: string;
  brand: string;
  variantId?: string;
  avatar?: string;
  angle?: string;
  scene?: string;
  aspectRatio: '4:5';
  prompt: string;
  status: 'pending' | 'fulfilled';
  createdAt: string;
  fulfilledAt?: string;
  fulfilledPlate?: string;
}

export interface UploadPlateInput {
  filename: string;
  base64: string;
  mimeType: string;
  brand?: string;
  tags?: string[];
  angle?: string;
  scene?: string;
  avatar?: string;
  fulfillQueueId?: string;
}

export interface UploadPlateResult {
  id: string;
  filename: string;
  brand: string;
  mimeType: string;
  bytes: number;
  storage: 'fresh_agy' | 'uploads';
  savedPath: string;
  url: string;
  manifestUpdated: boolean;
  queueFulfilled: boolean;
  fulfillQueueId?: string;
}

function getQueuePath(): string {
  return path.join(getDesignsDir(), IMAGE_QUEUE_FILENAME);
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmp, filePath);
}

export function readImagePromptQueue(options: { status?: string; brand?: string } = {}): ImagePromptQueueItem[] {
  const filePath = getQueuePath();
  if (!fs.existsSync(filePath)) return [];
  let items: ImagePromptQueueItem[] = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as unknown;
    if (Array.isArray(parsed)) {
      items = parsed as ImagePromptQueueItem[];
    }
  } catch {
    return [];
  }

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

export function appendImagePromptQueue(
  entries: Array<Omit<ImagePromptQueueItem, 'id' | 'createdAt' | 'status' | 'aspectRatio'> & { id?: string; aspectRatio?: '4:5'; status?: 'pending' | 'fulfilled' }>
): ImagePromptQueueItem[] {
  const existing = readImagePromptQueue({ status: 'all' });
  const now = new Date().toISOString();
  const added: ImagePromptQueueItem[] = [];

  for (const raw of entries) {
    const prompt = String(raw.prompt || '').trim();
    if (!prompt) continue;
    const id = raw.id && /^[A-Za-z0-9._-]{1,128}$/.test(raw.id)
      ? raw.id
      : `imgq-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const item: ImagePromptQueueItem = {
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

export function fulfillImagePromptQueueEntry(queueId: string, plateRef: string): boolean {
  const targetId = String(queueId || '').trim();
  if (!targetId) return false;
  const existing = readImagePromptQueue({ status: 'all' });
  let found = false;
  const next = existing.map((item) => {
    if (item.id === targetId) {
      found = true;
      return {
        ...item,
        status: 'fulfilled' as const,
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

export function sanitizeUploadedPlateFilename(filename: string, mimeType: string): string | null {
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

function updateManifestSafely(entry: Record<string, unknown>): boolean {
  try {
    const hubDir = path.join(getStateDir(), 'hub');
    const manifestPath = path.join(hubDir, 'manifest.json');
    let manifest: {
      schemaVersion?: string;
      generatedAt?: string;
      totalFilesScanned?: number;
      uniqueAssets?: number;
      assets: Array<Record<string, unknown>>;
      countsByClassification?: Record<string, number>;
    } = {
      schemaVersion: '1.0',
      generatedAt: new Date().toISOString(),
      assets: [],
    };
    if (fs.existsSync(manifestPath)) {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.assets)) {
        manifest = {
          ...(parsed as Partial<typeof manifest>),
          assets: parsed.assets as Array<Record<string, unknown>>,
        };
      }
    }
    const existingIdx = manifest.assets.findIndex(
      (a) => a && (a.id === entry.id || a.filename === entry.filename)
    );
    if (existingIdx >= 0) {
      manifest.assets[existingIdx] = { ...manifest.assets[existingIdx], ...entry };
    } else {
      manifest.assets.push(entry);
    }
    manifest.generatedAt = new Date().toISOString();
    manifest.uniqueAssets = manifest.assets.length;
    manifest.totalFilesScanned = Math.max(Number(manifest.totalFilesScanned || 0), manifest.assets.length);
    const counts: Record<string, number> = {};
    for (const a of manifest.assets) {
      const c = String(a?.classification || 'clean-plate');
      counts[c] = (counts[c] || 0) + 1;
    }
    manifest.countsByClassification = counts;
    writeJsonAtomic(manifestPath, manifest);
    return true;
  } catch {
    return false;
  }
}

export function validateAndSavePlate(input: UploadPlateInput): UploadPlateResult {
  const mimeType = String(input.mimeType || '').trim().toLowerCase();
  if (!ALLOWED_PLATE_MIMES[mimeType]) {
    throw new Error(`Unsupported mimeType "${mimeType}". Allowed: image/jpeg, image/png, image/webp.`);
  }

  const brandRaw = String(input.brand || 'AZADI').trim() || 'AZADI';
  const isSafari = /safari/i.test(brandRaw);
  const brand = isSafari ? 'Safari' : 'AZADI';

  const rawFilename = String(input.filename || '').trim();
  const safeName = sanitizeUploadedPlateFilename(rawFilename, mimeType);
  if (!safeName) {
    throw new Error('Invalid filename. Use alphanumeric characters with .jpg, .jpeg, .png, or .webp.');
  }

  // Q49 strict cross-brand check on filename & metadata tags
  const metaCheck = `${rawFilename} ${(input.tags || []).join(' ')} ${input.angle || ''} ${input.scene || ''}`;
  if (isSafari && /azadi|sandha|bangala|bitter[\s_-]+cola|w25|w68/i.test(metaCheck)) {
    throw new Error('Q49 violation: AZADI/Sandha assets or tags cannot be uploaded to Safari.');
  }
  if (!isSafari && /safari/i.test(metaCheck)) {
    throw new Error('Q49 violation: Safari assets or tags cannot be uploaded to AZADI.');
  }

  const rawBase64 = String(input.base64 || '').trim();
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

  const md5 = crypto.createHash('md5').update(buffer).digest('hex');
  const plateDir = (process.env.SANDHA_PLATE_DIR || '').trim();
  const useFreshAgy = !isSafari && Boolean(plateDir);

  let savedPath: string;
  let storage: 'fresh_agy' | 'uploads';
  let storedFilename: string;
  let url: string;
  let manifestUpdated = false;

  if (useFreshAgy) {
    const targetDir = path.join(plateDir, 'fresh_agy');
    fs.mkdirSync(targetDir, { recursive: true });
    storedFilename = safeName;
    savedPath = path.resolve(targetDir, storedFilename);
    if (!savedPath.startsWith(path.resolve(targetDir) + path.sep)) {
      throw new Error('Path traversal rejected.');
    }
    fs.writeFileSync(savedPath, buffer);
    storage = 'fresh_agy';
    url = `/api/presets/plate/${encodeURIComponent(storedFilename)}?dir=fresh_agy`;
    manifestUpdated = updateManifestSafely({
      id: `fresh_agy_${md5.slice(0, 12)}`,
      md5,
      filename: storedFilename,
      primaryPool: input.scene || 'fresh_agy',
      pools: [input.scene || 'fresh_agy', ...(input.avatar ? [input.avatar] : [])],
      classification: 'fresh-agy',
      tags: Array.from(
        new Set([
          'fresh-agy',
          ...(Array.isArray(input.tags) ? input.tags.map(String) : []),
          ...(input.angle ? [String(input.angle)] : []),
          ...(input.scene ? [String(input.scene)] : []),
          ...(input.avatar ? [String(input.avatar)] : []),
        ])
      ),
      hardBlock: false,
      bytes: buffer.length,
      dockerFile: `fresh_agy/${storedFilename}`,
    });
  } else {
    const uploadsDir = ensureStateSubdir(getUploadsDir());
    const brandSlug = isSafari ? 'safari' : 'azadi';
    storedFilename = `${brandSlug}__${Date.now()}__${safeName}`;
    savedPath = path.resolve(uploadsDir, storedFilename);
    if (!savedPath.startsWith(path.resolve(uploadsDir) + path.sep)) {
      throw new Error('Path traversal rejected.');
    }
    fs.writeFileSync(savedPath, buffer);
    storage = 'uploads';
    url = `/api/assets?file=${encodeURIComponent(storedFilename)}`;
    if (!isSafari) {
      manifestUpdated = updateManifestSafely({
        id: `fresh_agy_${md5.slice(0, 12)}`,
        md5,
        filename: storedFilename,
        primaryPool: input.scene || 'fresh_agy',
        pools: [input.scene || 'fresh_agy'],
        classification: 'fresh-agy',
        tags: Array.from(
          new Set([
            'fresh-agy',
            'uploads-fallback',
            ...(Array.isArray(input.tags) ? input.tags.map(String) : []),
            ...(input.angle ? [String(input.angle)] : []),
            ...(input.scene ? [String(input.scene)] : []),
            ...(input.avatar ? [String(input.avatar)] : []),
          ])
        ),
        hardBlock: false,
        bytes: buffer.length,
        dockerFile: null,
      });
    }
  }

  let queueFulfilled = false;
  if (input.fulfillQueueId) {
    queueFulfilled = fulfillImagePromptQueueEntry(input.fulfillQueueId, url);
  }

  return {
    id: `fresh_agy_${md5.slice(0, 12)}`,
    filename: storedFilename,
    brand,
    mimeType,
    bytes: buffer.length,
    storage,
    savedPath,
    url,
    manifestUpdated,
    queueFulfilled,
    ...(input.fulfillQueueId ? { fulfillQueueId: input.fulfillQueueId } : {}),
  };
}
