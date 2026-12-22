'use client';

import React, { useEffect, useRef, useState } from 'react';
import { CustomTemplate, getTemplateComponent } from '@/components/templates';

interface VariantPreviewProps {
  templateId: string;
  variables: Record<string, unknown>;
  className?: string;
}

/** Renders any SuperAds template at its native 1080px logical size, scaled to its card. */
export function VariantPreview({ templateId, variables, className = '' }: VariantPreviewProps) {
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


  return (
    <div
      ref={ref}
      className={`relative w-full overflow-hidden bg-black ${className}`}
      style={{ aspectRatio: `${width} / ${height}` }}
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
          ...variables,
          width,
          height,
        })}
      </div>
    </div>
  );
}
