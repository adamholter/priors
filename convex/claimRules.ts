/** Pure rules for proving a claim, shared by `claims.ts`, the reviewer (`scripts/ops/review-claims.mts`) and the tests. */

/** The code an account proves a benchmark is theirs with. It names the account, so whoever posts it can see whose access it gives. */
export function claimCode(handle: string, id: string = crypto.randomUUID()): string {
  return `priors-verify-${handle}-${id.replace(/-/g, "").slice(0, 12)}`;
}

export type ProofPlace =
  /** A post on X. Counts only when the benchmark's own page names that account. */
  | { kind: "x"; id: string; link: string }
  /** The README of the repository the benchmark's page is. */
  | { kind: "repo"; fetch: string; link: string }
  /** The benchmark's own page or its site's front page, in a `<meta name="priors-verify">` tag, or a line of its /.well-known/priors.txt. */
  | { kind: "site"; fetch: string; link: string; file: boolean };

/** Sites whose pages belong to whoever signs up: a page there says nothing about who runs the benchmark. */
const SHARED = /(^|\.)(github\.com|githubusercontent\.com|gitlab\.com|huggingface\.co|kaggle\.com|x\.com|twitter\.com|youtube\.com|youtu\.be|arxiv\.org|openreview\.net|google\.com|notion\.so|notion\.site|medium\.com|reddit\.com|linkedin\.com|discord\.com|discord\.gg|bsky\.app)$/i;
const host = (u: URL) => u.hostname.toLowerCase().replace(/^www\./, "");
const trim = (path: string) => path.replace(/\/+$/, "") || "/";

/**
 * Where a proof link may be read, given the benchmark's own address, or null when a code there would prove nothing. This is the whole list of
 * addresses the reviewer ever fetches for a claim, so a claimant cannot point it at anything else. Pages visitors can write on (issues,
 * comments, forks' commits, search pages that repeat what they were asked for) are left out.
 */
export function proofPlace(link: string, benchmarkUrl: string): ProofPlace | null {
  let u: URL, b: URL;
  try { u = new URL(link); b = new URL(benchmarkUrl); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const h = host(u), post = u.pathname.match(/^\/[A-Za-z0-9_]{1,15}\/status\/(\d{5,25})\/?$/);
  if (h === "x.com" || h === "twitter.com") return post ? { kind: "x", id: post[1], link: `https://x.com/i/status/${post[1]}` } : null;
  // A page that repeats its own address or query would "contain" any code put there.
  if (u.search || u.hash) return null;
  const repo = (x: URL) => (host(x) === "github.com" ? x.pathname.match(/^\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})(?:\/|$)/) : null);
  const mine = repo(b), theirs = repo(u);
  if (theirs) {
    const name = (m: RegExpMatchArray) => `${m[1]}/${m[2]}`.toLowerCase();
    return mine && name(mine) === name(theirs) ? { kind: "repo", fetch: `https://raw.githubusercontent.com/${mine[1]}/${mine[2]}/HEAD/README.md`, link: `https://github.com/${mine[1]}/${mine[2]}` } : null;
  }
  if (SHARED.test(h) || h !== host(b)) return null;
  const path = trim(u.pathname);
  return path === trim(b.pathname) || path === "/" || path === "/.well-known/priors.txt" ? { kind: "site", fetch: `https://${u.hostname}${u.pathname}`, link: `https://${u.hostname}${path}`, file: path === "/.well-known/priors.txt" } : null;
}

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i"))?.slice(1).find((x) => x !== undefined)?.trim();
/** A page's head: where its maker writes and its visitors cannot. Comments, scripts and anything after it are not read. */
const headTags = (html: string) => (html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|title|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, " ").split(/<\/head\s*>|<body\b/i)[0].match(/<(?:meta|link)\b[^>]*>/gi) ?? []);

/** Whether a page or file holds the code where only its maker could have put it. A mention anywhere else in a page does not count: comments are mentions. */
export function holdsCode(text: string, code: string, place: ProofPlace): boolean {
  if (place.kind === "repo") return text.includes(code);
  if (place.kind === "x") return false;
  if (place.file) return text.split(/\r?\n/).some((l) => l.trim() === code);
  return headTags(text).some((t) => /^<meta/i.test(t) && attr(t, "name")?.toLowerCase() === "priors-verify" && attr(t, "content") === code);
}

/** The X accounts a page says are its own, in its head: `twitter:site`, `twitter:creator`, or a `rel="me"` link. Links in its text are not: pages link to testers and critics. */
export function ownXAccounts(html: string): string[] {
  const out = new Set<string>();
  for (const t of headTags(html)) {
    const name = (attr(t, "name") ?? attr(t, "property"))?.toLowerCase();
    if (/^<meta/i.test(t) && (name === "twitter:site" || name === "twitter:creator")) { const m = attr(t, "content")?.match(/^@?([A-Za-z0-9_]{1,15})$/); if (m) out.add(m[1].toLowerCase()); }
    if (/^<link/i.test(t) && /(^|\s)me(\s|$)/i.test(attr(t, "rel") ?? "")) { const m = attr(t, "href")?.match(/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/?$/i); if (m) out.add(m[1].toLowerCase()); }
  }
  return [...out];
}

/** The X accounts a page links to, for Adam's notes only: a link is not ownership. */
export function xLinks(html: string): string[] {
  const skip = new Set(["intent", "share", "home", "search", "hashtag", "i", "privacy", "tos", "explore", "login", "signup"]);
  return [...new Set([...html.matchAll(/https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:#!\/)?@?([A-Za-z0-9_]{1,15})(?=[\/?"'\s<&#)\]]|$)/gi)].map((m) => m[1].toLowerCase()))].filter((x) => !skip.has(x));
}

export interface Proof { kind: ProofPlace["kind"]; codeFound: boolean; /** x only: the account that posted it, and whether the benchmark's own page says that account is its own. */ author?: string; owned?: boolean }
/**
 * Whether a claim is granted without Adam. The facts (a code this account was given, found in a place only the benchmark's maker controls) are
 * checked by code; the model can only withhold, never grant, so nothing a claimant writes can talk its way past them.
 */
/** How often one claim is reviewed by itself. After that it is Adam's. */
export const MAX_REVIEWS = 6;
export function autoApproves(signedIn: boolean, proof: Proof | null, verdict: "maker" | "unsure" | "not_maker"): boolean {
  if (!signedIn || !proof?.codeFound || verdict !== "maker") return false;
  return proof.kind === "x" ? !!proof.author && proof.owned === true : true;
}
