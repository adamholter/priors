/** Pure rules for proving a claim, shared by `claims.ts`, the reviewer (`scripts/ops/review-claims.mts`) and the tests. */

/** The code an account proves a benchmark is theirs with. It names the account, so whoever posts it can see whose access it gives. */
export function claimCode(handle: string, id: string = crypto.randomUUID()): string {
  return `priors-verify-${handle}-${id.replace(/-/g, "").slice(0, 12)}`;
}

export type ProofPlace =
  /** A post on X. Never enough by itself: who an account belongs to is for Adam to judge. */
  | { kind: "x"; id: string; link: string }
  /** The README of the repository the benchmark's page is. */
  | { kind: "repo"; fetch: string; link: string }
  /** A line of /.well-known/priors.txt on the benchmark's own site. Its pages are not read for this: what is on a page may be a visitor's words. */
  | { kind: "site"; fetch: string; link: string };

/** Sites whose pages belong to whoever signs up: a page there says nothing about who runs the benchmark. */
const SHARED = /(^|\.)(github\.com|githubusercontent\.com|gitlab\.com|huggingface\.co|kaggle\.com|x\.com|twitter\.com|youtube\.com|youtu\.be|arxiv\.org|openreview\.net|google\.com|notion\.so|notion\.site|medium\.com|reddit\.com|linkedin\.com|discord\.com|discord\.gg|bsky\.app)$/i;
const host = (u: URL) => u.hostname.toLowerCase().replace(/^www\./, "");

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
  const file = `https://${u.hostname}/.well-known/priors.txt`;
  return u.pathname === "/.well-known/priors.txt" ? { kind: "site", fetch: file, link: file } : null;
}

/** Whether a file holds the code where only its maker could have put it: a line of its own in the site's file, or anywhere in the README. */
export function holdsCode(text: string, code: string, place: ProofPlace): boolean {
  return place.kind === "repo" ? text.includes(code) : place.kind === "site" && text.split(/\r?\n/).some((l) => l.trim() === code);
}

/** The X accounts a page links to, for Adam's notes only: a link is not ownership. */
export function xLinks(html: string): string[] {
  const skip = new Set(["intent", "share", "home", "search", "hashtag", "i", "privacy", "tos", "explore", "login", "signup"]);
  return [...new Set([...html.matchAll(/https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:#!\/)?@?([A-Za-z0-9_]{1,15})(?=[\/?"'\s<&#)\]]|$)/gi)].map((m) => m[1].toLowerCase()))].filter((x) => !skip.has(x));
}

export interface Proof { kind: ProofPlace["kind"]; codeFound: boolean; /** x only: the account that posted it, and whether the benchmark's own page links to it. */ author?: string; linked?: boolean }
/**
 * Whether a claim is granted without Adam. The facts (a code this account was given, found in a place only the benchmark's maker controls) are
 * checked by code; the model can only withhold, never grant, so nothing a claimant writes can talk its way past them.
 */
/** How often one claim is reviewed by itself. After that it is Adam's. */
export const MAX_REVIEWS = 6;
export function autoApproves(signedIn: boolean, proof: Proof | null, verdict: "maker" | "unsure" | "not_maker"): boolean {
  return signedIn && !!proof?.codeFound && proof.kind !== "x" && verdict === "maker";
}
