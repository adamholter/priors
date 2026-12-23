import { SiteFooter } from "@/components/SiteFooter";
import { loadSnapshot } from "@/data/load";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { loadCosts } from "./costs";
import { Ring } from "./Ring";
import "./support.css";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = pageMeta({ title: "Support Priors", absoluteTitle: true, description: "Priors is free with no ads, funded by supporters. See what it costs to run each month and where support goes.", path: "/support", image: pageCard("support", "What Priors costs to run each month") });

export default async function SupportPage() {
  const [snap, costs] = await Promise.all([loadSnapshot(), loadCosts()]);
  if (!snap) throw new Error("No benchmark snapshot available."); // thrown, so the CDN never keeps it
  const benchmarks = snap.benchmarks.filter((b) => !b.variantOf).length, models = snap.models.length;
  return <main className="min-h-screen">
    <SiteHeader />
    <Ring costs={costs} lead={`You have compared ${models} models on ${benchmarks} benchmarks without paying anything, and there are no ads. That works because people who find Priors useful chip in. Thank you to everyone who does.`} />
    <SiteFooter />
  </main>;
}
