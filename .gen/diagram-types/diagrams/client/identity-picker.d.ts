import { type IdentityChoice, type IdentityProvider } from "./identity-picker-model.js";
import "./identity-picker.css";
export interface IdentityPickerOptions {
    title: string;
    description?: string;
    provider: IdentityProvider;
    selected?: IdentityChoice[];
    multiple?: boolean;
    allowEmpty?: boolean;
    actionLabel?: string;
    trigger?: HTMLElement;
}
/** A bounded, keyboard-operable picker that never turns a typed label into a new identity. */
export declare function pickIdentity(options: IdentityPickerOptions): Promise<IdentityChoice[] | undefined>;
