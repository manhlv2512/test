import { AppError } from "./errors";

/** Translate a fetch/body-read failure into an AppError without leaking internals. */
export function mapFetchError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const name = (err as { name?: string } | null)?.name;
  if (name === "TimeoutError") return new AppError(504, "CIC_TIMEOUT", "CIC request timed out");
  if (name === "AbortError") return new AppError(499, "CLIENT_CLOSED", "Client closed the request");
  return new AppError(502, "CIC_UPSTREAM_ERROR", "Cannot reach CIC");
}

/** POST JSON with a hard timeout (covers body streaming) and optional client-abort signal. */
export async function postJson(
  url: string,
  body: unknown,
  timeoutMs: number,
  extraHeaders: Record<string, string> = {},
  clientSignal?: AbortSignal,
): Promise<Response> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = clientSignal ? AbortSignal.any([timeout, clientSignal]) : timeout;
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, */*", ...extraHeaders },
      body: JSON.stringify(body),
      redirect: "error",
      signal,
    });
  } catch (err) {
    throw mapFetchError(err);
  }
}

export async function readJson(res: Response): Promise<unknown> {
  let text: string;
  try {
    text = await res.text();
  } catch (err) {
    throw mapFetchError(err);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError(502, "CIC_INVALID_RESPONSE", "CIC returned an invalid response");
  }
}

export async function discard(res: Response): Promise<void> {
  try {
    await res.body?.cancel();
  } catch {
    /* ignore */
  }
}

export function getByPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const key of path.split(".")) {
    if (cur === null || typeof cur !== "object" || !Object.hasOwn(cur, key)) return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}
