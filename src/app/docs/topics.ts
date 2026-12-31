import type { Route } from "next";

/** Every page of the docs, in reading order: the side menu, the sitemap and the pages themselves come from here. */
export interface Topic {
  id: string;
  /** In the menu. */ name: string;
  title: string;
  /** For search engines and link previews. */ description: string;
  card?: "webhooks" | "cli" | "skill";
}
export const GROUPS: { name: string; topics: Topic[] }[] = [
  {
    name: "API",
    topics: [
      {
        id: "top",
        name: "Best models",
        title: "Best models",
        description:
          "Get the best AI models for coding, finance, legal or any other work as JSON or CSV, with cost per task. Free, with no key.",
      },
      {
        id: "places",
        name: "Places on every benchmark",
        title: "Places on every benchmark",
        description: "Get each AI model's place on every benchmark in a topic, as JSON or CSV. Free, with no key.",
      },
      {
        id: "subsidies",
        name: "Subscription plans",
        title: "Subscription plans",
        description:
          "Get what a dollar buys on every AI subscription plan, and every limit reset, as JSON or CSV. Free, with no key.",
      },
      {
        id: "benchmarks",
        name: "Benchmarks",
        title: "Benchmarks",
        description: "Get any AI benchmark's published scores as JSON, with cost, time and source. Free, with no key.",
      },
      {
        id: "models",
        name: "Models",
        title: "Models",
        description: "Get one AI model's published scores on every benchmark as JSON. Free, with no key.",
      },
      {
        id: "status",
        name: "Status",
        title: "Status",
        description: "Check whether the Priors data has changed before you read it again.",
      },
      {
        id: "dataset",
        name: "Whole dataset",
        title: "Whole dataset",
        description: "Download every AI benchmark score on Priors in one file, today or on any past day.",
      },
    ],
  },
  {
    name: "Webhooks",
    topics: [
      {
        id: "webhooks",
        name: "Create one",
        title: "Create a webhook",
        description:
          "Get a message on your own server when AI benchmark scores, leaders or models change on Priors. Free, with no key and no account.",
        card: "webhooks",
      },
      {
        id: "webhook-events",
        name: "Events",
        title: "Webhook events",
        description:
          "Every event a Priors webhook can send, and how to narrow them to a model, lab, category or place.",
        card: "webhooks",
      },
      {
        id: "webhook-watch",
        name: "Watch any answer",
        title: "Watch any answer",
        description: "Follow any answer of the Priors API, down to one field, and get a message when it changes.",
        card: "webhooks",
      },
      {
        id: "webhook-message",
        name: "What arrives",
        title: "What arrives",
        description: "The message a Priors webhook sends, how to check its signature, and when it is sent again.",
        card: "webhooks",
      },
      {
        id: "webhook-manage",
        name: "Test and delete",
        title: "Test and delete a webhook",
        description: "Look at a Priors webhook, send it a test, or delete it.",
        card: "webhooks",
      },
    ],
  },
  {
    name: "Agents",
    topics: [
      {
        id: "agents",
        name: "Connect yours",
        title: "Connect your agent",
        description:
          "Add the Priors MCP server to Claude Code, Codex, Cursor or any MCP client, to rank AI models and query benchmarks.",
        card: "cli",
      },
      {
        id: "tools",
        name: "All tools",
        title: "All tools",
        description: "Every tool of the Priors MCP server, with its arguments.",
        card: "cli",
      },
      {
        id: "skill",
        name: "Skill",
        title: "Agent skill",
        description:
          "Install the Priors agent skill in Claude Code, Codex or other coding agents to pick models, read AI benchmarks and edit your page.",
        card: "skill",
      },
      {
        id: "token",
        name: "Your token",
        title: "Your agent token",
        description: "How to let an agent, the CLI or your own code change your Priors page.",
      },
    ],
  },
  {
    name: "More",
    topics: [
      {
        id: "terminal",
        name: "Terminal",
        title: "Terminal",
        description: "Install the Priors CLI to rank AI models, query benchmarks and manage your page from a terminal.",
        card: "cli",
      },
      {
        id: "http",
        name: "Tools over HTTP",
        title: "Tools over HTTP",
        description: "Call any Priors tool with a POST, to rank AI models under your own mix of benchmarks.",
      },
      {
        id: "import",
        name: "Your own benchmark",
        title: "Your own benchmark",
        description: "Add your own benchmark's results to Priors and weight it like any other.",
      },
      {
        id: "export",
        name: "Export a chart",
        title: "Export a chart",
        description: "Save any Priors chart as a picture, or the numbers behind it.",
      },
    ],
  },
];
export const TOPICS = GROUPS.flatMap((g) => g.topics);
export const topicPath = (id: string) => `/docs/${id}` as Route;

/** Sections of the pages the docs replaced (`/tools`, `/cli`, `/webhooks`). Their addresses redirect here with the `#` part kept. */
export const OLD_SECTIONS: Record<string, string> = {
  ...{ api: "top", mcp: "agents", cli: "terminal", skill: "skill", import: "import", export: "export", token: "token" },
  ...{ rest: "http", http: "http", index: "http", rules: "http", tools: "tools", terminal: "terminal" },
  ...{ create: "webhooks", events: "webhook-events", watch: "webhook-watch", message: "webhook-message" },
  ...{ verify: "webhook-message", retries: "webhook-message", manage: "webhook-manage" },
};
