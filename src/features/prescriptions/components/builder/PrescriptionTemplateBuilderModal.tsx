import { Modal, message } from 'antd';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Code2,
  FileText,
  LayoutGrid,
  Palette,
  Save,
  SlidersHorizontal,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';

import { DEFAULT_ANNAAMALAI_LOGO_BASE64 } from '../../templates/defaultLogo';
import type {
  PrescriptionTemplate,
  TemplateLayoutConfig,
  TemplateSectionBlock,
  TemplateThemeConfig,
} from '../../types/template';
import {
  BLANK_LAYOUT_CONFIG,
  compileLayoutToHtml,
  DEFAULT_LAYOUT_CONFIG,
  sectionFieldText,
  validateTemplatePlaceholders,
} from '../../utils/compileTemplateLayout';
import { replaceNthPlaceholder } from '../../utils/atomicPlaceholders';
import {
  addPage,
  insertOnPage,
  isPageBreak,
  pageIndexOf,
  removePage,
  splitIntoPages,
} from '../../utils/templatePages';
import { CanvasA4Preview, type CanvasPlaceholderSelection } from './CanvasA4Preview';
import { InsertElementsPalette, type InsertableElementDefinition } from './InsertElementsPalette';
import { PlaceholderPickerPanel } from './PlaceholderPickerPanel';
import { SectionPaletteDrawer } from './SectionPaletteDrawer';
import { SectionPropertyInspector } from './SectionPropertyInspector';

interface PrescriptionTemplateBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  template?: PrescriptionTemplate | null;
  hospitalId?: string | null;
  hospitalName?: string;
  initialMode?: 'default' | 'blank';
  onSave: (payload: {
    id?: string;
    name: string;
    description: string;
    html_content: string;
    layout_config?: TemplateLayoutConfig;
    status: 'ACTIVE' | 'DRAFT';
    hospital_id?: string | null;
  }) => Promise<void>;
  saving?: boolean;
}

function extractHeaderLogoFromHtml(html?: string): string | null {
  if (!html) return null;
  // Match <img ... class="rx-logo..." src="..."
  const match1 = html.match(/<img[^>]*class=["'][^"']*\brx-logo\b[^"']*["'][^>]*src=["']([^"']+)["']/i);
  if (match1 && match1[1]) return match1[1];
  // Match <img ... src="..." ... class="rx-logo..."
  const match2 = html.match(/<img[^>]*src=["']([^"']+)["'][^>]*class=["'][^"']*\brx-logo\b[^"']*["']/i);
  if (match2 && match2[1]) return match2[1];
  // Match header logo inside rx-header-left
  const headerLeftMatch = html.match(/class=["'][^"']*rx-header-left[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  if (headerLeftMatch && headerLeftMatch[1]) {
    const imgMatch = headerLeftMatch[1].match(/<img[^>]*src=["']([^"']+)["']/i);
    if (imgMatch && imgMatch[1]) return imgMatch[1];
  }
  return null;
}

export const PrescriptionTemplateBuilderModal: React.FC<PrescriptionTemplateBuilderModalProps> = ({
  isOpen,
  onClose,
  template,
  hospitalId,
  hospitalName = 'Annaamalai Cancer Center',
  initialMode = 'default',
  onSave,
  saving = false,
}) => {
  // Mode: Visual Studio vs Advanced HTML Code
  const [activeTab, setActiveTab] = useState<'visual' | 'code'>('visual');
  /** Phones and tablets show one studio panel at a time (lg+ shows all three). */
  const [mobilePane, setMobilePane] = useState<'palette' | 'canvas' | 'inspector'>('canvas');
  const [leftSidebarTab, setLeftSidebarTab] = useState<'elements' | 'sections' | 'tokens'>(
    initialMode === 'blank' && !template ? 'elements' : 'sections'
  );

  // Form State
  const [templateName, setTemplateName] = useState<string>('Standard Hospital Prescription');
  const [templateDescription, setTemplateDescription] = useState<string>('Custom hospital A4 prescription layout.');
  const [layoutConfig, setLayoutConfig] = useState<TemplateLayoutConfig>(DEFAULT_LAYOUT_CONFIG);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>('sec_header');
  const [activeCellTarget, setActiveCellTarget] = useState<{ sectionId: string; row: number; col: number } | null>(null);
  const [rawHtml, setRawHtml] = useState<string>('');
  // A placeholder selected on the canvas: inserting a placeholder replaces it.
  const [canvasPlaceholder, setCanvasPlaceholder] = useState<CanvasPlaceholderSelection | null>(null);

  // Initial load or prop change
  useEffect(() => {
    if (template) {
      setTemplateName(template.name || 'Standard Hospital Prescription');
      setTemplateDescription(template.description || 'Custom hospital A4 prescription layout.');
      const baseConfig: TemplateLayoutConfig =
        template.layout_config && template.layout_config.sections
          ? JSON.parse(JSON.stringify(template.layout_config))
          : JSON.parse(JSON.stringify(DEFAULT_LAYOUT_CONFIG));

      // Ensure header logo is preserved from html_content or default Annaamalai asset if not explicitly in layout_config
      const headerSec = baseConfig.sections.find((s) => s.type === 'HEADER_LETTERHEAD');
      if (headerSec && !headerSec.props?.customLogoUrl) {
        const extracted = extractHeaderLogoFromHtml(template.html_content);
        if (extracted) {
          headerSec.props = { ...headerSec.props, customLogoUrl: extracted };
        } else if (!hospitalName || hospitalName.toLowerCase().includes('annaamalai')) {
          headerSec.props = { ...headerSec.props, customLogoUrl: DEFAULT_ANNAAMALAI_LOGO_BASE64 };
        }
      }

      setLayoutConfig(baseConfig);
      setRawHtml(template.html_content || compileLayoutToHtml(baseConfig));
      setSelectedSectionId(baseConfig.sections[0]?.id || null);
      setLeftSidebarTab('sections');
    } else if (initialMode === 'blank') {
      // Option B: Create New Template from Scratch (completely blank A4 canvas)
      setTemplateName(`${hospitalName} Custom Template`);
      setTemplateDescription(`Blank prescription canvas for ${hospitalName}`);
      const blankConfig: TemplateLayoutConfig = JSON.parse(JSON.stringify(BLANK_LAYOUT_CONFIG));
      setLayoutConfig(blankConfig);
      setRawHtml(compileLayoutToHtml(blankConfig));
      setSelectedSectionId(null);
      setLeftSidebarTab('elements');
    } else {
      // Option A: Edit Default Template
      setTemplateName(`${hospitalName} Prescription`);
      setTemplateDescription(`A4 prescription layout for ${hospitalName}`);
      const baseConfig: TemplateLayoutConfig = JSON.parse(JSON.stringify(DEFAULT_LAYOUT_CONFIG));
      if (!hospitalName || hospitalName.toLowerCase().includes('annaamalai')) {
        const headerSec = baseConfig.sections.find((s) => s.type === 'HEADER_LETTERHEAD');
        if (headerSec && !headerSec.props?.customLogoUrl) {
          headerSec.props = { ...headerSec.props, customLogoUrl: DEFAULT_ANNAAMALAI_LOGO_BASE64 };
        }
      }
      setLayoutConfig(baseConfig);
      setRawHtml(compileLayoutToHtml(baseConfig));
      setSelectedSectionId(baseConfig.sections[0]?.id || 'sec_header');
      setLeftSidebarTab('sections');
    }
  }, [template, hospitalName, isOpen, initialMode]);

  // When visual layout changes, compile to raw HTML
  const handleUpdateLayout = (newConfig: TemplateLayoutConfig) => {
    setLayoutConfig(newConfig);
    const compiled = compileLayoutToHtml(newConfig);
    setRawHtml(compiled);
  };

  // Section operations
  const handleToggleSection = (sectionId: string) => {
    const updatedSections = layoutConfig.sections.map((s) =>
      s.id === sectionId ? { ...s, enabled: !s.enabled } : s
    );
    handleUpdateLayout({ ...layoutConfig, sections: updatedSections });
  };

  const handleMoveSection = (sectionId: string, direction: 'up' | 'down') => {
    const sorted = [...layoutConfig.sections].sort((a, b) => a.order - b.order);
    const index = sorted.findIndex((s) => s.id === sectionId);
    if (index === -1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sorted.length) return;

    const current = sorted[index];
    const target = sorted[targetIndex];
    if (!current || !target) return;

    // Swap order
    const currentOrder = current.order;
    current.order = target.order;
    target.order = currentOrder;

    handleUpdateLayout({ ...layoutConfig, sections: sorted });
  };

  const handleSectionPropsChange = (sectionId: string, props: Record<string, any>) => {
    const updatedSections = layoutConfig.sections.map((s) =>
      s.id === sectionId ? { ...s, props: { ...s.props, ...props } } : s
    );
    handleUpdateLayout({ ...layoutConfig, sections: updatedSections });
  };

  const handleThemeChange = (partialTheme: Partial<TemplateThemeConfig>) => {
    const updatedTheme = { ...layoutConfig.theme, ...partialTheme };
    handleUpdateLayout({ ...layoutConfig, theme: updatedTheme });
  };

  /** New blocks go on the page being worked on (the last one when nothing is selected). */
  const insertBlock = (block: TemplateSectionBlock, nearId = selectedSectionId) => {
    handleUpdateLayout({
      ...layoutConfig,
      sections: insertOnPage(layoutConfig.sections, block, nearId),
    });
    setSelectedSectionId(block.id);
  };

  const handleAddPage = () => {
    const id = `sec_page_${Date.now()}`;
    handleUpdateLayout({ ...layoutConfig, sections: addPage(layoutConfig.sections, id) });
    setSelectedSectionId(id);
    setActiveCellTarget(null);
  };

  const handleDeletePage = (pageId: string) => {
    const index = pageIndexOf(layoutConfig.sections, pageId);
    const page = splitIntoPages(layoutConfig.sections)[index];
    if (index < 1 || !page) return;
    const remove = () => {
      handleUpdateLayout({ ...layoutConfig, sections: removePage(layoutConfig.sections, pageId) });
      setSelectedSectionId(null);
      setActiveCellTarget(null);
    };
    const count = page.sections.length;
    if (count === 0) {
      remove();
      return;
    }
    Modal.confirm({
      title: `Delete page ${index + 1}?`,
      content: `${count === 1 ? 'The element' : `All ${count} elements`} on this page will be deleted too.`,
      okText: 'Delete page',
      okButtonProps: { danger: true },
      onOk: remove,
    });
  };

  const handleAddImageSection = () => {
    const newBlock: TemplateSectionBlock = {
      id: `sec_image_${Date.now()}`,
      type: 'CUSTOM_IMAGE',
      title: 'Custom Image Block',
      enabled: true,
      order: layoutConfig.sections.length + 1,
      props: {
        imageUrl: '',
        altText: 'Prescription Image',
        width: '60mm',
        height: 'auto',
        alignment: 'center',
        objectFit: 'contain',
        maintainAspectRatio: true,
      },
    };
    insertBlock(newBlock);
  };

  const handleInsertElement = (def: InsertableElementDefinition) => {
    const newId = `sec_${def.type.toLowerCase()}_${Date.now()}`;
    const newBlock: TemplateSectionBlock = {
      id: newId,
      type: def.type,
      title: def.title,
      enabled: true,
      order: layoutConfig.sections.length + 1,
      props: JSON.parse(JSON.stringify(def.defaultProps || {})),
    };

    if (def.type === 'HEADER_LETTERHEAD') {
      if (!newBlock.props.customLogoUrl && (!hospitalName || hospitalName.toLowerCase().includes('annaamalai'))) {
        newBlock.props.customLogoUrl = DEFAULT_ANNAAMALAI_LOGO_BASE64;
      }
    }

    insertBlock(newBlock);
  };

  const handleDuplicateSection = (sectionId: string) => {
    const sorted = [...layoutConfig.sections].sort((a, b) => a.order - b.order);
    const index = sorted.findIndex((s) => s.id === sectionId);
    if (index === -1) return;

    const source = sorted[index];
    if (!source) return;
    const newId = `sec_${source.type.toLowerCase()}_copy_${Date.now()}`;
    const duplicatedBlock: TemplateSectionBlock = {
      id: newId,
      type: source.type,
      title: `${source.title} (Copy)`,
      enabled: source.enabled,
      order: source.order + 1,
      props: JSON.parse(JSON.stringify(source.props || {})),
    };

    sorted.splice(index + 1, 0, duplicatedBlock);
    const reordered = sorted.map((s, idx) => ({ ...s, order: idx + 1 }));
    handleUpdateLayout({ ...layoutConfig, sections: reordered });
    setSelectedSectionId(newId);
  };

  const handleDeleteSection = (sectionId: string) => {
    if (layoutConfig.sections.some((s) => s.id === sectionId && isPageBreak(s))) {
      handleDeletePage(sectionId);
      return;
    }
    const newSections = [...layoutConfig.sections]
      .sort((a, b) => a.order - b.order)
      .filter((s) => s.id !== sectionId)
      .map((s, idx) => ({ ...s, order: idx + 1 }));
    handleUpdateLayout({ ...layoutConfig, sections: newSections });
    if (selectedSectionId === sectionId) {
      setSelectedSectionId(newSections[0]?.id || null);
    }
  };

  const handleUpdateTableCell = (sectionId: string, row: number, col: number, value: string) => {
    const section = layoutConfig.sections.find((s) => s.id === sectionId);
    if (!section) return;
    const rows = Number(section.props?.rows) || 3;
    const cols = Number(section.props?.columns) || 3;
    const currentData = Array.isArray(section.props?.data) ? [...section.props.data] : [];
    while (currentData.length < rows) {
      currentData.push(Array.from({ length: cols }, () => ''));
    }
    const updatedRow = [...(currentData[row] || Array.from({ length: cols }, () => ''))];
    while (updatedRow.length < cols) updatedRow.push('');
    updatedRow[col] = value;
    currentData[row] = updatedRow;
    handleSectionPropsChange(sectionId, { data: currentData });
  };

  const handleUpdateSectionField = (sectionId: string, field: string, value: string) => {
    handleSectionPropsChange(sectionId, { [field]: value });
  };

  /** Replace the placeholder selected on the canvas with `token`. False if it is gone. */
  const replaceCanvasPlaceholder = (sel: CanvasPlaceholderSelection, token: string): boolean => {
    const section = layoutConfig.sections.find((s) => s.id === sel.sectionId);
    if (!section) return false;
    if (sel.row !== undefined && sel.col !== undefined) {
      const data: unknown = section.props?.data;
      const rowData: unknown = Array.isArray(data) ? data[sel.row] : undefined;
      const value: unknown = Array.isArray(rowData) ? rowData[sel.col] : undefined;
      const cell = typeof value === 'string' ? value : '';
      const next = replaceNthPlaceholder(cell, sel.token, sel.occurrence, token);
      if (next === null) return false;
      handleUpdateTableCell(sel.sectionId, sel.row, sel.col, next);
    } else if (sel.field) {
      // The field's text as shown, including a letterhead line still at its default.
      const current = sectionFieldText(section, sel.field);
      const next = replaceNthPlaceholder(current, sel.token, sel.occurrence, token);
      if (next === null) return false;
      handleSectionPropsChange(sel.sectionId, { [sel.field]: next });
    } else {
      return false;
    }
    message.success(`Replaced ${sel.token} with ${token}`);
    return true;
  };

  const insertPlaceholderBlock = (token: string, nearId = selectedSectionId) => {
    insertBlock(
      {
        id: `sec_dyn_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        type: 'PLACEHOLDER_BLOCK',
        title: `Variable: ${token}`,
        enabled: true,
        order: layoutConfig.sections.length + 1,
        props: { token, prefix: '', boldValue: true, fontSize: '11px', alignment: 'left' },
      },
      nearId,
    );
    message.success(`Inserted ${token} as new placeholder block on canvas`);
  };

  const handleInsertToken = (token: string) => {
    if (canvasPlaceholder) {
      const sel = canvasPlaceholder;
      setCanvasPlaceholder(null);
      if (replaceCanvasPlaceholder(sel, token)) return;
    }
    const currentSec = layoutConfig.sections.find((s) => s.id === selectedSectionId);

    if (currentSec?.type === 'TABLE') {
      const row =
        activeCellTarget?.sectionId === currentSec.id ? (activeCellTarget.row ?? 0) : 0;
      const col =
        activeCellTarget?.sectionId === currentSec.id ? (activeCellTarget.col ?? 0) : 0;
      const rows = Number(currentSec.props?.rows) || 3;
      const cols = Number(currentSec.props?.columns) || 3;
      const currentData = Array.isArray(currentSec.props?.data) ? [...currentSec.props.data] : [];
      while (currentData.length < rows) {
        currentData.push(Array.from({ length: cols }, () => ''));
      }
      const updatedRow = [...(currentData[row] || Array.from({ length: cols }, () => ''))];
      while (updatedRow.length < cols) updatedRow.push('');
      const currentVal = updatedRow[col] || '';
      updatedRow[col] = currentVal ? `${currentVal} ${token}` : token;
      currentData[row] = updatedRow;
      handleSectionPropsChange(currentSec.id, { data: currentData });
      setActiveCellTarget({ sectionId: currentSec.id, row, col });
      message.success(`Inserted ${token} into Table [Row ${row + 1}, Col ${col + 1}]`);
    } else if (currentSec?.type === 'HEADING') {
      const currentVal = currentSec.props?.text || '';
      const newVal = currentVal ? `${currentVal} ${token}` : token;
      handleSectionPropsChange(currentSec.id, { text: newVal });
      message.success(`Inserted ${token} into Heading`);
    } else if (currentSec?.type === 'PARAGRAPH') {
      const currentVal = currentSec.props?.content || '';
      const newVal = currentVal ? `${currentVal} ${token}` : token;
      handleSectionPropsChange(currentSec.id, { content: newVal });
      message.success(`Inserted ${token} into Paragraph`);
    } else if (currentSec?.type === 'PLACEHOLDER_BLOCK') {
      handleSectionPropsChange(currentSec.id, { token, label: token.replace(/[{}]/g, '') });
      message.success(`Updated Dynamic Placeholder to ${token}`);
    } else {
      // If no editable element is selected, insert as new dynamic text element
      insertPlaceholderBlock(token);
    }
  };

  const handleDropToken = (
    token: string,
    target: { sectionId: string; field?: string; row?: number; col?: number }
  ) => {
    if (target.sectionId && target.row !== undefined && target.col !== undefined) {
      setSelectedSectionId(target.sectionId);
      setActiveCellTarget({ sectionId: target.sectionId, row: target.row, col: target.col });
      const section = layoutConfig.sections.find((s) => s.id === target.sectionId);
      if (section) {
        const rows = Number(section.props?.rows) || 3;
        const cols = Number(section.props?.columns) || 3;
        const currentData = Array.isArray(section.props?.data) ? [...section.props.data] : [];
        while (currentData.length < rows) currentData.push(Array.from({ length: cols }, () => ''));
        const updatedRow = [...(currentData[target.row] || Array.from({ length: cols }, () => ''))];
        while (updatedRow.length < cols) updatedRow.push('');
        const cur = updatedRow[target.col] || '';
        updatedRow[target.col] = cur ? `${cur} ${token}` : token;
        currentData[target.row] = updatedRow;
        handleSectionPropsChange(target.sectionId, { data: currentData });
        message.success(`Dropped ${token} into Table [Row ${target.row + 1}, Col ${target.col + 1}]`);
      }
    } else if (target.sectionId && target.field) {
      setSelectedSectionId(target.sectionId);
      const section = layoutConfig.sections.find((s) => s.id === target.sectionId);
      if (section) {
        const cur = sectionFieldText(section, target.field);
        handleSectionPropsChange(target.sectionId, {
          [target.field]: cur ? `${cur} ${token}` : token,
        });
        message.success(`Dropped ${token} into ${target.field}`);
      }
    } else if (
      splitIntoPages(layoutConfig.sections).some((p) => p.id === target.sectionId)
    ) {
      // Dropped on a page's empty space: a new block on that page.
      insertPlaceholderBlock(token, target.sectionId);
    } else {
      handleInsertToken(token);
    }
  };

  // Linter check on raw HTML
  const linterResult = validateTemplatePlaceholders(rawHtml);

  // Save handler
  const handlePerformSave = async (status: 'ACTIVE' | 'DRAFT') => {
    await onSave({
      ...(template?.id ? { id: template.id } : {}),
      name: templateName,
      description: templateDescription,
      html_content: rawHtml,
      layout_config: layoutConfig,
      status,
      hospital_id: hospitalId || template?.hospital_id || null,
    });
  };

  const foundSection = layoutConfig.sections.find((s) => s.id === selectedSectionId) || null;
  const selectedSection =
    foundSection && isPageBreak(foundSection)
      ? { ...foundSection, title: `Page ${pageIndexOf(layoutConfig.sections, foundSection.id) + 1}` }
      : foundSection;

  return (
    <Modal
      open={isOpen}
      onCancel={onClose}
      footer={null}
      closable={false}
      width="100vw"
      style={{ top: 0, margin: 0, padding: 0, maxWidth: '100vw' }}
      className="rx-template-builder-modal ui-theme-teal !p-0 !m-0 !max-w-full !w-full"
      styles={{
        wrapper: { overflow: 'hidden', padding: 0 },
        container: {
          padding: 0,
          margin: 0,
          borderRadius: 0,
          height: '100dvh',
          width: '100vw',
          maxWidth: '100vw',
          maxHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxSizing: 'border-box',
        },
        body: {
          padding: 0,
          margin: 0,
          height: '100dvh',
          width: '100%',
          maxWidth: '100%',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          flex: 1,
          boxSizing: 'border-box',
        },
      }}
      destroyOnHidden
    >
      <div className="flex flex-col h-full w-full bg-white text-slate-800 overflow-hidden font-sans select-none">
        {/* Top Studio Control Bar */}
        <header className="min-h-14 px-2 py-2 sm:px-4 bg-(--ui-sidebar-bg) [--ui-focus-ring:#5eead4] border-b border-white/15 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 shrink-0 z-30">
          {/* Left info & Title */}
          <div className="flex flex-1 items-center gap-2 sm:gap-3 min-w-0 md:flex-none">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Builder"
              className="shrink-0 p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Close Builder"
            >
              <ArrowLeft size={18} />
            </button>

            <div className="w-px h-6 bg-white/20 hidden sm:block" />

            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="Template Title"
                className="w-full max-w-xs text-sm font-bold text-white placeholder:text-slate-400 bg-transparent border-b border-transparent hover:border-white/40 focus:border-blue-300 focus:outline-none px-1 py-0.5 rounded truncate"
              />
              <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-300 min-w-0 overflow-hidden">
                <span className="truncate">{hospitalName}</span>
                {template?.version && (
                  <span className="shrink-0 px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 font-mono font-semibold">
                    v{template.version}
                  </span>
                )}
                <span
                  className={`hidden md:inline px-1.5 py-0.2 rounded text-[10px] font-bold tracking-wide uppercase whitespace-nowrap ${
                    initialMode === 'blank' && (!template || template.status === 'DRAFT')
                      ? 'bg-slate-100 text-slate-700 border border-slate-200'
                      : 'bg-blue-50 text-blue-700 border border-blue-200'
                  }`}
                >
                  {initialMode === 'blank' ? 'BLANK CANVAS MODE' : 'DEFAULT TEMPLATE MODE'}
                </span>
                <span
                  className={`shrink-0 px-1.5 py-0.2 rounded text-[10px] font-bold tracking-wide uppercase whitespace-nowrap ${
                    template?.status === 'ACTIVE'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {template?.status || 'NEW DRAFT'}
                </span>
              </div>
            </div>
          </div>

          {/* Center Mode Switch */}
          <div className="order-last flex w-full items-center bg-white/10 p-0.5 rounded-lg border border-white/15 shrink-0 sm:order-none sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('visual')}
              className={`flex-1 justify-center sm:flex-none px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'visual'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Palette size={14} />
              <span>Visual Studio</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('code')}
              className={`flex-1 justify-center sm:flex-none px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'code'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Code2 size={14} />
              <span>Advanced HTML</span>
            </button>
          </div>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handlePerformSave('DRAFT')}
              disabled={saving}
              aria-label="Save Draft"
              title="Save Draft"
              className="h-9 w-9 justify-center md:h-8 md:w-auto px-0 md:px-3.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/20 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save size={14} />
              <span className="hidden md:inline">Save Draft</span>
            </button>

            <button
              type="button"
              onClick={() => void handlePerformSave('ACTIVE')}
              disabled={saving || !linterResult.isValid}
              aria-label="Activate Template"
              className="h-9 w-9 justify-center md:h-8 md:w-auto px-0 md:px-4 rounded-lg border border-blue-400/50 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
              title={
                !linterResult.isValid
                  ? 'Missing mandatory clinical tokens'
                  : 'Activate for consulting doctors'
              }
            >
              <CheckCircle2 size={14} />
              <span className="hidden md:inline">Activate Template</span>
            </button>
          </div>
        </header>

        {/* Linter warnings banner if missing mandatory tokens */}
        {!linterResult.isValid && (
          <div className="bg-amber-50 border-b border-amber-200 px-3 sm:px-4 py-1.5 flex items-start sm:items-center gap-2 text-amber-900 text-xs">
            <AlertTriangle size={14} className="text-amber-600 shrink-0" />
            <span>
              <strong>Warning:</strong> Missing required placeholders:{' '}
              {linterResult.missingMandatory.join(', ')}. Please restore them before activating.
            </span>
          </div>
        )}

        {/* Studio Body: Three-Panel Layout */}
        <div className="flex-1 flex min-h-0 min-w-0 w-full overflow-hidden relative">
          {activeTab === 'visual' ? (
            <>
              {/* Left Pane: Sections & Tokens Palette (288px - 320px) */}
              <aside className={`${mobilePane === 'palette' ? 'flex' : 'hidden'} lg:flex w-full lg:w-64 xl:w-80 shrink-0 flex-col h-full min-h-0 min-w-0 bg-white text-slate-800 lg:border-r border-slate-200 overflow-hidden z-10 box-border`}>
                {/* Tab Switcher */}
                <div className="flex items-center border-b border-slate-200 bg-slate-50 shrink-0">
                  <button
                    type="button"
                    onClick={() => setLeftSidebarTab('elements')}
                    className={`flex-1 py-2 text-[11px] font-bold text-center border-b-2 cursor-pointer transition-colors ${
                      leftSidebarTab === 'elements'
                        ? 'border-blue-600 text-blue-600 bg-white'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    + Elements
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftSidebarTab('sections')}
                    className={`flex-1 py-2 text-[11px] font-bold text-center border-b-2 cursor-pointer transition-colors ${
                      leftSidebarTab === 'sections'
                        ? 'border-blue-600 text-blue-600 bg-white'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Layers ({layoutConfig.sections.filter((s) => !isPageBreak(s)).length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftSidebarTab('tokens')}
                    className={`flex-1 py-2 text-[11px] font-bold text-center border-b-2 cursor-pointer transition-colors ${
                      leftSidebarTab === 'tokens'
                        ? 'border-blue-600 text-blue-600 bg-white'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Placeholders
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-hidden">
                  {leftSidebarTab === 'elements' ? (
                    <InsertElementsPalette
                      onInsertElement={(def) => {
                        handleInsertElement(def);
                        setMobilePane('canvas');
                      }}
                    />
                  ) : leftSidebarTab === 'sections' ? (
                    <SectionPaletteDrawer
                      sections={layoutConfig.sections}
                      selectedSectionId={selectedSectionId}
                      onSelectSection={(id) => {
                        setSelectedSectionId(id);
                        setMobilePane('inspector');
                      }}
                      onToggleSection={handleToggleSection}
                      onMoveSection={handleMoveSection}
                      onAddImageSection={handleAddImageSection}
                      onDeleteSection={handleDeleteSection}
                      onDuplicateSection={handleDuplicateSection}
                      onAddPage={handleAddPage}
                      onOpenInsertTab={() => setLeftSidebarTab('elements')}
                    />
                  ) : (
                    <PlaceholderPickerPanel
                      onInsertToken={(token) => {
                        handleInsertToken(token);
                        setMobilePane('canvas');
                      }}
                    />
                  )}
                </div>
              </aside>

              {/* Center Canvas: Live A4 Virtual Sheet */}
              <main className={`${mobilePane === 'canvas' ? 'flex' : 'hidden'} lg:flex flex-1 flex-col min-w-0 min-h-0 h-full overflow-hidden bg-slate-100 relative z-0 box-border`}>
                <CanvasA4Preview
                  htmlContent={rawHtml}
                  templateName={templateName}
                  selectedSectionId={selectedSectionId}
                  activeCellTarget={activeCellTarget}
                  onSelectSection={(secId, cell) => {
                    setSelectedSectionId(secId);
                    if (cell) {
                      setActiveCellTarget({ sectionId: secId, row: cell.row, col: cell.col });
                    }
                  }}
                  onUpdateTableCell={handleUpdateTableCell}
                  onAddPage={handleAddPage}
                  onUpdateSectionField={handleUpdateSectionField}
                  onDropToken={handleDropToken}
                  onPlaceholderSelect={setCanvasPlaceholder}
                />
              </main>

              {/* Right Pane: Property & Styling Inspector (320px - 368px) */}
              <aside className={`${mobilePane === 'inspector' ? 'flex' : 'hidden'} lg:flex w-full lg:w-80 xl:w-92 shrink-0 flex-col h-full min-h-0 min-w-0 bg-white text-slate-800 lg:border-l border-slate-200 overflow-hidden z-10 box-border`}>
                <SectionPropertyInspector
                  layoutConfig={layoutConfig}
                  selectedSection={selectedSection}
                  hospitalId={hospitalId}
                  onChangeTheme={handleThemeChange}
                  onChangeSectionProps={handleSectionPropsChange}
                  onDeleteSection={handleDeleteSection}
                  onDuplicateSection={handleDuplicateSection}
                  activeCellTarget={activeCellTarget}
                  onSelectCell={setActiveCellTarget}
                  onInsertToken={handleInsertToken}
                />
              </aside>
            </>
          ) : (
            /* Advanced Code Mode */
            <div className="flex-1 flex flex-col lg:flex-row h-full min-w-0">
              {/* Left Code Editor */}
              <div className="w-full h-1/2 lg:w-1/2 lg:h-full min-h-0 flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200 bg-white">
                <div className="h-11 shrink-0 px-3 sm:px-4 bg-(--ui-sidebar-bg) [--ui-focus-ring:#5eead4] border-b border-white/15 flex items-center justify-between gap-2 text-xs text-slate-300">
                  <div className="flex items-center gap-1.5">
                    <Code2 size={14} className="text-blue-300" />
                    <span className="font-bold whitespace-nowrap text-white">HTML &amp; CSS Source</span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-300">
                    {rawHtml.length} bytes
                  </span>
                </div>
                <textarea
                  value={rawHtml}
                  onChange={(e) => setRawHtml(e.target.value)}
                  className="flex-1 min-h-0 p-3 sm:p-4 font-mono text-xs text-slate-800 bg-slate-50 focus:outline-none resize-none leading-relaxed selection:bg-blue-200"
                  spellCheck={false}
                />
              </div>

              {/* Right Live Canvas */}
              <div className="w-full h-1/2 lg:w-1/2 lg:h-full min-h-0 overflow-hidden">
                <CanvasA4Preview htmlContent={rawHtml} templateName={templateName} />
              </div>
            </div>
          )}
        </div>

        {/* Phones / tablets: one studio panel at a time */}
        {activeTab === 'visual' && (
          <nav
            className="lg:hidden shrink-0 grid grid-cols-3 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]"
            aria-label="Studio panels"
          >
            {(
              [
                { key: 'palette', label: 'Elements', icon: <LayoutGrid size={18} /> },
                { key: 'canvas', label: 'Canvas', icon: <FileText size={18} /> },
                { key: 'inspector', label: 'Properties', icon: <SlidersHorizontal size={18} /> },
              ] as const
            ).map((pane) => (
              <button
                key={pane.key}
                type="button"
                onClick={() => setMobilePane(pane.key)}
                aria-pressed={mobilePane === pane.key}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                  mobilePane === pane.key
                    ? 'text-blue-700 bg-blue-50/60'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {pane.icon}
                <span>{pane.label}</span>
                {pane.key === 'inspector' && selectedSectionId && mobilePane !== 'inspector' && (
                  <span
                    className="absolute top-2 right-[calc(50%-18px)] h-2 w-2 rounded-full bg-blue-600"
                    aria-label="A section is selected"
                  />
                )}
              </button>
            ))}
          </nav>
        )}
      </div>
    </Modal>
  );
};
