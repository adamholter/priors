import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
// Files uploaded on /request whose report was never sent.
crons.interval("sweep unsent request files", { hours: 6 }, internal.requests.sweepFiles, {});
// Images taken off a benchmark's page, or never put on it.
crons.interval("sweep unused benchmark images", { hours: 12 }, internal.benchmarkPages.sweepImages, {});
// Tells webhooks what a data publish changed.
crons.interval("webhooks: look for new data", { minutes: 2 }, internal.webhooks.check, {});
crons.interval("webhooks: read watched answers", { minutes: 2 }, internal.webhooks.look, {});
crons.interval("webhooks: forget unwatched answers", { hours: 12 }, internal.webhooks.prune, {});
crons.interval("webhooks: drop old rows", { hours: 12 }, internal.webhooks.sweep, {});
export default crons;
