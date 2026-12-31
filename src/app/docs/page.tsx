import { pageCard, pageMeta } from "@/lib/site-meta";
import { LIMITS } from "./content";
import { Questions } from "./Questions";

export const metadata = pageMeta({
  title: "API, webhooks and MCP docs",
  description:
    "Use Priors data in your own code, agent or terminal: a free JSON API for AI benchmarks, model rankings and plan prices, webhooks, an MCP server and a CLI.",
  path: "/docs",
  image: pageCard("tools", "Priors docs: API, webhooks, MCP server, agent skill and CLI"),
});

export default function DocsStart() {
  return (
    <div className="dx-tasks">
      <h1>What do you want to do?</h1>
      <Questions />
      <p>{LIMITS}</p>
    </div>
  );
}
