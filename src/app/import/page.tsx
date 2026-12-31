import Link from "next/link";
import { PageTransition } from "@/components/PageTransition";
import { Stage } from "@/components/Stage";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { ImportTool } from "./ImportTool";
import "./import.css";

export const metadata = pageMeta({
  title: "Import a benchmark",
  description:
    "Import your own AI benchmark JSON into Priors to compare custom evaluation scores alongside public benchmarks and models.",
  path: "/import",
  image: pageCard("import", "Import a benchmark into Priors"),
});

export default function ImportPage() {
  return (
    <PageTransition>
      <Stage
        title="Import a benchmark"
        back={{ href: "/docs", label: "Docs" }}
        lead={
          <>
            Paste the JSON your agent produced with the{" "}
            <Link href="/docs/skill" transitionTypes={["nav-forward"]}>
              Priors skill
            </Link>
            , or drop the file. Model names are matched to the models already on the site; anything unrecognized is
            listed so you can fix it. An import is yours alone: to have a benchmark added for everyone,{" "}
            <Link href="/request?kind=benchmark">request it</Link>.
          </>
        }
      >
        <ImportTool />
      </Stage>
    </PageTransition>
  );
}
