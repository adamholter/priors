/** GET uses weak comparison. The CDN can mark our tag weak when it compresses the body. */
export function matchesETag(request: Request, etag: string): boolean {
  const header = request.headers.get("if-none-match");
  if (!header) return false;
  if (header === "*") return true;
  const tag = etag.replace(/^W\//, "");
  return header.split(",").some((item) => item.trim().replace(/^W\//, "") === tag);
}
