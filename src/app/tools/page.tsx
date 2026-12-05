import { PageTransition } from "@/components/PageTransition";
import { Stage } from "@/components/Stage";
import { pageMeta } from "@/lib/site-meta";
import { TOOLS } from "@/mcp/tools";
import { ToolTabs } from "./ToolTabs";
import "./tools.css";

export const metadata = pageMeta({ title: "Tools", description: "Every way to use Priors from outside the site: the agent skill, the MCP server, the CLI, importing your own benchmark and exporting the data.", path: "/tools" });

/** One place for everything that reaches Priors from outside its pages. Each part keeps its own page for the detail. */
export default function ToolsPage() {
  return <PageTransition>
    <Stage title="Tools" lead="Every way to use Priors from outside the site: from your own agent, from a terminal, or over plain HTTP. You can add a benchmark of your own and take the data out. Reading needs no account.">
      <ToolTabs tools={TOOLS.length} />
    </Stage>
  </PageTransition>;
}
