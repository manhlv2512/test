import { Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import type { Config } from "../../config";
import { batchQuerySchema, downloadSchema, parseBody, querySchema } from "../../schemas/CSI";
import type { CicGateway } from "../../services/CSI/CicClient";
import { countRequests, runBatchQuery } from "../../services/CSI/batch";
import { AppError } from "../../utils/errors";
import { safeDisposition } from "../../utils/http";
import type { Logger } from "../../utils/logger";
import { readJson } from "../../utils/upstream";

export interface CSIControllerDeps {
  config: Config;
  logger: Logger;
  cic: CicGateway;
}

/**
 * HTTP layer for the CSI (CIC gateway) business domain: validates input, calls the
 * service, shapes the response. Handlers are arrow properties so they can be passed
 * straight to the router. Rejections are forwarded to the error middleware by Express 5.
 */
export class CSIController {
  constructor(private readonly deps: CSIControllerDeps) {}

  /** POST /query: one subject, one product. */
  query = async (req: Request, res: Response): Promise<void> => {
    const input = parseBody(querySchema, req.body);
    const signal = this.abortOnClose(res);
    const { transId, data } = await this.deps.cic.query(input, signal);
    res.status(200).json({ requestId: res.locals.requestId, transId, data });
  };

  /** POST /query-batch: many subjects x several products, in parallel. */
  queryBatch = async (req: Request, res: Response): Promise<void> => {
    const { config, logger, cic } = this.deps;
    const input = parseBody(batchQuerySchema, req.body);
    const total = countRequests(input);
    if (total > config.cic.batchMaxRequests) {
      throw new AppError(400, "VALIDATION_ERROR", "Request body is invalid", [
        {
          field: "subjects",
          message: `Batch needs ${total} CIC requests, limit is ${config.cic.batchMaxRequests}`,
        },
      ]);
    }
    const requestId = res.locals.requestId as string;
    const result = await runBatchQuery(cic, input, {
      concurrency: config.cic.batchConcurrency,
      signal: this.abortOnClose(res),
      logger,
      requestId,
    });
    logger.info("batch finished", { requestId, ...result.summary });
    res.status(200).json({ requestId, ...result });
  };

  /** POST /download: JSON result, or the file streamed through without buffering. */
  download = async (req: Request, res: Response): Promise<void> => {
    const input = parseBody(downloadSchema, req.body);
    const upstream = await this.deps.cic.download(input.YcIDs, this.abortOnClose(res));
    const contentType = upstream.headers.get("content-type") ?? "";

    if (/json/i.test(contentType)) {
      const data = await readJson(upstream);
      res.status(200).json({ requestId: res.locals.requestId, data });
      return;
    }

    res.status(200);
    if (contentType) res.setHeader("Content-Type", contentType);
    const length = upstream.headers.get("content-length");
    if (length && /^\d+$/.test(length)) res.setHeader("Content-Length", length);
    const disposition = safeDisposition(upstream.headers.get("content-disposition"));
    if (disposition) res.setHeader("Content-Disposition", disposition);

    if (!upstream.body) {
      res.end();
      return;
    }
    await pipeline(Readable.fromWeb(upstream.body as WebReadableStream), res);
  };

  /** Signal that aborts upstream work when the client disconnects before the response ends. */
  private abortOnClose(res: Response): AbortSignal {
    const ac = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) ac.abort();
    });
    return ac.signal;
  }
}
