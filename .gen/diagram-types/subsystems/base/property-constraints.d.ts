import type { PropertySpec, Scalar } from "./notation.ts";
export declare function isCalendarDate(value: string): boolean;
export declare function isTimestamp(value: string): boolean;
export declare function propertyValueError(spec: PropertySpec, value: Scalar): string | undefined;
