import { PageTransition } from "@/components/PageTransition";
import { Stage } from "@/components/Stage";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { TOOLS } from "@/mcp/tools";
import { ToolTabs } from "./ToolTabs";
import "./tools.css";

export const metadata = pageMeta({
  title: "Tools, MCP server, CLI and API",
  description:
    "Use Priors data from outside the site: a free JSON API, the agent skill, hosted MCP server, CLI, benchmark imports, and CSV exports.",
  path: "/tools",
  image: pageCard("tools", "Priors tools: agent skill, MCP server, CLI, API, imports and exports"),
});

/** One place for everything that reaches Priors from outside its pages. Each part keeps its own page for the detail. */
export default function ToolsPage() {
  return (
    <PageTransition>
      <Stage
        title="Tools"
        lead="Every way to use Priors from outside the site: from your own agent, from a terminal, or over plain HTTP. You can add a benchmark of your own and take the data out. Reading needs no account."
      >
        <ToolTabs tools={TOOLS.length} />
      </Stage>
    </PageTransition>
  );
}
