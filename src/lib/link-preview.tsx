import { headers } from "next/headers";
import { isPreviewAgent, isSearchAgent } from "./crawlers";

const agent = async () => (await headers()).get("user-agent") ?? "";
/** Link-preview crawlers that need a tiny HTML response (they cap page size). Search engines are excluded. */
export const isPreviewBot = async () => isPreviewAgent(await agent());
export const isSearchBot = async () => isSearchAgent(await agent());

/** Minimal crawlable body — metadata in <head> is unchanged; this only avoids serializing the app. */
export function PreviewPage({ title, description, href }: { title: string; description?: string; href: string }) {
  return (
    <main
      style={{
        padding: 48,
        maxWidth: 720,
        fontFamily: "Inter, system-ui, sans-serif",
        color: "#1A1A1A",
        background: "#FBFBF9",
        minHeight: "100vh",
      }}
    >
      <h1 style={{ fontFamily: "Newsreader, Georgia, serif", fontSize: 40, fontWeight: 400, lineHeight: 1.1 }}>
        {title}
      </h1>
      {description ? <p style={{ marginTop: 16, fontSize: 17, lineHeight: 1.5 }}>{description}</p> : null}
      <p style={{ marginTop: 24 }}>
        <a href={href} style={{ color: "#2F4FB0" }}>
          {href}
        </a>
      </p>
    </main>
  );
}
