import type { Operation } from "../contracts.js";
interface DemoSample {
    id: string;
    name: string;
    profileId: string;
    operations: Operation[];
}
export declare const safeDemoSamples: DemoSample[];
export {};
