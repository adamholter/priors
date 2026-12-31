import type { ReactNode } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { DocsFrame } from "./DocsFrame";
import "./tools.css";
import "./docs.css";

/** The docs: how to use Priors from outside its pages. `/tools`, `/cli`, `/skill` and `/webhooks` redirect here. */
export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen">
      <SiteHeader />
      <DocsFrame>{children}</DocsFrame>
      <SiteFooter />
    </main>
  );
}
