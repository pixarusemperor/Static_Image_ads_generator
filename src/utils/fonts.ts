import { getCoreFontBuffers } from '@/core/layers/fonts';

export type { FontBuffers } from '@/core/layers/fonts';

/** Backwards-compatible baseline buffers (Inter + Lato italic + Anton). */
export async function getFontBuffers() {
  return getCoreFontBuffers();
}
