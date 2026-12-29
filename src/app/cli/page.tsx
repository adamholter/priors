import { PageTransition } from "@/components/PageTransition";
import { SiteHeader } from "@/components/SiteHeader";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { TOOLS } from "@/mcp/tools";
import { CliDocs, type ToolInfo } from "./CliDocs";

export const metadata = pageMeta({
  title: "CLI and MCP server",
  description:
    "Rank AI models, query hundreds of benchmarks, and manage your Priors page from the terminal or through the hosted MCP server.",
  path: "/cli",
  image: pageCard("cli", "The Priors CLI and MCP server"),
});

/** Argument names from the schema, required ones starred. */
const args = (t: (typeof TOOLS)[number]) => {
  const s = t.inputSchema as { properties?: Record<string, unknown>; required?: string[] };
  return Object.keys(s.properties ?? {})
    .map((k) => ((s.required ?? []).includes(k) ? `${k}*` : k))
    .join(", ");
};
const tools: ToolInfo[] = TOOLS.map((t) => ({
  name: t.name,
  description: t.description,
  args: args(t),
  write: !!t.write,
}));

export default function CliPage() {
  return (
    <PageTransition>
      <main className="min-h-screen">
        <SiteHeader />
        <CliDocs tools={tools} />
      </main>
    </PageTransition>
  );
}
