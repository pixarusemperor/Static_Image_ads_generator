export interface HighlightWord {
  text: string;
  highlight: boolean;
}

export interface HighlightSegment {
  text: string;
  highlight: boolean;
}

/** Splits "ELLE CACHE [SON TÉLÉPHONE] ?" into words with highlight flags. */
export function parseHighlightWords(text: string): HighlightWord[] {
  const source = typeof text === 'string' ? text : '';
  const words: HighlightWord[] = [];
  const pushSegment = (segment: string, highlight: boolean) => {
    segment
      .split(/\s+/)
      .filter((word) => word.length > 0)
      .forEach((word) => words.push({ text: word, highlight }));
  };

  const regex = /\[([^\]]+)\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(source)) !== null) {
    if (match.index > lastIndex) {
      pushSegment(source.substring(lastIndex, match.index), false);
    }
    pushSegment(match[1], true);
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < source.length) {
    pushSegment(source.substring(lastIndex), false);
  }
  if (words.length === 0 && source.trim().length > 0) {
    pushSegment(source, false);
  }
  return words;
}

export function hasHighlightSyntax(text: string): boolean {
  return typeof text === 'string' && /\[[^\]]+\]/.test(text);
}

/**
 * Reconstructs editable `[highlight]` markup from plain Fabric text + per-character
 * styles, so Text Properties can keep highlighting when editing older designs.
 */
export function fabricTextToMarkup(
  text: string,
  styles: Record<number, Record<number, { fill?: string }>> | undefined,
  fallbackColor = '#E50914'
): { rawText: string; highlightColor: string } {
  const source = typeof text === 'string' ? text : '';
  if (!styles || Object.keys(styles).length === 0) {
    return { rawText: source, highlightColor: fallbackColor };
  }

  let highlightColor = fallbackColor;
  outer: for (const line of Object.keys(styles)) {
    const entries = styles[Number(line)] || {};
    for (const col of Object.keys(entries)) {
      const fill = entries[Number(col)]?.fill;
      if (fill) {
        highlightColor = fill;
        break outer;
      }
    }
  }

  let rawText = '';
  let highlighted = false;
  let line = 0;
  let col = 0;
  for (const char of source) {
    if (char === '\n') {
      if (highlighted) {
        rawText += ']';
        highlighted = false;
      }
      rawText += '\n';
      line += 1;
      col = 0;
      continue;
    }
    const isHighlighted = Boolean(styles[line]?.[col]?.fill);
    if (isHighlighted && !highlighted) {
      rawText += '[';
      highlighted = true;
    } else if (!isHighlighted && highlighted) {
      rawText += ']';
      highlighted = false;
    }
    rawText += char;
    col += 1;
  }
  if (highlighted) rawText += ']';
  return { rawText, highlightColor };
}

/** Converts [highlight] markers into plain text + Fabric per-character red fill styles. */
export function parseHighlightForFabric(
  text: string,
  highlightColor = '#E50914'
): { text: string; styles: Record<number, Record<number, { fill: string }>> } {
  const source = typeof text === 'string' ? text : '';
  const styles: Record<number, Record<number, { fill: string }>> = {};
  let line = 0;
  let col = 0;
  let highlight = false;
  let plain = '';

  for (const char of source) {
    if (char === '[') {
      highlight = true;
      continue;
    }
    if (char === ']' && highlight) {
      highlight = false;
      continue;
    }
    if (char === '\n') {
      plain += '\n';
      line += 1;
      col = 0;
      continue;
    }
    if (highlight) {
      if (!styles[line]) styles[line] = {};
      styles[line][col] = { fill: highlightColor };
    }
    plain += char;
    col += 1;
  }

  return { text: plain, styles };
}
