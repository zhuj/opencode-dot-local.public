/** Inline stroke icons in the same 24x24 style as the panel toggles in index.html. */
export declare function svgIcon(paths: readonly string[]): SVGElement;
export declare const plusIcon: () => SVGElement;
export declare const searchIcon: () => SVGElement;
export declare const newWindowIcon: () => SVGElement;
export declare const trashIcon: () => SVGElement;
/** Turn an existing button into an icon-only button with a matching label and title. */
export declare function iconButton(target: HTMLButtonElement, label: string, icon: SVGElement, className?: string): HTMLButtonElement;
