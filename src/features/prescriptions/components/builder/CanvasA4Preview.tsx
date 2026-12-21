import {
  Download,
  FilePlus2,
  FileText,
  Loader2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';

import { prescriptionTemplatesApi } from '../../services/prescriptionTemplatesApi';
import { SAMPLE_ADMIN_PREVIEW_DATA } from '../../templates/templateData';
import type { LetterPadDataContext } from '../../types/template';
import {
  chipNextToCaret,
  chipOccurrence,
  chipsInRange,
  insertTextAt,
  PLACEHOLDER_CHIP_CLASS,
  protectPlaceholders,
  serializeEditableText,
  widenRangeToChips,
} from '../../utils/atomicPlaceholders';
import {
  resolvePrescriptionTemplate,
  resolveTemplateImageSources,
} from '../../utils/resolvePrescriptionTemplate';
import { useMediaToken } from '../../../../hooks/useMediaToken';

/** A4 at 96 dpi: 210mm x 297mm. */
const SHEET_WIDTH_PX = 794;
const SHEET_HEIGHT_PX = 1123;
const DEFAULT_ZOOM = 0.75;
const clampZoom = (z: number) => Math.min(1.4, Math.max(0.3, z));

/** An editable text on the canvas: a table cell, or a heading/paragraph field. */
export interface CanvasTextTarget {
  sectionId: string;
  field?: string;
  row?: number;
  col?: number;
}

/** A placeholder selected on the canvas, by occurrence among identical ones in its text. */
export interface CanvasPlaceholderSelection extends CanvasTextTarget {
  token: string;
  occurrence: number;
}

/** Where an editable canvas element's text is stored. */
function targetOf(host: HTMLElement): CanvasTextTarget {
  const sectionId = host.getAttribute('data-section-id') ?? '';
  if (host.hasAttribute('data-cell-row')) {
    return {
      sectionId,
      row: parseInt(host.getAttribute('data-cell-row') ?? '0', 10),
      col: parseInt(host.getAttribute('data-cell-col') ?? '0', 10),
    };
  }
  return { sectionId, field: host.getAttribute('data-field') ?? '' };
}

function editableHostOf(target: EventTarget | Node | null): HTMLElement | null {
  // Not `instanceof Node`: the canvas nodes belong to the iframe's window.
  const node = target && typeof (target as Node).nodeType === 'number' ? (target as Node) : null;
  const el = node ? (node.nodeType === 1 ? (node as Element) : node.parentElement) : null;
  return (el?.closest('[contenteditable="true"]') as HTMLElement | null) ?? null;
}

/** Documents whose editing listeners are installed (each iframe load is a new document). */
const wiredDocuments = new WeakSet<Document>();

export interface CanvasA4PreviewProps {
  htmlContent: string;
  templateName?: string;
  customData?: LetterPadDataContext;
  selectedSectionId?: string | null;
  activeCellTarget?: { sectionId: string; row: number; col: number } | null;
  onSelectSection?: (sectionId: string, cell?: { row: number; col: number }) => void;
  onUpdateTableCell?: (sectionId: string, row: number, col: number, value: string) => void;
  onUpdateSectionField?: (sectionId: string, field: string, value: string) => void;
  onDropToken?: (token: string, target: { sectionId: string; field?: string; row?: number; col?: number }) => void;
  /** The placeholder selected on the canvas (null when none), so the picker can replace it. */
  onPlaceholderSelect?: (selection: CanvasPlaceholderSelection | null) => void;
  /** Adds a page at the end; without it the canvas has no Add Page button. */
  onAddPage?: () => void;
}

export const CanvasA4Preview: React.FC<CanvasA4PreviewProps> = ({
  htmlContent,
  templateName = 'Prescription Preview',
  customData = SAMPLE_ADMIN_PREVIEW_DATA,
  selectedSectionId,
  activeCellTarget,
  onSelectSection,
  onUpdateTableCell,
  onUpdateSectionField,
  onDropToken,
  onPlaceholderSelect,
  onAddPage,
}) => {
  /** Zoom the user picked; null = follow the fit-to-width zoom. */
  const [manualZoom, setManualZoom] = useState<number | null>(null);
  /** Largest zoom (up to the 75% default) at which the whole sheet width fits the viewport. */
  const [fitZoom, setFitZoom] = useState<number>(DEFAULT_ZOOM);
  const zoomLevel = manualZoom ?? fitZoom;
  const setZoomLevel = (update: (prev: number) => number) =>
    setManualZoom(clampZoom(update(zoomLevel)));
  const [useSampleData, setUseSampleData] = useState<boolean>(true);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  /** The sheet's full height in px, so every page shows; undefined until measured. */
  const [sheetHeight, setSheetHeight] = useState<number>();

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  // Phones and tablets: the A4 sheet (794px) is shrunk to the viewport width
  // instead of overflowing it, and follows rotation / panel resizes.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const styles = window.getComputedStyle(viewport);
      const padding = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
      const available = viewport.clientWidth - (Number.isFinite(padding) ? padding : 0);
      if (available > 0) setFitZoom(clampZoom(Math.min(DEFAULT_ZOOM, available / SHEET_WIDTH_PX)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);
  /** The selected page already in view, so it is scrolled to only once. */
  const pageInView = useRef<string | null>(null);
  const latestHandlers = useRef<{
    click?: (e: MouseEvent) => void;
    dragover?: (e: DragEvent) => void;
    drop?: (e: DragEvent) => void;
    beforeinput?: (e: InputEvent) => void;
    paste?: (e: ClipboardEvent) => void;
    mousedown?: (e: MouseEvent) => void;
    selectionchange?: () => void;
    onPlaceholderSelect?: ((selection: CanvasPlaceholderSelection | null) => void) | undefined;
  }>({});

  // Compile final HTML for display in iframe
  const mediaToken = useMediaToken();
  const compiledHtml = useMemo(() => {
    if (!htmlContent) return '';
    if (useSampleData) {
      const result = resolvePrescriptionTemplate(htmlContent, customData);
      return result.renderedHtml;
    }
    // Raw Placeholders: keep {{tokens}} as typed, but load uploaded images.
    return resolveTemplateImageSources(htmlContent);
  }, [htmlContent, useSampleData, customData, mediaToken]);

  // Wire up interactive selection, live inline editing and drag-and-drop in iframe
  const setupIframeInteractivity = () => {
    const iframe = iframeRef.current;
    if (!iframe || !iframe.contentDocument) return;
    const doc = iframe.contentDocument;

    // Inject builder selection & outline CSS
    let styleTag = doc.getElementById('rx-builder-interactive-styles') as HTMLStyleElement | null;
    if (!styleTag) {
      styleTag = doc.createElement('style');
      styleTag.id = 'rx-builder-interactive-styles';
      doc.head.appendChild(styleTag);
    }

    styleTag.textContent = `
      [data-section-id] {
        cursor: pointer;
        transition: outline 0.12s ease-in-out;
      }
      [data-section-id]:hover {
        outline: 1.5px dashed #0d9488 !important;
        outline-offset: 1px;
      }
      ${
        selectedSectionId
          ? `[data-section-id="${selectedSectionId}"] {
              outline: 2px solid #0f766e !important;
              outline-offset: 2px;
            }`
          : ''
      }
      .rx-page[data-section-id]:hover {
        outline: none !important;
      }
      .rx-page[data-section-id="${selectedSectionId}"] {
        outline: 2px solid #0f766e !important;
        outline-offset: -2px;
      }
      .rx-page + .rx-page {
        border-top-color: #243b4a;
      }
      .rx-page-empty::before {
        content: 'Empty page. Select it, then add elements from the left panel.';
        display: block;
        margin: 10mm 0;
        padding: 30mm 10mm;
        border: 2px dashed #cbd5e1;
        border-radius: 8px;
        background: #f8fafc;
        color: #64748b;
        font-size: 12px;
        text-align: center;
      }
      [contenteditable="true"] .${PLACEHOLDER_CHIP_CLASS} {
        display: inline;
        padding: 0 1px;
        border-radius: 3px;
        background-color: rgba(124, 58, 237, 0.1);
        color: #6d28d9;
        white-space: nowrap;
        cursor: pointer;
        user-select: all;
        -webkit-user-select: all;
      }
      [contenteditable="true"] .${PLACEHOLDER_CHIP_CLASS}.is-selected {
        background-color: rgba(15, 118, 110, 0.22);
        outline: 1px solid #0f766e;
      }
      .rx-table-cell {
        cursor: text;
        transition: background-color 0.12s ease-in-out, outline 0.12s ease-in-out;
      }
      .rx-table-cell:hover {
        outline: 1.5px dashed #2dd4bf !important;
        background-color: rgba(13, 148, 136, 0.08) !important;
      }
      ${
        activeCellTarget && selectedSectionId === activeCellTarget.sectionId
          ? `[data-section-id="${activeCellTarget.sectionId}"][data-cell-row="${activeCellTarget.row}"][data-cell-col="${activeCellTarget.col}"] {
              outline: 2px solid #0f766e !important;
              background-color: rgba(15, 118, 110, 0.14) !important;
            }`
          : ''
      }
    `;

    setSheetHeight(doc.body.offsetHeight || undefined);

    // A page chosen in the Layers panel, or just added, is brought into view.
    const page =
      selectedSectionId && pageInView.current !== selectedSectionId
        ? doc.querySelector<HTMLElement>(`.rx-page[data-section-id="${selectedSectionId}"]`)
        : null;
    if (page) {
      pageInView.current = selectedSectionId ?? null;
      // After the sheet has grown to its new height.
      setTimeout(() => {
        viewportRef.current?.scrollTo?.({ top: page.offsetTop * zoomLevel, behavior: 'smooth' });
      }, 50);
    } else if (!doc.querySelector(`.rx-page[data-section-id="${selectedSectionId}"]`)) {
      pageInView.current = null;
    }

    // Click handler: select section and table cell
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target) return;

      const cellEl = target.closest('[data-cell-row]') as HTMLElement;
      if (cellEl) {
        const secId = cellEl.getAttribute('data-section-id') || '';
        const row = parseInt(cellEl.getAttribute('data-cell-row') || '0', 10);
        const col = parseInt(cellEl.getAttribute('data-cell-col') || '0', 10);
        onSelectSection?.(secId, { row, col });
        return;
      }

      const secEl = target.closest('[data-section-id]') as HTMLElement;
      if (secEl) {
        const secId = secEl.getAttribute('data-section-id') || '';
        pageInView.current = secId;
        onSelectSection?.(secId);
      }
    };

    // Drag and Drop handler: insert dynamic placeholder tokens into canvas elements or cells
    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
      const token =
        e.dataTransfer?.getData('application/x-token') || e.dataTransfer?.getData('text/plain');
      if (!token) return;

      const target = e.target as HTMLElement;

      // Dropped onto a placeholder in editable text: replace that placeholder.
      const chip = target?.closest?.<HTMLElement>(`.${PLACEHOLDER_CHIP_CLASS}`) ?? null;
      const chipHost = chip ? editableHostOf(chip) : null;
      if (chip && chipHost) {
        chip.replaceWith(doc.createTextNode(token));
        protectPlaceholders(chipHost);
        saveEditable(chipHost);
        return;
      }

      const cellEl = target?.closest('[data-cell-row]') as HTMLElement;
      if (cellEl) {
        const secId = cellEl.getAttribute('data-section-id') || '';
        const row = parseInt(cellEl.getAttribute('data-cell-row') || '0', 10);
        const col = parseInt(cellEl.getAttribute('data-cell-col') || '0', 10);
        onDropToken?.(token, { sectionId: secId, row, col });
        return;
      }

      const fieldEl = target?.closest('[data-field]') as HTMLElement;
      if (fieldEl) {
        const secId = fieldEl.getAttribute('data-section-id') || '';
        const field = fieldEl.getAttribute('data-field') || '';
        onDropToken?.(token, { sectionId: secId, field });
        return;
      }

      const secEl = target?.closest('[data-section-id]') as HTMLElement;
      const secId = secEl?.getAttribute('data-section-id') || '';
      onDropToken?.(token, { sectionId: secId });
    };

    /** Save an editable element's text (placeholders kept as {{tokens}}). */
    const saveEditable = (host: HTMLElement) => {
      const target = targetOf(host);
      const text = serializeEditableText(host);
      if (target.row !== undefined && target.col !== undefined) {
        onUpdateTableCell?.(target.sectionId, target.row, target.col, text);
      } else if (target.field) {
        onUpdateSectionField?.(target.sectionId, target.field, text);
      }
    };

    /* ── Atomic placeholders in editable text ──────────────────────────── */

    // Edits that touch a placeholder remove or replace all of it.
    const handleBeforeInput = (e: InputEvent) => {
      const host = editableHostOf(e.target);
      const sel = doc.getSelection();
      if (!host || !sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0).cloneRange();
      const type = e.inputType;

      if (range.collapsed) {
        if (!type.startsWith('delete')) return;
        const chip = chipNextToCaret(range, type.includes('Backward') ? 'backward' : 'forward');
        if (!chip) return;
        e.preventDefault();
        const caret = doc.createRange();
        caret.setStartBefore(chip);
        caret.collapse(true);
        chip.remove();
        sel.removeAllRanges();
        sel.addRange(caret);
        return;
      }

      if (chipsInRange(host, range).length === 0) return;
      let text: string | null = null;
      if (type === 'insertText' || type === 'insertReplacementText') {
        text = e.data ?? e.dataTransfer?.getData('text/plain') ?? '';
      } else if (type === 'insertParagraph' || type === 'insertLineBreak') {
        text = '\n';
      } else if (type.startsWith('delete')) {
        text = '';
      }
      if (text === null) return; // Formatting and other commands keep their default.
      e.preventDefault();
      widenRangeToChips(range);
      range.deleteContents();
      if (text === '\n') {
        const br = doc.createElement('br');
        range.insertNode(br);
        range.setStartAfter(br);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      } else if (text) {
        insertTextAt(host, range, text);
      } else {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    };

    // Paste as plain text: replaces a selected placeholder whole, and pasted
    // {{placeholders}} become protected placeholders too.
    const handlePaste = (e: ClipboardEvent) => {
      const host = editableHostOf(e.target);
      const sel = doc.getSelection();
      if (!host || !sel || sel.rangeCount === 0) return;
      e.preventDefault();
      const range = sel.getRangeAt(0).cloneRange();
      widenRangeToChips(range);
      range.deleteContents();
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (text) insertTextAt(host, range, text);
    };

    // Clicking a placeholder selects all of it.
    const handleMouseDown = (e: MouseEvent) => {
      const chip = (e.target as Element | null)?.closest?.<HTMLElement>(`.${PLACEHOLDER_CHIP_CLASS}`) ?? null;
      const host = chip ? editableHostOf(chip) : null;
      if (!chip || !host) return;
      e.preventDefault();
      host.focus({ preventScroll: true });
      const range = doc.createRange();
      range.selectNode(chip);
      const sel = doc.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    };

    // Keep selections off placeholder interiors; report a selected placeholder.
    let reported = '';
    const handleSelectionChange = () => {
      const sel = doc.getSelection();
      const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
      const host = range ? editableHostOf(range.commonAncestorContainer) : null;
      let selected: HTMLElement | null = null;

      if (range && host) {
        const anchorChip = (range.startContainer.parentElement ?? null)?.closest(`.${PLACEHOLDER_CHIP_CLASS}`);
        const focusChip = (range.endContainer.parentElement ?? null)?.closest(`.${PLACEHOLDER_CHIP_CLASS}`);
        if (anchorChip || focusChip) {
          const widened = range.cloneRange();
          widenRangeToChips(widened);
          sel!.removeAllRanges();
          sel!.addRange(widened);
          return; // Fires again for the widened selection.
        }
        const chips = chipsInRange(host, range).filter((c) => range.intersectsNode(c));
        if (!range.collapsed && chips.length === 1 && range.toString().replaceAll('\u200B', '').trim() === chips[0]!.textContent) {
          selected = chips[0]!;
        }
      }

      for (const chip of doc.querySelectorAll(`.${PLACEHOLDER_CHIP_CLASS}.is-selected`)) {
        if (chip !== selected) chip.classList.remove('is-selected');
      }
      selected?.classList.add('is-selected');
      const next =
        selected && host ? { ...targetOf(host), ...chipOccurrence(host, selected) } : null;
      const key = JSON.stringify(next);
      if (key !== reported) {
        reported = key;
        latestHandlers.current.onPlaceholderSelect?.(next);
      }
    };

    // The listeners are installed once per document and call the latest
    // handlers, so re-running this setup never stacks duplicate listeners.
    latestHandlers.current = {
      click: handleClick,
      dragover: handleDragOver,
      drop: handleDrop,
      beforeinput: handleBeforeInput,
      paste: handlePaste,
      mousedown: handleMouseDown,
      selectionchange: handleSelectionChange,
      onPlaceholderSelect,
    };
    if (!wiredDocuments.has(doc)) {
      wiredDocuments.add(doc);
      const h = latestHandlers;
      doc.addEventListener('click', (e) => h.current.click?.(e));
      doc.addEventListener('dragover', (e) => h.current.dragover?.(e));
      doc.addEventListener('drop', (e) => h.current.drop?.(e));
      doc.addEventListener('beforeinput', (e) => h.current.beforeinput?.(e));
      doc.addEventListener('paste', (e) => h.current.paste?.(e));
      doc.addEventListener('mousedown', (e) => h.current.mousedown?.(e));
      doc.addEventListener('selectionchange', () => h.current.selectionchange?.());
    }

    // If in Raw Placeholders mode, make table cells directly editable on canvas.
    // Placeholders inside them become atomic, non-editable chips.
    if (!useSampleData) {
      const cells = doc.querySelectorAll<HTMLElement>('.rx-table-cell');
      cells.forEach((cell) => {
        cell.contentEditable = 'true';
        cell.spellcheck = false;
        protectPlaceholders(cell);
        cell.onblur = () => saveEditable(cell);
      });

      doc.querySelectorAll<HTMLElement>('.rx-heading').forEach((heading) => {
        heading.contentEditable = 'true';
        heading.spellcheck = false;
        protectPlaceholders(heading);
        heading.onblur = () => saveEditable(heading);
      });

      doc.querySelectorAll<HTMLElement>('.rx-paragraph').forEach((paragraph) => {
        paragraph.contentEditable = 'true';
        paragraph.spellcheck = false;
        protectPlaceholders(paragraph);
        paragraph.onblur = () => saveEditable(paragraph);
      });

      // Text fields such as the letterhead's doctor name, qualification,
      // specialization, registration number and logo placeholder, and a
      // placeholder block's value.
      doc.querySelectorAll<HTMLElement>('[data-inline-edit]').forEach((field) => {
        field.contentEditable = 'true';
        field.spellcheck = false;
        protectPlaceholders(field);
        field.onblur = () => saveEditable(field);
      });
    }
  };

  useEffect(() => {
    // Re-apply interactivity whenever DOM changes
    const timer = setTimeout(() => {
      setupIframeInteractivity();
    }, 60);
    return () => clearTimeout(timer);
  }, [compiledHtml, selectedSectionId, activeCellTarget, useSampleData]);

  // Handle PDF Preview generation via backend Puppeteer
  const handleDownloadPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      setPdfError(null);
      const blob = await prescriptionTemplatesApi.generatePreviewPdf({
        html: compiledHtml,
      });

      if (blob instanceof Blob) {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${templateName.toLowerCase().replace(/\s+/g, '_')}_a4_preview.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
      }
    } catch (err: any) {
      console.error('Failed to generate PDF:', err);
      setPdfError(err?.message || 'Failed to generate PDF');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="flex flex-col h-full w-full min-w-0 @container bg-slate-100 text-slate-800 select-none overflow-hidden box-border">
      {/* Top Preview Controls Bar */}
      <div className="h-11 px-2 @[520px]:px-4 bg-(--ui-sidebar-bg) [--ui-focus-ring:#5eead4] border-b border-white/15 flex items-center justify-between gap-1.5 @[520px]:gap-3 shrink-0">
        <div className="flex shrink-0 items-center gap-2">
          <FileText size={15} className="text-blue-300" />
          <span
            className={`hidden text-xs font-bold whitespace-nowrap text-white ${onAddPage ? '@[880px]:inline' : '@[760px]:inline'}`}
          >A4 Canvas Virtual Sheet</span>
          <span className="hidden @[980px]:inline-block whitespace-nowrap px-1.5 py-0.5 rounded text-[10px] bg-white/10 text-slate-300 font-mono">
            210 × 297 mm
          </span>
          {onAddPage && (
            <button
              type="button"
              onClick={onAddPage}
              title="Add a page at the end"
              aria-label="Add page"
              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 text-[11px] font-semibold whitespace-nowrap text-white hover:bg-white/20 cursor-pointer"
            >
              <FilePlus2 size={13} />
              <span className="hidden @[680px]:inline">Add Page</span>
            </button>
          )}
        </div>

        {/* Center Mode Switch */}
        <div className="flex shrink-0 items-center bg-white/10 p-0.5 rounded-lg border border-white/15">
          <button
            type="button"
            onClick={() => setUseSampleData(true)}
            className={`px-2 @[520px]:px-2.5 py-1 text-[11px] rounded-md font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              useSampleData
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <span className="@[620px]:hidden">Sample</span>
            <span className="hidden @[620px]:inline">Sample Patient Data</span>
          </button>
          <button
            type="button"
            onClick={() => setUseSampleData(false)}
            className={`px-2 @[520px]:px-2.5 py-1 text-[11px] rounded-md font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              !useSampleData
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <span className="@[620px]:hidden">Raw</span>
            <span className="hidden @[620px]:inline">Raw Placeholders</span>
          </button>
        </div>

        {/* Right Zoom & PDF actions */}
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex items-center bg-white/10 rounded-lg border border-white/15 px-1">
            <button
              type="button"
              onClick={() => setZoomLevel((prev) => Number((prev - 0.1).toFixed(2)))}
              className="p-1 text-slate-300 hover:text-white cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut size={13} />
            </button>
            <span className="text-[11px] font-mono text-white px-1 min-w-[36px] text-center">
              {Math.round(zoomLevel * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoomLevel((prev) => Number((prev + 0.1).toFixed(2)))}
              className="p-1 text-slate-300 hover:text-white cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn size={13} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setManualZoom(null)}
            className="px-2 py-1 text-[11px] font-medium bg-white/10 hover:bg-white/20 text-white rounded-lg border border-white/15 cursor-pointer"
            title="Fit the sheet to the available width"
          >
            Fit
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={isGeneratingPdf}
            className="h-7.5 px-2 @[680px]:px-3 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Verify real Puppeteer PDF output"
            aria-label="Test PDF"
          >
            {isGeneratingPdf ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Download size={13} />
            )}
            <span className="hidden whitespace-nowrap @[680px]:inline">Test PDF</span>
          </button>
        </div>
      </div>

      {pdfError && (
        <div className="px-4 py-1.5 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs">
          PDF Error: {pdfError}
        </div>
      )}

      {/* Sheet Viewport */}
      <div
        ref={viewportRef}
        className="flex-1 overflow-auto p-3 @[520px]:p-6 flex items-start bg-(--ui-sidebar-bg) [scrollbar-color:#6b818e_transparent]"
      >
        {/* A box the size of the scaled sheet: a transform does not shrink layout, so
            without it the sheet overflows narrow screens and its left edge cannot be
            scrolled to. Auto margins centre it only while it fits. */}
        <div
          className="mx-auto shrink-0"
          style={{
            width: SHEET_WIDTH_PX * zoomLevel,
            height: (sheetHeight ?? SHEET_HEIGHT_PX) * zoomLevel,
          }}
        >
        <div
          style={{
            transform: `scale(${zoomLevel})`,
            transformOrigin: 'top left',
            transition: 'transform 0.15s ease-out',
            width: '210mm',
            minHeight: '297mm',
            backgroundColor: '#ffffff',
            boxShadow: '0 12px 32px -12px rgba(0, 0, 0, 0.45)',
          }}
          className="rounded-xs overflow-hidden shrink-0 border border-slate-300"
        >
          <iframe
            ref={iframeRef}
            onLoad={setupIframeInteractivity}
            title="Prescription Sheet Preview"
            srcDoc={compiledHtml}
            className="w-[210mm] min-h-[297mm] border-none block bg-white"
            style={{ width: '210mm', minHeight: '297mm', height: sheetHeight }}
            sandbox="allow-same-origin"
          />
        </div>
        </div>
      </div>

      {/* Footer Info */}
      <div className="h-7 px-4 border-t border-slate-200 bg-white flex items-center justify-between gap-3 overflow-hidden whitespace-nowrap text-[10px] text-slate-500">
        <span>Render Engine: Headless Print A4 standard</span>
        <span className="hidden font-mono @[620px]:inline">CSS: @page &#123; size: A4 portrait; margin: 0; &#125;</span>
      </div>
    </div>
  );
};
