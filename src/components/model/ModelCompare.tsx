"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import type { ModelCompareView } from "@/lib/model-view";
import { SiteFooter } from "../SiteFooter";
import { CompareChooser } from "./CompareChooser";
import { Versus } from "./Versus";

/** Two models side by side. With only one chosen, the page is a place to find the other. */
export function ModelCompare({ view }: { view: ModelCompareView }) {
  const { a, b } = view,
    router = useRouter();
  return (
    <main className="min-h-dvh">
      <SiteHeader current="models" />
      {b ? (
        <Versus view={view} a={a} b={b} />
      ) : (
        <section className="max-w-[1100px] mx-auto px-5 sm:px-8 py-10 grid gap-6">
          <h1 className="text-[36px] sm:text-[44px] leading-[1.05]">
            Compare{" "}
            <Link
              className="hover:underline decoration-1 underline-offset-[6px]"
              href={`/models/${encodeURIComponent(a.id)}` as "/"}
              prefetch={false}
            >
              {a.name}
            </Link>
          </h1>
          <CompareChooser
            options={view.options.filter((o) => o.id !== a.id)}
            kept={a}
            labColors={view.labColors}
            costBasis={view.costBasis}
            autoFocus
            onPick={(id) =>
              router.push(`/models/${encodeURIComponent(a.id)}/compare?with=${encodeURIComponent(id)}` as "/")
            }
          />
        </section>
      )}
      <SiteFooter />
    </main>
  );
}
