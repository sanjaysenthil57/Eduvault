import { useEffect, useRef, useState } from 'react';

export type OfficePreviewFormat = 'doc' | 'docx' | 'ppt' | 'pptx';

type OfficeViewer = {
  load: (source: ArrayBuffer) => Promise<void>;
  destroy: () => void;
};

export default function OfficePreview({ source, format }: { source: ArrayBuffer; format: OfficePreviewFormat }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let viewer: OfficeViewer | null = null;
    setLoading(true);
    setFailed(false);

    const loadPreview = async () => {
      try {
        let currentViewer: OfficeViewer;

        if (format === 'doc' || format === 'docx') {
          const { DocxScrollViewer } = await import('@silurus/ooxml/docx');
          const legacy = format === 'doc' ? await import('@silurus/ooxml-legacy-office/doc') : null;
          if (cancelled) return;
          currentViewer = new DocxScrollViewer(container, {
            enableTextSelection: true,
            ...(legacy ? { legacyDoc: legacy.legacyDoc } : {})
          });
        } else {
          const { PptxScrollViewer } = await import('@silurus/ooxml/pptx');
          const legacy = format === 'ppt' ? await import('@silurus/ooxml-legacy-office/ppt') : null;
          if (cancelled) return;
          currentViewer = new PptxScrollViewer(container, legacy ? { legacyPpt: legacy.legacyPpt } : {});
        }

        viewer = currentViewer;
        await currentViewer.load(source);
        if (!cancelled) setLoading(false);
      } catch {
        if (cancelled) return;
        viewer?.destroy();
        viewer = null;
        setLoading(false);
        setFailed(true);
      }
    };

    void loadPreview();
    return () => {
      cancelled = true;
      viewer?.destroy();
    };
  }, [format, source]);

  return <div className="office-preview" aria-busy={loading}>
    {loading && <p className="office-preview-message">Loading document preview...</p>}
    {failed
      ? <p className="office-preview-message" role="alert">This file could not be previewed. Close this window and use Download.</p>
      : <div className="office-preview-content" ref={containerRef}/>}
  </div>;
}
