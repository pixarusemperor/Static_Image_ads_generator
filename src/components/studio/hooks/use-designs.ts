'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import type { Design, Template, Page } from '../types';
import {
  readCache,
  writeCache,
  readQueue,
  enqueueMutation,
  dequeueIfNotNewer,
  flushQueue,
  fetchWithRetry,
  isRetryableError,
  type QueuedMutation,
} from '../lib/offline-store';

export type SyncStatus = 'idle' | 'saving' | 'saved' | 'offline-saved' | 'syncing' | 'error';

const DESIGNS_CACHE_KEY = 'designs';
const TEMPLATES_CACHE_KEY = 'templates';
const designDetailKey = (id: string) => `design:${id}`;

function updateCachedDesignDetail(
  id: string,
  patch: (d: Design & { pages?: Page[] }) => Design & { pages?: Page[] }
) {
  const cached = readCache<(Design & { pages?: Page[] }) | null>(designDetailKey(id), null);
  if (cached) writeCache(designDetailKey(id), patch(cached));
}

function overlayQueuedDesign(design: Design, queue: QueuedMutation[]): Design {
  let result = design;
  const put = queue.find((m) => m.key === `design:PUT:${design.id}`);
  if (put && put.body && typeof put.body === 'object' && 'canvas_json' in put.body) {
    result = { ...result, canvas_json: String((put.body as { canvas_json: unknown }).canvas_json) };
  }
  const rename = queue.find((m) => m.key === `design:rename:${design.id}`);
  if (rename && rename.body && typeof rename.body === 'object' && 'name' in rename.body) {
    result = { ...result, name: String((rename.body as { name: unknown }).name) };
  }
  return result;
}

function overlayQueuedPages(pages: Page[], queue: QueuedMutation[]): Page[] {
  return pages.map((page) => {
    let result = page;
    const put = queue.find((m) => m.key === `page:PUT:${page.id}`);
    if (put && put.body && typeof put.body === 'object' && 'canvas_json' in put.body) {
      result = { ...result, canvas_json: String((put.body as { canvas_json: unknown }).canvas_json) };
    }
    const rename = queue.find((m) => m.key === `page:rename:${page.id}`);
    if (rename && rename.body && typeof rename.body === 'object' && 'title' in rename.body) {
      result = { ...result, title: String((rename.body as { title: unknown }).title) };
    }
    return result;
  });
}

export function useDesigns(
  getCanvasJSONForPage: (pageId: string) => string,
  options: { initialDesign?: (Design & { pages?: Page[] }) | null } = {}
) {
  const initialDesign = options.initialDesign ?? null;
  const initialPages =
    initialDesign && Array.isArray(initialDesign.pages) && initialDesign.pages.length > 0
      ? initialDesign.pages
      : [];
  const [designs, setDesigns] = useState<Design[]>(() =>
    readCache<Design[]>(DESIGNS_CACHE_KEY, [])
  );
  const [templates, setTemplates] = useState<Template[]>(() =>
    readCache<Template[]>(TEMPLATES_CACHE_KEY, [])
  );
  const [activeDesign, setActiveDesign] = useState<Design | null>(initialDesign);
  const [pages, setPages] = useState<Page[]>(initialPages);
  const [activePageId, setActivePageId] = useState<string | null>(
    initialPages.length > 0 ? initialPages[0].id : null
  );
  const [loading, setLoading] = useState(() => {
    if (initialDesign) return false;
    const cachedD = readCache<Design[]>(DESIGNS_CACHE_KEY, []);
    const cachedT = readCache<Template[]>(TEMPLATES_CACHE_KEY, []);
    return cachedD.length === 0 && cachedT.length === 0;
  });
  const [saving, setSaving] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    readQueue().length > 0 ? 'offline-saved' : 'idle'
  );
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => readQueue().length);

  const activeIdRef = useRef<string | null>(initialDesign?.id ?? null);
  const activePageIdRef = useRef<string | null>(initialPages.length > 0 ? initialPages[0].id : null);
  const activeFlushRef = useRef<Promise<void> | null>(null);
  const pagesRef = useRef<Page[]>(pages);
  const activeDesignRef = useRef<Design | null>(activeDesign);

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);
  useEffect(() => {
    activeDesignRef.current = activeDesign;
  }, [activeDesign]);

  useEffect(() => {
    activePageIdRef.current = activePageId;
  }, [activePageId]);

  const refreshQueueState = useCallback(() => {
    const count = readQueue().length;
    setPendingSyncCount(count);
    return count;
  }, []);

  const retrySync = useCallback(async () => {
    if (activeFlushRef.current) return activeFlushRef.current;
    if (readQueue().length === 0) {
      setPendingSyncCount(0);
      setSyncStatus((prev) => (prev === 'offline-saved' ? 'saved' : prev));
      return;
    }
    const run = (async () => {
      setSyncStatus('syncing');
      try {
        const result = await flushQueue();
        setPendingSyncCount(result.remaining.length);
        if (result.dropped.length > 0) {
          setSyncStatus('error');
        } else if (result.remaining.length === 0) {
          setSyncStatus('saved');
        } else {
          setSyncStatus('offline-saved');
        }
      } finally {
        activeFlushRef.current = null;
      }
    })();
    activeFlushRef.current = run;
    return run;
  }, []);

  // Track browser connectivity & replay offline outbox automatically
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsOnline(true);
      void retrySync();
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncStatus((prev) => (prev === 'saving' || readQueue().length > 0 ? 'offline-saved' : prev));
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [retrySync]);

  // Sequence initial outbox flush before refresh so stale GETs cannot revert flushed edits
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine && readQueue().length > 0) {
          await retrySync();
        }
        if (cancelled) return;
        const [d, t] = await Promise.all([
          fetchWithRetry<Design[]>('/api/studio/designs', { retries: 2, timeoutMs: 8000 }),
          fetchWithRetry<Template[]>('/api/studio/templates', { retries: 2, timeoutMs: 8000 }),
        ]);
        if (cancelled) return;
        const queue = readQueue();
        const overlaidDesigns = d.map((item) => overlayQueuedDesign(item, queue));
        setDesigns(overlaidDesigns);
        setTemplates(t);
        writeCache(DESIGNS_CACHE_KEY, overlaidDesigns);
        writeCache(TEMPLATES_CACHE_KEY, t);
      } catch (e) {
        console.warn('Studio refresh fell back to local cache:', e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [retrySync]);

  const saveDesign = useCallback(async () => {
    const designId = activeIdRef.current;
    const currentPages = pagesRef.current;
    const currentDesign = activeDesignRef.current;
    if (!designId) return;
    setSaving(true);
    setSyncStatus('saving');

    const nowIso = new Date().toISOString();
    const updatedPagesLocal: Page[] = currentPages.map((page) => {
      const json = getCanvasJSONForPage(page.id);
      if (json && json !== '{}') {
        return { ...page, canvas_json: json, updated_at: nowIso };
      }
      return page;
    });
    const firstPageJson =
      updatedPagesLocal.length > 0 ? updatedPagesLocal[0].canvas_json : '{}';

    // Always persist locally FIRST so unstable/offline networks never lose work
    let cacheSaved = true;
    setPages(updatedPagesLocal);
    if (currentDesign) {
      const localDesign: Design & { pages?: Page[] } = {
        ...currentDesign,
        canvas_json: firstPageJson,
        updated_at: nowIso,
        pages: updatedPagesLocal,
      };
      setActiveDesign(localDesign);
      cacheSaved = writeCache(designDetailKey(designId), localDesign);
      setDesigns((prev) => {
        const next = prev.map((d) => (d.id === designId ? { ...d, canvas_json: firstPageJson, updated_at: nowIso } : d));
        writeCache(DESIGNS_CACHE_KEY, next);
        return next;
      });
    }

    let queuedAny = false;
    let hadError = false;
    try {
      for (const page of updatedPagesLocal) {
        if (!page.canvas_json || page.canvas_json === '{}') continue;
        const pageSentAt = Date.now();
        try {
          const updatedPage = await fetchWithRetry<Page>(`/api/studio/pages/${page.id}`, {
            method: 'PUT',
            body: { canvas_json: page.canvas_json },
            retries: 1,
            timeoutMs: 7000,
          });
          dequeueIfNotNewer(`page:PUT:${page.id}`, pageSentAt);
          const mergedPage = overlayQueuedPages([updatedPage], readQueue())[0];
          setPages((prev) => prev.map((p) => (p.id === mergedPage.id ? mergedPage : p)));
          updateCachedDesignDetail(designId, (d) => ({
            ...d,
            pages: (d.pages ?? updatedPagesLocal).map((p) => (p.id === mergedPage.id ? mergedPage : p)),
          }));
        } catch (err) {
          if (!isRetryableError(err)) {
            console.error(`Failed to save page ${page.id}:`, err);
            hadError = true;
            continue;
          }
          const { persisted } = enqueueMutation({
            key: `page:PUT:${page.id}`,
            method: 'PUT',
            url: `/api/studio/pages/${page.id}`,
            body: { canvas_json: page.canvas_json },
          });
          if (persisted && cacheSaved) queuedAny = true;
          else hadError = true;
        }
      }

      const designSentAt = Date.now();
      try {
        const updated = await fetchWithRetry<Design>(`/api/studio/designs/${designId}`, {
          method: 'PUT',
          body: { canvas_json: firstPageJson },
          retries: 1,
          timeoutMs: 7000,
        });
        dequeueIfNotNewer(`design:PUT:${designId}`, designSentAt);
        const liveQueue = readQueue();
        const mergedDesign = overlayQueuedDesign(updated, liveQueue);
        setDesigns((prev) => {
          const next = prev.map((d) => (d.id === mergedDesign.id ? mergedDesign : d));
          writeCache(DESIGNS_CACHE_KEY, next);
          return next;
        });
        setActiveDesign((prev) => (prev?.id === mergedDesign.id ? mergedDesign : prev));
        const existingDetail = readCache<(Design & { pages?: Page[] }) | null>(designDetailKey(designId), null);
        const nextPages = overlayQueuedPages(existingDetail?.pages ?? updatedPagesLocal, liveQueue);
        writeCache(designDetailKey(designId), { ...existingDetail, ...mergedDesign, pages: nextPages });
      } catch (err) {
        if (!isRetryableError(err)) {
          console.error(`Failed to save design ${designId}:`, err);
          hadError = true;
        } else {
          const { persisted } = enqueueMutation({
            key: `design:PUT:${designId}`,
            method: 'PUT',
            url: `/api/studio/designs/${designId}`,
            body: { canvas_json: firstPageJson },
          });
          if (persisted && cacheSaved) queuedAny = true;
          else hadError = true;
        }
      }

      const pending = refreshQueueState();
      if (hadError) setSyncStatus('error');
      else setSyncStatus(queuedAny || pending > 0 ? 'offline-saved' : 'saved');
    } finally {
      setSaving(false);
    }
  }, [getCanvasJSONForPage, refreshQueueState]);

  const createDesign = useCallback(async (): Promise<string | undefined> => {
    try {
      const d = await fetchWithRetry<Design>('/api/studio/designs', {
        method: 'POST',
        body: { name: 'Untitled Design', canvas_json: '{}' },
        retries: 1,
        timeoutMs: 8000,
      });
      setDesigns((prev) => {
        const next = [d, ...prev];
        writeCache(DESIGNS_CACHE_KEY, next);
        return next;
      });
      setActiveDesign(d);
      activeIdRef.current = d.id;
      return d.id;
    } catch (e) {
      console.error('Failed to create design:', e);
      setSyncStatus('error');
    }
  }, []);

  const createFromTemplate = useCallback(async (template: Template): Promise<string | undefined> => {
    try {
      const d = await fetchWithRetry<Design>('/api/studio/designs', {
        method: 'POST',
        body: {
          name: template.name,
          canvas_json: template.canvas_json,
          width: template.width,
          height: template.height,
        },
        retries: 1,
        timeoutMs: 8000,
      });
      setDesigns((prev) => {
        const next = [d, ...prev];
        writeCache(DESIGNS_CACHE_KEY, next);
        return next;
      });
      return d.id;
    } catch (e) {
      console.error('Failed to create from template:', e);
      setSyncStatus('error');
    }
  }, []);

  const loadDesign = useCallback(async (id: string) => {
    // Hydrate instantly from cache if available
    const cached = readCache<(Design & { pages?: Page[] }) | null>(designDetailKey(id), null);
    if (cached) {
      setActiveDesign(cached);
      activeIdRef.current = id;
      const cachedPages = cached.pages && cached.pages.length > 0 ? cached.pages : [];
      setPages(cachedPages);
      if (cachedPages.length > 0) setActivePageId(cachedPages[0].id);
    }

    try {
      const data = await fetchWithRetry<Design & { pages?: Page[] }>(`/api/studio/designs/${id}`, {
        retries: 2,
        timeoutMs: 8000,
      });
      // Don't overwrite locally queued unsaved edits or renames for this design
      const queue = readQueue();
      const hasPending = queue.some(
        (m) =>
          m.key === `design:PUT:${id}` ||
          m.key === `design:rename:${id}` ||
          (data.pages || []).some(
            (p) => m.key === `page:PUT:${p.id}` || m.key === `page:rename:${p.id}`
          )
      );
      if (!hasPending) {
        setActiveDesign(data);
        activeIdRef.current = id;
        const pList = data.pages && data.pages.length > 0 ? data.pages : [];
        setPages(pList);
        if (pList.length > 0) setActivePageId(pList[0].id);
        writeCache(designDetailKey(id), data);
      } else if (!cached) {
        const overlaidDesign = overlayQueuedDesign(data, queue);
        const overlaidPages = overlayQueuedPages(
          data.pages && data.pages.length > 0 ? data.pages : [],
          queue
        );
        setActiveDesign(overlaidDesign);
        activeIdRef.current = id;
        setPages(overlaidPages);
        if (overlaidPages.length > 0) setActivePageId(overlaidPages[0].id);
        writeCache(designDetailKey(id), { ...overlaidDesign, pages: overlaidPages });
        setSyncStatus('offline-saved');
      } else {
        setSyncStatus('offline-saved');
      }
    } catch (e) {
      if (!cached) {
        console.error('Failed to load design:', e);
        setSyncStatus('error');
      }
    }
  }, []);

  const deleteDesign = useCallback(
    async (id: string) => {
      try {
        await fetchWithRetry(`/api/studio/designs/${id}`, { method: 'DELETE', retries: 1 });
        setDesigns((prev) => {
          const next = prev.filter((d) => d.id !== id);
          writeCache(DESIGNS_CACHE_KEY, next);
          return next;
        });
        if (activeDesign?.id === id) {
          setActiveDesign(null);
          activeIdRef.current = null;
          setPages([]);
          setActivePageId(null);
        }
      } catch (e) {
        console.error('Failed to delete design:', e);
        setSyncStatus('error');
      }
    },
    [activeDesign]
  );

  const renameDesign = useCallback(
    async (id: string, name: string) => {
      // Optimistic local update + cache + offline fallback
      setDesigns((prev) => {
        const next = prev.map((d) => (d.id === id ? { ...d, name } : d));
        writeCache(DESIGNS_CACHE_KEY, next);
        return next;
      });
      updateCachedDesignDetail(id, (d) => ({ ...d, name }));
      setActiveDesign((prev) => (prev?.id === id ? { ...prev, name } : prev));
      const sentAt = Date.now();
      try {
        const updated = await fetchWithRetry<Design>(`/api/studio/designs/${id}`, {
          method: 'PUT',
          body: { name },
          retries: 1,
          timeoutMs: 6000,
        });
        dequeueIfNotNewer(`design:rename:${id}`, sentAt);
        const merged = overlayQueuedDesign(updated, readQueue());
        const pending = refreshQueueState();
        setSyncStatus((prev) => (prev === 'offline-saved' && pending === 0 ? 'saved' : prev));
        setDesigns((prev) => {
          const next = prev.map((d) => (d.id === id ? merged : d));
          writeCache(DESIGNS_CACHE_KEY, next);
          return next;
        });
        updateCachedDesignDetail(id, (d) => ({ ...d, ...merged }));
        setActiveDesign((prev) => (prev?.id === id ? merged : prev));
      } catch (err) {
        if (!isRetryableError(err)) {
          console.error(`Failed to rename design ${id}:`, err);
          setSyncStatus('error');
          return;
        }
        const { persisted } = enqueueMutation({
          key: `design:rename:${id}`,
          method: 'PUT',
          url: `/api/studio/designs/${id}`,
          body: { name },
        });
        refreshQueueState();
        setSyncStatus(persisted ? 'offline-saved' : 'error');
      }
    },
    [refreshQueueState]
  );

  const addPage = useCallback(
    async (afterId?: string) => {
      if (!activeIdRef.current) return;
      try {
        let afterSortOrder: number | undefined;
        if (afterId) {
          const refPage = pages.find((p) => p.id === afterId);
          if (refPage) afterSortOrder = refPage.sort_order;
        }
        const page = await fetchWithRetry<Page>(`/api/studio/designs/${activeIdRef.current}/pages`, {
          method: 'POST',
          body: { after_sort_order: afterSortOrder },
          retries: 1,
        });
        setPages((prev) => {
          const next = [...prev];
          if (afterSortOrder !== undefined) {
            next.forEach((p) => {
              if (p.sort_order > afterSortOrder!) p.sort_order += 1;
            });
          }
          next.push(page);
          return next.sort((a, b) => a.sort_order - b.sort_order);
        });
        setActivePageId(page.id);
      } catch (e) {
        console.error('Failed to add page:', e);
        setSyncStatus('error');
      }
    },
    [pages]
  );

  const duplicatePage = useCallback(async (pageId: string) => {
    try {
      const page = await fetchWithRetry<Page>(`/api/studio/pages/${pageId}/duplicate`, {
        method: 'POST',
        retries: 1,
      });
      setPages((prev) => {
        const next = [...prev];
        const orig = prev.find((p) => p.id === pageId);
        if (orig) {
          next.forEach((p) => {
            if (p.sort_order > orig.sort_order) p.sort_order += 1;
          });
        }
        next.push(page);
        return next.sort((a, b) => a.sort_order - b.sort_order);
      });
      setActivePageId(page.id);
    } catch (e) {
      console.error('Failed to duplicate page:', e);
      setSyncStatus('error');
    }
  }, []);

  const deletePage = useCallback(
    async (pageId: string) => {
      if (pages.length <= 1) return;
      try {
        await fetchWithRetry(`/api/studio/pages/${pageId}`, { method: 'DELETE', retries: 1 });
        const remaining = pages.filter((p) => p.id !== pageId);
        setPages(remaining);
        if (activePageIdRef.current === pageId && remaining.length > 0) {
          setActivePageId(remaining[0].id);
        }
      } catch (e) {
        console.error('Failed to delete page:', e);
        setSyncStatus('error');
      }
    },
    [pages]
  );

  const renamePage = useCallback(
    async (pageId: string, title: string) => {
      const designId = activeIdRef.current;
      setPages((prev) => prev.map((p) => (p.id === pageId ? { ...p, title } : p)));
      if (designId) {
        updateCachedDesignDetail(designId, (d) => ({
          ...d,
          pages: (d.pages || []).map((p) => (p.id === pageId ? { ...p, title } : p)),
        }));
      }
      const sentAt = Date.now();
      try {
        const updated = await fetchWithRetry<Page>(`/api/studio/pages/${pageId}`, {
          method: 'PUT',
          body: { title },
          retries: 1,
        });
        dequeueIfNotNewer(`page:rename:${pageId}`, sentAt);
        const mergedPage = overlayQueuedPages([updated], readQueue())[0];
        const pending = refreshQueueState();
        setSyncStatus((prev) => (prev === 'offline-saved' && pending === 0 ? 'saved' : prev));
        setPages((prev) => prev.map((p) => (p.id === pageId ? mergedPage : p)));
        if (designId) {
          updateCachedDesignDetail(designId, (d) => ({
            ...d,
            pages: (d.pages || []).map((p) => (p.id === pageId ? mergedPage : p)),
          }));
        }
      } catch (err) {
        if (!isRetryableError(err)) {
          console.error(`Failed to rename page ${pageId}:`, err);
          setSyncStatus('error');
          return;
        }
        const { persisted } = enqueueMutation({
          key: `page:rename:${pageId}`,
          method: 'PUT',
          url: `/api/studio/pages/${pageId}`,
          body: { title },
        });
        refreshQueueState();
        setSyncStatus(persisted ? 'offline-saved' : 'error');
      }
    },
    [refreshQueueState]
  );

  const switchToPage = useCallback((pageId: string) => {
    setActivePageId(pageId);
  }, []);

  const activePage = pages.find((p) => p.id === activePageId) ?? null;

  return {
    designs,
    templates,
    activeDesign,
    pages,
    activePageId,
    activePage,
    loading,
    saving,
    isOnline,
    syncStatus,
    pendingSyncCount,
    retrySync,
    createDesign,
    createFromTemplate,
    loadDesign,
    saveDesign,
    deleteDesign,
    renameDesign,
    addPage,
    duplicatePage,
    deletePage,
    renamePage,
    switchToPage,
  };
}
