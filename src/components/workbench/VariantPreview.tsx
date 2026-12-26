'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CustomTemplate, getTemplateComponent } from '@/components/templates';

interface VariantPreviewProps {
  templateId: string;
  variables: Record<string, unknown>;
  thumbUrl?: string;
  preferThumb?: boolean;
  className?: string;
}

function withThumbParam(src: unknown, preferThumb: boolean, thumbUrl?: string): unknown {
  if (!preferThumb || typeof src !== 'string' || !src) return src;
  if (thumbUrl && src.startsWith('/api/presets/plate/')) return thumbUrl;
  if (src.startsWith('/api/presets/plate/') && !src.includes('thumb=1') && !src.includes('dir=thumbs')) {
    return `${src}${src.includes('?') ? '&' : '?'}thumb=1`;
  }
  return src;
}

/** Renders any SuperAds template at its native 1080px logical size, scaled to its card. */
export function VariantPreview({
  templateId,
  variables,
  thumbUrl,
  preferThumb = true,
  className = '',
}: VariantPreviewProps) {
  const width = Number(variables.width) || 1080;
  const height = Number(variables.height) || (templateId === 'ladbible-237' ? 1350 : 1080);
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.25);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setScale(el.clientWidth / width);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [width]);

  const previewVariables = useMemo(() => {
    if (!preferThumb) return variables;
    const next: Record<string, unknown> = { ...variables };
    for (const key of ['backgroundImage', 'subjectImage', 'topBackgroundImage', 'bodyImage']) {
      if (key in next) {
        next[key] = withThumbParam(next[key], true, thumbUrl);
      }
    }
    return next;
  }, [variables, preferThumb, thumbUrl]);

  return (
    <div
      ref={ref}
      className={`relative w-full overflow-hidden bg-black ${className}`}
      style={{
        aspectRatio: `${width} / ${height}`,
        contentVisibility: 'auto',
        containIntrinsicSize: '280px 350px',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: `${width}px`,
          height: `${height}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
        }}
      >
        {React.createElement(getTemplateComponent(templateId) || CustomTemplate, {
          ...previewVariables,
          width,
          height,
        })}
      </div>
    </div>
  );
}
