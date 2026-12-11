/** Build a safe `Content-Disposition` from the upstream one (no header injection/path traversal). */
export function safeDisposition(upstream: string | null): string | undefined {
  if (!upstream) return undefined;
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(upstream);
  const raw = match?.[1];
  if (!raw) return "attachment";
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    /* keep raw */
  }
  const name = decoded.split(/[\\/]/).pop()!.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 150);
  return name ? `attachment; filename="${name}"` : "attachment";
}
