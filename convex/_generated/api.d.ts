/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as agentBudget from "../agentBudget.js";
import type * as agentToken from "../agentToken.js";
import type * as benchmarkPageRules from "../benchmarkPageRules.js";
import type * as benchmarkPages from "../benchmarkPages.js";
import type * as benchmarkStars from "../benchmarkStars.js";
import type * as claimRules from "../claimRules.js";
import type * as claims from "../claims.js";
import type * as crons from "../crons.js";
import type * as dev from "../dev.js";
import type * as http from "../http.js";
import type * as lineups from "../lineups.js";
import type * as profiles from "../profiles.js";
import type * as requestRules from "../requestRules.js";
import type * as requests from "../requests.js";
import type * as shortLinkPath from "../shortLinkPath.js";
import type * as shortLinks from "../shortLinks.js";
import type * as validators from "../validators.js";
import type * as watchRules from "../watchRules.js";
import type * as webhookRules from "../webhookRules.js";
import type * as webhooks from "../webhooks.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  agentBudget: typeof agentBudget;
  agentToken: typeof agentToken;
  benchmarkPageRules: typeof benchmarkPageRules;
  benchmarkPages: typeof benchmarkPages;
  benchmarkStars: typeof benchmarkStars;
  claimRules: typeof claimRules;
  claims: typeof claims;
  crons: typeof crons;
  dev: typeof dev;
  http: typeof http;
  lineups: typeof lineups;
  profiles: typeof profiles;
  requestRules: typeof requestRules;
  requests: typeof requests;
  shortLinkPath: typeof shortLinkPath;
  shortLinks: typeof shortLinks;
  validators: typeof validators;
  watchRules: typeof watchRules;
  webhookRules: typeof webhookRules;
  webhooks: typeof webhooks;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
