import { type NativeSourceDefinition } from "../../../app/source-catalog.ts";
import type { Profile } from "../../contracts.js";
import { type Column } from "../native.js";
export type StructuredIndexRow = Record<string, unknown>;
export type StructuredColumnKind = "text" | "integer" | "number" | "boolean" | "json";
export interface StructuredIndexColumn {
    name: string;
    kind: StructuredColumnKind;
    required?: boolean;
    sourceField?: string;
}
export interface StructuredIndexTable {
    name: string;
    kind: "nodes" | "edges" | "views" | "occurrences" | "sources" | "objects" | "relations" | "issues" | "tasks";
    primaryKey: string[];
    columns: StructuredIndexColumn[];
    system?: string;
    objectType?: string;
}
export declare const baseTables: readonly [StructuredIndexTable, StructuredIndexTable, StructuredIndexTable, StructuredIndexTable, StructuredIndexTable, StructuredIndexTable, StructuredIndexTable, StructuredIndexTable, StructuredIndexTable];
export declare const stateTable: {
    name: string;
    kind: "nodes" | "edges" | "views" | "occurrences" | "sources" | "objects" | "relations" | "issues" | "tasks";
    primaryKey: string[];
    columns: StructuredIndexColumn[];
    system?: string;
    objectType?: string;
};
export declare function sqliteColumn(column: StructuredIndexColumn): Column;
export declare function sha256(value: string): string;
export declare function sqlName(value: string): string;
export declare function diagramTables(profile: Profile, reservedNames: Iterable<string>): StructuredIndexTable[];
interface SourceObjectCatalogEntry {
    system: string;
    definition: NativeSourceDefinition;
    table: StructuredIndexTable;
}
export declare function createSourceObjectCatalog(reservedNames: ReadonlySet<string>, definitions?: readonly NativeSourceDefinition[]): Map<string, SourceObjectCatalogEntry>;
export declare function nestedValue(record: unknown, path: string): unknown;
export declare function projectFields(row: StructuredIndexRow, data: StructuredIndexRow, columns: StructuredIndexColumn[], nested: boolean): StructuredIndexRow;
export {};
