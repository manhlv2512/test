import type { CicGateway } from "./CicClient";
import { AppError } from "../../utils/errors";
import type { Logger } from "../../utils/logger";
import type { BatchQueryInput } from "../../schemas/CSI";

export interface BatchProductResult {
  productType: string;
  status: "SUCCESS" | "FAILED";
  transId?: string;
  data?: unknown;
  error?: { code: string; message: string };
}

export interface BatchSubjectResult {
  index: number;
  idCard: string;
  docType: number;
  fullName: string;
  results: BatchProductResult[];
}

export interface BatchResult {
  summary: { subjects: number; requests: number; success: number; failed: number };
  subjects: BatchSubjectResult[];
}

/** Number of CIC calls a batch will make: every subject x every product. */
export function countRequests(input: BatchQueryInput): number {
  return input.subjects.length * input.productTypes.length;
}

/** At most `limit` tasks run at once; waiting tasks are started in FIFO order. */
function createLimiter(limit: number) {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    else active++;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next(); // hand the slot over directly
      else active--;
    }
  };
}

/**
 * Query every (subject, document, product) combination with Promise.all.
 * A failing call is recorded on its own item and never rejects the whole batch.
 */
export async function runBatchQuery(
  cic: CicGateway,
  input: BatchQueryInput,
  opts: { concurrency: number; signal?: AbortSignal; logger: Logger; requestId: string },
): Promise<BatchResult> {
  const limit = createLimiter(opts.concurrency);

  const subjects = await Promise.all(
    input.subjects.map(async (subject, index): Promise<BatchSubjectResult> => {
      const jobs = input.productTypes.map((productType) =>
        limit(async (): Promise<BatchProductResult> => {
          try {
            const { transId, data } = await cic.query(
              {
                TenKH: subject.fullName,
                CCCD_HoChieu: subject.idCard,
                LoaiGT: subject.docType,
                MaSP: productType,
              },
              opts.signal,
            );
            return { productType, status: "SUCCESS", transId, data };
          } catch (err) {
            if (!(err instanceof AppError)) {
              opts.logger.error("batch item failed", {
                requestId: opts.requestId,
                stack: err instanceof Error ? err.stack : String(err),
              });
            }
            const e = err instanceof AppError ? err : new AppError(500, "INTERNAL_ERROR", "Internal server error");
            return { productType, status: "FAILED", error: { code: e.code, message: e.message } };
          }
        }),
      );
      return {
        index,
        idCard: subject.idCard,
        docType: subject.docType,
        fullName: subject.fullName,
        results: await Promise.all(jobs),
      };
    }),
  );

  const all = subjects.flatMap((s) => s.results);
  const success = all.filter((r) => r.status === "SUCCESS").length;
  return {
    summary: { subjects: subjects.length, requests: all.length, success, failed: all.length - success },
    subjects,
  };
}
