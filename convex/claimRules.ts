/** The pure rule for claims on benchmark pages, shared by `claims.ts`, `requests.ts` and the tests. */

/**
 * Whether a claim is granted the moment it is sent. Every claim from a signed-in account with a Priors page is, unless Adam has said no:
 * he declined one this account sent for the benchmark, or he took access to the benchmark away from anyone. Those wait on /admin.
 */
export function autoGrants(c: { hasPage: boolean; declinedBefore: boolean; accessRemoved: boolean }): boolean {
  return c.hasPage && !c.declinedBefore && !c.accessRemoved;
}
