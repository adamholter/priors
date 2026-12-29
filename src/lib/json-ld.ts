import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "./site-meta";

type JsonLdObject = Record<string, unknown>;

const abs = (path: string) => (path === "/" ? SITE_URL : `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`);
const safeHttp = (url?: string) => (url && /^https?:\/\//i.test(url) ? url : undefined);

/** Serialize JSON-LD safely for an inline <script type="application/ld+json"> tag (Next.js XSS guidance). */
export function serializeJsonLd(data: JsonLdObject): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Homepage WebSite + Organization graph so Google ties "Priors" and "Priors AI" to mypriors.com. */
export function homeJsonLd(): JsonLdObject {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: SITE_NAME,
        alternateName: ["Priors AI", "mypriors.com"],
        url: SITE_URL,
        description: SITE_DESCRIPTION,
      },
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        alternateName: "Priors AI",
        url: SITE_URL,
        logo: { "@type": "ImageObject", url: `${SITE_URL}/icon.png`, width: 512, height: 512 },
      },
    ],
  };
}

export function breadcrumbList(items: { name: string; path: string }[]): JsonLdObject {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: abs(item.path),
    })),
  };
}

export function modelJsonLd(m: {
  id: string;
  name: string;
  description: string;
  labName?: string;
  labPath?: string;
  releaseDate?: string;
}): JsonLdObject {
  const path = `/models/${encodeURIComponent(m.id)}`;
  const crumbs = [
    { name: SITE_NAME, path: "/" },
    { name: "Models", path: "/models" },
    ...(m.labName && m.labPath ? [{ name: m.labName, path: m.labPath }] : []),
    { name: m.name, path },
  ];
  return {
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbList(crumbs),
      {
        "@type": "SoftwareApplication",
        name: m.name,
        applicationCategory: "AIApplication",
        url: abs(path),
        description: m.description,
        ...(m.labName
          ? { creator: { "@type": "Organization", name: m.labName, ...(m.labPath ? { url: abs(m.labPath) } : {}) } }
          : {}),
        ...(m.releaseDate ? { datePublished: m.releaseDate } : {}),
      },
    ],
  };
}

export function benchmarkJsonLd(b: {
  path: string;
  name: string;
  otherNames?: string[];
  description: string;
  sourceUrl?: string;
  /** The day it last gained a result. */ modified?: string;
  keywords?: string[];
}): JsonLdObject {
  const sameAs = safeHttp(b.sourceUrl);
  return {
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbList([
        { name: SITE_NAME, path: "/" },
        { name: "Benchmarks", path: "/benchmarks" },
        { name: b.name, path: b.path },
      ]),
      {
        "@type": "Dataset",
        name: b.name,
        description: b.description,
        url: abs(b.path),
        isAccessibleForFree: true,
        variableMeasured: "AI model benchmark score",
        publisher: { "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: SITE_NAME, url: SITE_URL },
        includedInDataCatalog: { "@type": "DataCatalog", name: `${SITE_NAME} AI benchmarks`, url: abs("/benchmarks") },
        ...(b.otherNames?.length ? { alternateName: b.otherNames } : {}),
        ...(b.modified ? { dateModified: b.modified } : {}),
        ...(b.keywords?.length ? { keywords: b.keywords } : {}),
        ...(sameAs ? { sameAs } : {}),
      },
    ],
  };
}

export function labJsonLd(l: { name: string; path: string; description: string }): JsonLdObject {
  return {
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbList([
        { name: SITE_NAME, path: "/" },
        { name: "Labs", path: "/labs" },
        { name: l.name, path: l.path },
      ]),
      {
        "@type": "CollectionPage",
        name: `${l.name} AI models`,
        url: abs(l.path),
        description: l.description,
        about: { "@type": "Organization", name: l.name },
      },
    ],
  };
}

export function profileJsonLd(p: {
  handle: string;
  displayName: string;
  bio?: string;
  description: string;
  avatarUrl?: string;
}): JsonLdObject {
  const url = abs(`/${encodeURIComponent(p.handle)}`);
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    name: `${p.displayName}'s AI rankings`,
    url,
    description: p.description,
    mainEntity: {
      "@type": "Person",
      name: p.displayName,
      alternateName: `@${p.handle}`,
      url,
      ...(p.bio ? { description: p.bio } : {}),
      ...(safeHttp(p.avatarUrl) ? { image: p.avatarUrl } : {}),
    },
  };
}
