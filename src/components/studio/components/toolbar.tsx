'use client';

import React, { useState } from 'react';
import {
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize,
  Download,
  Save,
  ChevronDown,
  Home,
  Sparkles,
  ArrowLeft,
  LayoutTemplate,
  Moon,
  WifiOff,
  Cloud,
  RefreshCw,
  AlertCircle,
  PanelLeft,
  SlidersHorizontal,
} from 'lucide-react';
import { useEditor, CANVAS_SIZES } from '../context';
import { ImportTemplateModal } from './ImportTemplateModal';
import { toStudioDesignWithCanvas } from '@/core/layers/to-studio-design';

export function Toolbar() {
  const {
    canvasWidth,
    canvasHeight,
    setCanvasSize,
    undo,
    redo,
    canUndo,
    canRedo,
    zoom,
    fitScale,
    zoomToFit,
    zoomIn,
    zoomOut,
    exportPNG,
    saveDesign,
    saving,
    canvasLoading,
    mobileLeftOpen,
    setMobileLeftOpen,
    mobileRightOpen,
    setMobileRightOpen,
    isOnline,
    syncStatus,
    pendingSyncCount,
    retrySync,
    activeDesign,
    renameDesign,
    navigate,
    getCanvasJSON,
    onImportToSuperAds,
    loadTemplate,
    templates,
    workbench,
    fadeBaked,
    toggleFadeBaked,
    setFadeBakedRaw,
  } = useEditor();

  const [showSizeDropdown, setShowSizeDropdown] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameValue, setNameValue] = useState('');
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [workbenchPicker, setWorkbenchPicker] = useState('');

  const handleWorkbenchLoad = (value: string) => {
    setWorkbenchPicker('');
    if (!value) return;
    if (value.startsWith('preset:')) {
      const presetId = value.slice('preset:'.length);
      const preset = workbench?.presets.find((item) => item.id === presetId);
      if (!preset) return;
      const variables = (preset.variables || {}) as Record<string, unknown>;
      const doc = toStudioDesignWithCanvas(preset.templateId || 'ladbible-237', variables, {
        name: preset.label,
        presetId: preset.id,
        fadeBaked: typeof variables.fadeBaked === 'boolean' ? variables.fadeBaked : undefined,
      });
      loadTemplate({
        id: preset.id,
        name: preset.label,
        category: 'workbench',
        canvas_json: doc.canvas_json,
        width: doc.width,
        height: doc.height,
        thumbnail_url: null,
        sort_order: 0,
      });
      setFadeBakedRaw(doc.fadeBaked);
    } else if (value.startsWith('template:')) {
      const templateId = value.slice('template:'.length);
      const meta = (workbench?.templates || []).find((item) => item.id === templateId);
      const doc = toStudioDesignWithCanvas(templateId, {}, { name: meta?.name || templateId });
      loadTemplate({
        id: templateId,
        name: meta?.name || templateId,
        category: 'workbench',
        canvas_json: doc.canvas_json,
        width: doc.width,
        height: doc.height,
        thumbnail_url: null,
        sort_order: 0,
      });
      setFadeBakedRaw(doc.fadeBaked);
    }
  };

  const currentSize = CANVAS_SIZES.find(
    (s) => s.width === canvasWidth && s.height === canvasHeight
  );
  const sizeLabel = currentSize ? currentSize.label : `${canvasWidth} x ${canvasHeight}`;

  const startRename = () => {
    if (!activeDesign) return;
    setNameValue(activeDesign.name);
    setEditingName(true);
  };

  const finishRename = () => {
    if (activeDesign && nameValue.trim()) {
      renameDesign(activeDesign.id, nameValue.trim());
    }
    setEditingName(false);
  };

  const showMobileSyncBar =
    !isOnline ||
    syncStatus === 'offline-saved' ||
    syncStatus === 'syncing' ||
    syncStatus === 'error';

  const renderSyncPill = (includeSaved: boolean) => (
    <>
      {(!isOnline || syncStatus === 'offline-saved') && (
        <button
          type="button"
          onClick={retrySync}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100 cursor-pointer"
          title={pendingSyncCount > 0 ? `${pendingSyncCount} change(s) saved locally — tap to retry sync` : 'Working offline — edits save locally'}
        >
          <WifiOff size={12} />
          <span>{pendingSyncCount > 0 ? `Offline · ${pendingSyncCount} queued` : 'Offline'}</span>
        </button>
      )}
      {isOnline && syncStatus === 'syncing' && (
        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
          <RefreshCw size={11} className="animate-spin" />
          <span>Syncing…</span>
        </span>
      )}
      {includeSaved && isOnline && syncStatus === 'saved' && (
        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <Cloud size={12} />
          <span>Saved</span>
        </span>
      )}
      {isOnline && syncStatus === 'error' && (
        pendingSyncCount > 0 ? (
          <button
            type="button"
            onClick={retrySync}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 cursor-pointer"
            title={`${pendingSyncCount} change(s) failed to sync — tap to retry`}
          >
            <AlertCircle size={12} />
            <span>Sync error</span>
          </button>
        ) : (
          <span
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200"
            title="Sync error — some changes could not be saved"
          >
            <AlertCircle size={12} />
            <span>Sync error</span>
          </span>
        )
      )}
    </>
  );

  return (
    <>
      <div className="flex items-center justify-between gap-1.5 xl:gap-2 px-2 xl:px-4 py-2 bg-white border-b border-zinc-200 shrink-0 select-none">
        {/* Left: Tools + Back + Home + Design name + Canvas size */}
        <div className="flex items-center gap-1 sm:gap-2 min-w-0">
          <button
            type="button"
            className="lg:hidden p-1.5 rounded-lg text-zinc-600 bg-zinc-100 border border-zinc-200 cursor-pointer hover:bg-zinc-200 shrink-0"
            onClick={() => {
              setMobileRightOpen(false);
              setMobileLeftOpen(!mobileLeftOpen);
            }}
            aria-label="Toggle tools panel"
            title="Tools & Layers"
          >
            <PanelLeft size={16} />
          </button>
          {workbench?.onBackToGallery && (
            <button
              type="button"
              className="inline-flex items-center gap-1 px-2 xl:px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-all cursor-pointer shrink-0"
              onClick={workbench.onBackToGallery}
              aria-label="Back to Gallery"
              title="Back to Gallery"
            >
              <ArrowLeft size={13} />
              <span className="hidden sm:inline lg:hidden xl:inline">Back to Gallery</span>
            </button>
          )}
          <button
            type="button"
            className="hidden lg:inline-flex p-1.5 rounded-lg text-zinc-500 bg-transparent border-none cursor-pointer transition-all hover:bg-zinc-100 hover:text-zinc-900 shrink-0"
            onClick={() => navigate('/')}
            title="Back to designs gallery"
          >
            <Home size={16} />
          </button>

          {activeDesign && (
            editingName ? (
              <input
                className="bg-zinc-100 border border-indigo-500 rounded px-2 py-0.5 text-base lg:text-xs text-zinc-900 outline-none w-32 sm:w-44"
                value={nameValue}
                onChange={(e) => setNameValue(e.target.value)}
                onBlur={finishRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') finishRename();
                  if (e.key === 'Escape') setEditingName(false);
                }}
                autoFocus
              />
            ) : (
              <span
                className="hidden md:inline lg:hidden xl:inline text-xs font-semibold text-zinc-700 cursor-pointer hover:text-zinc-900 transition-colors truncate max-w-[160px] xl:max-w-[240px]"
                onDoubleClick={startRename}
                title="Double click to rename"
              >
                {activeDesign.name}
              </span>
            )
          )}

          <div className="relative hidden lg:block">
            <button
              type="button"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium text-zinc-600 bg-zinc-100 border border-zinc-200 cursor-pointer hover:text-zinc-900 hover:border-zinc-400 transition-all whitespace-nowrap"
              onClick={() => setShowSizeDropdown(!showSizeDropdown)}
            >
              {sizeLabel}
              <ChevronDown size={12} />
            </button>
            {showSizeDropdown && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setShowSizeDropdown(false)} />
                <div className="absolute top-full left-0 mt-1 bg-white border border-zinc-200 rounded-xl shadow-xl z-30 min-w-[210px] py-1">
                  {CANVAS_SIZES.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      className={`w-full text-left px-3 py-1.5 text-xs cursor-pointer border-none transition-colors ${
                        s.width === canvasWidth && s.height === canvasHeight
                          ? 'bg-indigo-50 text-indigo-600 font-semibold'
                          : 'text-zinc-600 bg-transparent hover:bg-zinc-50'
                      }`}
                      onClick={() => {
                        setCanvasSize(s.width, s.height);
                        setShowSizeDropdown(false);
                      }}
                    >
                      <span className="font-medium">{s.label}</span>
                      <span className="text-zinc-400 ml-2">
                        {s.width} &times; {s.height}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Center: Undo / Redo */}
        <div className="flex items-center gap-0.5 lg:gap-1 shrink-0">
          <button
            type="button"
            className="p-1.5 rounded-md text-zinc-500 bg-transparent border-none cursor-pointer transition-all hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30 disabled:cursor-not-allowed"
            onClick={undo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Cmd+Z)"
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            className="p-1.5 rounded-md text-zinc-500 bg-transparent border-none cursor-pointer transition-all hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30 disabled:cursor-not-allowed"
            onClick={redo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Cmd+Shift+Z)"
          >
            <Redo2 size={16} />
          </button>
        </div>

        {/* Right: Zoom + Import as Template + Export + Save + Properties */}
        <div className="flex items-center gap-1 xl:gap-2 shrink-0">
          <div className="hidden lg:flex items-center gap-0.5 xl:gap-1 bg-zinc-50 rounded-lg p-0.5 border border-zinc-200">
            <button
              type="button"
              className="p-1 rounded text-zinc-500 hover:text-zinc-900 bg-transparent border-none cursor-pointer"
              onClick={zoomOut}
              title="Zoom out"
            >
              <ZoomOut size={14} />
            </button>
            <span
              className="text-[11px] text-zinc-500 font-mono w-9 text-center"
              data-testid="zoom-label"
              title="Current zoom"
            >
              {Math.abs(zoom - fitScale) < 0.005
                ? 'Fit'
                : `${Math.round((zoom / (fitScale || 1)) * 100)}%`}
            </span>
            <button
              type="button"
              className="p-1 rounded text-zinc-500 hover:text-zinc-900 bg-transparent border-none cursor-pointer"
              onClick={zoomIn}
              title="Zoom in"
            >
              <ZoomIn size={14} />
            </button>
            <button
              type="button"
              className="p-1 rounded text-zinc-500 hover:text-zinc-900 bg-transparent border-none cursor-pointer"
              onClick={zoomToFit}
              title="Fit to screen"
            >
              <Maximize size={14} />
            </button>
          </div>

          <div className="hidden xl:block w-px h-5 bg-zinc-200 mx-0.5" />

          {workbench && (
            <div className="hidden lg:flex items-center gap-1 xl:gap-2">
              <div className="relative inline-flex items-center">
                <LayoutTemplate size={13} className="absolute left-2 text-indigo-500 pointer-events-none" />
                <select
                  aria-label="Load Template or Sandha Preset"
                  className="pl-7 pr-2 py-1.5 rounded-lg text-[11px] font-semibold border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 outline-none cursor-pointer max-w-[128px] xl:max-w-[210px]"
                  value={workbenchPicker}
                  onChange={(e) => handleWorkbenchLoad(e.target.value)}
                  title="Load Template or Sandha Preset into Studio"
                >
                  <option value="">Load Template / Preset…</option>
                  <optgroup label="Templates (12)">
                    {(workbench.templates.length > 0 ? workbench.templates : templates.map((t) => ({ id: t.id, name: t.name }))).map((template) => (
                      <option key={template.id} value={`template:${template.id}`}>
                        {template.name}
                      </option>
                    ))}
                  </optgroup>
                  {workbench.presets.length > 0 && (
                    <optgroup label={`Sandha Presets (${workbench.presets.length})`}>
                      {workbench.presets.map((preset) => (
                        <option key={preset.id} value={`preset:${preset.id}`}>
                          {preset.id} · {preset.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <button
                type="button"
                className={`inline-flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer shrink-0 ${
                  fadeBaked
                    ? 'border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-700'
                    : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                }`}
                onClick={toggleFadeBaked}
                title="Toggle baked-text dark bottom fade overlay"
              >
                <Moon size={13} />
                <span>
                  <span className="hidden xl:inline">Dark </span>fade {fadeBaked ? 'On' : 'Off'}
                </span>
              </button>

              <div className="hidden xl:block w-px h-5 bg-zinc-200 mx-0.5" />
            </div>
          )}

          {/* Import to SuperAds Template Button */}
          <button
            type="button"
            className="hidden lg:inline-flex items-center gap-1 xl:gap-1.5 px-2 xl:px-3 py-1.5 rounded-lg text-xs font-semibold border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 hover:border-indigo-300 transition-all cursor-pointer shadow-sm shrink-0"
            onClick={() => setIsImportModalOpen(true)}
            aria-label="Import as Template"
            title="Export this design as an automated SuperAds template contract"
          >
            <Sparkles size={14} className="text-indigo-600" />
            <span>
              <span className="hidden xl:inline">Import as </span>Template
            </span>
          </button>

          <button
            type="button"
            className="inline-flex items-center gap-1.5 px-2 xl:px-3 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 transition-all cursor-pointer shadow-sm shrink-0"
            onClick={exportPNG}
            aria-label="Export PNG"
            title="Export as PNG (1080×1350)"
          >
            <Download size={13} />
            <span className="hidden sm:inline">Export PNG</span>
          </button>

          <button
            type="button"
            className="inline-flex items-center gap-1.5 px-2.5 xl:px-3.5 py-1.5 rounded-lg text-xs font-semibold border-none cursor-pointer transition-all bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 shadow-sm shrink-0"
            onClick={saveDesign}
            disabled={saving || canvasLoading || !activeDesign}
          >
            {saving ? (
              <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
            ) : (
              <Save size={13} />
            )}
            <span>{saving ? 'Saving…' : 'Save'}</span>
          </button>

          <button
            type="button"
            className="lg:hidden p-1.5 rounded-lg text-zinc-600 bg-zinc-100 border border-zinc-200 cursor-pointer hover:bg-zinc-200 shrink-0"
            onClick={() => {
              setMobileLeftOpen(false);
              setMobileRightOpen(!mobileRightOpen);
            }}
            aria-label="Toggle properties panel"
            title="Properties"
          >
            <SlidersHorizontal size={16} />
          </button>

          {/* Compact network & offline-sync pill */}
          <div aria-live="polite" className="hidden sm:flex items-center shrink-0">
            {renderSyncPill(true)}
          </div>
        </div>
      </div>

      <div
        aria-live="polite"
        className={`sm:hidden ${
          showMobileSyncBar
            ? 'flex items-center justify-center px-2 py-1 bg-zinc-50 border-b border-zinc-200 shrink-0'
            : 'sr-only'
        }`}
      >
        {showMobileSyncBar && renderSyncPill(false)}
      </div>

      <ImportTemplateModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        designName={activeDesign?.name || 'My Studio Template'}
        canvasJson={getCanvasJSON()}
        canvasWidth={canvasWidth}
        canvasHeight={canvasHeight}
        onSuccessNavigate={onImportToSuperAds}
      />
    </>
  );
}
