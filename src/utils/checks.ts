// Checking a value nobody vouches for: a file, a message, something stored.

export type Fields = Record<string, unknown>;

/** An object with fields to read, not a list and not null. */
export const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
