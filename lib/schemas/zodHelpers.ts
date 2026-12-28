import { z } from "zod";

/** Accepts null or undefined and returns undefined, so `field?: T` types hold. */
export function nullish<T extends z.ZodTypeAny>(schema: T) {
  return schema
    .nullish()
    .transform((value) => value ?? undefined) as unknown as z.ZodOptional<T>;
}
