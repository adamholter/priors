import { PageTransition } from "@/components/PageTransition";
import { Stage } from "@/components/Stage";
import { pageCard, pageMeta } from "@/lib/site-meta";
import { RequestForm } from "./RequestForm";
import "./request.css";

export const metadata = pageMeta({
  title: "Report a bug or make a request",
  description:
    "Report a bug, ask for a benchmark Priors does not have yet, or for something Priors should do. You can attach screenshots and logs.",
  path: "/request",
  image: pageCard("request", "Report a bug or make a request on Priors"),
});

export default function RequestPage() {
  return (
    <PageTransition>
      <Stage
        title="Report a bug or make a request"
        lead="Something broken, a benchmark that is missing, something Priors should do, or anything else: say so here, with screenshots or logs if they help. It goes to Adam, who builds Priors."
      >
        <div className="req">
          <RequestForm />
        </div>
      </Stage>
    </PageTransition>
  );
}
