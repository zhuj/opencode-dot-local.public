/** Search names, never IDs, descriptions or hierarchy labels. */
export function optionNameMatches(title: string, query: string): boolean {
  return title.normalize("NFC").toLowerCase().includes(query.trim().normalize("NFC").toLowerCase());
}

export interface NamedSelectOption {
  index: number;
  value: string;
  title: string;
  detail?: string;
  path: string[];
  disabled: boolean;
}

export function matchingSelectOptions(
  options: readonly NamedSelectOption[],
  query: string,
): NamedSelectOption[] {
  return options.filter((option) => optionNameMatches(option.title, query));
}

/** Snapshot actual options on open; owners may replace them or assign .value directly. */
export function readSelectOptions(select: HTMLSelectElement): NamedSelectOption[] {
  return [...select.options].flatMap((option, index) => {
    const group =
      option.parentElement instanceof HTMLOptGroupElement ? option.parentElement : undefined;
    if (option.hidden || group?.hidden) return [];
    let path: string[] = group ? [group.label] : [];
    try {
      const parsed: unknown = JSON.parse(
        option.dataset.optionPath ?? group?.dataset.optionPath ?? "null",
      );
      if (Array.isArray(parsed) && parsed.every((value) => typeof value === "string"))
        path = parsed;
    } catch {
      /* A foreign option's data attribute cannot break the picker. */
    }
    return [
      {
        index,
        value: option.value,
        title: option.dataset.optionTitle ?? option.label,
        ...(option.dataset.optionDetail ? { detail: option.dataset.optionDetail } : {}),
        path,
        disabled: option.disabled || !!group?.disabled,
      },
    ];
  });
}
