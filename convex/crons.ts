import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
// Files uploaded on /request whose report was never sent.
crons.interval("sweep unsent request files", { hours: 6 }, internal.requests.sweepFiles, {});
// Images taken off a benchmark's page, or never put on it.
crons.interval("sweep unused benchmark images", { hours: 12 }, internal.benchmarkPages.sweepImages, {});
export default crons;
