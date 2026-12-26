'use client';

import React from 'react';
import { CanvasArea } from './canvas-area';
import { Toolbar } from './toolbar';
import { LeftSidebar } from './left-sidebar';
import { RightSidebar } from './right-sidebar';
import { PagesBar } from './pages-bar';
import { useEditor } from '../context';

export function Editor() {
  const { mobileLeftOpen, setMobileLeftOpen, mobileRightOpen, setMobileRightOpen } = useEditor();

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <Toolbar />
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {(mobileLeftOpen || mobileRightOpen) && (
          <button
            type="button"
            aria-label="Close side panel"
            className="lg:hidden fixed inset-0 z-30 bg-black/40 border-none cursor-default"
            onClick={() => {
              setMobileLeftOpen(false);
              setMobileRightOpen(false);
            }}
          />
        )}
        <LeftSidebar />
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <CanvasArea />
          <PagesBar />
        </div>
        <RightSidebar />
      </div>
    </div>
  );
}
