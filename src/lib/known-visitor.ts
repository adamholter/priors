const cookie = (names: string) => ({ type: "header" as const, key: "cookie", value: `(?:.*;\\s*)?(?:${names}).*` });
/** Clerk's cookies, as in `lib/auth.ts`: a session, or a last sign-in time that is not 0. Some setups add a suffix to the name. */
const SESSION = "__session(?:_[^=;]*)?=|__client_uat(?:_[^=;]*)?=[1-9]";
export const SIGNED_IN = [cookie(SESSION)];
/** Requests for a /rank of the visitor's own: a mix they fitted here, or a sign-in. `next.config.ts` and `src/proxy.ts` match on them. */
export const KNOWN_VISITOR = [cookie(`priors(?::|%3A)mix=|${SESSION}`)];
/** Added to a known visitor's request for /rank, in place of the plain address the CDN answers. */
export const MINE_PARAM = "mine";
