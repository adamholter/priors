// The GitHub repo that holds the run files, for the add-a-run form's links. The site is served by
// Cloudflare Pages, so this can't come from its address.
export const REPO = { owner: "PreTrainBench", name: "PreTrainBench", branch: "main" };

// Where the run files sit inside that repo.
export const RUNS_DIR = "results/runs";

// The paper's address. Empty until it is out; once set, the front page links to it.
export const PAPER_URL = "";

// Agents whose runs the site leaves out everywhere, by model id. The run files stay in the repo, and
// the model is left out of the Predictions tab too, both as a run and as a predictor.
export const HIDDEN_AGENTS = [];
// Agents left out of every table, every chart and the Predictions tab, by model id. Their run pages
// still open from a direct link.
export const LINK_ONLY_AGENTS = ["meta/muse-wonder-full-1.0"];

// The form at /add and /edit that writes a run file. Off on the public site, where those addresses
// open the leaderboard instead.
export const ADD_FORM = false;

// Runs whose trace the Traces page leaves out, by run id: the ablations and earlier runs (all but the
// 1,048 GPU-hour run and the exploration run), and the run of the link-only agent. The trace files
// stay in the repo.
export const NO_TRACE = ["1020-004018-8083", "1026-160359-fd7d", "1026-160419-80db", "1109-202424-7675", "1111-162301-7a6f", "1123-192805-9dd1"];
