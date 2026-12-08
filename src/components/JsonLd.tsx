import { serializeJsonLd } from "@/lib/json-ld";

/** Inline Schema.org JSON-LD script block, escaped for safe SSR embedding. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
