// src/utils/validation.ts
import { z } from "zod";

/**
 * Fixed, typed option lists
 */
export const CATEGORY_OPTIONS = [
  "Top","Bottom","Shoes","Jacket","Dress","Skirt","Accessories","Outerwear","Hat","Bag","Suit","Sweater","Hoodie","Tee","Shorts","Jeans","Pants","Activewear","Swimwear","Underwear","Other",
] as const;
export type Category = typeof CATEGORY_OPTIONS[number];

export const COLOR_OPTIONS = [
  "Black","White","Gray","Navy","Blue","Light Blue","Teal","Green","Olive","Brown","Tan","Beige","Cream","Yellow","Orange","Red","Burgundy","Pink","Purple","Gold","Silver","Multicolor","Other",
] as const;
export type ColorName = typeof COLOR_OPTIONS[number];

/**
 * Price sanitizer:
 * - string like "$49.99" -> 49.99
 * - "" or invalid -> undefined
 * - number -> number
 */
const priceSanitizer = z.preprocess(
  (val: unknown): number | undefined => {
    if (typeof val === "number") {
      return Number.isFinite(val) ? val : undefined;
    }
    if (typeof val === "string") {
      const cleaned = val.replace(/[^0-9.]/g, "");
      if (cleaned.length === 0) return undefined;
      const num = Number(cleaned);
      return Number.isFinite(num) ? num : undefined;
    }
    return undefined;
  },
  z.number().nonnegative().optional()
);

/**
 * Schema
 */
export const addItemSchema = z.object({
  imageUrl: z
    .string({ required_error: "Please add a photo first." })
    .url("Please add a photo first."),
  category: z.enum(CATEGORY_OPTIONS, {
    errorMap: () => ({ message: "Please choose a category." }),
  }),
  color: z.enum(COLOR_OPTIONS, {
    errorMap: () => ({ message: "Please choose a color." }),
  }),
  name: z
    .string({ required_error: "Name is required." })
    .trim()
    .min(1, "Name is required.")
    .max(60, "Max 60 characters."),
  notes: z.string().trim().max(200, "Max 200 characters.").optional(),
  price: priceSanitizer, // <- fully typed, no implicit any
});

export type AddItemInput = z.infer<typeof addItemSchema>;
