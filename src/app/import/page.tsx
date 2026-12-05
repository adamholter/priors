import Link from "next/link";
import { PageTransition } from "@/components/PageTransition";
import { Stage } from "@/components/Stage";
import { ImportTool } from "./ImportTool";
import "./import.css";

export const metadata = { title: "Import a benchmark" };

export default function ImportPage() {
  return <PageTransition>
    <Stage title="Import a benchmark" back={{ href: "/tools", label: "Tools" }} lead={<>Paste the JSON your agent produced with the <Link href="/skill" transitionTypes={["nav-forward"]}>Priors skill</Link>, or drop the file. Model names are matched to the models already on the site; anything unrecognized is listed so you can fix it. An import is yours alone: to have a benchmark added for everyone, <Link href="/request?kind=benchmark">request it</Link>.</>}>
      <ImportTool />
    </Stage>
  </PageTransition>;
}
