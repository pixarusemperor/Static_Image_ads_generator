import fs from 'node:fs';
import { getStateDir, getTasteFile } from '@/lib/state-dir';

export interface TasteEvent {
  brand: string;
  action: 'keep' | 'kill' | 'edit';
  angle?: string;
  template?: string;
  font?: string;
  chips?: string[];
  note?: string;
  variantId?: string;
  at?: string;
}

export interface TasteSteering {
  topKeptAngles: string[];
  topKeptTemplates: string[];
  topKilledAngles: string[];
  topKilledTemplates: string[];
  keptEvents: TasteEvent[];
  killedEvents: TasteEvent[];
}

/** Tiny append-only 20/80 taste loop: one JSONL line per Keep / Kill / Edit. */
export function appendTasteEvent(event: TasteEvent): TasteEvent & { at: string } {
  const stateDir = getStateDir();
  if (!fs.existsSync(stateDir)) fs.mkdirSync(stateDir, { recursive: true });
  const record = { ...event, at: event.at || new Date().toISOString() };
  fs.appendFileSync(getTasteFile(), JSON.stringify(record) + '\n', 'utf-8');
  return record;
}

export function readTasteEvents(limit = 50): TasteEvent[] {
  const file = getTasteFile();
  if (!fs.existsSync(file)) return [];
  const lines = fs
    .readFileSync(file, 'utf-8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const parsed: TasteEvent[] = [];
  for (const line of lines) {
    try {
      parsed.push(JSON.parse(line));
    } catch {
      // skip malformed line
    }
  }
  return parsed.slice(-limit);
}

function rankKeys(events: TasteEvent[], field: 'angle' | 'template', limit = 5): string[] {
  const counts = new Map<string, number>();
  for (const ev of events) {
    const val = ev[field];
    if (!val) continue;
    counts.set(val, (counts.get(val) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key]) => key);
}

function matchesBrand(eventBrand: string, targetBrand: string): boolean {
  const targetIsSafari = /safari/i.test(targetBrand);
  const eventIsSafari = /safari/i.test(eventBrand || '');
  return targetIsSafari === eventIsSafari;
}

/** ADR 0008 Q11: Extract top 5 kept + top 5 killed signals for one isolated brand workspace. */
export function getTasteSteering(brand: string, events?: TasteEvent[]): TasteSteering {
  const all = events || readTasteEvents(200);
  const scoped = all.filter((ev) => matchesBrand(ev.brand, brand));
  const keptEvents = scoped.filter((ev) => ev.action === 'keep').slice(-5);
  const killedEvents = scoped.filter((ev) => ev.action === 'kill').slice(-5);
  const allKept = scoped.filter((ev) => ev.action === 'keep');
  const allKilled = scoped.filter((ev) => ev.action === 'kill');

  return {
    topKeptAngles: rankKeys(allKept, 'angle', 5),
    topKeptTemplates: rankKeys(allKept, 'template', 5),
    topKilledAngles: rankKeys(allKilled, 'angle', 5),
    topKilledTemplates: rankKeys(allKilled, 'template', 5),
    keptEvents,
    killedEvents,
  };
}
