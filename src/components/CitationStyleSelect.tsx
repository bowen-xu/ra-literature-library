import { UiSelect, type UiSelectOption } from "@research-assistant/workbench-sdk/ui";
import type { CitationStyle } from "../domain/literature/citation";

const options: readonly UiSelectOption<CitationStyle>[] = [
  { value: "apa", label: "APA" },
  { value: "nature", label: "Nature" },
  { value: "ieee", label: "IEEE" },
];

/** Citation style picker owned by the literature plugin. */
export function CitationStyleSelect({ value, onChange }: {
  readonly value: CitationStyle;
  readonly onChange: (value: CitationStyle) => void;
}): React.JSX.Element {
  return (
    <UiSelect
      label="引用样式"
      size="sm"
      placement="bottom-end"
      value={value}
      onValueChange={onChange}
      options={options}
      className="literature-citation-menu"
      triggerClassName="citation-style-select"
    />
  );
}
