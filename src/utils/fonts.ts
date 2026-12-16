import fs from 'fs';
import path from 'path';

export interface FontBuffers {
  regular: Buffer;
  bold: Buffer;
  italic: Buffer;
  condensed: Buffer;
}

// In-memory singleton font cache to avoid re-reading disk or re-fetching across render requests
let cachedFonts: FontBuffers | null = null;

/**
 * Ensures that TTF font files exist and are valid, caching in memory for zero-latency subsequent calls.
 */
export async function getFontBuffers(): Promise<FontBuffers> {
  if (cachedFonts) {
    return cachedFonts;
  }

  const fontDir = path.join(process.cwd(), 'src/assets/fonts');
  if (!fs.existsSync(fontDir)) {
    fs.mkdirSync(fontDir, { recursive: true });
  }

  const regularPath = path.join(fontDir, 'Inter-Regular.ttf');
  const boldPath = path.join(fontDir, 'Inter-Bold.ttf');
  const italicPath = path.join(fontDir, 'Lato-Italic.ttf');
  const condensedPath = path.join(fontDir, 'Anton-Regular.ttf');

  const regularUrl = 'https://raw.githubusercontent.com/google/fonts/main/ofl/lato/Lato-Regular.ttf';
  const boldUrl = 'https://raw.githubusercontent.com/google/fonts/main/ofl/lato/Lato-Bold.ttf';
  const italicUrl = 'https://raw.githubusercontent.com/google/fonts/main/ofl/lato/Lato-Italic.ttf';
  const condensedUrl = 'https://raw.githubusercontent.com/google/fonts/main/ofl/anton/Anton-Regular.ttf';

  // Check if file exists and does not start with HTML tags (i.e. not a 404/github page)
  const isValidTtf = (filePath: string): boolean => {
    if (!fs.existsSync(filePath)) return false;
    const stat = fs.statSync(filePath);
    if (stat.size < 1000) return false; // a real TTF font is usually > 50KB
    const fd = fs.openSync(filePath, 'r');
    const buffer = Buffer.alloc(100);
    fs.readSync(fd, buffer, 0, 100, 0);
    fs.closeSync(fd);
    const prefix = buffer.toString('utf8');
    return !prefix.trim().startsWith('<!DOCTYPE') && !prefix.trim().startsWith('<html') && !prefix.trim().startsWith('404:');
  };

  const ensureFont = async (filePath: string, url: string, label: string): Promise<boolean> => {
    if (isValidTtf(filePath)) return true;
    try {
      console.log(`[Fonts] Downloading ${label} font from Google Fonts...`);
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Failed to fetch ${label} font: ${res.statusText}`);
      }
      const arrayBuffer = await res.arrayBuffer();
      fs.writeFileSync(filePath, Buffer.from(arrayBuffer));
      console.log(`[Fonts] Saved ${label} font.`);
      return isValidTtf(filePath);
    } catch (err) {
      console.warn(`[Fonts] Could not load ${label} font, using fallback:`, err instanceof Error ? err.message : String(err));
      return false;
    }
  };

  await ensureFont(regularPath, regularUrl, 'regular');
  await ensureFont(boldPath, boldUrl, 'bold');
  await ensureFont(italicPath, italicUrl, 'italic');
  await ensureFont(condensedPath, condensedUrl, 'condensed');

  if (!isValidTtf(regularPath) || !isValidTtf(boldPath)) {
    throw new Error('Required base fonts are missing or invalid.');
  }

  const regular = fs.readFileSync(regularPath);
  const bold = fs.readFileSync(boldPath);
  const italic = isValidTtf(italicPath) ? fs.readFileSync(italicPath) : bold;
  const condensed = isValidTtf(condensedPath) ? fs.readFileSync(condensedPath) : bold;

  cachedFonts = {
    regular,
    bold,
    italic,
    condensed,
  };

  return cachedFonts;
}
