import { ChevronDown, Copy, Download } from "lucide-react";
import type { CitationStyle, StructuredExportFormat } from "../domain/literature/citation";
import { buttonVariants, cn, UiDropdownMenu, UiDropdownMenuItem } from "@research-assistant/workbench-sdk/ui";
import { CitationStyleSelect } from "./CitationStyleSelect";
import "./LiteratureCitationActions.css";

export function LiteratureCitationActions({ style, onStyleChange, onCopy, onExport }: {
  readonly style: CitationStyle;
  readonly onStyleChange: (style: CitationStyle) => void;
  readonly onCopy: (kind: "citation" | "bibliography") => Promise<void>;
  readonly onExport: (format: StructuredExportFormat) => void;
}): React.JSX.Element {
  const triggerClassName = cn(
    buttonVariants({ variant: "outline", size: "sm" }),
    "literature-citation-trigger",
  );
  return <div className="literature-citation-actions" role="group" aria-label="引用与导出">
    <span className="literature-citation-heading">引用</span>
    <CitationStyleSelect value={style} onChange={onStyleChange} />
    <UiDropdownMenu label="复制引用" className="literature-citation-menu" triggerClassName={triggerClassName} hint portal placement="bottom-end"
      trigger={<><Copy className="literature-citation-icon" size={14} aria-hidden="true" /><ChevronDown className="literature-citation-chevron" size={12} aria-hidden="true" /></>}>
      <UiDropdownMenuItem onClick={() => void onCopy("citation")}>复制文内引用</UiDropdownMenuItem>
      <UiDropdownMenuItem onClick={() => void onCopy("bibliography")}>复制参考文献</UiDropdownMenuItem>
    </UiDropdownMenu>
    <UiDropdownMenu label="导出文献" className="literature-citation-menu" triggerClassName={triggerClassName} hint portal placement="bottom-end"
      trigger={<><Download className="literature-citation-icon" size={14} aria-hidden="true" /><ChevronDown className="literature-citation-chevron" size={12} aria-hidden="true" /></>}>
      <UiDropdownMenuItem onClick={() => onExport("bibtex")}>BibTeX</UiDropdownMenuItem>
      <UiDropdownMenuItem onClick={() => onExport("ris")}>RIS</UiDropdownMenuItem>
      <UiDropdownMenuItem onClick={() => onExport("csl-json")}>CSL JSON</UiDropdownMenuItem>
    </UiDropdownMenu>
  </div>;
}
