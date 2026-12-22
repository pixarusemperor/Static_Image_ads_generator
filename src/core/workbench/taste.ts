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
