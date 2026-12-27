"use client";

import { useEffect, useId, useState } from "react";
import { Download, Maximize2, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Skeleton } from "@/components/ui/feedback";
import { saveBlob } from "@/services/api";

let renderQueue: Promise<unknown> = Promise.resolve();

type DiagramProps = { source: string; title: string; filename: string };

export function MermaidDiagram(props: DiagramProps) {
  return <Diagram key={props.source} {...props} />;
}

function Diagram({ source, title, filename }: DiagramProps) {
  const reactId = useId();
  const [svg, setSvg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let cancelled = false;
    const id = `diagram-${reactId.replace(/[^a-zA-Z0-9]/g, "")}-${Math.random().toString(36).slice(2, 8)}`;
    const task = async () => {
      if (cancelled) return;
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          flowchart: { htmlLabels: false, useMaxWidth: true, curve: "basis" },
          themeVariables: {
            primaryColor: "#eef2ff",
            primaryTextColor: "#0f172a",
            primaryBorderColor: "#818cf8",
            lineColor: "#64748b",
            secondaryColor: "#f8fafc",
            tertiaryColor: "#f8fafc",
            fontFamily: "Arial, sans-serif",
          },
        });
        const result = await mermaid.render(id, source);
        if (!cancelled) setSvg(result.svg);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "The diagram could not be rendered.");
      } finally {
        document.getElementById(`d${id}`)?.remove();
      }
    };
    renderQueue = renderQueue.then(task, task);
    return () => { cancelled = true; };
  }, [source, reactId]);

  if (error) return <Alert tone="danger" title="Diagram rendering failed">{error}</Alert>;
  if (!svg) return <div role="status" aria-label="Rendering diagram"><Skeleton className="h-80 w-full" /></div>;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom((value) => Math.max(0.5, value - 0.25))}><Minus /></Button>
          <span className="w-12 text-center text-xs text-slate-500">{Math.round(zoom * 100)}%</span>
          <Button variant="outline" size="icon" aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom((value) => Math.min(3, value + 0.25))}><Plus /></Button>
          <Button variant="ghost" size="icon" aria-label="Reset zoom" onClick={() => setZoom(1)}><Maximize2 /></Button>
        </div>
        <Button variant="outline" size="sm" onClick={() => saveBlob(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }), `${filename}.svg`)}>
          <Download /> SVG
        </Button>
      </div>
      <div className="max-h-[720px] min-h-80 overflow-auto rounded-lg border border-slate-200 bg-slate-50/50 p-4" role="img" aria-label={title}>
        <div style={{ width: `${zoom * 100}%` }} className="[&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
      </div>
    </div>
  );
}
