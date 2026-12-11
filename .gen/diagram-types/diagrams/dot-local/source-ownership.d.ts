/** The diagram journal cannot claim native Markdown, caches, or runtime settings outside its manifest. */
export declare const ownsDiagramSource: (filename: string) => boolean;
/** A project journal may publish child presentation without claiming child native records. */
export declare function ownsProjectModelSource(filename: string): boolean;
