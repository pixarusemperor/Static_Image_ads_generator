'use client';

import React, { useState, useEffect } from 'react';
import { EditorContext, WorkbenchStudioConfig } from './context';
import { useCanvasState } from './hooks/use-canvas';
import { useDesigns } from './hooks/use-designs';
import { Editor } from './components/editor';
import { Home } from './components/home';
import type { Design, Page } from './types';

interface OpenDesignStudioProps {
  onImportToSuperAds?: (templateId: string) => void;
  initialDesignId?: string | null;
  initialDesign?: (Design & { pages?: Page[] }) | null;
  workbench?: WorkbenchStudioConfig;
}

export function OpenDesignStudio({
  onImportToSuperAds,
  initialDesignId,
  initialDesign,
  workbench,
}: OpenDesignStudioProps) {
  const [currentPath, setCurrentPath] = useState(
    initialDesignId ? `/design/${initialDesignId}` : '/'
  );
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);

  const canvasState = useCanvasState();
  const designState = useDesigns(canvasState.getCanvasJSONForPage, {
    initialDesign: initialDesignId && initialDesign?.id === initialDesignId ? initialDesign : null,
  });

  const designId = currentPath.startsWith('/design/') ? currentPath.replace('/design/', '') : null;

  const navigate = (to: string) => {
    setCurrentPath(to);
  };

  // Load design from state when designId changes
  useEffect(() => {
    if (designId && !designState.loading) {
      if (designState.activeDesign?.id !== designId) {
        designState.loadDesign(designId);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId, designState.loading]);

  // Sync canvas size to the loaded design's dimensions
  useEffect(() => {
    if (designState.activeDesign) {
      const { width, height } = designState.activeDesign;
      if (
        width &&
        height &&
        (width !== canvasState.canvasWidth || height !== canvasState.canvasHeight)
      ) {
        canvasState.setCanvasSize(width, height);
      }
      try {
        const parsed = JSON.parse(designState.activeDesign.canvas_json || '{}');
        const objects = Array.isArray(parsed.objects) ? parsed.objects : [];
        const hasFade = objects.some((obj: { role?: string }) => obj?.role === 'fade-baked');
        canvasState.setFadeBakedRaw(hasFade);
      } catch {
        // ignore malformed canvas JSON
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designState.activeDesign?.id]);

  // Keep the active canvas id pointed at a live page whenever pages load or switch.
  useEffect(() => {
    if (designState.pages.length === 0) return;
    const activeStillExists =
      canvasState.activeCanvasId &&
      designState.pages.some((page) => page.id === canvasState.activeCanvasId);
    if (!activeStillExists) {
      canvasState.setActiveCanvas(designState.pages[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designState.pages, canvasState.activeCanvasId]);

  if (designState.loading) {
    return (
      <div className="flex items-center justify-center h-full w-full bg-[#F3F4F7]">
        <div className="text-center">
          <div className="w-8 h-8 border-3 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mb-3 mx-auto" />
          <p className="text-zinc-500 text-xs font-medium">Loading OpenDesign Studio...</p>
        </div>
      </div>
    );
  }

  // Home / Gallery view
  if (!designId) {
    return (
      <div className="h-full w-full overflow-hidden flex flex-col">
        <Home
          designs={designState.designs}
          templates={designState.templates}
          navigate={navigate}
          createDesign={designState.createDesign}
          deleteDesign={designState.deleteDesign}
          renameDesign={designState.renameDesign}
          createFromTemplate={designState.createFromTemplate}
        />
      </div>
    );
  }

  // Editor view
  const contextValue = {
    ...canvasState,
    ...designState,
    activePageId: canvasState.activeCanvasId ?? designState.activePageId,
    mobileLeftOpen,
    setMobileLeftOpen,
    mobileRightOpen,
    setMobileRightOpen,
    navigate,
    onImportToSuperAds,
    workbench,
    saveDesign: async () => {
      if (canvasState.canvasLoading) return;
      await designState.saveDesign();
    },
  };

  return (
    <EditorContext.Provider value={contextValue}>
      <div className="h-full w-full overflow-hidden flex flex-col">
        <Editor />
      </div>
    </EditorContext.Provider>
  );
}
