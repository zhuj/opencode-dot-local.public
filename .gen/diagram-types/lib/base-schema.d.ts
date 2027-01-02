import { Schema } from "effect";
/** The stored filename domain shared by normalized creation and filesystem discovery. */
export declare function isValidId(id: string): boolean;
export declare function isValidInputId(id: string): boolean;
/**
 * An identifier schema carries the domain filter and the description in one place. The
 * description is attached before the filter, because a schema that is annotated after it
 * publishes neither the description nor the length bound in its JSON Schema.
 */
export declare const idSchema: (description: string) => typeof Schema.NonEmptyString;
export declare const IDSchema: Schema.NonEmptyString;
export declare const XIDSchema: Schema.NonEmptyString;
export declare const NameSchema: Schema.String;
export declare const BaseObjectSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
    readonly name: Schema.String;
    readonly title: Schema.String;
    readonly description: Schema.String;
    readonly createdAt: Schema.Date;
    readonly updatedAt: Schema.Date;
    readonly retiredAt: Schema.NullOr<Schema.Date>;
    readonly archivedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly deletedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly tags: Schema.$Record<Schema.String, Schema.String>;
    readonly metadata: Schema.$Record<Schema.String, Schema.Any>;
}>;
