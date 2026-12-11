import { z } from "zod";
export declare const maximumViewSources = 32;
export declare const maximumViewFilters = 32;
export declare const maximumViewSourceExpression = 65536;
export declare const viewFilterSchema: z.ZodObject<{
    field: z.ZodEnum<{
        expression: "expression";
        flex: "flex";
        id: "id";
        metadata: "metadata";
        properties: "properties";
        tags: "tags";
        text: "text";
        title: "title";
        type: "type";
    }>;
    path: z.ZodOptional<z.ZodArray<z.ZodString>>;
    operator: z.ZodEnum<{
        contains: "contains";
        equals: "equals";
        exists: "exists";
        gt: "gt";
        gte: "gte";
        lt: "lt";
        lte: "lte";
        matches: "matches";
        notContains: "notContains";
        notEquals: "notEquals";
        notExists: "notExists";
    }>;
    value: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>;
    caseSensitive: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const viewSourceSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodOptional<z.ZodString>;
    viewTypeId: z.ZodOptional<z.ZodString>;
    enabled: z.ZodOptional<z.ZodBoolean>;
    nodeFilters: z.ZodOptional<z.ZodArray<z.ZodObject<{
        field: z.ZodEnum<{
            expression: "expression";
            flex: "flex";
            id: "id";
            metadata: "metadata";
            properties: "properties";
            tags: "tags";
            text: "text";
            title: "title";
            type: "type";
        }>;
        path: z.ZodOptional<z.ZodArray<z.ZodString>>;
        operator: z.ZodEnum<{
            contains: "contains";
            equals: "equals";
            exists: "exists";
            gt: "gt";
            gte: "gte";
            lt: "lt";
            lte: "lte";
            matches: "matches";
            notContains: "notContains";
            notEquals: "notEquals";
            notExists: "notExists";
        }>;
        value: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>;
        caseSensitive: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>>>;
    edgeFilters: z.ZodOptional<z.ZodArray<z.ZodObject<{
        field: z.ZodEnum<{
            expression: "expression";
            flex: "flex";
            id: "id";
            metadata: "metadata";
            properties: "properties";
            tags: "tags";
            text: "text";
            title: "title";
            type: "type";
        }>;
        path: z.ZodOptional<z.ZodArray<z.ZodString>>;
        operator: z.ZodEnum<{
            contains: "contains";
            equals: "equals";
            exists: "exists";
            gt: "gt";
            gte: "gte";
            lt: "lt";
            lte: "lte";
            matches: "matches";
            notContains: "notContains";
            notEquals: "notEquals";
            notExists: "notExists";
        }>;
        value: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>;
        caseSensitive: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>>>;
    expression: z.ZodOptional<z.ZodString>;
    recipe: z.ZodOptional<z.ZodObject<{
        id: z.ZodString;
        version: z.ZodNumber;
        parameters: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodArray<z.ZodString>, z.ZodNull]>>, unknown>;
        nodeTypeIds: z.ZodArray<z.ZodString>;
        edgeTypeIds: z.ZodArray<z.ZodString>;
        queryDigest: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const viewSourcesSchema: z.ZodArray<z.ZodObject<{
    id: z.ZodString;
    name: z.ZodOptional<z.ZodString>;
    viewTypeId: z.ZodOptional<z.ZodString>;
    enabled: z.ZodOptional<z.ZodBoolean>;
    nodeFilters: z.ZodOptional<z.ZodArray<z.ZodObject<{
        field: z.ZodEnum<{
            expression: "expression";
            flex: "flex";
            id: "id";
            metadata: "metadata";
            properties: "properties";
            tags: "tags";
            text: "text";
            title: "title";
            type: "type";
        }>;
        path: z.ZodOptional<z.ZodArray<z.ZodString>>;
        operator: z.ZodEnum<{
            contains: "contains";
            equals: "equals";
            exists: "exists";
            gt: "gt";
            gte: "gte";
            lt: "lt";
            lte: "lte";
            matches: "matches";
            notContains: "notContains";
            notEquals: "notEquals";
            notExists: "notExists";
        }>;
        value: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>;
        caseSensitive: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>>>;
    edgeFilters: z.ZodOptional<z.ZodArray<z.ZodObject<{
        field: z.ZodEnum<{
            expression: "expression";
            flex: "flex";
            id: "id";
            metadata: "metadata";
            properties: "properties";
            tags: "tags";
            text: "text";
            title: "title";
            type: "type";
        }>;
        path: z.ZodOptional<z.ZodArray<z.ZodString>>;
        operator: z.ZodEnum<{
            contains: "contains";
            equals: "equals";
            exists: "exists";
            gt: "gt";
            gte: "gte";
            lt: "lt";
            lte: "lte";
            matches: "matches";
            notContains: "notContains";
            notEquals: "notEquals";
            notExists: "notExists";
        }>;
        value: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>;
        caseSensitive: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>>>;
    expression: z.ZodOptional<z.ZodString>;
    recipe: z.ZodOptional<z.ZodObject<{
        id: z.ZodString;
        version: z.ZodNumber;
        parameters: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodArray<z.ZodString>, z.ZodNull]>>, unknown>;
        nodeTypeIds: z.ZodArray<z.ZodString>;
        edgeTypeIds: z.ZodArray<z.ZodString>;
        queryDigest: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>>;
