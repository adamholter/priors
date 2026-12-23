import { clerkJSScriptUrl, clerkUIScriptUrl } from "@clerk/shared/loadClerkJsScript";
import Link from "next/link";
import { preload } from "react-dom";
import { SignInForm } from "@/components/auth/SignInForm";
import { Wordmark } from "@/components/Wordmark";
import { PageTransition } from "@/components/PageTransition";

/** The same for everyone: the form and its query are the browser's. */
export const dynamic = "force-static";

export const generateStaticParams = () => [{ "sign-in": [] }];

export default async function Page({ params }: PageProps<"/sign-in/[[...sign-in]]">) {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!publishableKey) {
    return <main className="p-10 grid gap-4"><Wordmark /><p className="text-ink-2">Sign-in isn’t configured yet. Anonymous indices still work — copy the link from the builder.</p></main>;
  }
  // Clerk's two scripts otherwise start one after the other, each only once the code before it has run.
  for (const url of [clerkJSScriptUrl({ publishableKey }), clerkUIScriptUrl({ publishableKey })]) preload(url, { as: "script", crossOrigin: "anonymous" });
  return (
    <PageTransition><main className="min-h-screen grid place-items-center p-8">
      <div className="grid gap-6 justify-items-center">
        <Wordmark size={30} />
        <SignInForm first={!(await params)["sign-in"]?.length} />
        <Link href="/privacy" className="cap hover:text-ink">Privacy</Link>
      </div>
    </main></PageTransition>
  );
}
