"use client";
import { useEffect, useState } from "react";
import { catalogOf, type Catalog } from "@/lib/search-catalog";

let loading: Promise<Catalog> | null = null,
  ready: Catalog | null = null;
const json = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))));
/** The bar's data, loaded once per visit. A failed load is forgotten, so opening the bar again tries again. */
export const loadCatalog = () =>
  (loading ??= Promise.all([json("/api/search"), json("/api/search/facts")])
    .then(([index, facts]) => (ready = catalogOf(index, facts)))
    .catch((e) => {
      loading = null;
      throw e;
    }));
/** `open`: a bar that is opened again after a failed load. */
export function useCatalog(open = true): { catalog: Catalog | null; failed: boolean } {
  const [catalog, setCatalog] = useState(ready),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    if (catalog) return;
    let on = true;
    loadCatalog().then(
      (c) => {
        if (on) {
          setCatalog(c);
          setFailed(false);
        }
      },
      () => {
        if (on) setFailed(true);
      },
    );
    return () => {
      on = false;
    };
  }, [catalog, open]);
  return { catalog, failed };
}
