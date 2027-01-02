import "./information-ui.css";
import type { HelpContent } from "../type-help.js";
type Content = HelpContent | (() => HelpContent);
interface InformationOptions {
    preview?: () => HTMLElement | SVGElement;
    container?: HTMLElement;
}
export declare function closeTransientInformation(): void;
export declare function hasPinnedInformation(container?: HTMLElement): boolean;
/** Call when a modal owner is explicitly closed or its original request is canceled. */
export declare function disposeInformation(container: HTMLElement): void;
/** Attach deferred hover and keyboard-focus help to an existing control. */
export declare function attachInformation(target: HTMLElement, content: Content, options?: InformationOptions): void;
/** Create an independent help control whose panel closes through its toggle or close button. */
export declare function informationButton(content: Content, options?: InformationOptions & {
    label?: string;
}): HTMLButtonElement;
/** Keep short explanations on the heading instead of reserving a paragraph in the form. */
export declare function sectionHeading(title: string, summary: string, tag?: "h2" | "h3" | "legend"): HTMLHeadingElement | HTMLLegendElement;
export {};
