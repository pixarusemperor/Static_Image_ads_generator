export const IMAGE_QUEUE_FILENAME: string;
export const MAX_PLATE_UPLOAD_BYTES: number;
export const ALLOWED_PLATE_MIMES: Record<string, string>;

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

export function readImagePromptQueue(options?: { status?: string; brand?: string }): ImagePromptQueueItem[];
export function appendImagePromptQueue(
  entries: Array<
    Omit<ImagePromptQueueItem, 'id' | 'createdAt' | 'status' | 'aspectRatio'> & {
      id?: string;
      aspectRatio?: '4:5';
      status?: 'pending' | 'fulfilled';
    }
  >
): ImagePromptQueueItem[];
export function fulfillImagePromptQueueEntry(queueId: string, plateRef: string, uploaderBrand?: string): boolean;
export function sanitizeUploadedPlateFilename(filename: string, mimeType: string): string | null;
export function validateAndSavePlate(input: UploadPlateInput): UploadPlateResult;
