import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getSupabaseClient } from '@/lib/supabase';
import { getDesignsDir } from '@/lib/state-dir';

export interface CohesiveAdBundle {
  visual?: Record<string, unknown>;
  onImage?: Record<string, unknown>;
  fbCopy?: Record<string, unknown>;
  hiddenFunnel?: Record<string, unknown>;
  diagnostics?: Record<string, unknown>;
  genome?: Record<string, unknown>;
}

export interface StudioDesign {
  id: string;
  name: string;
  canvas_json: string;
  width: number;
  height: number;
  thumbnail_url: string | null;
  bundle?: CohesiveAdBundle | null;
  created_at: string;
  updated_at: string;
}

export interface StudioPage {
  id: string;
  design_id: string;
  title: string;
  canvas_json: string;
  sort_order: number;
  created_at: string;
}

export interface StudioDesignWithPages extends StudioDesign {
  pages: StudioPage[];
}

export interface StudioTemplate {
  id: string;
  name: string;
  category: string;
  canvas_json: string;
  width: number;
  height: number;
  thumbnail_url: string | null;
  sort_order: number;
}

// ==============================================================================
// Pre-seeded Default OpenDesign Templates
// ==============================================================================
export const SEED_TEMPLATES: StudioTemplate[] = [
  {
    id: 'quote-card',
    name: 'Quote Card',
    category: 'linkedin',
    canvas_json: '{"version":"6.0.0","objects":[{"type":"rect","left":0,"top":0,"width":1080,"height":1080,"fill":"#1a1a2e"},{"type":"textbox","left":80,"top":300,"width":920,"text":"Your inspiring quote goes here","fontSize":48,"fontFamily":"Playfair Display","fontWeight":"700","fill":"#ffffff","textAlign":"center"},{"type":"textbox","left":80,"top":900,"width":920,"text":"— Author Name","fontSize":24,"fontFamily":"Inter","fontWeight":"500","fill":"#a0a0b0","textAlign":"center"}]}',
    width: 1080,
    height: 1080,
    thumbnail_url: null,
    sort_order: 1,
  },
  {
    id: 'stats-highlight',
    name: 'Stats Highlight',
    category: 'linkedin',
    canvas_json: '{"version":"6.0.0","objects":[{"type":"rect","left":0,"top":0,"width":1080,"height":1080,"fill":"#0f172a"},{"type":"textbox","left":80,"top":200,"width":920,"text":"87%","fontSize":120,"fontFamily":"Montserrat","fontWeight":"900","fill":"#3b82f6","textAlign":"center"},{"type":"textbox","left":80,"top":400,"width":920,"text":"of professionals agree that AI\\nwill transform their industry","fontSize":36,"fontFamily":"Inter","fontWeight":"500","fill":"#e2e8f0","textAlign":"center"},{"type":"textbox","left":80,"top":900,"width":920,"text":"Source: Industry Report 2026","fontSize":18,"fontFamily":"Inter","fontWeight":"400","fill":"#64748b","textAlign":"center"}]}',
    width: 1080,
    height: 1080,
    thumbnail_url: null,
    sort_order: 2,
  },
  {
    id: 'announcement',
    name: 'Announcement',
    category: 'linkedin',
    canvas_json: '{"version":"6.0.0","objects":[{"type":"rect","left":0,"top":0,"width":1200,"height":627,"fill":"#ffffff"},{"type":"rect","left":0,"top":0,"width":8,"height":627,"fill":"#2563eb"},{"type":"textbox","left":60,"top":80,"width":400,"text":"NEW","fontSize":16,"fontFamily":"Montserrat","fontWeight":"800","fill":"#2563eb","letterSpacing":4},{"type":"textbox","left":60,"top":120,"width":1080,"text":"We are excited to announce\\nsomething big","fontSize":48,"fontFamily":"Montserrat","fontWeight":"700","fill":"#0f172a"},{"type":"textbox","left":60,"top":500,"width":1080,"text":"Learn more at yourcompany.com","fontSize":20,"fontFamily":"Inter","fontWeight":"500","fill":"#64748b"}]}',
    width: 1200,
    height: 627,
    thumbnail_url: null,
    sort_order: 3,
  },
  {
    id: 'tips-list',
    name: 'Tips List',
    category: 'linkedin',
    canvas_json: '{"version":"6.0.0","objects":[{"type":"rect","left":0,"top":0,"width":1080,"height":1080,"fill":"#fafaf9"},{"type":"textbox","left":80,"top":80,"width":920,"text":"5 Tips for Better\\nProductivity","fontSize":44,"fontFamily":"Montserrat","fontWeight":"800","fill":"#1c1917"},{"type":"textbox","left":80,"top":280,"width":920,"text":"1. Start with the hardest task\\n\\n2. Time-block your calendar\\n\\n3. Limit notifications\\n\\n4. Take regular breaks\\n\\n5. Review and reflect daily","fontSize":28,"fontFamily":"Inter","fontWeight":"400","fill":"#44403c","lineHeight":1.6}]}',
    width: 1080,
    height: 1080,
    thumbnail_url: null,
    sort_order: 4,
  },
  {
    id: 'profile-card',
    name: 'Profile Card',
    category: 'linkedin',
    canvas_json: '{"version":"6.0.0","objects":[{"type":"rect","left":0,"top":0,"width":1080,"height":1080,"fill":"#18181b"},{"type":"circle","left":440,"top":180,"radius":100,"fill":"#3f3f46"},{"type":"textbox","left":80,"top":420,"width":920,"text":"Jane Smith","fontSize":40,"fontFamily":"Montserrat","fontWeight":"700","fill":"#fafafa","textAlign":"center"},{"type":"textbox","left":80,"top":490,"width":920,"text":"Product Designer @ TechCo","fontSize":22,"fontFamily":"Inter","fontWeight":"400","fill":"#a1a1aa","textAlign":"center"},{"type":"textbox","left":140,"top":600,"width":800,"text":"Passionate about creating intuitive user experiences that make complex tools feel simple.","fontSize":20,"fontFamily":"Inter","fontWeight":"400","fill":"#d4d4d8","textAlign":"center"}]}',
    width: 1080,
    height: 1080,
    thumbnail_url: null,
    sort_order: 5,
  },
  {
    id: 'minimal-text',
    name: 'Minimal Text',
    category: 'linkedin',
    canvas_json: '{"version":"6.0.0","objects":[{"type":"rect","left":0,"top":0,"width":1080,"height":1080,"fill":"#f8fafc"},{"type":"textbox","left":120,"top":380,"width":840,"text":"Less is more.","fontSize":64,"fontFamily":"Playfair Display","fontWeight":"600","fill":"#0f172a","textAlign":"center"},{"type":"textbox","left":120,"top":520,"width":840,"text":"Sometimes the simplest message\\nhas the biggest impact.","fontSize":22,"fontFamily":"Inter","fontWeight":"400","fill":"#64748b","textAlign":"center"}]}',
    width: 1080,
    height: 1080,
    thumbnail_url: null,
    sort_order: 6,
  },
];

// ==============================================================================
// In-Memory Fallback Cache
// ==============================================================================
const inMemoryDesigns = new Map<string, StudioDesign>();
const inMemoryPages = new Map<string, StudioPage[]>();
const inMemoryTemplates = new Map<string, StudioTemplate>();

// Initialize in-memory templates
SEED_TEMPLATES.forEach((t) => inMemoryTemplates.set(t.id, t));

const SAFE_DESIGN_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export function sanitizeDesignId(id: string): string | null {
  if (typeof id !== 'string') return null;
  const trimmed = id.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
    return null;
  }
  if (trimmed.toLowerCase() === 'image-prompt-queue') return null;
  if (!SAFE_DESIGN_ID_RE.test(trimmed)) return null;
  return trimmed;
}

function getDesignFilePath(id: string): string | null {
  const safeId = sanitizeDesignId(id);
  if (!safeId) return null;
  const dir = path.resolve(getDesignsDir());
  const target = path.resolve(dir, `${safeId}.json`);
  if (!target.startsWith(dir + path.sep)) return null;
  return target;
}

function writeDesignDiskAtomic(design: StudioDesign, pages: StudioPage[]): void {
  const target = getDesignFilePath(design.id);
  if (!target) throw new Error(`Invalid design id "${design.id}"`);
  const dir = path.dirname(target);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const payload: StudioDesignWithPages = {
    ...design,
    pages: [...pages].sort((a, b) => a.sort_order - b.sort_order),
  };
  const tmp = `${target}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmp, target);
}

function readDesignDisk(id: string): StudioDesignWithPages | null {
  const target = getDesignFilePath(id);
  if (!target || !fs.existsSync(target)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(target, 'utf-8')) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.id !== 'string' || typeof parsed.created_at !== 'string') {
      return null;
    }
    const design: StudioDesign = {
      id: parsed.id,
      name: String(parsed.name ?? 'Untitled Design'),
      canvas_json: String(parsed.canvas_json ?? '{}'),
      width: Number(parsed.width ?? 1080),
      height: Number(parsed.height ?? 1080),
      thumbnail_url: (parsed.thumbnail_url as string | null | undefined) ?? null,
      ...(parsed.bundle && typeof parsed.bundle === 'object' && !Array.isArray(parsed.bundle)
        ? { bundle: parsed.bundle as CohesiveAdBundle }
        : {}),
      created_at: String(parsed.created_at),
      updated_at: String(parsed.updated_at ?? parsed.created_at),
    };
    const pages: StudioPage[] = Array.isArray(parsed.pages)
      ? (parsed.pages as StudioPage[])
      : [
          {
            id: `${design.id}-page-1`,
            design_id: design.id,
            title: 'Page 1',
            canvas_json: design.canvas_json,
            sort_order: 0,
            created_at: design.created_at,
          },
        ];
    return { ...design, pages: [...pages].sort((a, b) => a.sort_order - b.sort_order) };
  } catch {
    return null;
  }
}

function deleteDesignDisk(id: string): void {
  const target = getDesignFilePath(id);
  if (!target) return;
  try {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch {
    // ignore unlink race
  }
}

function getBundleSidecarPath(id: string): string | null {
  const safeId = sanitizeDesignId(id);
  if (!safeId) return null;
  const dir = path.resolve(getDesignsDir());
  const target = path.resolve(dir, `${safeId}.bundle.json`);
  if (!target.startsWith(dir + path.sep)) return null;
  return target;
}

function writeBundleSidecar(id: string, bundle: CohesiveAdBundle | null): void {
  const target = getBundleSidecarPath(id);
  if (!target) return;
  if (bundle === null) {
    deleteBundleSidecar(id);
    return;
  }
  const dir = path.dirname(target);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${target}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(bundle, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmp, target);
}

function readBundleSidecar(id: string): CohesiveAdBundle | undefined {
  const target = getBundleSidecarPath(id);
  if (!target || !fs.existsSync(target)) return undefined;
  try {
    const parsed = JSON.parse(fs.readFileSync(target, 'utf-8')) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as CohesiveAdBundle)
      : undefined;
  } catch {
    return undefined;
  }
}

function deleteBundleSidecar(id: string): void {
  const target = getBundleSidecarPath(id);
  if (!target) return;
  try {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch {
    // ignore unlink race
  }
}

function listDesignsFromDisk(): StudioDesignWithPages[] {
  const dir = getDesignsDir();
  if (!fs.existsSync(dir)) return [];
  const results: StudioDesignWithPages[] = [];
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json') || file === 'image-prompt-queue.json' || file.endsWith('.bundle.json')) continue;
    const id = file.slice(0, -5);
    const loaded = readDesignDisk(id);
    if (loaded) results.push(loaded);
  }
  results.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return results;
}

/** Clears warm in-memory caches (used to prove durable disk survival across restarts). */
export function clearStudioMemoryCache(): void {
  inMemoryDesigns.clear();
  inMemoryPages.clear();
  invalidateStudioDesignsCache();
}

function generateId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
  } catch {
    // fallback
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function isNotFoundError(error: { code?: string } | null | undefined): boolean {
  return error?.code === 'PGRST116';
}

// ==============================================================================
// Designs Operations
// ==============================================================================
const DESIGNS_LIST_CACHE_TTL_MS = 5000;
const DESIGNS_META_COLUMNS = 'id, name, width, height, thumbnail_url, created_at, updated_at';

let designsMetaCache: { rows: StudioDesign[]; expiresAt: number } | null = null;
let designsFullCache: { rows: StudioDesign[]; expiresAt: number } | null = null;
let designsCacheGeneration = 0;

function invalidateStudioDesignsCache(): void {
  designsCacheGeneration += 1;
  designsMetaCache = null;
  designsFullCache = null;
}

export interface ListStudioDesignsOptions {
  /** Include full `canvas_json` blobs (default true for server callers; false in GET list route). */
  includeCanvas?: boolean;
}

export async function listStudioDesigns(
  options: ListStudioDesignsOptions = {}
): Promise<StudioDesign[]> {
  const includeCanvas = options.includeCanvas ?? true;
  const now = Date.now();
  const cached = includeCanvas ? designsFullCache : designsMetaCache;
  if (cached && cached.expiresAt > now) {
    return cached.rows;
  }

  const generation = designsCacheGeneration;
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('studio_designs')
        .select(includeCanvas ? '*' : DESIGNS_META_COLUMNS)
        .order('updated_at', { ascending: false });
      if (!error && data) {
        const rows = (data as unknown as Array<Record<string, unknown>>).map((row) => {
          const rowId = String(row.id ?? '');
          const bundle = readBundleSidecar(rowId);
          return {
            id: rowId,
            name: String(row.name ?? 'Untitled Design'),
            canvas_json: includeCanvas ? String(row.canvas_json ?? '') : '',
            width: Number(row.width ?? 1080),
            height: Number(row.height ?? 1080),
            thumbnail_url: (row.thumbnail_url as string | null | undefined) ?? null,
            ...(bundle !== undefined ? { bundle } : {}),
            created_at: String(row.created_at ?? ''),
            updated_at: String(row.updated_at ?? ''),
          };
        });
        if (generation === designsCacheGeneration) {
          const entry = { rows, expiresAt: Date.now() + DESIGNS_LIST_CACHE_TTL_MS };
          if (includeCanvas) designsFullCache = entry;
          else designsMetaCache = entry;
        }
        return rows;
      }
    } catch {
      // fallback to memory
    }
  }

  const diskRecords = listDesignsFromDisk();
  const merged = new Map<string, StudioDesign>();
  for (const rec of diskRecords) {
    const { pages: recPages, ...designOnly } = rec;
    merged.set(designOnly.id, designOnly);
    inMemoryDesigns.set(designOnly.id, designOnly);
    inMemoryPages.set(designOnly.id, recPages);
  }
  for (const [id, design] of inMemoryDesigns.entries()) {
    if (!merged.has(id)) merged.set(id, design);
  }
  const rows = Array.from(merged.values())
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map((row) => (includeCanvas ? row : { ...row, canvas_json: '' }));

  if (generation === designsCacheGeneration) {
    const entry = { rows, expiresAt: Date.now() + DESIGNS_LIST_CACHE_TTL_MS };
    if (includeCanvas) designsFullCache = entry;
    else designsMetaCache = entry;
  }
  return rows;
}

export async function getStudioDesign(id: string): Promise<StudioDesignWithPages | null> {
  const safeId = sanitizeDesignId(id);
  if (!safeId) return null;
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data: design, error } = await supabase
      .from('studio_designs')
      .select('*')
      .eq('id', safeId)
      .single();
    if (error) {
      if (isNotFoundError(error)) return null;
      throw new Error(`Failed to load studio design: ${error.message}`);
    }
    if (!design) return null;
    const { data: pages, error: pagesError } = await supabase
      .from('studio_pages')
      .select('*')
      .eq('design_id', safeId)
      .order('sort_order', { ascending: true });
    if (pagesError) {
      throw new Error(`Failed to load studio pages: ${pagesError.message}`);
    }
    const sidecarBundle = readBundleSidecar(safeId);
    return {
      ...(design as StudioDesign),
      ...(sidecarBundle !== undefined ? { bundle: sidecarBundle } : {}),
      pages: (pages || []) as StudioPage[],
    };
  }

  const fromDisk = readDesignDisk(safeId);
  if (fromDisk) {
    const { pages, ...designOnly } = fromDisk;
    inMemoryDesigns.set(safeId, designOnly);
    inMemoryPages.set(safeId, pages);
    return fromDisk;
  }

  const design = inMemoryDesigns.get(safeId);
  if (!design) return null;
  const pages = inMemoryPages.get(safeId) || [];
  return {
    ...design,
    pages: [...pages].sort((a, b) => a.sort_order - b.sort_order),
  };
}

export async function createStudioDesign(params: {
  id?: string;
  name?: string;
  canvas_json?: string;
  width?: number;
  height?: number;
  bundle?: CohesiveAdBundle | null;
}): Promise<StudioDesignWithPages> {
  let id: string;
  if (params.id !== undefined) {
    const safeId = sanitizeDesignId(params.id);
    if (!safeId) {
      throw new Error(`Invalid design id "${params.id}"`);
    }
    id = safeId;
  } else {
    id = generateId('dsg');
  }
  const now = new Date().toISOString();
  const canvasJson = params.canvas_json || '{}';

  const design: StudioDesign = {
    id,
    name: params.name || 'Untitled Design',
    canvas_json: canvasJson,
    width: params.width || 1080,
    height: params.height || 1080,
    thumbnail_url: null,
    ...(params.bundle !== undefined ? { bundle: params.bundle } : {}),
    created_at: now,
    updated_at: now,
  };

  const pageId = generateId('pg');
  const firstPage: StudioPage = {
    id: pageId,
    design_id: id,
    title: 'Page 1',
    canvas_json: canvasJson,
    sort_order: 0,
    created_at: now,
  };

  const supabase = getSupabaseClient();
  if (supabase) {
    const { error: designError } = await supabase.from('studio_designs').insert({
      id: design.id,
      name: design.name,
      canvas_json: design.canvas_json,
      width: design.width,
      height: design.height,
      thumbnail_url: design.thumbnail_url,
      created_at: design.created_at,
      updated_at: design.updated_at,
    });
    if (designError) {
      throw new Error(`Failed to create studio design: ${designError.message}`);
    }
    const { error: pageError } = await supabase.from('studio_pages').insert(firstPage);
    if (pageError) {
      try {
        const { error: deleteError } = await supabase.from('studio_designs').delete().eq('id', id);
        if (deleteError) {
          console.error(`Failed to rollback studio design ${id}: ${deleteError.message}`);
        }
      } catch (rollbackErr) {
        console.error(`Failed to rollback studio design ${id}:`, rollbackErr);
      }
      throw new Error(`Failed to create studio page: ${pageError.message}`);
    }
    if (params.bundle !== undefined) {
      writeBundleSidecar(id, params.bundle);
    }
  } else {
    if (params.id !== undefined) {
      const existingPath = getDesignFilePath(id);
      if (existingPath && fs.existsSync(existingPath)) {
        throw new Error(`Studio design "${id}" already exists`);
      }
    }
    writeDesignDiskAtomic(design, [firstPage]);
  }

  inMemoryDesigns.set(id, design);
  inMemoryPages.set(id, [firstPage]);
  invalidateStudioDesignsCache();

  return { ...design, pages: [firstPage] };
}

export async function updateStudioDesign(
  id: string,
  updates: Partial<Pick<StudioDesign, 'name' | 'canvas_json' | 'width' | 'height' | 'thumbnail_url' | 'bundle'>>
): Promise<StudioDesign | null> {
  const safeId = sanitizeDesignId(id);
  if (!safeId) return null;
  const supabase = getSupabaseClient();
  const now = new Date().toISOString();
  const patch: Partial<Pick<StudioDesign, 'name' | 'canvas_json' | 'width' | 'height' | 'thumbnail_url' | 'bundle'>> & {
    updated_at: string;
  } = { updated_at: now };
  if (updates.name !== undefined) patch.name = updates.name;
  if (updates.canvas_json !== undefined) patch.canvas_json = updates.canvas_json;
  if (updates.width !== undefined) patch.width = updates.width;
  if (updates.height !== undefined) patch.height = updates.height;
  if (updates.thumbnail_url !== undefined) patch.thumbnail_url = updates.thumbnail_url;
  if (updates.bundle !== undefined) patch.bundle = updates.bundle;

  if (supabase) {
    const dbPatch = { ...patch };
    delete dbPatch.bundle;
    const { data, error } = await supabase
      .from('studio_designs')
      .update(dbPatch)
      .eq('id', safeId)
      .select('*')
      .single();
    if (error) {
      if (isNotFoundError(error)) {
        inMemoryDesigns.delete(safeId);
        invalidateStudioDesignsCache();
        return null;
      }
      throw new Error(`Failed to update studio design: ${error.message}`);
    }
    if (!data) {
      inMemoryDesigns.delete(safeId);
      invalidateStudioDesignsCache();
      return null;
    }
    if (updates.bundle !== undefined) {
      writeBundleSidecar(safeId, updates.bundle);
    }
    const sidecarBundle = readBundleSidecar(safeId);
    const updated: StudioDesign = {
      ...(data as StudioDesign),
      ...(sidecarBundle !== undefined ? { bundle: sidecarBundle } : {}),
    };
    inMemoryDesigns.set(safeId, updated);
    invalidateStudioDesignsCache();
    return updated;
  }

  const fromDisk = readDesignDisk(safeId);
  const existing = fromDisk
    ? (() => {
        const { pages, ...d } = fromDisk;
        inMemoryDesigns.set(safeId, d);
        inMemoryPages.set(safeId, pages);
        return d;
      })()
    : inMemoryDesigns.get(safeId);
  if (!existing) return null;
  const updated: StudioDesign = { ...existing, ...patch };
  const pages = inMemoryPages.get(safeId) || [];
  writeDesignDiskAtomic(updated, pages);
  inMemoryDesigns.set(safeId, updated);
  invalidateStudioDesignsCache();
  return updated;
}

export async function deleteStudioDesign(id: string): Promise<boolean> {
  const safeId = sanitizeDesignId(id);
  if (!safeId) return false;
  const supabase = getSupabaseClient();
  if (supabase) {
    const { error: pagesError } = await supabase.from('studio_pages').delete().eq('design_id', safeId);
    if (pagesError) {
      throw new Error(`Failed to delete studio pages: ${pagesError.message}`);
    }
    const { error: designError } = await supabase.from('studio_designs').delete().eq('id', safeId);
    if (designError) {
      throw new Error(`Failed to delete studio design: ${designError.message}`);
    }
    deleteBundleSidecar(safeId);
  } else {
    deleteDesignDisk(safeId);
    deleteBundleSidecar(safeId);
  }
  inMemoryDesigns.delete(safeId);
  inMemoryPages.delete(safeId);
  invalidateStudioDesignsCache();
  return true;
}

// ==============================================================================
// Pages Operations
// ==============================================================================
export async function addStudioPage(
  designId: string,
  params: { title?: string; canvas_json?: string; after_sort_order?: number }
): Promise<StudioPage> {
  const safeId = sanitizeDesignId(designId);
  if (!safeId) {
    throw new Error(`Invalid design id "${designId}"`);
  }
  const supabase = getSupabaseClient();
  let pages: StudioPage[];
  if (supabase) {
    const { data: designRow, error: designErr } = await supabase
      .from('studio_designs')
      .select('id')
      .eq('id', safeId)
      .single();
    if (designErr) {
      if (isNotFoundError(designErr)) throw new Error(`Design not found: "${safeId}"`);
      throw new Error(`Failed to load studio design: ${designErr.message}`);
    }
    if (!designRow) throw new Error(`Design not found: "${safeId}"`);
    const { data, error } = await supabase
      .from('studio_pages')
      .select('*')
      .eq('design_id', safeId)
      .order('sort_order', { ascending: true });
    if (error) {
      throw new Error(`Failed to load studio pages: ${error.message}`);
    }
    pages = (data || []) as StudioPage[];
  } else {
    const fromDisk = readDesignDisk(safeId);
    if (fromDisk) {
      const { pages: dp, ...d } = fromDisk;
      inMemoryDesigns.set(safeId, d);
      inMemoryPages.set(safeId, dp);
      pages = dp;
    } else if (inMemoryDesigns.has(safeId)) {
      pages = inMemoryPages.get(safeId) || [];
    } else {
      throw new Error(`Design not found: "${safeId}"`);
    }
  }
  const working = pages.map((p) => ({ ...p }));
  const pageId = generateId('pg');
  const now = new Date().toISOString();
  const title = params.title || `Page ${working.length + 1}`;
  const canvasJson = params.canvas_json || '{}';

  let insertOrder = working.length;
  const shifted: StudioPage[] = [];
  if (params.after_sort_order !== undefined) {
    insertOrder = params.after_sort_order + 1;
    working.forEach((p) => {
      if (p.sort_order >= insertOrder) {
        p.sort_order += 1;
        shifted.push(p);
      }
    });
  }

  const newPage: StudioPage = {
    id: pageId,
    design_id: safeId,
    title,
    canvas_json: canvasJson,
    sort_order: insertOrder,
    created_at: now,
  };

  if (supabase) {
    for (const p of shifted) {
      const { error: shiftError } = await supabase
        .from('studio_pages')
        .update({ sort_order: p.sort_order })
        .eq('id', p.id);
      if (shiftError) {
        throw new Error(`Failed to reorder studio pages: ${shiftError.message}`);
      }
    }
    const { error: insertError } = await supabase.from('studio_pages').insert(newPage);
    if (insertError) {
      throw new Error(`Failed to create studio page: ${insertError.message}`);
    }
  }

  working.push(newPage);
  working.sort((a, b) => a.sort_order - b.sort_order);
  inMemoryPages.set(safeId, working);
  if (!supabase) {
    const design = inMemoryDesigns.get(safeId);
    if (design) {
      const updatedDesign = { ...design, updated_at: now };
      inMemoryDesigns.set(safeId, updatedDesign);
      writeDesignDiskAtomic(updatedDesign, working);
      invalidateStudioDesignsCache();
    }
  }

  return newPage;
}

export async function updateStudioPage(
  pageId: string,
  updates: { title?: string; canvas_json?: string }
): Promise<StudioPage | null> {
  const patch: { title?: string; canvas_json?: string } = {};
  if (updates.title !== undefined) patch.title = updates.title;
  if (updates.canvas_json !== undefined) patch.canvas_json = updates.canvas_json;

  const supabase = getSupabaseClient();
  if (supabase) {
    const query =
      Object.keys(patch).length > 0
        ? supabase.from('studio_pages').update(patch).eq('id', pageId).select('*').single()
        : supabase.from('studio_pages').select('*').eq('id', pageId).single();
    const { data, error } = await query;
    if (error) {
      if (isNotFoundError(error)) return null;
      throw new Error(`Failed to update studio page: ${error.message}`);
    }
    if (!data) return null;
    const updated = data as StudioPage;
    const existingList = inMemoryPages.get(updated.design_id);
    if (existingList) {
      const existingIdx = existingList.findIndex((p) => p.id === pageId);
      if (existingIdx >= 0) existingList[existingIdx] = updated;
      else existingList.push(updated);
    }
    return updated;
  }

  // Hydrate from disk if not warm in memory
  for (const rec of listDesignsFromDisk()) {
    const { pages: dp, ...d } = rec;
    if (!inMemoryDesigns.has(d.id)) inMemoryDesigns.set(d.id, d);
    if (!inMemoryPages.has(d.id)) inMemoryPages.set(d.id, dp);
  }
  for (const [designId, pages] of inMemoryPages.entries()) {
    const page = pages.find((p) => p.id === pageId);
    if (page) {
      if (patch.title !== undefined) page.title = patch.title;
      if (patch.canvas_json !== undefined) page.canvas_json = patch.canvas_json;
      const design = inMemoryDesigns.get(designId);
      if (design) {
        const updatedDesign = { ...design, updated_at: new Date().toISOString() };
        inMemoryDesigns.set(designId, updatedDesign);
        writeDesignDiskAtomic(updatedDesign, pages);
        invalidateStudioDesignsCache();
      }
      return page;
    }
  }
  return null;
}

export async function duplicateStudioPage(pageId: string): Promise<StudioPage | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.from('studio_pages').select('*').eq('id', pageId).single();
    if (error) {
      if (isNotFoundError(error)) return null;
      throw new Error(`Failed to load studio page: ${error.message}`);
    }
    if (!data) return null;
    const orig = data as StudioPage;
    return addStudioPage(orig.design_id, {
      title: `${orig.title} (copy)`,
      canvas_json: orig.canvas_json,
      after_sort_order: orig.sort_order,
    });
  }
  for (const rec of listDesignsFromDisk()) {
    const { pages: dp, ...d } = rec;
    if (!inMemoryDesigns.has(d.id)) inMemoryDesigns.set(d.id, d);
    if (!inMemoryPages.has(d.id)) inMemoryPages.set(d.id, dp);
  }
  for (const [designId, pages] of inMemoryPages.entries()) {
    const orig = pages.find((p) => p.id === pageId);
    if (orig) {
      return addStudioPage(designId, {
        title: `${orig.title} (copy)`,
        canvas_json: orig.canvas_json,
        after_sort_order: orig.sort_order,
      });
    }
  }
  return null;
}

export async function deleteStudioPage(pageId: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.from('studio_pages').select('*').eq('id', pageId).single();
    if (error) {
      if (isNotFoundError(error)) return false;
      throw new Error(`Failed to load studio page: ${error.message}`);
    }
    if (!data) return false;
    const orig = data as StudioPage;
    const { data: siblings, error: siblingsError } = await supabase
      .from('studio_pages')
      .select('id')
      .eq('design_id', orig.design_id);
    if (siblingsError) {
      throw new Error(`Failed to load studio pages: ${siblingsError.message}`);
    }
    if ((siblings || []).length <= 1) {
      throw new Error('Cannot delete the last page');
    }
    const { error: deleteError } = await supabase.from('studio_pages').delete().eq('id', pageId);
    if (deleteError) {
      throw new Error(`Failed to delete studio page: ${deleteError.message}`);
    }
    const cached = inMemoryPages.get(orig.design_id);
    if (cached) {
      inMemoryPages.set(
        orig.design_id,
        cached.filter((p) => p.id !== pageId)
      );
    }
    return true;
  }
  for (const rec of listDesignsFromDisk()) {
    const { pages: dp, ...d } = rec;
    if (!inMemoryDesigns.has(d.id)) inMemoryDesigns.set(d.id, d);
    if (!inMemoryPages.has(d.id)) inMemoryPages.set(d.id, dp);
  }
  for (const [designId, pages] of inMemoryPages.entries()) {
    const idx = pages.findIndex((p) => p.id === pageId);
    if (idx !== -1) {
      if (pages.length <= 1) {
        throw new Error('Cannot delete the last page');
      }
      pages.splice(idx, 1);
      inMemoryPages.set(designId, pages);
      const design = inMemoryDesigns.get(designId);
      if (design) {
        const updatedDesign = { ...design, updated_at: new Date().toISOString() };
        inMemoryDesigns.set(designId, updatedDesign);
        writeDesignDiskAtomic(updatedDesign, pages);
        invalidateStudioDesignsCache();
      }
      return true;
    }
  }
  return false;
}

// ==============================================================================
// Templates Operations
// ==============================================================================
export async function listStudioTemplates(): Promise<StudioTemplate[]> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('studio_templates')
        .select('*')
        .order('sort_order', { ascending: true });
      if (!error && data && data.length > 0) {
        return data as StudioTemplate[];
      }
    } catch {
      // fallback
    }
  }
  return Array.from(inMemoryTemplates.values()).sort((a, b) => a.sort_order - b.sort_order);
}

export async function saveStudioTemplate(template: StudioTemplate): Promise<StudioTemplate> {
  inMemoryTemplates.set(template.id, template);

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      await supabase.from('studio_templates').upsert(template);
    } catch {
      // fallback
    }
  }
  return template;
}
