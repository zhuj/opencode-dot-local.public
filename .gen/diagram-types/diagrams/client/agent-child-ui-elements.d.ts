export declare function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K];
export declare function button(text: string, action: () => void | Promise<void>): HTMLButtonElement;
