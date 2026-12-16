'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  getTemplateComponent, 
  TemplateId,
  CustomTemplate,
  templatesDimensions
} from '@/components/templates';
import { defaultTemplatesData } from '@/components/templates/template-defaults';
import { TemplateSelector } from '@/components/TemplateSelector';
import { SettingsModal, GEMINI_KEY_STORAGE_KEY } from '@/components/SettingsModal';
import { 
  Upload, 
  Download, 
  Send, 
  Sparkles, 
  Layers, 
  Settings, 
  RefreshCw, 
  Wand2, 
  Image as ImageIcon,
  AlertCircle,
  Move,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Palette
} from 'lucide-react';
import { OpenDesignStudio } from '@/components/studio/OpenDesignStudio';
import { getImportedCustomTemplate } from '@/components/templates/template-registry';

// Logical layer definitions for each template
const templateLayers: Record<TemplateId, { key: string; name: string; type: 'text' | 'image' | 'color' }[]> = {
  '1-a': [
    { key: 'headerLine1', name: 'Header Banner 1', type: 'text' },
    { key: 'headerLine2', name: 'Header Banner 2', type: 'text' },
    { key: 'subjectImage', name: 'Subject Image', type: 'image' },
    { key: 'productImage', name: 'Product Mockup', type: 'image' },
    { key: 'priceBadgeText', name: 'Price Badge', type: 'text' },
    { key: 'footerLine1', name: 'Footer Banner 1', type: 'text' },
    { key: 'footerLine2', name: 'Footer Line 2', type: 'text' },
  ],
  '1-b': [
    { key: 'topBackgroundImage', name: 'Top Background', type: 'image' },
    { key: 'productImage', name: 'Product Image', type: 'image' },
    { key: 'title', name: 'Main Title', type: 'text' },
    { key: 'subtitle', name: 'Subtitle', type: 'text' },
    { key: 'bodyParagraph', name: 'Body Text', type: 'text' },
    { key: 'priceBadgeText', name: 'Price Badge', type: 'text' },
    { key: 'footerText', name: 'Footer Text', type: 'text' },
  ],
  '2-a': [
    { key: 'backgroundImage', name: 'Background Image', type: 'image' },
    { key: 'logoUrl', name: 'Brand Logo', type: 'image' },
    { key: 'avatarUrl', name: 'Avatar Inset', type: 'image' },
    { key: 'headline', name: 'Headline Text', type: 'text' },
    { key: 'highlightColor', name: 'Highlight Color', type: 'color' },
  ],
  '3-a': [
    { key: 'backgroundImage', name: 'Background Image', type: 'image' },
    { key: 'productImage', name: 'Product Image', type: 'image' },
    { key: 'headline', name: 'Headline Text', type: 'text' },
    { key: 'badgeText', name: 'Promo Badge', type: 'text' },
  ],
  '3-b': [
    { key: 'backgroundImage', name: 'Background Image', type: 'image' },
    { key: 'postAuthor', name: 'Author Name', type: 'text' },
    { key: 'postHandle', name: 'Author Handle', type: 'text' },
    { key: 'postAvatar', name: 'Author Avatar', type: 'image' },
    { key: 'postContent', name: 'Post Body', type: 'text' },
    { key: 'postStats', name: 'Stats Footer', type: 'text' },
  ],
  '4-a': [
    { key: 'headerTitle', name: 'Header Title', type: 'text' },
    { key: 'bodyImage', name: 'Main Body Image', type: 'image' },
    { key: 'flagBadgeUrl', name: 'Flag Badge', type: 'image' },
    { key: 'footerSalary', name: 'Salary Breakdown', type: 'text' },
    { key: 'footerCommissions', name: 'Commissions', type: 'text' },
  ],
  '5-a': [
    { key: 'backgroundColor', name: 'Background Color', type: 'color' },
    { key: 'title', name: 'Main Title', type: 'text' },
    { key: 'subtitle', name: 'Subtitle', type: 'text' },
    { key: 'emoji', name: 'Corner Emoji', type: 'text' },
  ],
  'custom': [
    { key: 'canvasBgColor', name: 'Canvas Background', type: 'color' },
  ],
  'hd-red-circle': [
    { key: 'subjectImage', name: 'Subject Photo', type: 'image' },
    { key: 'mysteryImage', name: 'Mystery Inset', type: 'image' },
    { key: 'headlineWhite', name: 'Headline (White)', type: 'text' },
    { key: 'headlineYellow', name: 'Headline (Yellow)', type: 'text' },
    { key: 'footerReassurance', name: 'Footer Tag', type: 'text' },
  ],
  'hd-breaking-news': [
    { key: 'backgroundImage', name: 'Background Image', type: 'image' },
    { key: 'alertBadgeText', name: 'Alert Badge', type: 'text' },
    { key: 'sourceText', name: 'Source Header', type: 'text' },
    { key: 'headline', name: 'News Headline', type: 'text' },
    { key: 'subtitle', name: 'Subtitle', type: 'text' },
  ],
  'hd-native-alert': [
    { key: 'backgroundImage', name: 'Background Image', type: 'image' },
    { key: 'senderName', name: 'Sender Name', type: 'text' },
    { key: 'timestamp', name: 'Timestamp', type: 'text' },
    { key: 'messageText', name: 'Message Text', type: 'text' },
    { key: 'calloutBadge', name: 'Proof Badge', type: 'text' },
    { key: 'bottomNotice', name: 'Bottom Callout', type: 'text' },
  ],
  'ladbible-237': [
    { key: 'backgroundImage', name: 'Background Plate (4:5)', type: 'image' },
    { key: 'badgeText', name: 'Top-Right News Badge', type: 'text' },
    { key: 'insetImage', name: 'Top-Left Circle Inset', type: 'image' },
    { key: 'showInset', name: 'Show Inset (true/false)', type: 'text' },
    { key: 'headline', name: 'Condensed Headline', type: 'text' },
    { key: 'accentColor', name: 'Highlight Accent Color', type: 'color' },
    { key: 'underlineColor', name: 'Underline Bar Color', type: 'color' },
    { key: 'footerTag', name: 'Italic Footer / Location Tag', type: 'text' },
  ],
};

// Draggable boundaries configuration (in 1080x1080 coordinate system)
interface DraggableLayer {
  key: string;
  name: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

const draggableConfigs: Record<TemplateId, DraggableLayer[]> = {
  '1-a': [
    { key: 'subjectImage', name: 'Subject Image', left: 80, top: 240, width: 520, height: 620 },
    { key: 'productImage', name: 'Product Mockup', left: 660, top: 300, width: 330, height: 460 },
    { key: 'priceBadgeText', name: 'Price Badge', left: 650, top: 780, width: 350, height: 70 },
  ],
  '1-b': [
    { key: 'productImage', name: 'Product Mockup', left: 780, top: 380, width: 230, height: 330 },
    { key: 'priceBadgeText', name: 'Price Badge', left: 740, top: 740, width: 310, height: 64 },
  ],
  '2-a': [
    { key: 'avatarUrl', name: 'Avatar Circle', left: 840, top: 540, width: 160, height: 160 },
  ],
  '3-a': [
    { key: 'productImage', name: 'Product Circle', left: 80, top: 80, width: 240, height: 240 },
  ],
  '3-b': [],
  '4-a': [
    { key: 'bodyImage', name: 'Body Image', left: 80, top: 180, width: 920, height: 600 },
  ],
  '5-a': [],
  'custom': [],
  'hd-red-circle': [
    { key: 'mysteryImage', name: 'Mystery Inset', left: 650, top: 230, width: 260, height: 260 },
  ],
  'hd-breaking-news': [],
  'hd-native-alert': [],
  'ladbible-237': [],
};

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  isWarning?: boolean;
}

interface SandhaPresetAdSummary {
  id: string;
  label: string;
  angle: string;
  badgeText?: string;
  variables: Record<string, any>;
}

export default function HTMLCSSEditorDashboard() {
  // --- Navigation Panel Tab ---
  type MainNavTab = 'ad-generator' | 'opendesign-studio';
  const [activeTab, setActiveTab] = useState<MainNavTab>('ad-generator');

  // --- Active Editor State ---
  const [templateId, setTemplateId] = useState<TemplateId>('1-a');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [variables, setVariables] = useState<Record<string, any>>(defaultTemplatesData['1-a']);
  const [selectedLayerKey, setSelectedLayerKey] = useState<string | null>(null);
  const [sandhaPresets, setSandhaPresets] = useState<SandhaPresetAdSummary[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [presetsLoading, setPresetsLoading] = useState(false);
  const [presetsError, setPresetsError] = useState<string | null>(null);

  // --- Dynamic Layout Offsets for client drag-and-drop preview ---
  const [offsets, setOffsets] = useState<Record<string, { x: number; y: number }>>({
    subjectImage: { x: 0, y: 0 },
    productImage: { x: 0, y: 0 },
    priceBadgeText: { x: 0, y: 0 },
    avatarUrl: { x: 0, y: 0 },
    bodyImage: { x: 0, y: 0 },
  });

  // --- Reference Image Analyzer States ---
  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  const [referencePreview, setReferencePreview] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisWarning, setAnalysisWarning] = useState<string | null>(null);

  // --- AI Live Chat States ---
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: 'Hello! I am your AI Design Assistant. You can ask me to update the layout, change copywriting, modify colors, or adjust specific layers.' }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isChatSending, setIsChatSending] = useState(false);

  // --- Image Background Removal States ---
  const [isRemovingBg, setIsRemovingBg] = useState<Record<string, boolean>>({});

  // --- Programmatic Assembler States ---
  const [isAssembling, setIsAssembling] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // --- HTML Elements & Drag states ---
  const canvasRef = useRef<HTMLDivElement>(null);
  const [canvasScale, setCanvasScale] = useState(0.48);
  const [draggedLayerKey, setDraggedLayerKey] = useState<string | null>(null);
  const dragStartPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragOffsetStart = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Update variables when changing templates
  const handleTemplateChange = (id: TemplateId) => {
    setTemplateId(id);
    const custom = getImportedCustomTemplate(id);
    if (custom) {
      setVariables(custom.defaultVariables || {});
    } else {
      setVariables(defaultTemplatesData[id] || {});
    }
    setSelectedLayerKey(null);
    setOffsets({
      subjectImage: { x: 0, y: 0 },
      productImage: { x: 0, y: 0 },
      priceBadgeText: { x: 0, y: 0 },
      avatarUrl: { x: 0, y: 0 },
      bodyImage: { x: 0, y: 0 },
    });
  };

  // Load the Sandha LADbible-237 preset pack when the template is active
  useEffect(() => {
    if (templateId !== 'ladbible-237') return;
    let cancelled = false;
    setPresetsLoading(true);
    setPresetsError(null);
    fetch('/api/presets')
      .then((res) => {
        if (!res.ok) throw new Error(`Presets API error ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const ads = Array.isArray(data.ads) ? data.ads : [];
        setSandhaPresets(ads);
        setSelectedPresetId((prev) => prev || (ads[0]?.id ?? ''));
      })
      .catch((err) => {
        if (!cancelled) {
          setPresetsError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setPresetsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [templateId]);

  const applySandhaPreset = (presetId: string) => {
    const preset = sandhaPresets.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(presetId);
    setVariables({ ...preset.variables });
    setSelectedLayerKey(null);
    setOffsets({
      subjectImage: { x: 0, y: 0 },
      productImage: { x: 0, y: 0 },
      priceBadgeText: { x: 0, y: 0 },
      avatarUrl: { x: 0, y: 0 },
      bodyImage: { x: 0, y: 0 },
    });
  };

  // Adjust canvas scaling to fit container nicely
  useEffect(() => {
    const handleResize = () => {
      const container = canvasRef.current?.closest('main');
      if (container) {
        const availableW = container.clientWidth - 80;
        const availableH = container.clientHeight - 80;
        const scaleW = availableW / 1080;
        const scaleH = availableH / 1080;
        const scale = Math.min(Math.max(Math.min(scaleW, scaleH), 0.25), 0.75);
        setCanvasScale(scale);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Sync manual DOM transforms to the inner template preview
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const applyTransform = (selector: string, offsetKey: string) => {
      const el = canvas.querySelector(selector);
      if (el && el.parentElement) {
        const offset = offsets[offsetKey] || { x: 0, y: 0 };
        el.parentElement.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
        el.parentElement.style.transition = 'none';
      }
    };

    if (templateId === '1-a') {
      applyTransform('img[alt="Subject"]', 'subjectImage');
      applyTransform('img[alt="Product"]', 'productImage');
      
      const divs = canvas.querySelectorAll<HTMLDivElement>('div');
      divs.forEach((div) => {
        if (div.textContent?.includes(variables.priceBadgeText || '') && div.style.borderRadius === '15px') {
          const offset = offsets['priceBadgeText'] || { x: 0, y: 0 };
          div.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
        }
      });
    } else if (templateId === '1-b') {
      applyTransform('img[alt="Product"]', 'productImage');
      
      const divs = canvas.querySelectorAll<HTMLDivElement>('div');
      divs.forEach((div) => {
        if (div.textContent?.includes(variables.priceBadgeText || '') && div.style.borderRadius === '32px') {
          const offset = offsets['priceBadgeText'] || { x: 0, y: 0 };
          div.style.transform = `translate(${offset.x}px, ${offset.y}px)`;
        }
      });
    } else if (templateId === '2-a') {
      applyTransform('img[alt="Avatar"]', 'avatarUrl');
    } else if (templateId === '3-a') {
      applyTransform('img[alt="Product"]', 'productImage');
    } else if (templateId === '4-a') {
      applyTransform('img[alt="Recruitment Call Center"]', 'bodyImage');
    }
  }, [templateId, variables, offsets]);

  // --- Reference Image Analyzer ---
  const handleReferenceUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setReferenceFile(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setReferencePreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyzeReference = async () => {
    if (!referencePreview) return;
    setIsAnalyzing(true);
    setAnalysisWarning(null);

    try {
      const storedKey = typeof window !== 'undefined' ? localStorage.getItem(GEMINI_KEY_STORAGE_KEY) : '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (storedKey) {
        headers['x-gemini-api-key'] = storedKey;
      }

      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          image: referencePreview,
          name: referenceFile?.name || 'ad.png',
        }),
      });

      const data = await response.json();
      if (data.error) {
        throw new Error(data.error);
      }

      if (data.warning) {
        setAnalysisWarning(data.warning);
      }

      setTemplateId(data.templateId);
      setVariables(data.variables);
      setSelectedLayerKey(null);
      setOffsets({
        subjectImage: { x: 0, y: 0 },
        productImage: { x: 0, y: 0 },
        priceBadgeText: { x: 0, y: 0 },
        avatarUrl: { x: 0, y: 0 },
        bodyImage: { x: 0, y: 0 },
      });

      setChatMessages(prev => [
        ...prev,
        { 
          role: 'assistant', 
          content: `Successfully analyzed the image! Classified as template "${data.templateId.toUpperCase()}". Variables loaded.` 
        }
      ]);
    } catch (err: unknown) {
      console.error(err);
      setAnalysisWarning(err instanceof Error ? err.message : 'Analysis failed. Used fallback layout.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDeconstructReference = async () => {
    if (!referencePreview) return;
    setIsAnalyzing(true);
    setAnalysisWarning(null);

    try {
      const storedKey = typeof window !== 'undefined' ? localStorage.getItem(GEMINI_KEY_STORAGE_KEY) : '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (storedKey) {
        headers['x-gemini-api-key'] = storedKey;
      }

      const response = await fetch('/api/templates/deconstruct', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          image: referencePreview,
          name: referenceFile?.name || 'custom-ad.png',
        }),
      });

      const data = await response.json();
      if (data.error) {
        throw new Error(data.error);
      }

      if (data.template) {
        setTemplateId('custom');
        setVariables({
          layers: data.template.layers || [],
          canvasBgColor: data.template.canvas_json?.background || '#0f172a',
        });
        setSelectedLayerKey(null);
        setChatMessages(prev => [
          ...prev,
          {
            role: 'assistant',
            content: `Successfully deconstructed "${data.template.name}" into ${data.template.layers?.length || 0} discrete visual layers with zero-hardcoded contracts! Estimated cost: $${(data.tokenUsage?.estimatedCostUsd || 0).toFixed(4)}.`
          }
        ]);
      }
    } catch (err: unknown) {
      console.error(err);
      setAnalysisWarning(err instanceof Error ? err.message : 'Dynamic template deconstruction failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // --- Dynamic Form Controls ---
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleVariableChange = (key: string, value: any) => {
    setVariables(prev => {
      if (templateId === 'custom' && Array.isArray(prev.layers) && key !== 'canvasBgColor') {
        return {
          ...prev,
          layers: prev.layers.map((l: any) => {
            if (l.id === key) {
              if (l.type === 'text') return { ...l, text: value };
              if (l.type === 'image') return { ...l, imageUrl: value };
              if (l.type === 'shape') return { ...l, backgroundColor: value };
            }
            return l;
          }),
        };
      }
      return {
        ...prev,
        [key]: value,
      };
    });
  };

  const handleImageFileChange = async (key: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // 1. Instant local preview for zero-latency visual feedback
    const reader = new FileReader();
    reader.onloadend = () => {
      handleVariableChange(key, reader.result as string);
    };
    reader.readAsDataURL(file);

    // 2. Upload in background to Cloudflare R2 / storage endpoint
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });
      if (res.ok) {
        const data = await res.json();
        if (data.url) {
          handleVariableChange(key, data.url);
        }
      }
    } catch (err) {
      console.warn('Background upload to /api/upload failed, retaining local preview:', err);
    }
  };

  // --- Background Removal ---
  const handleRemoveBackground = async (key: string) => {
    const imageVal = variables[key];
    if (!imageVal) return;

    setIsRemovingBg(prev => ({ ...prev, [key]: true }));

    try {
      const response = await fetch('/api/remove-bg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: imageVal }),
      });

      if (!response.ok) {
        throw new Error('Background removal failed');
      }

      const blob = await response.blob();
      const reader = new FileReader();
      reader.onloadend = () => {
        handleVariableChange(key, reader.result as string);
        setChatMessages(prev => [
          ...prev,
          { role: 'assistant', content: `Background successfully removed from layer "${key}"! Isolate subject generated.` }
        ]);
      };
      reader.readAsDataURL(blob);

    } catch (error: unknown) {
      console.error(error);
      alert('Error isolating subject: ' + (error instanceof Error ? error.message : String(error)));
    } finally {
      setIsRemovingBg(prev => ({ ...prev, [key]: false }));
    }
  };

  // --- Drag and Drop Logic for Visual Handles ---
  const handleMouseDown = (layerKey: string, e: React.MouseEvent) => {
    e.preventDefault();
    setSelectedLayerKey(layerKey);
    setDraggedLayerKey(layerKey);
    
    dragStartPos.current = { x: e.clientX, y: e.clientY };
    dragOffsetStart.current = offsets[layerKey] || { x: 0, y: 0 };
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!draggedLayerKey) return;
      
      const dx = (e.clientX - dragStartPos.current.x) / canvasScale;
      const dy = (e.clientY - dragStartPos.current.y) / canvasScale;

      setOffsets(prev => ({
        ...prev,
        [draggedLayerKey]: {
          x: Math.round(dragOffsetStart.current.x + dx),
          y: Math.round(dragOffsetStart.current.y + dy),
        }
      }));
    };

    const handleMouseUp = () => {
      if (draggedLayerKey) {
        setDraggedLayerKey(null);
      }
    };

    if (draggedLayerKey) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [draggedLayerKey, canvasScale]);

  // --- AI Live Chat ---
  const handleChatSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || isChatSending) return;

    const userMsg = chatInput;
    setChatInput('');
    setChatMessages(prev => [...prev, { role: 'user', content: userMsg }]);
    setIsChatSending(true);

    try {
      const storedKey = typeof window !== 'undefined' ? localStorage.getItem(GEMINI_KEY_STORAGE_KEY) : '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (storedKey) {
        headers['x-gemini-api-key'] = storedKey;
      }

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: userMsg,
          templateId,
          variables,
        }),
      });

      const data = await response.json();
      if (data.error) {
        throw new Error(data.error);
      }

      setVariables(data.variables);
      
      let aiResponseText = `I have updated the layout variables based on your request: "${userMsg}".`;
      if (data.warning) {
        aiResponseText += ` Note: ${data.warning}`;
      }
      
      setChatMessages(prev => [
        ...prev, 
        { 
          role: 'assistant', 
          content: aiResponseText,
          isWarning: !!data.warning
        }
      ]);

    } catch (err: unknown) {
      console.error(err);
      setChatMessages(prev => [
        ...prev, 
        { 
          role: 'assistant', 
          content: `Sorry, I ran into an error updating the design. ${err instanceof Error ? err.message : ''}`,
          isWarning: true
        }
      ]);
    } finally {
      setIsChatSending(false);
    }
  };

  // --- Programmatic Assembler PNG Download ---
  const handleDownloadPNG = async () => {
    setIsAssembling(true);
    try {
      const response = await fetch('/api/assemble', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateId,
          variables,
        }),
      });

      if (!response.ok) {
        throw new Error(`Assemble API error: ${response.statusText}`);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ad-${templateId}-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error: unknown) {
      console.error(error);
      alert('Error downloading ad: ' + (error instanceof Error ? error.message : String(error)));
    } finally {
      setIsAssembling(false);
    }
  };

  const ActiveTemplateComponent = getTemplateComponent(templateId) || (templateId === 'custom' ? CustomTemplate : null);
  const activeDimensions = templatesDimensions[templateId] || { width: 1080, height: 1080 };
  const previewScale = templateId === 'ladbible-237'
    ? Number((canvasScale * 0.8).toFixed(3))
    : canvasScale;
  
  const currentLayers = templateId === 'custom' && Array.isArray(variables.layers)
    ? [
        { key: 'canvasBgColor', name: 'Canvas Background', type: 'color' as const },
        ...variables.layers.map((l: any) => ({
          key: l.id,
          name: l.name || l.role || l.text || l.id,
          type: (l.type === 'text' ? 'text' : l.type === 'image' ? 'image' : 'color') as 'text' | 'image' | 'color',
        }))
      ]
    : (templateLayers[templateId] || []);

  const currentDraggables = templateId === 'custom' && Array.isArray(variables.layers)
    ? variables.layers.map((l: any) => ({
        key: l.id,
        name: l.name || l.role || l.id,
        left: l.left,
        top: l.top,
        width: l.width,
        height: l.height,
      }))
    : (draggableConfigs[templateId] || []);

  return (
    <div className="flex flex-col flex-1 h-screen bg-zinc-950 text-zinc-100 font-sans overflow-hidden">
      {/* --- Top Glassy Navigation --- */}
      <header className="flex items-center justify-between px-6 py-3.5 border-b border-zinc-800 bg-zinc-900/60 backdrop-blur-md z-10">
        <div className="flex items-center gap-3">
          <Sparkles className="w-5 h-5 text-indigo-400 animate-pulse" />
          <h1 className="text-lg font-bold tracking-tight bg-gradient-to-r from-indigo-200 via-white to-pink-200 bg-clip-text text-transparent">
            Antigravity Ad Studio
          </h1>
          <span className="text-xs px-2.5 py-0.5 rounded-full border border-indigo-500/20 bg-indigo-500/10 text-indigo-300 font-mono">
            v2.0.0
          </span>
        </div>

        {/* Center: Top Panel Switcher */}
        <div className="flex items-center p-1 rounded-xl bg-zinc-900/90 border border-zinc-800 shadow-inner">
          <button
            type="button"
            onClick={() => setActiveTab('ad-generator')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'ad-generator'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Ad Generator</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('opendesign-studio')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'opendesign-studio'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>OpenDesign Studio</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsSettingsOpen(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium transition-all border border-zinc-800 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
            title="AI & Model Settings"
          >
            <Settings className="w-4 h-4 text-indigo-400" />
            <span>Settings & Telemetry</span>
          </button>

          <button
            onClick={handleDownloadPNG}
            disabled={isAssembling}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all shadow-lg hover:shadow-indigo-500/10 active:scale-95 disabled:opacity-50 disabled:scale-100 bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white cursor-pointer"
          >
            {isAssembling ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Assembling PNG...
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                Export High-Res PNG
              </>
            )}
          </button>
        </div>
      </header>

      {/* --- Main Dashboard Area --- */}
      {activeTab === 'opendesign-studio' ? (
        <div className="flex-1 w-full h-full overflow-hidden bg-[#F3F4F7]">
          <OpenDesignStudio
            onImportToSuperAds={(newTemplateId) => {
              handleTemplateChange(newTemplateId as any);
              setActiveTab('ad-generator');
            }}
          />
        </div>
      ) : (
        <div className="flex flex-1 overflow-hidden">
        
        {/* --- LEFT PANEL: Visual Template Gallery, Reference Analyzer & Layer Tree --- */}
        <aside className="w-96 flex flex-col border-r border-zinc-800 bg-zinc-900/30 backdrop-blur-sm overflow-y-auto custom-scrollbar p-4 gap-5">
          
          {/* Visual Template Selector Gallery */}
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-3.5 flex flex-col gap-3">
            <TemplateSelector
              selectedTemplateId={templateId}
              onSelectTemplate={handleTemplateChange}
            />
          </div>

          {/* Sandha LADbible-237 Preset Loader */}
          {templateId === 'ladbible-237' && (
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-3.5 flex flex-col gap-2.5">
              <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                Sandha 237 Preset Pack
              </h3>
              {presetsLoading ? (
                <div className="flex items-center gap-2 text-xs text-zinc-400">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                  <span>Chargement des 24 presets...</span>
                </div>
              ) : presetsError ? (
                <div className="text-[11px] text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg p-2">
                  {presetsError}
                </div>
              ) : sandhaPresets.length === 0 ? (
                <div className="text-[11px] text-zinc-500">Aucun preset disponible.</div>
              ) : (
                <>
                  <select
                    value={selectedPresetId}
                    onChange={(e) => applySandhaPreset(e.target.value)}
                    className="w-full py-1.5 px-2 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-200 focus:outline-none focus:border-indigo-500"
                  >
                    {sandhaPresets.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.id} · {preset.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => applySandhaPreset(selectedPresetId)}
                    className="w-full py-1.5 px-3 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer"
                  >
                    Charger ce preset dans l&apos;éditeur
                  </button>
                  <p className="text-[10px] text-zinc-500 leading-relaxed">
                    {sandhaPresets.length} annonces prêtes à éditer (4:5, badge 237, plaque brute + inset huile mystère).
                  </p>
                </>
              )}
            </div>
          )}

          {/* Reference Image Analyzer Section */}
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-3.5 flex flex-col gap-2.5">
            <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-2">
              <Upload className="w-3.5 h-3.5 text-indigo-400" />
              AI Reference Analyzer
            </h3>
            
            <label className="flex flex-col items-center justify-center border border-dashed border-zinc-700 hover:border-indigo-500/50 rounded-lg p-3 cursor-pointer transition-all hover:bg-zinc-800/30">
              <input
                type="file"
                accept="image/*"
                onChange={handleReferenceUpload}
                className="hidden"
              />
              {referencePreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={referencePreview}
                  alt="Reference Preview"
                  className="max-h-20 object-contain rounded-md"
                />
              ) : (
                <div className="flex flex-col items-center gap-1 text-center text-xs text-zinc-500">
                  <ImageIcon className="w-5 h-5 text-zinc-600" />
                  <span>Upload target reference ad</span>
                </div>
              )}
            </label>

            {referencePreview && (
              <div className="flex flex-col gap-1.5">
                <button
                  onClick={handleAnalyzeReference}
                  disabled={isAnalyzing}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 hover:border-zinc-600 text-zinc-200 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isAnalyzing ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                      Analyzing Layout...
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                      Classify Preset (Gemini AI)
                    </>
                  )}
                </button>
                <button
                  onClick={handleDeconstructReference}
                  disabled={isAnalyzing}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/30 transition-all disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Deconstruct to Custom Template
                </button>
              </div>
            )}

            {analysisWarning && (
              <div className="flex items-start gap-1.5 p-2 rounded bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{analysisWarning}</span>
              </div>
            )}
          </div>

          {/* Layer Tree */}
          <div className="flex flex-col gap-2.5">
            <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-indigo-400" />
              Layer Stack ({currentLayers.length})
            </h3>
            <div className="flex flex-col gap-1">
              {currentLayers.map((layer) => {
                const isSelected = selectedLayerKey === layer.key;
                return (
                  <button
                    key={layer.key}
                    onClick={() => setSelectedLayerKey(layer.key)}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-600/30 border border-indigo-500/50 text-indigo-200 font-semibold'
                        : 'bg-zinc-900/40 hover:bg-zinc-800/40 border border-zinc-800/60 text-zinc-400'
                    }`}
                  >
                    <span className="truncate max-w-[180px]">{layer.name}</span>
                    <span className="text-[9px] uppercase font-mono opacity-60 px-1.5 py-0.5 rounded bg-zinc-800">
                      {layer.type}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* --- CENTER CANVAS: Interactive Live Preview --- */}
        <main className="flex-1 flex flex-col bg-zinc-900/40 overflow-hidden relative justify-center items-center p-6 select-none">
          
          {/* Canvas Viewport Container */}
          <div 
            className="relative border border-zinc-800 bg-black/80 shadow-2xl rounded-2xl overflow-hidden flex items-center justify-center transition-all duration-300"
            style={{ 
              width: `${activeDimensions.width * previewScale}px`, 
              height: `${activeDimensions.height * previewScale}px` 
            }}
          >
            {/* The scaled React Template rendering */}
            <div 
              ref={canvasRef}
              className="absolute top-0 left-0 origin-top-left"
              style={{
                width: `${activeDimensions.width}px`,
                height: `${activeDimensions.height}px`,
                transform: `scale(${previewScale})`,
              }}
            >
              {ActiveTemplateComponent ? (
                <ActiveTemplateComponent {...variables} />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-zinc-900 text-zinc-500">
                  Select a template to preview
                </div>
              )}

              {/* Interactive Draggable Bounding Boxes Overlay */}
              {currentDraggables.map((box) => {
                const offset = offsets[box.key] || { x: 0, y: 0 };
                const isSelected = selectedLayerKey === box.key;
                const isDragging = draggedLayerKey === box.key;

                return (
                  <div
                    key={box.key}
                    onMouseDown={(e) => handleMouseDown(box.key, e)}
                    className={`absolute cursor-move transition-colors ${
                      isSelected || isDragging
                        ? 'border-2 border-indigo-500 bg-indigo-500/10'
                        : 'border border-dashed border-indigo-400/40 hover:border-indigo-400 hover:bg-indigo-500/5'
                    }`}
                    style={{
                      left: `${box.left + offset.x}px`,
                      top: `${box.top + offset.y}px`,
                      width: `${box.width}px`,
                      height: `${box.height}px`,
                      zIndex: isSelected ? 40 : 20,
                    }}
                  >
                    {/* Visual drag indicator handle */}
                    <div className="absolute -top-7 left-0 bg-indigo-600 text-white text-[11px] font-bold px-2 py-0.5 rounded shadow flex items-center gap-1">
                      <Move className="w-3 h-3" />
                      <span>{box.name}</span>
                    </div>

                    {/* Corner resize handle decorations */}
                    <div className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-indigo-600 rounded-sm" />
                    <div className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-indigo-600 rounded-sm" />
                    <div className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-indigo-600 rounded-sm" />
                    <div className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-indigo-600 rounded-sm" />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Canvas Controls Bar */}
          <div className="mt-4 flex items-center gap-3">
            <div className="flex items-center gap-1 bg-zinc-950/70 border border-zinc-800/80 px-3 py-1.5 rounded-lg backdrop-blur">
              <button
                onClick={() => setCanvasScale(prev => Math.max(0.2, Number((prev - 0.05).toFixed(2))))}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] text-zinc-400 font-mono w-12 text-center">
                {Math.round(canvasScale * 100)}%
              </span>
              <button
                onClick={() => setCanvasScale(prev => Math.min(1.0, Number((prev + 0.05).toFixed(2))))}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <div className="w-px h-3.5 bg-zinc-800 mx-1" />
              <button
                onClick={() => setCanvasScale(0.48)}
                className="text-[10px] text-zinc-400 hover:text-zinc-200 px-1.5 py-0.5 rounded hover:bg-zinc-800 cursor-pointer"
                title="Reset Zoom"
              >
                Fit
              </button>
            </div>

            <span className="text-[11px] text-zinc-500 bg-zinc-950/70 border border-zinc-800/80 px-3.5 py-1.5 rounded-full backdrop-blur flex items-center gap-2">
              <Maximize2 className="w-3.5 h-3.5 text-indigo-400" />
              <span>Click any element or layer to edit text, colors, or images in real-time</span>
            </span>
          </div>
        </main>

        {/* --- RIGHT PANEL: Layer Properties Inspector --- */}
        <aside className="w-80 flex flex-col border-l border-zinc-800 bg-zinc-900/30 backdrop-blur-sm overflow-y-auto custom-scrollbar p-4 gap-4">
          <div className="flex items-center gap-2 pb-2 border-b border-zinc-800">
            <Settings className="w-4 h-4 text-indigo-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              Layer Properties
            </h2>
          </div>

          <div className="flex flex-col gap-3.5">
            {currentLayers.map((layer) => {
              let value = variables[layer.key] ?? '';
              if (templateId === 'custom' && Array.isArray(variables.layers)) {
                const targetLayer = variables.layers.find((l: any) => l.id === layer.key);
                if (targetLayer) {
                  if (layer.type === 'text') value = targetLayer.text ?? '';
                  if (layer.type === 'image') value = targetLayer.imageUrl ?? '';
                  if (layer.type === 'color') value = targetLayer.color || targetLayer.backgroundColor || variables[layer.key] || '';
                }
              }
              const isSelected = selectedLayerKey === layer.key;

              return (
                <div
                  key={layer.key}
                  className={`p-3 rounded-xl border transition-all ${
                    isSelected
                      ? 'border-indigo-500/80 bg-indigo-950/20'
                      : 'border-zinc-800/80 bg-zinc-900/40 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-zinc-300">
                      {layer.name}
                    </label>
                    <span className="text-[9px] uppercase font-mono text-zinc-500">
                      {layer.type}
                    </span>
                  </div>

                  {/* Render color picker */}
                  {layer.type === 'color' && (
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={value || '#000000'}
                        onChange={(e) => handleVariableChange(layer.key, e.target.value)}
                        className="w-8 h-8 rounded border border-zinc-700 bg-transparent cursor-pointer"
                      />
                      <input
                        type="text"
                        value={value}
                        onChange={(e) => handleVariableChange(layer.key, e.target.value)}
                        className="flex-1 py-1 px-2.5 rounded bg-zinc-900 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500 font-mono"
                      />
                    </div>
                  )}

                  {/* Render text input */}
                  {layer.type === 'text' && (
                    layer.key === 'bodyParagraph' || layer.key === 'postContent' ? (
                      <textarea
                        value={value}
                        rows={3}
                        onChange={(e) => handleVariableChange(layer.key, e.target.value)}
                        className="w-full py-1.5 px-2.5 rounded bg-zinc-900 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500 resize-none"
                      />
                    ) : (
                      <input
                        type="text"
                        value={typeof value === 'boolean' ? String(value) : value}
                        onChange={(e) => handleVariableChange(layer.key, e.target.value)}
                        className="w-full py-1.5 px-2.5 rounded bg-zinc-900 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
                      />
                    )
                  )}

                  {/* Render image input */}
                  {layer.type === 'image' && (
                    <div className="flex flex-col gap-2">
                      <label className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[10px] font-semibold text-zinc-200 cursor-pointer transition-colors">
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Upload New Image</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleImageFileChange(layer.key, e)}
                          className="hidden"
                        />
                      </label>

                      {/* Display small thumbnail */}
                      {value && (
                        <div className="relative rounded border border-zinc-800 overflow-hidden bg-black/40 p-1.5 flex items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={value}
                            alt="Thumb"
                            className="w-10 h-10 object-cover rounded"
                          />
                          <div className="flex-1 flex flex-col gap-1">
                            <span className="text-[9px] text-zinc-500 truncate max-w-[120px]">
                              {value.startsWith('data:') ? 'Custom upload' : 'Asset URL'}
                            </span>
                            {/* Subject Extraction trigger */}
                            {(layer.key === 'subjectImage' || layer.key === 'productImage' || layer.key === 'bodyImage') && (
                              <button
                                onClick={() => handleRemoveBackground(layer.key)}
                                disabled={isRemovingBg[layer.key]}
                                className="w-fit flex items-center gap-1 text-[9px] font-bold text-indigo-400 hover:text-indigo-300 transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {isRemovingBg[layer.key] ? (
                                  <>
                                    <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                                    Isolating...
                                  </>
                                ) : (
                                  <>
                                    <Wand2 className="w-2.5 h-2.5" />
                                    Remove Background
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* --- FAR-RIGHT SIDEBAR: AI Live Chat --- */}
        <aside className="w-80 flex flex-col border-l border-zinc-800 bg-zinc-900/50 backdrop-blur-md">
          <div className="p-3.5 border-b border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400 animate-pulse" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                AI Live Chat
              </h2>
            </div>
            <span className="text-[9px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-400 font-mono">
              Gemini 2.5
            </span>
          </div>

          {/* Messages list */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-3.5 flex flex-col gap-3">
            {chatMessages.map((msg, index) => {
              const isAI = msg.role === 'assistant';
              return (
                <div
                  key={index}
                  className={`flex flex-col max-w-[90%] rounded-2xl px-3 py-2 text-xs ${
                    isAI
                      ? msg.isWarning 
                        ? 'self-start bg-amber-500/10 border border-amber-500/20 text-amber-300'
                        : 'self-start bg-zinc-900 border border-zinc-800 text-zinc-300'
                      : 'self-end bg-indigo-600 text-white'
                  }`}
                >
                  <span className="text-[8px] uppercase tracking-wider font-semibold opacity-60 mb-1">
                    {isAI ? 'AI Designer' : 'You'}
                  </span>
                  <p className="leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                </div>
              );
            })}
            {isChatSending && (
              <div className="self-start max-w-[90%] rounded-2xl px-3 py-2 text-xs bg-zinc-900 border border-zinc-800 text-zinc-300 flex items-center gap-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-400" />
                <span>AI is updating design...</span>
              </div>
            )}
          </div>

          {/* Input form */}
          <form onSubmit={handleChatSend} className="p-3 border-t border-zinc-800 bg-zinc-950/60">
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="e.g. Change title to 50% OFF..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={isChatSending}
                className="flex-1 py-2 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={isChatSending || !chatInput.trim()}
                className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </aside>
      </div>
      )}

      {/* --- In-App AI Settings & Telemetry Modal --- */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />
    </div>
  );
}
