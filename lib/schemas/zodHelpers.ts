import { z } from "zod";

/** Accepts null or undefined and returns undefined, so `field?: T` types hold. */
export function nullish<T extends z.ZodTypeAny>(schema: T) {
  return schema
    .nullish()
    .transform((value) => value ?? undefined) as unknown as z.ZodOptional<T>;
}

/** In an address everything is text, and an empty field means "not used". */
export const optional = <T extends z.ZodType>(schema: T) => z.preprocess((value) => (value === "" ? undefined : value), schema.optional());
