'use client';

import React, { useState, useRef, useCallback } from 'react';
import {
  Type,
  Square,
  Circle,
  Triangle,
  Minus,
  Upload,
  Palette,
  LayoutGrid,
  Sparkles,
  Layers,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { useEditor } from '../context';
import { TemplateCard } from './template-card';
import { DesignList } from './design-list';
import { compressImageForNetwork } from '../lib/offline-store';

type Section = 'templates' | 'layers' | 'text' | 'shapes' | 'images' | 'background' | 'designs';

const SECTIONS: { key: Section; icon: any; label: string }[] = [
  { key: 'templates', icon: Sparkles, label: 'Templates' },
  { key: 'layers', icon: Layers, label: 'Layers' },
  { key: 'shapes', icon: Square, label: 'Elements' },
  { key: 'text', icon: Type, label: 'Text' },
  { key: 'images', icon: Upload, label: 'Uploads' },
  { key: 'background', icon: Palette, label: 'Bg' },
  { key: 'designs', icon: LayoutGrid, label: 'Designs' },
];

const SECTION_TITLES: Record<Section, string> = {
  templates: 'Templates',
  layers: 'Layers',
  shapes: 'Elements',
  text: 'Text',
  images: 'Uploads',
  background: 'Background',
  designs: 'Designs',
};

const GRADIENT_PRESETS = [
  'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
  'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
  'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
  'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
  'linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)',
];

const BG_COLORS = [
  '#1a1a2e', '#0f172a', '#18181b', '#1e1b4b',
  '#ffffff', '#f8fafc', '#fafaf9', '#fef3c7',
  '#2563eb', '#7c3aed', '#dc2626', '#059669',
  '#0891b2', '#d97706', '#e11d48', '#4f46e5',
];

export function LeftSidebar() {
  const {
    addText,
    addShape,
    addImage,
    setBackground,
    templates,
    loadTemplate,
    layers,
    selectLayer,
    toggleLayerVisibility,
    toggleLayerLock,
    moveLayer,
    workbench,
  } = useEditor();
  const activeBrand = (workbench?.brand || 'AZADI').trim() || 'AZADI';
  const [activeSection, setActiveSection] = useState<Section | null>('templates');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [bgUploadError, setBgUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bgFileRef = useRef<HTMLInputElement>(null);

  const handleSectionClick = (key: Section) => {
    setActiveSection((prev) => (prev === key ? null : key));
  };

  const handleImageUpload = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setUploading(true);
      setUploadError(null);
      try {
        const failures: string[] = [];
        for (const file of Array.from(files)) {
          // Compress client-side (WebP <= 1280px) to speed up slow 2G/3G uploads 5-10x
          let payloadBlob: Blob = file;
          let payloadName = file.name;
          let fallbackDataUrl: string | null = null;
          try {
            const compressed = await compressImageForNetwork(file);
            payloadBlob = compressed.blob;
            payloadName = compressed.filename;
            fallbackDataUrl = compressed.dataUrl;
          } catch {
            // Fall back to raw file
          }

          if (typeof navigator !== 'undefined' && !navigator.onLine && fallbackDataUrl) {
            addImage(fallbackDataUrl);
            continue;
          }

          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 12000);
          try {
            const form = new FormData();
            form.append('file', payloadBlob, payloadName);
            form.append('brand', activeBrand);
            const resp = await fetch(`/api/studio/uploads?brand=${encodeURIComponent(activeBrand)}`, {
              method: 'POST',
              body: form,
              signal: controller.signal,
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok && data?.url) {
              addImage(data.url);
              continue;
            }
            if (!resp.ok && resp.status >= 400 && resp.status < 500) {
              failures.push(data?.error || `Failed to upload ${file.name}`);
              continue;
            }
            if (fallbackDataUrl) {
              addImage(fallbackDataUrl);
              continue;
            }
            failures.push(data?.error || `Failed to upload ${file.name}`);
          } catch {
            // Unstable/offline fallback: keep editing immediately with compressed local image
            if (fallbackDataUrl) {
              addImage(fallbackDataUrl);
            } else {
              failures.push(`Failed to upload ${file.name}`);
            }
          } finally {
            clearTimeout(timer);
          }
        }
        if (failures.length > 0) setUploadError(failures[0]);
      } catch (e) {
        setUploadError(e instanceof Error ? e.message : 'Upload failed');
      } finally {
        setUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [addImage, activeBrand]
  );

  const handleBgUpload = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setBgUploadError(null);
      const file = files[0];
      let payloadBlob: Blob = file;
      let payloadName = file.name;
      let fallbackDataUrl: string | null = null;
      try {
        const compressed = await compressImageForNetwork(file);
        payloadBlob = compressed.blob;
        payloadName = compressed.filename;
        fallbackDataUrl = compressed.dataUrl;
      } catch {
        // Fall back to raw file
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine && fallbackDataUrl) {
        setBackground('image', fallbackDataUrl);
        if (bgFileRef.current) bgFileRef.current.value = '';
        return;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const form = new FormData();
        form.append('file', payloadBlob, payloadName);
        form.append('brand', activeBrand);
        const resp = await fetch(`/api/studio/uploads?brand=${encodeURIComponent(activeBrand)}`, {
          method: 'POST',
          body: form,
          signal: controller.signal,
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data?.url) {
          setBackground('image', data.url);
          return;
        }
        if (!resp.ok && resp.status >= 400 && resp.status < 500) {
          setBgUploadError(data?.error || 'Upload failed');
          return;
        }
        if (fallbackDataUrl) {
          setBackground('image', fallbackDataUrl);
          return;
        }
        setBgUploadError(data?.error || 'Upload failed');
      } catch (e) {
        if (fallbackDataUrl) {
          setBackground('image', fallbackDataUrl);
        } else {
          setBgUploadError(e instanceof Error ? e.message : 'Upload failed');
        }
      } finally {
        clearTimeout(timer);
        if (bgFileRef.current) bgFileRef.current.value = '';
      }
    },
    [setBackground, activeBrand]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      handleImageUpload(e.dataTransfer?.files ?? null);
    },
    [handleImageUpload]
  );

  const isOpen = activeSection !== null;

  return (
    <aside className="flex flex-row shrink-0 select-none">
      {/* Icon Rail */}
      <div className="w-[70px] bg-white border-r border-zinc-200 flex flex-col items-center pt-2 gap-1 shrink-0 z-10">
        {SECTIONS.map((s) => {
          const Icon = s.icon;
          const isActive = activeSection === s.key;
          return (
            <button
              key={s.key}
              type="button"
              className={`flex flex-col items-center justify-center gap-1 w-[56px] h-[56px] rounded-lg bg-transparent border-none cursor-pointer transition-all ${
                isActive
                  ? 'text-indigo-600 bg-indigo-50 font-semibold'
                  : 'text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100'
              }`}
              onClick={() => handleSectionClick(s.key)}
              title={s.label}
            >
              <Icon size={20} />
              <span className="text-[10px] leading-tight">{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* Expandable Content Panel */}
      <div
        className="bg-white border-r border-zinc-200 overflow-hidden transition-all duration-200 ease-in-out"
        style={{ width: isOpen ? '240px' : '0px' }}
      >
        <div className="w-[240px] h-full flex flex-col">
          {activeSection && (
            <>
              <div className="px-4 pt-4 pb-2 shrink-0 border-b border-zinc-100">
                <h2 className="text-xs font-bold text-zinc-700 uppercase tracking-wider m-0">
                  {SECTION_TITLES[activeSection]}
                </h2>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-3">
                {activeSection === 'templates' && (
                  <div>
                    <p className="text-zinc-400 text-[11px] mb-3">Click a template to load</p>
                    <div className="grid grid-cols-2 gap-2">
                      {templates.map((t) => (
                        <TemplateCard key={t.id} template={t} onClick={() => loadTemplate(t)} />
                      ))}
                    </div>
                  </div>
                )}

                {activeSection === 'layers' && (
                  <div className="flex flex-col gap-1">
                    <p className="text-zinc-400 text-[11px] mb-1">Top layers first · select, hide, lock, reorder</p>
                    {layers.length === 0 && (
                      <p className="text-zinc-400 text-[11px] text-center py-4">No layers yet</p>
                    )}
                    {layers.map((layer) => (
                      <div
                        key={`${layer.index}-${layer.role}-${layer.name}`}
                        data-testid="layer-row"
                        data-layer-role={layer.role}
                        className={`flex items-center gap-1 rounded-lg border px-1.5 py-1 transition-colors ${
                          layer.active
                            ? 'border-indigo-500 bg-indigo-50'
                            : 'border-zinc-200 bg-white hover:border-zinc-300'
                        }`}
                      >
                        <button
                          type="button"
                          aria-label={`Select ${layer.name}`}
                          disabled={layer.locked || layer.isFade || !layer.visible}
                          className="flex-1 min-w-0 text-left bg-transparent border-none cursor-pointer px-1 py-0.5 disabled:cursor-not-allowed"
                          onClick={() => selectLayer(layer.index)}
                        >
                          <span
                            className={`block truncate text-[11px] font-medium ${
                              layer.visible ? 'text-zinc-700' : 'text-zinc-400 line-through'
                            }`}
                          >
                            {layer.name}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={`${layer.visible ? 'Hide' : 'Show'} ${layer.name}`}
                          title={layer.visible ? 'Hide layer' : 'Show layer'}
                          className="p-1 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100"
                          onClick={() => toggleLayerVisibility(layer.index)}
                        >
                          {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                        </button>
                        <button
                          type="button"
                          aria-label={layer.isFade ? `${layer.name} is non-interactive` : `${layer.locked ? 'Unlock' : 'Lock'} ${layer.name}`}
                          title={layer.isFade ? 'Fade overlay stays non-interactive' : layer.locked ? 'Unlock layer' : 'Lock layer'}
                          disabled={layer.isFade}
                          className="p-1 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-zinc-800 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60"
                          onClick={() => toggleLayerLock(layer.index)}
                        >
                          {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
                        </button>
                        <button
                          type="button"
                          aria-label={`Bring ${layer.name} forward`}
                          title="Bring forward"
                          className="p-1 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50"
                          onClick={() => moveLayer(layer.index, 1)}
                        >
                          <ChevronUp size={12} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Send ${layer.name} backward`}
                          title="Send backward"
                          className="p-1 rounded bg-transparent border-none cursor-pointer text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50"
                          onClick={() => moveLayer(layer.index, -1)}
                        >
                          <ChevronDown size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {activeSection === 'text' && (
                  <div className="flex flex-col gap-2">
                    <p className="text-zinc-400 text-[11px] mb-1">Click to add text</p>
                    <button
                      type="button"
                      className="w-full text-left p-3 rounded-lg bg-white border border-zinc-200 cursor-pointer transition-all hover:border-indigo-500 hover:bg-indigo-50/40 group"
                      onClick={() => addText('heading')}
                    >
                      <span className="text-lg font-bold text-zinc-900 group-hover:text-indigo-600 transition-colors block">
                        Add a heading
                      </span>
                      <span className="block text-[10px] text-zinc-400 mt-0.5">
                        Montserrat Bold, 48px
                      </span>
                    </button>
                    <button
                      type="button"
                      className="w-full text-left p-3 rounded-lg bg-white border border-zinc-200 cursor-pointer transition-all hover:border-indigo-500 hover:bg-indigo-50/40 group"
                      onClick={() => addText('subheading')}
                    >
                      <span className="text-sm font-medium text-zinc-900 group-hover:text-indigo-600 transition-colors block">
                        Add a subheading
                      </span>
                      <span className="block text-[10px] text-zinc-400 mt-0.5">
                        Inter Medium, 32px
                      </span>
                    </button>
                    <button
                      type="button"
                      className="w-full text-left p-3 rounded-lg bg-white border border-zinc-200 cursor-pointer transition-all hover:border-indigo-500 hover:bg-indigo-50/40 group"
                      onClick={() => addText('body')}
                    >
                      <span className="text-xs text-zinc-900 group-hover:text-indigo-600 transition-colors block">
                        Add body text
                      </span>
                      <span className="block text-[10px] text-zinc-400 mt-0.5">
                        Inter Regular, 18px
                      </span>
                    </button>
                  </div>
                )}

                {activeSection === 'shapes' && (
                  <div>
                    <p className="text-zinc-400 text-[11px] mb-2">Click to add a shape</p>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { type: 'rect' as const, icon: Square, label: 'Rectangle' },
                        { type: 'circle' as const, icon: Circle, label: 'Circle' },
                        { type: 'triangle' as const, icon: Triangle, label: 'Triangle' },
                        { type: 'line' as const, icon: Minus, label: 'Line' },
                      ].map((s) => {
                        const Icon = s.icon;
                        return (
                          <button
                            key={s.type}
                            type="button"
                            className="flex flex-col items-center gap-1.5 p-3 rounded-lg bg-white border border-zinc-200 cursor-pointer transition-all hover:border-indigo-500 hover:bg-indigo-50/50"
                            onClick={() => addShape(s.type)}
                          >
                            <Icon size={24} className="text-zinc-600" />
                            <span className="text-[11px] text-zinc-600 font-medium">{s.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeSection === 'images' && (
                  <div>
                    <p className="text-zinc-400 text-[11px] mb-2">Upload images to canvas</p>
                    <div
                      className="border-2 border-dashed border-zinc-300 rounded-lg p-6 text-center cursor-pointer transition-all hover:border-indigo-500 hover:bg-indigo-50/30"
                      onClick={() => fileInputRef.current?.click()}
                      onDrop={handleDrop}
                      onDragOver={(e) => e.preventDefault()}
                    >
                      <Upload size={24} className="text-zinc-400 mx-auto mb-2" />
                      <p className="text-xs text-zinc-600 font-medium">
                        {uploading ? 'Uploading...' : 'Click or drag images here'}
                      </p>
                      <p className="text-[10px] text-zinc-400 mt-1">PNG, JPG, SVG, WebP</p>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => handleImageUpload(e.target.files)}
                    />
                    {uploadError && (
                      <p role="alert" className="mt-1.5 text-[10px] text-red-500">
                        {uploadError}
                      </p>
                    )}
                  </div>
                )}

                {activeSection === 'background' && (
                  <div>
                    <p className="text-zinc-400 text-[11px] mb-2 font-medium">Solid colors</p>
                    <div className="grid grid-cols-4 gap-1.5 mb-4">
                      {BG_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          className="w-full aspect-square rounded-md border border-zinc-300 cursor-pointer transition-all hover:scale-110 hover:border-indigo-500 shadow-sm"
                          style={{ background: c }}
                          onClick={() => setBackground('color', c)}
                        />
                      ))}
                    </div>

                    <p className="text-zinc-400 text-[11px] mb-2 font-medium">Custom color</p>
                    <input
                      type="color"
                      className="w-full h-8 rounded-md border border-zinc-300 cursor-pointer bg-transparent mb-4"
                      onChange={(e) => setBackground('color', e.target.value)}
                    />

                    <p className="text-zinc-400 text-[11px] mb-2 font-medium">Gradient presets</p>
                    <div className="grid grid-cols-3 gap-1.5 mb-4">
                      {GRADIENT_PRESETS.map((g, i) => (
                        <button
                          key={i}
                          type="button"
                          className="w-full aspect-square rounded-md border border-zinc-300 cursor-pointer transition-all hover:scale-110 hover:border-indigo-500 shadow-sm"
                          style={{ background: g }}
                          onClick={() => {
                            const match = g.match(/#[0-9a-f]{6}/gi);
                            if (match) setBackground('color', match[0]);
                          }}
                        />
                      ))}
                    </div>

                    <p className="text-zinc-400 text-[11px] mb-2 font-medium">Background image</p>
                    <button
                      type="button"
                      className="w-full p-2.5 rounded-lg bg-white border border-zinc-200 cursor-pointer text-xs text-zinc-600 font-medium hover:border-indigo-500 hover:text-indigo-600 transition-all shadow-sm"
                      onClick={() => bgFileRef.current?.click()}
                    >
                      <Upload size={14} className="inline mr-1.5" />
                      Upload background image
                    </button>
                    <input
                      ref={bgFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleBgUpload(e.target.files)}
                    />
                    {bgUploadError && (
                      <p role="alert" className="mt-1.5 text-[10px] text-red-500">
                        {bgUploadError}
                      </p>
                    )}
                  </div>
                )}

                {activeSection === 'designs' && <DesignList />}
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
