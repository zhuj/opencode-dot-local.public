import type { Profile, ViewType } from "./contracts.js";
export declare function getViewTypes(profile: Profile): ViewType[];
export declare function viewTypeFor(profile: Profile, id?: string): ViewType | undefined;
export declare function allowsNodeType(profile: Profile, viewTypeId: string, typeId: string): boolean;
export declare function allowsEdgeType(profile: Profile, viewTypeId: string, typeId: string): boolean;
