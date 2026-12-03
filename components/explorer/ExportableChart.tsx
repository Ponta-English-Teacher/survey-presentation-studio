"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toBlob } from "html-to-image";
import type { Table } from "@/lib/explorer/exportData";
import { fileNameFor, toHtmlTable, toTsv } from "@/lib/explorer/exportData";

/** True inside the off-screen copy that is turned into an image: labels wrap instead of being cut off. */
const ExportingContext = createContext(false);
export const useExporting = () => useContext(ExportingContext);

/** Width of the exported chart in CSS pixels (a 16:9 slide-friendly size). Saved at 3× this. */
const EXPORT_WIDTH = 960;
const PIXEL_RATIO = 3;

type Status = { kind: "ok" | "info" | "error"; text: string } | null;

interface Props {
  /** Question or comparison title shown at the top of the image. */
  title: string;
  /** Extra lines under the title in the image only (e.g. how many answered). */
  subtitle?: React.ReactNode;
  /** The numbers behind the chart, for "Copy data". */
  table: Table;
  /** The chart itself — rendered on the page and again inside the image. */
  children: React.ReactNode;
}

function nextFrame(): Promise<void> {
  return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Wraps a chart with "Copy image", "Save PNG" and "Copy data".
 * The image is made from a separate white, fixed-width copy of the chart,
 * so buttons and page layout never appear in it and long labels wrap.
 */
export default function ExportableChart({ title, subtitle, table, children }: Props) {
  const [capturing, setCapturing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const readyRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(null), 4000);
    return () => clearTimeout(t);
  }, [status]);

  // Resolves once the off-screen frame is in the page.
  useEffect(() => {
    if (capturing && frameRef.current && readyRef.current) {
      readyRef.current();
      readyRef.current = null;
    }
  }, [capturing]);

  const renderPng = useCallback(async (): Promise<Blob> => {
    const mounted = new Promise<void>((resolve) => {
      readyRef.current = resolve;
    });
    setCapturing(true);
    try {
      await mounted;
      await nextFrame();
      if (document.fonts?.ready) await document.fonts.ready;
      const node = frameRef.current;
      if (!node) throw new Error("Chart frame not found");
      const blob = await toBlob(node, {
        pixelRatio: PIXEL_RATIO,
        backgroundColor: "#ffffff",
        width: node.scrollWidth,
        height: node.scrollHeight,
        style: { position: "static", left: "0", top: "0" },
      });
      if (!blob) throw new Error("Image could not be created");
      return blob;
    } finally {
      setCapturing(false);
    }
  }, []);

  const savePng = useCallback(async () => {
    setBusy(true);
    try {
      download(await renderPng(), fileNameFor(title));
      setStatus({ kind: "ok", text: "PNG saved to your Downloads folder." });
    } catch {
      setStatus({ kind: "error", text: "Sorry, the image could not be created." });
    } finally {
      setBusy(false);
    }
  }, [renderPng, title]);

  const copyImage = useCallback(async () => {
    setBusy(true);
    // Start the clipboard write immediately (inside the click) with a promised image,
    // which Chrome requires; fall back to downloading the PNG.
    const blobPromise = renderPng();
    try {
      if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) throw new Error("no clipboard");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blobPromise })]);
      setStatus({ kind: "ok", text: "Image copied — paste it into your slides." });
    } catch {
      try {
        download(await blobPromise, fileNameFor(title));
        setStatus({ kind: "info", text: "Copying images isn't available here, so the PNG was downloaded instead." });
      } catch {
        setStatus({ kind: "error", text: "Sorry, the image could not be created." });
      }
    } finally {
      setBusy(false);
    }
  }, [renderPng, title]);

  const copyData = useCallback(async () => {
    const text = toTsv(table);
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/plain": new Blob([text], { type: "text/plain" }),
            "text/html": new Blob([toHtmlTable(table)], { type: "text/html" }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(text);
      }
      setStatus({ kind: "ok", text: "Data copied — paste it into a spreadsheet." });
    } catch {
      setStatus({ kind: "error", text: "Copying isn't allowed in this browser window." });
    }
  }, [table]);

  const btn =
    "text-xs font-medium px-2.5 py-1 rounded-md border border-gray-200 text-gray-600 bg-white hover:bg-gray-50 hover:text-gray-900 disabled:opacity-50";

  return (
    <div className="space-y-3">
      {children}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span
          aria-live="polite"
          className={`text-xs mr-auto ${
            status?.kind === "ok" ? "text-emerald-700" : status?.kind === "error" ? "text-red-600" : "text-gray-600"
          }`}
        >
          {status && (status.kind === "ok" ? "✓ " : "") + status.text}
        </span>
        <button type="button" className={btn} onClick={copyImage} disabled={busy}>
          Copy image
        </button>
        <button type="button" className={btn} onClick={savePng} disabled={busy}>
          Save PNG
        </button>
        <button type="button" className={btn} onClick={copyData}>
          Copy data
        </button>
      </div>

      {capturing &&
        createPortal(
          <div
            aria-hidden
            style={{ position: "fixed", left: -10000, top: 0, width: EXPORT_WIDTH, pointerEvents: "none" }}
          >
            <div ref={frameRef} style={{ width: EXPORT_WIDTH, background: "#ffffff" }} className="chart-export p-8 space-y-4 text-gray-900">
              <div className="space-y-1">
                <h2 className="text-xl font-bold leading-snug break-words">{title}</h2>
                {subtitle && <div className="text-sm text-gray-600">{subtitle}</div>}
              </div>
              <ExportingContext.Provider value={true}>{children}</ExportingContext.Provider>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
