import { z } from "zod";
import { AppError } from "../../utils/errors";

const noControlChars = (v: string) => !/[\u0000-\u001F\u007F]/.test(v);
const text = (max: number) =>
  z.string().trim().min(1).max(max).refine(noControlChars, "must not contain control characters");

/** Only these four fields come from the client; everything else is server config. */
export const querySchema = z
  .object({
    TenKH: text(255),
    CCCD_HoChieu: text(100),
    LoaiGT: z.number().int().positive(),
    MaSP: z.enum(["S11T", "R11T"]),
  })
  .strict();

export const downloadSchema = z
  .object({
    YcIDs: z
      .array(text(100))
      .min(1)
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length, "must not contain duplicates"),
  })
  .strict();

export const PRODUCTS = ["S11T", "R11T"] as const;

const subjectSchema = z
  .object({
    idCard: text(100),
    docType: z.number().int().positive(),
    fullName: text(255),
  })
  .strict();

/**
 * One dossier: a flat list of subjects (one entry per ID document; a person with several
 * documents appears several times) and the products to look up for every subject.
 */
export const batchQuerySchema = z
  .object({
    subjects: z
      .array(subjectSchema)
      .min(1)
      .max(50)
      .refine(
        (list) => new Set(list.map((s) => `${s.docType}|${s.idCard}`)).size === list.length,
        "must not contain duplicate (docType, idCard)",
      ),
    productTypes: z
      .array(z.enum(PRODUCTS))
      .min(1)
      .refine((p) => new Set(p).size === p.length, "must not contain duplicates"),
  })
  .strict();

export type BatchQueryInput = z.infer<typeof batchQuerySchema>;
export type QueryInput = z.infer<typeof querySchema>;
export type DownloadInput = z.infer<typeof downloadSchema>;

export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  throw new AppError(
    400,
    "VALIDATION_ERROR",
    "Request body is invalid",
    result.error.issues.map((i) => ({
      field: i.path.join(".") || "(body)",
      message: i.message,
    })),
  );
}
