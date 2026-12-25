'use client';

import React, { createContext, useContext } from 'react';
import type { Design, Template, Page } from './types';
import type * as fabric from 'fabric';

export interface CanvasSize {
  label: string;
  width: number;
  height: number;
}

export const CANVAS_SIZES: CanvasSize[] = [
  { label: 'LinkedIn Square', width: 1080, height: 1080 },
  { label: 'LinkedIn Landscape', width: 1200, height: 627 },
  { label: 'LinkedIn Portrait', width: 1200, height: 1500 },
  { label: 'Instagram Story', width: 1080, height: 1920 },
];

export interface EditorLayer {
  index: number;
  name: string;
  role: string;
  type: string;
  visible: boolean;
  locked: boolean;
  isFade: boolean;
  active: boolean;
}

export interface EditorContextValue {
  // Canvas (multi-canvas)
  registerCanvas: (pageId: string, canvas: fabric.Canvas, initialJson?: string) => void;
  unregisterCanvas: (pageId: string) => void;
  setActiveCanvas: (pageId: string) => void;
  activeCanvasId: string | null;
  canvas: fabric.Canvas | null;
  selectedObject: fabric.FabricObject | null;
  layers: EditorLayer[];
  canvasWidth: number;
  canvasHeight: number;
  zoom: number;
  setZoomRaw: (z: number) => void;
  fitScale: number;
  setFitScale: (s: number) => void;

  // Canvas actions
  addText: (preset: 'heading' | 'subheading' | 'body') => void;
  addShape: (type: 'rect' | 'circle' | 'line' | 'triangle') => void;
  addImage: (url: string) => void;
  setBackground: (type: 'color' | 'gradient' | 'image', value: string) => void;
  updateSelectedObject: (props: Record<string, unknown>) => void;
  replaceSelectedImage: (url: string) => Promise<void>;
  setSelectedImageFit: (mode: 'cover' | 'contain' | 'fill') => void;
  setSelectedImageBorder: (props: { color?: string; width?: number }) => void;
  updateSelectedText: (rawText: string, highlightColor?: string) => void;
  selectLayer: (index: number) => void;
  toggleLayerVisibility: (index: number) => void;
  toggleLayerLock: (index: number) => void;
  moveLayer: (index: number, direction: 1 | -1) => void;
  duplicateSelected: () => Promise<void>;
  deleteSelected: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  setCanvasSize: (width: number, height: number) => void;
  zoomToFit: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  exportPNG: () => void;
  getCanvasJSON: () => string;
  getCanvasJSONForPage: (pageId: string) => string;
  loadTemplate: (template: Template) => void;

  // Navigation / View
  navigate: (to: string) => void;
  onImportToSuperAds?: (templateId: string) => void;

  // Designs
  designs: Design[];
  activeDesign: Design | null;
  createDesign: () => Promise<string | undefined>;
  createFromTemplate: (template: Template) => Promise<string | undefined>;
  loadDesign: (id: string) => Promise<void>;
  saveDesign: () => Promise<void>;
  deleteDesign: (id: string) => Promise<void>;
  renameDesign: (id: string, name: string) => Promise<void>;
  saving: boolean;
  isOnline: boolean;
  syncStatus: 'idle' | 'saving' | 'saved' | 'offline-saved' | 'syncing' | 'error';
  pendingSyncCount: number;
  retrySync: () => Promise<void>;

  // Pages
  pages: Page[];
  activePageId: string | null;
  activePage: Page | null;
  addPage: (afterId?: string) => Promise<void>;
  duplicatePage: (pageId: string) => Promise<void>;
  deletePage: (pageId: string) => Promise<void>;
  renamePage: (pageId: string, title: string) => Promise<void>;
  switchToPage: (pageId: string) => void;

  // Templates
  templates: Template[];

  // Workbench bridge (optional, added by the Gallery screen)
  workbench?: WorkbenchStudioConfig;
  fadeBaked: boolean;
  setFadeBakedRaw: (value: boolean) => void;
  toggleFadeBaked: () => void;

  // State
  loading: boolean;
}

export interface WorkbenchStudioConfig {
  brand?: string;
  templates: Array<{ id: string; name: string }>;
  presets: Array<{
    id: string;
    label: string;
    templateId?: string;
    variables?: Record<string, unknown>;
  }>;
  onBackToGallery?: () => void;
}

export const EditorContext = createContext<EditorContextValue>(null!);

export function useEditor() {
  const context = useContext(EditorContext);
  if (!context) {
    throw new Error('useEditor must be used within an EditorContext.Provider');
  }
  return context;
}
