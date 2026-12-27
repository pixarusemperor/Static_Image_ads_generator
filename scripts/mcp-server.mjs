#!/usr/bin/env node

/**
 * Zero-Dependency Model Context Protocol (MCP) Server for SuperAds Creative Engine
 * Pure Node 22 JSON-RPC 2.0 over stdio (NO @modelcontextprotocol/sdk required).
 *
 * Implements: initialize, notifications/initialized, ping, tools/list (26 tools), tools/call.
 * Logging is strictly stderr-only so stdout stays clean JSON-RPC 2.0.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {
  buildSoftwareCapabilities,
  createJsonRpcError,
  createJsonRpcResult,
  LAUNCHED_AD_FALLBACKS,
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_INFO,
  MCP_SERVER_INSTRUCTIONS,
  MCP_TOOLS,
  TEMPLATE_CATALOG_META,
} from '../src/core/mcp/catalog.mjs';
import { diagnoseAd } from '../src/core/workbench/diagnostics-core.mjs';

const LOCAL_ENDPOINT = process.env.ADS_API_URL || 'http://localhost:3000';
const REMOTE_ENDPOINT = 'https://superads.orizongroup.online';
const STATE_DIR = (process.env.SUPERADS_STATE_DIR || '').trim() || path.join(process.cwd(), 'data');
const LOCAL_TEMPLATES_DIR = path.join(STATE_DIR, 'templates');
const CONTEXT_HUB_DIR = process.env.SANDHA_CONTEXT_HUB_DIR || '/root/Sandha_oil/context_hub';
const MCP_API_KEY = (process.env.SUPERADS_MCP_API_KEY || '').trim();
const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;

function logErr(msg) {
  process.stderr.write(`[superads-mcp] ${msg}\n`);
}

function apiHeaders(extra = {}) {
  const headers = {
    'X-SuperAds-Source': 'mcp',
    ...extra,
  };
  if (MCP_API_KEY) {
    headers.Authorization = `Bearer ${MCP_API_KEY}`;
  }
  return headers;
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function readHubJson(filename) {
  return readJsonSafe(path.join(CONTEXT_HUB_DIR, filename));
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf-8');
  fs.renameSync(tmp, filePath);
}

function readHubReviewsStrict() {
  const filePath = path.join(CONTEXT_HUB_DIR, 'reviews.json');
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf-8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return {};
    throw err;
  }
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid reviews.json format in ${filePath}`);
  }
  return parsed;
}

function writeHubReviewAtomic({ id, status, note = '', brand = 'AZADI' }) {
  const target = path.join(CONTEXT_HUB_DIR, 'reviews.json');
  const current = readHubReviewsStrict();
  const entry = {
    status,
    note: String(note || '').slice(0, 1000),
    updatedAt: new Date().toISOString(),
    brand,
  };
  const next = { ...current, [id]: entry };
  writeJsonAtomic(target, next);
  return { id, entry, total: Object.keys(next).length, source: 'host-context-hub' };
}

function readTasteSummary(brand = 'AZADI') {
  const tasteFile = path.join(STATE_DIR, 'taste.jsonl');
  if (!fs.existsSync(tasteFile)) {
    return { topKeptAngles: [], topKeptTemplates: [], topKilledAngles: [], topKilledTemplates: [], totalEvents: 0 };
  }
  const targetIsSafari = /safari/i.test(brand);
  const events = [];
  for (const line of fs.readFileSync(tasteFile, 'utf-8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const ev = JSON.parse(trimmed);
      if (/safari/i.test(String(ev.brand || '')) === targetIsSafari) {
        events.push(ev);
      }
    } catch {}
  }
  const rank = (list, field) => {
    const counts = new Map();
    for (const ev of list) {
      const k = ev[field];
      if (!k) continue;
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
  };
  const kept = events.filter((e) => e.action === 'keep');
  const killed = events.filter((e) => e.action === 'kill');
  return {
    topKeptAngles: rank(kept, 'angle'),
    topKeptTemplates: rank(kept, 'template'),
    topKilledAngles: rank(killed, 'angle'),
    topKilledTemplates: rank(killed, 'template'),
    totalEvents: events.length,
  };
}

function readLocalImageQueue(status = 'pending', brand) {
  const queuePath = path.join(STATE_DIR, 'designs', 'image-prompt-queue.json');
  const raw = readJsonSafe(queuePath);
  const items = Array.isArray(raw) ? raw : [];
  const wantedStatus = status && status !== 'all' ? status : null;
  const filterIsSafari = brand ? /safari/i.test(String(brand)) : null;
  return items.filter((item) => {
    if (!item || typeof item !== 'object') return false;
    if (wantedStatus && item.status !== wantedStatus) return false;
    if (filterIsSafari !== null && /safari/i.test(String(item.brand || '')) !== filterIsSafari) return false;
    return true;
  });
}

function saveLocalPlateFallback(args) {
  const mimeType = String(args?.mimeType || '').trim().toLowerCase();
  const allowed = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
  if (!allowed[mimeType]) {
    throw new Error(`Unsupported mimeType "${mimeType}". Allowed: image/jpeg, image/png, image/webp.`);
  }
  const brand = /safari/i.test(String(args?.brand || 'AZADI')) ? 'Safari' : 'AZADI';
  const isSafari = brand === 'Safari';
  const rawName = String(args?.filename || '').trim();
  if (!rawName || rawName.startsWith('.') || rawName.includes('..') || path.basename(rawName) !== rawName) {
    throw new Error('Invalid filename.');
  }
  const stem = rawName.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80);
  if (!stem) throw new Error('Invalid filename.');
  const ext = path.extname(rawName).toLowerCase();
  const safeName = `${stem}${['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : allowed[mimeType]}`;

  const metaCheck = `${rawName} ${(args?.tags || []).join(' ')} ${args?.angle || ''} ${args?.scene || ''}`;
  if (isSafari && /azadi|sandha|bangala|bitter[\s_-]+cola|w25|w68/i.test(metaCheck)) {
    throw new Error('Q49 violation: AZADI/Sandha content cannot be uploaded to Safari.');
  }
  if (!isSafari && /safari/i.test(metaCheck)) {
    throw new Error('Q49 violation: Safari content cannot be uploaded to AZADI.');
  }

  const stripped = String(args?.base64 || '').replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) throw new Error('Empty image payload.');
  if (buffer.length > MAX_UPLOAD_BYTES) throw new Error(`Image exceeds 6 MB cap (${buffer.length} bytes).`);

  const md5 = crypto.createHash('md5').update(buffer).digest('hex');
  const plateDir = (process.env.SANDHA_PLATE_DIR || '').trim();
  const useFreshAgy = !isSafari && Boolean(plateDir);
  let targetDir;
  let storedFilename;
  let url;
  if (useFreshAgy) {
    targetDir = path.join(plateDir, 'fresh_agy');
    storedFilename = safeName;
    url = `/api/presets/plate/${encodeURIComponent(storedFilename)}?dir=fresh_agy`;
  } else {
    targetDir = path.join(STATE_DIR, 'uploads');
    storedFilename = `${isSafari ? 'safari' : 'azadi'}__${Date.now()}__${safeName}`;
    url = `/api/assets?file=${encodeURIComponent(storedFilename)}`;
  }
  fs.mkdirSync(targetDir, { recursive: true });
  const savedPath = path.resolve(targetDir, storedFilename);
  if (!savedPath.startsWith(path.resolve(targetDir) + path.sep)) throw new Error('Path traversal rejected.');
  fs.writeFileSync(savedPath, buffer);

  // Update hub/manifest.json atomically without losing existing entries
  let manifestUpdated = false;
  if (!isSafari) {
    const manifestPath = path.join(CONTEXT_HUB_DIR, 'manifest.json');
    const stateManifestPath = path.join(STATE_DIR, 'hub', 'manifest.json');
    const targetManifest = fs.existsSync(stateManifestPath) ? stateManifestPath : fs.existsSync(manifestPath) ? manifestPath : stateManifestPath;
    const existing = readJsonSafe(targetManifest) || { schemaVersion: '1.0', assets: [] };
    const assets = Array.isArray(existing.assets) ? [...existing.assets] : [];
    const entry = {
      id: `fresh_agy_${md5.slice(0, 12)}`,
      md5,
      filename: storedFilename,
      primaryPool: args?.scene || 'fresh_agy',
      classification: 'fresh-agy',
      tags: Array.from(new Set(['fresh-agy', ...(Array.isArray(args?.tags) ? args.tags.map(String) : []), ...(args?.angle ? [args.angle] : []), ...(args?.scene ? [args.scene] : []), ...(args?.avatar ? [args.avatar] : [])])),
      hardBlock: false,
      bytes: buffer.length,
      dockerFile: useFreshAgy ? `fresh_agy/${storedFilename}` : null,
    };
    const idx = assets.findIndex((a) => a && (a.id === entry.id || a.filename === entry.filename));
    if (idx >= 0) assets[idx] = { ...assets[idx], ...entry };
    else assets.push(entry);
    writeJsonAtomic(targetManifest, { ...existing, generatedAt: new Date().toISOString(), uniqueAssets: assets.length, assets });
    manifestUpdated = true;
  }

  let queueFulfilled = false;
  if (args?.fulfillQueueId) {
    const queuePath = path.join(STATE_DIR, 'designs', 'image-prompt-queue.json');
    const items = readJsonSafe(queuePath);
    if (Array.isArray(items)) {
      const next = items.map((it) => {
        if (it && it.id === args.fulfillQueueId) {
          queueFulfilled = true;
          return { ...it, status: 'fulfilled', fulfilledAt: new Date().toISOString(), fulfilledPlate: url };
        }
        return it;
      });
      if (queueFulfilled) writeJsonAtomic(queuePath, next);
    }
  }

  return {
    success: true,
    source: 'host-fallback',
    id: `fresh_agy_${md5.slice(0, 12)}`,
    filename: storedFilename,
    brand,
    mimeType,
    bytes: buffer.length,
    storage: useFreshAgy ? 'fresh_agy' : 'uploads',
    savedPath,
    url,
    manifestUpdated,
    queueFulfilled,
  };
}

let ALL_CONTRACTS = readJsonSafe(path.join(LOCAL_TEMPLATES_DIR, 'all_contracts.json')) || {};
let cachedLiveEndpoint = null;
let lastEndpointCheck = 0;

async function getLiveEndpoint(customEndpoint) {
  if (customEndpoint) return customEndpoint;
  const now = Date.now();
  if (cachedLiveEndpoint && now - lastEndpointCheck < 30000) return cachedLiveEndpoint;
  for (const ep of [LOCAL_ENDPOINT, REMOTE_ENDPOINT]) {
    try {
      const res = await fetch(`${ep.replace(/\/$/, '')}/api/health`, {
        headers: apiHeaders(),
        signal: AbortSignal.timeout(1200),
      });
      if (res.ok) {
        cachedLiveEndpoint = ep;
        lastEndpointCheck = now;
        return ep;
      }
    } catch {}
  }
  cachedLiveEndpoint = null;
  return null;
}

function requireLiveEndpointError(actionName) {
  return new Error(
    `Action "${actionName}" requires a running SuperAds HTTP endpoint (set ADS_API_URL or use ${REMOTE_ENDPOINT} with SUPERADS_MCP_API_KEY).`
  );
}

async function resolveContract(templateId, customEndpoint) {
  const cleanId = String(templateId || '').trim();
  if (ALL_CONTRACTS[cleanId]) return ALL_CONTRACTS[cleanId];
  const local = readJsonSafe(path.join(LOCAL_TEMPLATES_DIR, `${cleanId}.json`));
  if (local?.contract) return local.contract;
  if (local?.id) return local;

  const endpoint = await getLiveEndpoint(customEndpoint);
  if (endpoint) {
    try {
      const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/templates/${encodeURIComponent(cleanId)}`, {
        headers: apiHeaders(),
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const data = await res.json();
        return data.template || data.contract || null;
      }
    } catch {}
  }

  if (TEMPLATE_CATALOG_META[cleanId]) {
    const meta = TEMPLATE_CATALOG_META[cleanId];
    return {
      ...meta,
      bestUseCase: meta.idealFor,
      elements: meta.exactSlots.map((key) => ({ key, label: key, type: 'text', mandatory: false })),
    };
  }
  return null;
}

const NICHE_MYSTERY_OBJECT_MATRIX = {
  health_sexual_wellness: {
    nicheId: 'health_sexual_wellness',
    category: 'Health & Sexual Wellness',
    tangibleMysteryObject: 'Unmarked Glass Dropper Vial / Volcanic Mineral Sachet',
    patternInterruptConcept: 'Candid kitchen counter shot; natural daylight; subject holding unmarked dropper vial toward lens',
    recommendedTemplates: ['ladbible-237', 'hd-red-circle', '1-a', 'hd-breaking-news', 'hd-native-alert'],
  },
  b2b_saas: {
    nicheId: 'b2b_saas',
    category: 'B2B SaaS / Automation',
    tangibleMysteryObject: 'Black USB Stick with Glowing Amber LED',
    recommendedTemplates: ['hd-red-circle', 'hd-breaking-news', '1-a'],
  },
  ecommerce_physical: {
    nicheId: 'ecommerce_physical',
    category: 'E-Commerce / Physical Goods',
    tangibleMysteryObject: 'Ripped Seam vs. Intact Competitor Fabric Under Magnifier',
    recommendedTemplates: ['1-a', '3-a', 'hd-red-circle'],
  },
};

function lookupMysteryObject(query) {
  const q = String(query || '').toLowerCase();
  if (/saas|software|automation|api|tech|b2b/.test(q)) return NICHE_MYSTERY_OBJECT_MATRIX.b2b_saas;
  if (/ecom|physical|product|fabric|gadget/.test(q)) return NICHE_MYSTERY_OBJECT_MATRIX.ecommerce_physical;
  return NICHE_MYSTERY_OBJECT_MATRIX.health_sexual_wellness;
}

async function executeAssembleRequest(payload, customEndpoint, outputPath) {
  const endpoint = await getLiveEndpoint(customEndpoint);
  if (!endpoint) throw requireLiveEndpointError('render_ad');
  const url = `${endpoint.replace(/\/$/, '')}/api/assemble`;
  const res = await fetch(url, {
    method: 'POST',
    headers: apiHeaders({ 'Content-Type': 'application/json', Accept: 'application/json' }),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  const json = await res.json();
  let localSavedPath = null;
  if (outputPath && json.imageBase64) {
    const resolved = path.resolve(outputPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, Buffer.from(json.imageBase64.replace(/^data:image\/\w+;base64,/, ''), 'base64'));
    localSavedPath = resolved;
  }
  return { success: true, endpoint, data: { ...json, localSavedPath } };
}

function textResult(obj) {
  return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] };
}

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'get_software_capabilities': {
      return textResult(buildSoftwareCapabilities(String(args?.brand || 'AZADI')));
    }

    case 'get_sandha_brain': {
      const brand = String(args?.brand || 'AZADI');
      if (/safari/i.test(brand)) {
        return textResult({
          brand,
          source: 'isolated-q49',
          brainIndex: null,
          vocDigest: null,
          launchedAds: [],
          tasteSteering: readTasteSummary(brand),
          note: 'Q49 strict isolation: Safari never receives AZADI/Sandha brain context.',
        });
      }
      const tier = String(args?.tier || 'all');
      const query = String(args?.query || '').trim().toLowerCase();
      const brainIndex = readHubJson('brain-index.json');
      const vocDigest = readHubJson('voc-digest.json');
      const launched = readHubJson('launched-ads.json');
      const tasteSteering = readTasteSummary('AZADI');

      let launchedAds = Array.isArray(launched?.ads) ? launched.ads : LAUNCHED_AD_FALLBACKS;
      let hooks = Array.isArray(vocDigest?.adSafeHooks) ? vocDigest.adSafeHooks : [];
      let objections = Array.isArray(vocDigest?.objections) ? vocDigest.objections : [];
      if (query) {
        launchedAds = launchedAds.filter((a) => JSON.stringify(a).toLowerCase().includes(query));
        hooks = hooks.filter((h) => JSON.stringify(h).toLowerCase().includes(query));
        objections = objections.filter((o) => JSON.stringify(o).toLowerCase().includes(query));
      }

      return textResult({
        brand: 'AZADI',
        tier,
        query: query || null,
        priorityOrder: [
          'Tier 1: brain-index.json (when present) + founder-approved launched winners & VoC quotes',
          'Tier 2: voc-digest.json (adSafeHooks, objections, FAQ pairs, customerLanguage, topCities)',
          'Tier 3: taste.jsonl (top-5 kept / top-5 killed steering signals)',
        ],
        sourcesPresent: {
          brainIndex: Boolean(brainIndex),
          vocDigest: Boolean(vocDigest),
          launchedAds: Boolean(launched),
          tasteEvents: tasteSteering.totalEvents,
        },
        brainIndex: brainIndex
          ? tier === 'all'
            ? brainIndex
            : {
                schemaVersion: brainIndex.schemaVersion,
                productKey: brainIndex.productKey,
                market: brainIndex.market,
                tier: brainIndex.tiers?.[`tier${tier}`] || [],
                avatars: brainIndex.avatars,
                angles: brainIndex.angles,
                necessaryBeliefs: brainIndex.necessaryBeliefs,
                offerTruth: brainIndex.offerTruth,
                winnerPatterns: brainIndex.winnerPatterns,
                copywritingRubric: brainIndex.copywritingRubric,
              }
          : null,
        launchedAdsCount: launchedAds.length,
        launchedAds: launchedAds.map((a) => ({
          id: a.id,
          postNumber: a.postNumber ?? null,
          label: a.label,
          hookAngle: a.hookAngle,
          priceXaf: a.priceXaf ?? null,
          volumeMl: a.volumeMl ?? null,
          headline: a.headline,
          winner: Boolean(a.winner),
        })),
        vocDigest: vocDigest
          ? {
              adSafeHooks: hooks.slice(0, 30),
              objections: objections.slice(0, 20),
              topCities: (vocDigest.topCities || []).slice(0, 15),
            }
          : null,
        tasteSteering,
      });
    }

    case 'diagnose_ad': {
      const variant = args?.variant && typeof args.variant === 'object' ? args.variant : {};
      const context = args?.context && typeof args.context === 'object' ? { ...args.context } : {};
      if (!context.launchedAds && !/safari/i.test(String(variant.brand || context.brand || 'AZADI'))) {
        const launched = readHubJson('launched-ads.json');
        context.launchedAds = Array.isArray(launched?.ads) ? launched.ads : LAUNCHED_AD_FALLBACKS;
      }
      const diagnosis = diagnoseAd(variant, context);
      return textResult(diagnosis);
    }

    case 'upload_plate': {
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (endpoint) {
        try {
          const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/workbench/upload-plate`, {
            method: 'POST',
            headers: apiHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(args),
            signal: AbortSignal.timeout(20000),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
          return textResult({ source: endpoint, ...data });
        } catch (err) {
          if (args?.endpoint) throw err;
        }
      }
      return textResult(saveLocalPlateFallback(args));
    }

    case 'get_image_prompt_queue': {
      const status = String(args?.status || 'pending');
      const brand = args?.brand ? String(args.brand) : undefined;
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (endpoint) {
        try {
          const qs = new URLSearchParams({ status });
          if (brand) qs.set('brand', brand);
          const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/workbench/image-queue?${qs.toString()}`, {
            headers: apiHeaders(),
            signal: AbortSignal.timeout(5000),
          });
          if (res.ok) return textResult(await res.json());
        } catch {}
      }
      const items = readLocalImageQueue(status, brand);
      return textResult({ source: 'host-state-dir', status, total: items.length, items });
    }

    case 'list_templates': {
      const endpoint = await getLiveEndpoint();
      if (endpoint) {
        try {
          const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/templates`, {
            headers: apiHeaders(),
            signal: AbortSignal.timeout(2500),
          });
          if (res.ok) {
            const data = await res.json();
            let templates = data.templates || [];
            if (args?.category && args.category !== 'all') {
              templates = templates.filter((t) => t.category === args.category);
            }
            return textResult({ count: templates.length, studioTemplates: data.studioTemplates || [], templates });
          }
        } catch {}
      }
      const list = Object.values(TEMPLATE_CATALOG_META);
      return textResult({ count: list.length, templates: list });
    }

    case 'get_template_details': {
      const contract = await resolveContract(args?.templateId);
      if (!contract) throw new Error(`Template contract for "${args?.templateId}" could not be resolved.`);
      const enriched = TEMPLATE_CATALOG_META[String(args?.templateId || '')] || {};
      return textResult({ ...enriched, ...contract });
    }

    case 'validate_template_payload': {
      const { templateId, variables = {} } = args || {};
      const contract = await resolveContract(templateId);
      if (!contract) {
        return textResult({ isValid: false, templateId, missingMandatory: [`Unknown templateId "${templateId}".`], warnings: [] });
      }
      const missingMandatory = [];
      const warnings = [];
      for (const elem of contract.elements || []) {
        const val = variables[elem.key];
        if (elem.mandatory && (val === undefined || val === null || val === '')) {
          missingMandatory.push(`Missing mandatory element: "${elem.key}"`);
        }
        if (elem.type === 'text' && typeof val === 'string' && elem.textRules?.maxCharacters && val.length > elem.textRules.maxCharacters) {
          warnings.push(`"${elem.key}" exceeds max ${elem.textRules.maxCharacters} chars.`);
        }
      }
      return textResult({ isValid: missingMandatory.length === 0, templateId, missingMandatory, warnings });
    }

    case 'validate_ad_copy': {
      const { headline = '', subtitle = '', priceBadge = '', body = '', cta = '' } = args || {};
      const diagnosis = diagnoseAd({
        brand: 'AZADI',
        copy: { headline, primaryText: `${subtitle}\n\n${body}`, cta },
        variables: { badgeText: priceBadge },
      });
      return textResult({
        copyScore: diagnosis.overallScore,
        status: diagnosis.status,
        warnings: diagnosis.warnings,
        hardBlocks: diagnosis.hardBlocks,
        suggestions: diagnosis.fixes,
      });
    }

    case 'render_ad': {
      const templateId = args?.templateId || (args?.presetId ? 'ladbible-237' : undefined);
      if (!templateId && !args?.presetId) throw new Error('templateId or presetId is required.');
      const result = await executeAssembleRequest(
        { templateId, ...(args?.presetId ? { presetId: args.presetId } : {}), variables: args?.variables || {}, uploadToR2: Boolean(args?.uploadToR2) },
        args?.endpoint,
        args?.outputPath
      );
      return textResult({
        status: 'success',
        success: true,
        templateId,
        presetId: args?.presetId || null,
        endpoint: result.endpoint,
        r2Url: result.data.r2Url || null,
        localSavedPath: result.data.localSavedPath || null,
        dimensions: result.data.dimensions,
        hasBase64Preview: Boolean(result.data.imageBase64),
      });
    }

    case 'batch_render_campaign': {
      const manifest = Array.isArray(args?.manifest) ? args.manifest : [];
      const outputDir = args?.outputDir || './output';
      fs.mkdirSync(outputDir, { recursive: true });
      const results = [];
      let successful = 0;
      for (let i = 0; i < manifest.length; i += 1) {
        const item = manifest[i];
        const tpl = item.templateId || (item.presetId ? 'ladbible-237' : undefined);
        const targetPath = path.join(outputDir, item.outputName || `ad-${tpl || 'preset'}-var${i + 1}.png`);
        try {
          const res = await executeAssembleRequest(
            { templateId: tpl, ...(item.presetId ? { presetId: item.presetId } : {}), variables: item.variables || {}, uploadToR2: Boolean(item.uploadToR2) },
            args?.endpoint,
            targetPath
          );
          successful += 1;
          results.push({ index: i + 1, templateId: tpl, status: 'rendered', localPath: targetPath, r2Url: res.data?.r2Url || null });
        } catch (err) {
          results.push({ index: i + 1, templateId: tpl, status: 'failed', error: err.message });
        }
      }
      return textResult({ successful, totalRequested: manifest.length, outputDirectory: path.resolve(outputDir), batch: results });
    }

    case 'extract_template_contract': {
      const endpoint = await getLiveEndpoint();
      if (!endpoint) throw requireLiveEndpointError('extract_template_contract');
      const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/templates/extract`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(args || {}),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return textResult(await res.json());
    }

    case 'create_template_from_image': {
      const endpoint = await getLiveEndpoint();
      if (!endpoint) throw requireLiveEndpointError('create_template_from_image');
      const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/templates/deconstruct`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(args || {}),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return textResult(await res.json());
    }

    case 'orchestrate_campaign_creatives': {
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (!endpoint) throw requireLiveEndpointError('orchestrate_campaign_creatives');
      const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/orchestrate`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return textResult(await res.json());
    }

    case 'get_mystery_object_recommendation': {
      return textResult({ query: args?.category || '', ...lookupMysteryObject(args?.category) });
    }

    case 'adapt_copy_to_template': {
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (!endpoint) throw requireLiveEndpointError('adapt_copy_to_template');
      const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/adapt`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ templateId: args?.templateId, rawContent: args?.rawContent || {} }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return textResult(await res.json());
    }

    case 'create_canvas_design': {
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (!endpoint) throw requireLiveEndpointError('create_canvas_design');
      const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/studio/designs`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return textResult(await res.json());
    }

    case 'export_canvas_as_template': {
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (!endpoint) throw requireLiveEndpointError('export_canvas_as_template');
      const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/studio/import-template`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name: args?.templateName || args?.name,
          designId: args?.designId,
          canvasJson: args?.canvasJson,
          category: args?.category,
          width: args?.width,
          height: args?.height,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return textResult(await res.json());
    }

    case 'list_studio_designs': {
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (!endpoint) throw requireLiveEndpointError('list_studio_designs');
      const qs = args?.full ? '?full=1' : '';
      const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/studio/designs${qs}`, {
        headers: apiHeaders(),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return textResult(await res.json());
    }

    case 'list_launched_ads': {
      const brand = String(args?.brand || 'AZADI');
      if (/safari/i.test(brand)) return textResult({ brand, source: 'isolated-q49', total: 0, ads: [] });
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (endpoint) {
        try {
          const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/launched-ads?brand=${encodeURIComponent(brand)}`, {
            headers: apiHeaders(),
            signal: AbortSignal.timeout(5000),
          });
          if (res.ok) return textResult(await res.json());
        } catch {}
      }
      const hubData = readHubJson('launched-ads.json');
      if (hubData?.ads?.length) {
        return textResult({ brand, source: 'host-context-hub', total: hubData.ads.length, ...hubData });
      }
      return textResult({ brand, source: 'fallback', total: LAUNCHED_AD_FALLBACKS.length, ads: LAUNCHED_AD_FALLBACKS });
    }

    case 'iterate_launched_ad': {
      const adId = String(args?.adId || '').trim();
      const hubData = readHubJson('launched-ads.json');
      const ads = Array.isArray(hubData?.ads) ? hubData.ads : LAUNCHED_AD_FALLBACKS;
      const target = ads.find((a) => a.id === adId || String(a.postNumber) === adId || a.adName === adId);
      if (!target) throw new Error(`Launched ad "${adId}" not found.`);
      const conceptText = `Variante inspirée de ${target.label}: ${(target.hook || target.copy || '').split('\n').slice(0, 3).join(' ').trim()}`;
      const priceTier = target.priceXaf === 10000 ? '10.000F' : '50.000F';
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (!endpoint) {
        return textResult({ source: 'host-context-hub-brief', sourceAd: target.id, priceTier, conceptText });
      }
      const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/workbench/generate`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          brand: 'AZADI · Sandha Oil',
          conceptText,
          count: Number(args?.count || 10),
          groups: args?.groups,
          templateIds: args?.templateIds,
          priceTier,
          toneMode: 'hybrid',
          sceneMix: 'mixed',
          winnerPresetId: target.id,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      return textResult({ sourceAd: target.id, ...data });
    }

    case 'list_raw_plates': {
      const brand = String(args?.brand || 'AZADI');
      if (/safari/i.test(brand)) return textResult({ brand, total: 0, assets: [] });
      const classification = args?.classification ? String(args.classification) : undefined;
      const includeFlagged = Boolean(args?.includeFlagged);
      const limit = Math.max(1, Math.min(200, Number(args?.limit || 50)));
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (endpoint) {
        try {
          const qs = new URLSearchParams({ brand });
          if (classification) qs.set('classification', classification);
          if (includeFlagged) qs.set('includeFlagged', '1');
          const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/assets?${qs.toString()}`, {
            headers: apiHeaders(),
            signal: AbortSignal.timeout(5000),
          });
          if (res.ok) {
            const data = await res.json();
            const sliced = (data.assets || []).slice(0, limit);
            return textResult({ source: endpoint, total: data.total, returned: sliced.length, assets: sliced });
          }
        } catch {}
      }
      const manifest = readHubJson('manifest.json');
      const rawAssets = Array.isArray(manifest?.assets) ? manifest.assets : [];
      const flagged = new Set(['policy-risk', 'watermark', 'other-brand']);
      const filtered = rawAssets.filter((a) => {
        const isFlagged = Boolean(a.hardBlock || a.hard_block || flagged.has(a.classification));
        if (!includeFlagged && isFlagged) return false;
        if (classification && a.classification !== classification) return false;
        return true;
      });
      return textResult({ source: 'host-context-hub', total: filtered.length, returned: Math.min(limit, filtered.length), assets: filtered.slice(0, limit) });
    }

    case 'search_sandha_context': {
      const query = String(args?.query || '').trim().toLowerCase();
      const limit = Math.max(1, Math.min(50, Number(args?.limit || 15)));
      const voc = readHubJson('voc-digest.json');
      if (!voc) throw new Error('context_hub/voc-digest.json not found on host.');
      const matches = [];
      for (const h of voc.adSafeHooks || []) if (JSON.stringify(h).toLowerCase().includes(query)) matches.push({ type: 'hook', ...h });
      for (const o of voc.objections || []) if (JSON.stringify(o).toLowerCase().includes(query)) matches.push({ type: 'objection', ...o });
      for (const f of voc.faqCsvPairs || []) if (JSON.stringify(f).toLowerCase().includes(query)) matches.push({ type: 'faq', ...f });
      for (const l of voc.customerLanguage || []) if (JSON.stringify(l).toLowerCase().includes(query)) matches.push({ type: 'customer_language', ...l });
      for (const c of voc.topCities || []) if (JSON.stringify(c).toLowerCase().includes(query)) matches.push({ type: 'city', ...c });
      return textResult({ query, totalMatches: matches.length, matches: matches.slice(0, limit) });
    }

    case 'generate_diverse_variants': {
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (!endpoint) throw requireLiveEndpointError('generate_diverse_variants');
      const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/workbench/generate`, {
        method: 'POST',
        headers: apiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          brand: args?.brand || 'AZADI · Sandha Oil',
          conceptText: args?.conceptText || '',
          count: Number(args?.count || 10),
          templateIds: args?.templateIds,
          groups: args?.groups,
          priceTier: args?.priceTier || 'mixed',
          toneMode: args?.toneMode || 'hybrid',
          sceneMix: args?.sceneMix || 'mixed',
        }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      return textResult(data);
    }

    case 'record_review': {
      const id = String(args?.id || '').trim();
      const status = String(args?.status || '').toLowerCase();
      if (!id || !['approved', 'revise', 'rejected', 'pending'].includes(status)) {
        throw new Error('record_review requires id and status (approved|revise|rejected|pending).');
      }
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (endpoint) {
        try {
          const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/workbench/reviews`, {
            method: 'POST',
            headers: apiHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ id, status, note: String(args?.note || ''), brand: String(args?.brand || 'AZADI') }),
            signal: AbortSignal.timeout(5000),
          });
          if (res.ok) return textResult({ source: endpoint, ...(await res.json()) });
        } catch {}
      }
      return textResult({ success: true, ...writeHubReviewAtomic({ id, status, note: args?.note, brand: args?.brand || 'AZADI' }) });
    }

    case 'export_approved_batch': {
      const brand = String(args?.brand || 'AZADI');
      const targetIsSafari = /safari/i.test(brand);
      let reviews = null;
      const endpoint = await getLiveEndpoint(args?.endpoint);
      if (endpoint) {
        try {
          const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/workbench/reviews`, {
            headers: apiHeaders(),
            signal: AbortSignal.timeout(5000),
          });
          if (res.ok) reviews = (await res.json()).reviews || {};
        } catch {}
      }
      if (!reviews) reviews = readHubReviewsStrict();
      const approved = Object.entries(reviews)
        .filter(([, e]) => e && e.status === 'approved' && /safari/i.test(String(e.brand || '')) === targetIsSafari)
        .map(([id, e]) => ({ id, ...e }));
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const csvLines = ['id,status,note,updatedAt', ...approved.map((r) => [r.id, r.status, r.note || '', r.updatedAt || ''].map(esc).join(','))];
      return textResult({ brand, exportedAt: new Date().toISOString(), approvedCount: approved.length, approved, copyCsv: csvLines.join('\n') + '\n' });
    }

    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

function writeResponse(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

async function processMessage(rawLine) {
  const trimmed = rawLine.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    writeResponse(createJsonRpcError(null, -32700, 'Parse error'));
    return;
  }
  if (!req || typeof req !== 'object' || req.jsonrpc !== '2.0') {
    writeResponse(createJsonRpcError(req?.id ?? null, -32600, 'Invalid Request'));
    return;
  }

  const { id, method, params } = req;

  // Notifications have no id and expect no response
  if (id === undefined && String(method || '').startsWith('notifications/')) {
    return;
  }

  try {
    switch (method) {
      case 'initialize': {
        writeResponse(
          createJsonRpcResult(id, {
            protocolVersion: MCP_PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: MCP_SERVER_INFO,
            instructions: MCP_SERVER_INSTRUCTIONS,
          })
        );
        return;
      }
      case 'ping': {
        writeResponse(createJsonRpcResult(id, {}));
        return;
      }
      case 'tools/list': {
        writeResponse(createJsonRpcResult(id, { tools: MCP_TOOLS }));
        return;
      }
      case 'tools/call': {
        const toolName = String(params?.name || '');
        const toolArgs = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
        try {
          const result = await handleToolCall(toolName, toolArgs);
          writeResponse(createJsonRpcResult(id, result));
        } catch (err) {
          writeResponse(
            createJsonRpcResult(id, {
              isError: true,
              content: [{ type: 'text', text: `Tool "${toolName}" failed: ${err instanceof Error ? err.message : String(err)}` }],
            })
          );
        }
        return;
      }
      default: {
        writeResponse(createJsonRpcError(id, -32601, `Method not found: ${method}`));
      }
    }
  } catch (err) {
    writeResponse(createJsonRpcError(id, -32603, err instanceof Error ? err.message : 'Internal error'));
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let chain = Promise.resolve();
rl.on('line', (line) => {
  chain = chain.then(() => processMessage(line)).catch((err) => logErr(String(err)));
});
rl.on('close', () => {
  chain.finally(() => process.exit(0));
});
logErr(`Zero-dep SuperAds MCP v${MCP_SERVER_INFO.version} ready (${MCP_TOOLS.length} tools)`);
