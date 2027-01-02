export type ProgressCreateCell = "title" | "phase" | "statusNote";
export declare function progressCreateCellConstraints(field: ProgressCreateCell): {
    description: string;
    pattern: RegExp;
};
export declare function requireProgressCreateCell(field: ProgressCreateCell, value: unknown): string;
