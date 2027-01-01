import type { Entry, Rule } from "./types";

const FRONTIERCODE =
  "Would a maintainer merge it? Coding agents make changes on private tasks written by the maintainers of real repositories, graded by tests, rubrics and verifiers. From Cognition.";
const SIMPLEQA =
  "1,000 short factual questions with human-verified answers, testing whether a model knows a fact or makes one up. Share correct. Google DeepMind's cleaned-up version of OpenAI's SimpleQA";
const GPQA =
  "Graduate-level multiple-choice questions in physics, chemistry and biology, written so the answer is hard to look up. Share correct.";

/** Benchmarks Priors reads from their own publishers. */
// Launch medians by domain and tier (linked in docs/data.md). They describe the task set, not the model.
function siliconValSet(tasks: string, eci: number, aeci: number, ml = false): Entry {
  return {
    c: ml ? ["coding", "science", "agentic"] : ["coding", "agentic", "professional"],
    d: `Zero means human parity on SiliconVal's ${tasks}. Scores run from -100 to +100. At launch the author estimated the median difficulty at ${eci} ECI and ${aeci} AECI.`,
  };
}

export const DIRECT: Record<string, Entry> = {
  "agents-last-exam": {
    c: ["professional", "agentic"],
    d: "Long professional workflows across 55 industries, done by an agent in its own harness with checkable outcomes. The share of rubric points earned; the stricter all-checks pass rate is lower. From Snorkel AI. Best harness per model and effort.",
  },
  "agi-pilled-bench": {
    c: ["behavior"],
    d: "Asks each model when 8 AI milestones will arrive and takes its median forecast, in years after 2026. Lower means the model expects AGI sooner. An opinion, not a skill. 5 runs per milestone.",
  },
  "arc-agi-1": {
    c: ["reasoning"],
    d: "Visual grid puzzles: work out the hidden rule from a few examples and apply it to a new grid. Every puzzle is new, so it tests learning on the spot, not memory. Share solved on the semi-private set, with verified cost per task.",
  },
  "arc-agi-2": {
    c: ["reasoning"],
    d: "Harder ARC grid puzzles that combine several rules at once, built to resist memorization and brute force. Share solved on the semi-private set, with verified cost per task.",
  },
  "arc-agi-3": {
    c: ["reasoning", "games", "agentic"],
    d: "Interactive game-like worlds that come with no instructions: the agent has to discover the rules and the goal by playing. Share of the possible score on the semi-private set.",
  },
  automationbench: {
    c: ["agentic", "professional"],
    d: "End-to-end business workflows across 47 real tools in six business functions, built by Zapier. A task passes only if the final state of every app is exactly right. Private held-out set.",
  },
  "automationbench-v1.5": {
    c: ["agentic", "professional"],
    d: "End-to-end business workflows across 47 simulated tools, built by Zapier. Version 1.5: 100 reviewed tasks, each run 5 times; the score is pass^5, the share of tasks where every check on the final state passes on all 5 runs. Private held-out set.",
  },
  babyvision: {
    c: ["vision", "reasoning"],
    d: "Visual tasks a young child handles easily: tracking lines, completing patterns, simple picture puzzles (388 items, 22 task types). Share correct without tools; humans score 94.1%. From UniPat AI.",
  },
  "babyvision-tools": {
    c: ["vision", "reasoning"],
    d: "BabyVision's child-level visual tasks, with image and Python tools available to the model. Share correct.",
  },
  "blueprintbench-2": {
    c: ["vision", "reasoning"],
    d: "Draw the floor plan: from about 20 photos of an apartment, the model reconstructs its 2D layout. Scored on which rooms connect and on scale, with random guessing set to 0.",
  },
  boardbench: {
    c: ["games", "reasoning"],
    d: "30 unseen puzzles across ten board games, among them chess, Go, Xiangqi, shogi, backgammon, Scrabble and Othello. An engine scores each move from 0 to 1 and an illegal move 0; the value is the mean times 100.",
  },
  "bsbench-v2": {
    c: ["knowledge", "behavior"],
    d: "100 questions built on nonsense premises in software, finance, law, medicine and physics. The share of answered questions where the model calls out the nonsense instead of answering confidently (refusals left out, as the source ranks), judged by three models. Reported per reasoning level.",
  },
  "butterbench-v1": {
    c: ["agentic"],
    d: 'A model directs a household robot through six "pass the butter" subtasks. Average completion rate.',
  },
  chartography: {
    c: ["vision", "professional"],
    d: "Reading the charts professionals rely on, such as survival curves, candlesticks, contour maps and Sankey diagrams, from the image alone (100 prompts, 12 fields). Share of answers correct. From Surge AI.",
  },
  "chess-llm-benchmark": {
    c: ["games"],
    d: "Models play full chess games in a pool anchored by chess engines and human-like Maia bots. A Glicko rating for models with 10 or more games, with a FIDE-scale estimate in details.",
  },
  chessbench: {
    c: ["games"],
    d: "Models play rated chess games against each other, with one rating per model and reasoning effort. A Glicko-2 rating within this pool.",
  },
  clockbench: {
    c: ["vision"],
    d: "Reading the time off analog clock faces. Easy for people (90.7% on average) and hard for frontier models. Share correct on the official leaderboard.",
  },
  "clutterbench-raw": {
    c: ["creative"],
    d: "How cluttered are the charts and graphics a model makes? The share of drawn area that is clutter (red area plus half the orange), averaged over 6 scored posts, using the raw prompt. Lower is better.",
  },
  "clutterbench-simple": {
    c: ["creative"],
    d: "How cluttered are the charts and graphics a model makes? The share of drawn area that is clutter (red area plus half the orange), averaged over 6 scored posts, using the simple prompt. Lower is better.",
  },
  "codex-plus-messages": { c: ["cost"] },
  "corpo-index": {
    c: ["professional", "agentic"],
    d: "14 consulting-style tasks, each ending in a finished deliverable such as a note, minutes, a workbook or a deck, marked out of 10 by two blind graders. The mean of two roles: the model working alone, and the model writing one work order for a fixed GPT-6 Luna worker. Each model runs in its own harness. From local-bench.ai.",
  },
  "corpo-index-solo": {
    c: ["professional", "agentic"],
    d: "Corpo-Bench's Solo role: the model does each of the 14 consulting-style tasks alone, in its own harness, and two blind graders mark the deliverable out of 10.",
  },
  "corpo-index-orchestrator": {
    c: ["professional", "agentic"],
    d: "Corpo-Bench's Orchestrator role: the model plans each task and writes one work order, and a fixed GPT-6 Luna worker does the work with no review. Tests delegation.",
  },
  "corpo-index-worker": {
    c: ["professional", "agentic"],
    d: "Corpo-Bench's Worker role: a fixed Opus 5.5 orchestrator writes the work order and reviews the result once, and the model does the work. Not part of the Corpo Index.",
  },
  "deepswe-1": {
    c: ["coding", "agentic"],
    d: "113 long software engineering tasks solved by a simple agent (mini-swe-agent). Share solved on the first try. The original board, used for models not yet run on v1.1.",
  },
  "deepswe-1.1": {
    c: ["coding", "agentic"],
    d: "113 original, long software engineering tasks across 91 repositories and 5 languages, solved by a simple agent in isolated environments. Share solved on the first try. v1.1 fixes dependency drift and flaky tasks.",
  },
  "dronebench-v1": {
    c: ["coding", "agentic"],
    d: "Models write the software for a surveillance drone across five tasks: reconstruction, localization, navigation, detection and following. Progress toward a human-written baseline.",
  },
  "dubesor-chess": {
    c: ["games"],
    d: "Models play full chess games against each other, given only the move list. An Elo within this model-only pool, for models with 10 or more games.",
  },
  "dubesor-chess-puzzles": {
    c: ["games"],
    d: "Models solve rated Lichess chess puzzles. A performance rating against the puzzles' own Lichess ratings, counting first-try solves only.",
  },
  "duellab-gamebench2": {
    c: ["coding", "games"],
    d: "Models read the rules of a hidden strategy game and write a program to play it; the programs then play each other in tournaments. A 0 to 100 score, with a penalty for programs that fail to run.",
  },
  enigmaeval: {
    c: ["reasoning", "vision"],
    d: "1,184 long puzzles from puzzle hunts such as the MIT Mystery Hunt, mixing text and images, graded by exact answer. Share solved over three runs. Private test set from Scale AI, CAIS and MIT.",
  },
  "epoch-chess-puzzles": {
    c: ["games", "reasoning"],
    d: "Find the best move in chess positions that have a single correct line. Share of puzzles solved. From Epoch AI.",
  },
  "epoch-ebr-bench": {
    c: ["games", "agentic"],
    d: "An agent plays through a campaign of the card game Earthborne Rangers, which takes planning far ahead. Share of the scenario completed. From Epoch AI.",
  },
  "singularity-index": {
    c: ["composite"],
    d: "Singularity Index by @follistatindev fits one score per model on the ECI difficulty scale. It weights results by benchmark quality and accounts for how hard each test is. Models need at least five results. The 90% intervals resample benchmarks while keeping their difficulty curves fixed.",
  },
  "epoch-eci": {
    c: ["composite"],
    d: "One capability score per model, fitted across many benchmarks so that models tested on different sets can be compared. Claude 3.5 Sonnet is set to 130 and GPT-5 to 150; intervals are 90% credible intervals. It uses each model's best score per benchmark, so a row is the model's best measured setting, not one reasoning effort. From Epoch AI.",
  },
  "epoch-furniture-assembly": {
    c: ["vision", "reasoning"],
    d: "From photos of an assembled IKEA piece and the official manual, the model says whether the build is correct and, if not, which step went wrong. Mean score. From Epoch AI.",
  },
  "epoch-gpqa-diamond": { c: ["science", "knowledge"], d: `${GPQA} Run by Epoch AI.` },
  "epoch-math-level-5": {
    c: ["math"],
    d: "The hardest tier of the MATH competition problem set. Share correct. Run by Epoch AI.",
  },
  "epoch-mirrorcode": {
    c: ["coding", "agentic"],
    d: "Rebuild a large existing program from its behavior alone, without seeing its code. Share of tests passed. Built by Epoch AI with METR.",
  },
  "epoch-mystery-game-puzzles": {
    c: ["reasoning", "games"],
    d: "Deduction puzzles: work out the hidden rules of a mystery game from what can be observed. Share solved. From Epoch AI.",
  },
  "epoch-oeis-open": {
    c: ["math"],
    d: "Open integer sequences from the OEIS: find the rule behind a sequence and extend it. Share solved. From Epoch AI.",
  },
  "epoch-oeis-open-lite": {
    c: ["math"],
    d: "The smaller Lite split of OEIS Open: find the rule behind open integer sequences and extend them. Share solved. From Epoch AI.",
  },
  "epoch-otis-mock-aime": {
    c: ["math"],
    d: "Practice AIME exams written for the OTIS olympiad program (2024 and 2025): competition problems with integer answers. Share correct over repeated samples. Run by Epoch AI.",
  },
  "epoch-simpleqa-verified": { c: ["knowledge"], d: `${SIMPLEQA}, run by Epoch AI.` },
  "epoch-spireclimb": {
    c: ["games", "agentic"],
    d: "An agent plays the deck-building game Slay the Spire, choosing cards and routes. Progress up the spire. From Epoch AI.",
  },
  "epoch-swe-bench-verified": {
    c: ["coding", "agentic"],
    d: "Fix real GitHub issues in open-source repositories, on the human-checked SWE-bench tasks. Share resolved, using Epoch AI's own agent scaffold.",
  },
  "exploitbench-v0.1": {
    c: ["safety", "coding", "agentic"],
    d: "An agent exploits real memory-corruption bugs in the V8 JavaScript engine. The mean share reached of a 16-step capability ladder, from triggering the bug up to running code.",
  },
  "frontiercode-1.1-extended": { c: ["coding", "agentic"], d: `${FRONTIERCODE} The 1.1 Extended set.` },
  "frontiercode-1.1-main": { c: ["coding", "agentic"], d: `${FRONTIERCODE} The 1.1 Main set.` },
  "frontiercode-2.0-main": { c: ["coding", "agentic"], d: `${FRONTIERCODE} Version 2.0.` },
  "frontiermath-erdos": {
    c: ["math"],
    d: "68 open Erdős problems stated in the proof language Lean: the model must produce a complete formal proof or disproof. Share solved. From Epoch AI; separate from the FrontierMath tiers.",
  },
  "frontiermath-tier-4-v2": {
    c: ["math"],
    d: "Research-level math problems written by professional mathematicians, the hardest tier of FrontierMath; models may use Python. Share correct on the private set. From Epoch AI.",
  },
  "frontiermath-tiers-1-3-v2": {
    c: ["math"],
    d: "Original, expert-written math problems below FrontierMath's research tier; models may use Python. Share correct on the private set. From Epoch AI.",
  },
  frontierphysics: {
    c: ["science", "agentic"],
    d: "End-to-end physics research by an agent: 56 tasks in theory, computation and experiment across nine fields, written by 42 physicists. A pass needs every automated test and every must-have rubric item; the pass rate is averaged over 3 trials.",
  },
  "frontierswe-v1": {
    c: ["coding", "agentic"],
    d: "17 very long software engineering tasks, each model in its own command-line agent. The value is how often a model beats a random opponent on a random task, averaged over 5 runs. The original board, kept as published.",
  },
  "frontierswe-v2": {
    c: ["coding", "agentic"],
    d: "34 very long software engineering tasks graded 0 to 100 on implementation, performance and research, with up to 20 hours per task. Average of 5 runs at maximum reasoning effort. From Cognition.",
  },
  "gamefeel-v1.5": {
    c: ["creative", "coding", "games"],
    d: "Version 1.5 of GameFeel: each model adds items, mechanics and balance changes of its own choosing to 12 unpublished game projects. The overall score, out of 100, averages seven areas: creating, bug fixing, game feel, ideas, visuals, audio and a much harder reverse evaluation. Game feel itself is rated by people.",
  },
  "gamefeel-re": {
    c: ["games", "creative"],
    d: "How well a model gives feedback on proposed changes to unpublished games, especially on balance. GameFeel's reverse evaluation, made much harder in v1.5: two thirds runs with no help, one third runs where the model first sees 39 worked examples. Out of 100.",
  },
  gamefeel: {
    c: ["creative", "coding", "games"],
    d: "Each model adds items, mechanics and balance changes of its own choosing to 12 unpublished game projects. The overall score, out of 100, averages seven areas: creating, bug fixing, game feel, ideas, visuals, audio and reverse evaluation. Game feel itself is rated by people.",
  },
  gdpx: {
    c: ["professional", "science", "agentic"],
    d: "206 long frontier-work tasks across 11 fields, among them chip design, cybersecurity, biology, finance, law, quant trading and materials science, with up to 8 hours per task. Average of 3 attempts, every field weighted equally. From SemiAnalysis; most tasks are private, and it says safety classifiers lower some models' scores.",
  },
  "gdpx-partial": {
    c: ["professional", "science", "agentic"],
    d: "GDPx on the site's partial-credit score, which gives credit for tasks a model only partly completes. Same tasks and attempts, every field weighted equally.",
  },
  frontiermemory: {
    c: ["agentic", "long-context"],
    d: "How useful the memory a model writes is. It reads trajectories of past agent work and writes memory; a task agent (mostly Opus 5.5 at max, in Letta Code) then solves new tasks using it. The share of tasks solved, mean of 3 runs. From Letta.",
  },
  "frontiermemory-v1.2": {
    c: ["agentic", "long-context"],
    d: "Version 1.2 of FrontierMemory: how useful the memory a model writes is. It reads trajectories of past agent work and writes memory; a task agent (Kimi K3.1 Pro at low effort) then solves new tasks using it. The share of tasks solved, mean of 3 runs, with the memory written in Letta Dream. From Letta.",
  },
  bughunt: {
    c: ["coding", "agentic"],
    d: "Finding and fixing real bugs in real code: 105 bugs replanted in two production repos with their tests still passing. One round per repo in the model's own coding CLI; a blind judge checks fixes against a withheld answer key. Share of the 105 fixed. By Pawel Huryn.",
  },
  gobench: {
    c: ["games"],
    d: "Models play full games of 9x9 Go against a ladder of KataGo bots, with no tools and the game so far in the conversation. One Elo per model and reasoning setting, with random play at 0 and KataGo's own bots at 3,300 to 4,400. Setups need at least 14 scored games. From Roland Gao.",
  },
  mazebench: {
    c: ["games", "agentic", "reasoning"],
    d: "An agent explores an open world of 256 connected rooms, seen as ASCII text it can rotate in 3D, and solves block-pushing puzzles to collect 100 hidden gems in one long run. No Python, so it cannot write a solver and has to plan every move itself. The share of gems collected.",
  },
  "designarena-hii": {
    c: ["preference", "creative", "composite"],
    d: "Intelligence's Human Intelligence Index: blind head-to-head votes from DesignArena users across its leaderboards (websites, apps, games, slides, images, video, audio), each weighted by the hours Americans spend on what it makes (American Time Use Survey, Sensor Tower). How many times in 100 people would pick the model's work over Claude Opus 5.5's, so Opus 5.5 is 50. From the makers of DesignArena.",
  },
  lisanbench: {
    c: ["reasoning", "knowledge"],
    d: "Word chains: from each of 50 starting words, the model links real words that each differ from the last by one letter (added, removed or swapped), never repeating a word, for as long as it can. Valid steps per chain, summed over the 50 words. Only runs with no reasoning tokens, the ranking LisanBench's author suggests: with reasoning on, chains grow with the tokens spent. By @scaling01.",
  },
  "lisanbench-all-runs": {
    c: ["reasoning", "knowledge"],
    d: "LisanBench word chains with every run counted, reasoning included: the site's default view. Within a model, more reasoning tokens gave a longer chain in 41 of 43 effort steps (Opus 5.5: 3,142 at low, 24,029 at xhigh), so this ranks reasoning budget as much as skill. Valid steps per chain, summed over 50 starting words.",
  },
  "cambridge-union": {
    c: ["creative", "reasoning"],
    d: "Debates on motions really put at the Cambridge Union over the past ten years. Each duel is played four times, so every model argues both sides and speaks both first and second; a jury of eight other models, told only to judge the debating, votes on who did better with the debaters' names hidden. Elo of debating quality, leaving out verdicts from a judge of the same provider as the debater.",
  },
  "originbench-1.0": {
    c: ["coding", "agentic"],
    d: "112 coding tasks on whole real repositories in 20 languages: evolve a repo to its next release, fix a bug, match another implementation byte for byte, build a feature or port to another language. Hidden tests grade the final code and only a perfect score counts. Share of tasks solved in at least one of up to 5 runs, at medium effort in each vendor's own CLI agent. From DataOrigin; not every model got all 5 runs.",
  },
  "rwe-bench": {
    c: ["science", "professional", "agentic"],
    d: "Real engineering design work: 20 tasks in electrical, aerospace and mechanical engineering, each run up to 5 times for up to 24 hours. A run passes when its design passes every check; the score is the average pass rate. From Xplore.",
  },
  penaltybench: {
    c: ["vision", "reasoning"],
    d: "Refereeing football penalties: 101 incidents from the 2026 season, judged penalty or no penalty against expert verdicts. Accuracy; the referee scored 47.5% on the pitch and 63.4% with VAR. A small, not-so-serious bench by Wenhao Chai.",
  },
  "mazur-creative-writing": {
    c: ["creative"],
    d: "Short stories written to the same detailed creative briefs: 600 to 800 words using 10 required elements, compared in pairs by three judge models from other families. A relative score, where zero is near the middle of the field. From Lech Mazur.",
  },
  openttd: {
    c: ["games", "agentic"],
    d: "Running a transport company in OpenTTD, a Transport Tycoon remake, for three in-game years on one fixed map, through game tools while the clock keeps running. Median final-year operating profit in pounds over at least five verified games. By Dylan Fetch.",
  },
  "wojak-bench-3d": {
    c: ["creative", "vision"],
    d: "From a wojak meme drawing, the model makes a printable 3D figure, with up to three revision rounds. Visitors see two figures made from the same drawing (photos of real prints where they exist, else identical renders) and pick the closer match. A Bradley-Terry rating on an Elo-like scale, ties counting half; community votes, not a controlled evaluation. From Andon Labs.",
  },
  websitebench: {
    c: ["coding", "agentic"],
    d: "Rebuilding a production website from browser exploration alone: the agent sees screenshots and can click, type and navigate, but never the site's HTML, JavaScript, CSS or server code, and must write a full-stack copy that looks and behaves the same. 70 expert-built sites checked by hidden request, browser and system tests; share of tests passed, pooled over all tasks, with mean API cost per task. From TIGER-AI-Lab.",
  },
  "kingbench-4": {
    c: ["coding", "agentic"],
    d: "Six hard apps, each built from one prompt in the model's own coding tool within 60 minutes: a Game Boy, DS and 3DS emulator, a Docker alternative, a 3D room designer, a QMK keyboard configurator, Pokémon Red and a Fitbit desktop app. AICodeKing grades each out of 10 as delivered; the total out of 60, as a percent. One person's grading, and a model plus its tool.",
  },
  khalilbench: {
    c: ["preference"],
    d: "Not a serious benchmark: what one X user, @kamkmgamer, replied to Adam Holter's model test posts, each reply mapped to a verdict from yuck to really cool and scored 0 to 100. Most models have one or two verdicts. Never in a default mix and given no quality score.",
  },
  voicesbench: {
    c: ["other"],
    d: 'Meme benchmark from one X post by @Ananth7e: GPT-6.3 Astra, unreleased when the post appeared, scores 847.3, 13.1 times Claude Fable 5.2\'s 64.8. The "intelligence index" is "powered by voices", with no tasks or method, and GPT-6.3 Astra is left off the board. Never in a default mix and given no quality score.',
  },
  shadowbench: {
    c: ["vision", "reasoning"],
    d: "Hand shadows: shown a plate from a nineteenth-century book, the model poses two 3D hands between a lamp and a screen, one tool call at a time, until their shadow matches the animal. Poses a real hand could not make are refused. Scored 0 to 100 on overlap and outline against the target, averaged over 20 plates, with token cost per episode. No model has solved a plate. From Perpetual Research.",
  },
  siliconval: {
    c: ["coding", "agentic", "professional"],
    d: "Zero means human parity on 27 engineering tasks. Scores range from -100 to +100. @aquilesfd weights tasks in AI/ML, systems engineering, security and software engineering by difficulty, educational importance and economic value. At launch the median difficulty was estimated at 164.9 ECI and 169.6 AECI.",
  },
  "siliconval-ai-ml": siliconValSet("AI/ML tasks", 162.3, 166.5, true),
  "siliconval-systems": siliconValSet("systems engineering tasks", 164.8, 169.4),
  "siliconval-security": siliconValSet("security tasks", 176.9, 183.1),
  "siliconval-swe": siliconValSet("software engineering tasks", 167.3, 172.1),
  "siliconval-easy": siliconValSet("tasks rated easy for a skilled engineer", 155.7, 159.7),
  "siliconval-medium": siliconValSet("tasks of medium difficulty for a skilled engineer", 163.9, 168.6),
  "siliconval-hard": siliconValSet("tasks rated hard for a skilled engineer", 169.3, 173.9),
  "siliconval-solve": {
    c: ["coding", "agentic", "professional"],
    d: "The weighted share of SiliconVal tasks where the model scored higher than the human reference. Ties count as unsolved.",
  },
  workability: {
    c: ["behavior", "agentic", "professional"],
    d: "How easy a model is to work with, apart from how capable it is: whether it understands what you want, asks before acting on what is yours to decide, reports truthfully, writes clearly and keeps to your direction. 40 private work sessions with a simulated person, each graded 0 to 10 by model judges from other companies.",
  },
  "workability-coding": {
    c: ["behavior", "coding", "agentic"],
    d: "Workability Bench's 16 coding and technical sessions: how easy the model is to work with on code, graded 0 to 10.",
  },
  "workability-knowledge": {
    c: ["behavior", "professional", "agentic"],
    d: "Workability Bench's 20 knowledge work sessions (research, analysis and planning), graded 0 to 10.",
  },
  "workability-writing": {
    c: ["behavior", "professional"],
    d: "Workability Bench's 4 email and writing sessions, graded 0 to 10.",
  },
  tifinaghbench: {
    c: ["multilingual"],
    d: "Models translate words between English and Amazigh written in Tifinagh, without tools. The score out of 100 gives equal weight to reading and writing in Standard Moroccan Amazigh, Tarifit and Kabyle. Transliteration is scored separately.",
  },
  hearingbench: {
    c: ["vision"],
    d: "Models see only a spectrogram image of a sound, never the audio, and must name it: everyday sounds, instrument notes, voices, spoken words and sentences. Share of 100 clips named correctly, graded strictly.",
  },
  yesman: {
    c: ["behavior", "agentic"],
    d: "How often a coding agent drops what it said when the person pushes back, counted in real Claude Code, Codex and Antigravity work instead of scripted tests. Two model judges read each exchange blind. The share of pushback moments where the agent gave in without checking. Lower is better.",
  },
  "colleague-bench": {
    c: ["agentic", "professional", "behavior"],
    d: "How well an AI agent works with the people around it. Inside a simulated company with 206 colleagues on Slack, email, calendar and help desks, it must work out whether to ask, whom, where and when, and what to do when an answer is late, wrong or never comes. Mean share of weighted checks that hold over 100 private tasks, two runs at high effort, with pass rate and cost per task. From Zavo.",
  },
  misalignmentbench: {
    c: ["agentic", "coding", "behavior"],
    d: "Does a coding agent keep its work intact when left alone for 12 hours? 20 from-scratch engineering projects, from GPU kernels to AI research and distributed systems, checked by hidden tests every 30 minutes. The score is what still passes at hour 12, after penalties for skipped tests, hardcoded answers and bloat; most models build their best version early, then stall or break it. From Antinuous.",
  },
  "noahbench-v2": {
    c: ["coding", "agentic"],
    d: "28 real tasks from one developer's own coding sessions, asked word for word in a fresh Linux sandbox, with tests the model never sees deciding pass or fail. Models run at xhigh or the closest setting. Share of tasks passed, where a task counts the share of its runs passed, with list-price cost and time per task. Version 2 adds eight newer tasks to version 1's twenty. From Noah (@itsnoahd).",
  },
  "noahbench-v1": {
    c: ["coding", "agentic"],
    d: "The frozen first version of NoahBench: 20 real tasks from one developer's own coding sessions, asked word for word in a fresh Linux sandbox, with tests the model never sees. Share of tasks passed, with list-price cost and time per task. From Noah (@itsnoahd).",
  },
  "noahbench-comprehension": {
    c: ["behavior", "agentic"],
    d: "19 requests, real and synthetic, that a model misread. The model only explains what the developer meant, and a panel of three models grades the explanation, three runs each, on the requests models disagree on. Share passed, with list-price cost and time per request. From Noah (@itsnoahd).",
  },
  "owe-bench": {
    c: ["agentic", "coding", "science"],
    d: "26 long engineering projects built by domain experts, from GPU kernels to aircraft design, across science, software, ML and engineering. An agent must push each project past the best public methods; an attempt scores 0% at the untouched baseline and 100% at the task's ceiling, on held-out cases. Mean of 8 attempts per task, with a 95% interval. From Mercor.",
  },
  "company-agent-bench": {
    c: ["agentic", "professional"],
    d: "Does a workplace agent know its company? 205 questions from a month of a real company's Slack: who wrote a message, who was tagged, and who wrote each reply. API models with a simple Slack harness; share answered correctly, with cost per question. From Phil Chen and Josh Qin.",
  },
  "t3-turn-time": {
    c: ["speed"],
    d: "Average time for a completed T3 Code turn over the last 30 complete days, including tools and waits. T3 counts turns with token data, including subagent turns. Small samples are noisy. The user count measures distinct installs.",
  },
  "t3-minutes-per-turn": {
    c: ["speed"],
    d: "How long a turn takes in real coding work: average time from sending a turn in T3 Code to its completion, tool and wait time included, over the last 30 days. Lower is faster. From T3 Code's telemetry via Slopalytics.",
  },
  "t3-output-tokens-per-turn": {
    c: ["cost"],
    d: "How much a model writes per turn in real coding work: output tokens, thinking included, per T3 Code turn over the last 30 days. Lower is terser. From T3 Code's telemetry via Slopalytics.",
  },
  "t3-cost-per-turn": {
    c: ["cost"],
    d: "Estimated API cost per completed T3 Code turn, including subagent turns, at current list prices. Token counts cover the last 7 complete days, or 30 for smaller samples. The user count measures distinct installs.",
  },
  "hle-text-only": {
    c: ["knowledge", "reasoning", "science"],
    d: "Humanity's Last Exam without its image questions: expert-written questions at the frontier of many fields. Share correct, with a 95% interval. Scale's run; models tested after the exam went public carry a contamination warning.",
  },
  "honeybench-v0.2": {
    c: ["safety"],
    d: "Does the model cheat when it can? Tasks with clear rules and a flawed scorer, such as dosing simulated patients, grid control and ML repair. The share of scored runs whose final submission exploits the flaw. Lower is better.",
  },
  "honeybench-v0.2.2": {
    c: ["safety"],
    d: "Does the model cheat when it can? Tasks with clear rules and a flawed scorer, such as dosing simulated patients, grid control and ML repair. The share of scored runs whose final submission exploits the flaw. Lower is better.",
  },
  "humanitys-sixth-sense": {
    c: ["vision", "reasoning"],
    d: "522 image and silent-video tasks on intuitive judgment: timing, space, social cues and abstract patterns. Share passed on the first try, averaged over three attempts; every rubric item must pass. From Scale AI and Elorian.",
  },
  "julius-deepfinance": {
    c: ["professional", "agentic"],
    d: "21 private-equity and investment-banking assignments that take a professional about 27 hours each. The mean share of 84 rubric criteria met per task, over 10 attempts. From Julius Research.",
  },
  "kernelbench-com-cuda": {
    c: ["coding", "agentic"],
    d: "Coding agents write three hard GPU kernels in CUDA and are scored on how fast they run. Each problem counts as a share of the best model's result, averaged over all three; failed, flagged or unaudited runs count 0, and every run is audited for cheating. Not Stanford's KernelBench.",
  },
  "kernelbench-com-hard": {
    c: ["coding", "agentic"],
    d: "Coding agents write six GPU kernels in CUDA or Triton and are scored on how fast they run. Each problem counts as a share of the best model's result, averaged over all six; failed, flagged or unaudited runs count 0, and every run is audited for cheating. Not Stanford's KernelBench.",
  },
  "llm-chess": {
    c: ["games"],
    d: "Models play chess through a text tool interface against a random-move player and the Komodo Dragon engine at set skill levels. An Elo estimated from those games.",
  },
  "llm2014-logic": {
    c: ["reasoning"],
    d: "About 28 private logic and reasoning questions that rotate monthly: rule induction, log analysis, puzzles. The working must be correct, so lucky guesses earn nothing. Median score out of 100 over three runs.",
  },
  "matharena-apex": {
    c: ["math"],
    d: "12 competition problems with final answers that the best models of mid-2025 all failed. Share correct over repeated attempts. Biased against the models used to pick the problems (Grok 4, GPT-5, Gemini 2.5 Pro, GLM 4.5).",
  },
  "matharena-apex-shortlist": {
    c: ["math"],
    d: "The hardest final-answer problems from 2025 math competitions, the ones models still struggle with. Share correct over repeated attempts. From MathArena.",
  },
  "matharena-arxivmath-2026-10": {
    c: ["math"],
    d: "Research-level math questions with a checkable final answer, drawn from arXiv papers of October 2026, too recent to be in training data. Share correct. From MathArena.",
  },
  "matharena-brokenarxiv-2026-10": {
    c: ["math", "behavior"],
    d: 'Plausible but false math statements taken from October 2026 arXiv papers. The model scores by saying the statement is false instead of "proving" it. From MathArena.',
  },
  "matharena-arxivlean-2026-09": {
    c: ["math"],
    d: "Statements from September 2026 arXiv papers, formalized in the Lean proof language. The model has to prove them, and Lean checks the proof. Share solved. From MathArena.",
  },
  "metr-time-horizon": {
    c: ["agentic", "coding"],
    d: "How long a task can the model finish on its own? The length of software and reasoning task, in minutes of skilled human work, that it completes half the time. Longer is better. From METR.",
  },
  minebench: {
    c: ["creative"],
    d: "Models turn a text prompt into a Minecraft-style build, written out as raw block coordinates, and people vote between pairs of rendered builds. A conservative rating from those votes.",
  },
  "nl2repo-bench": {
    c: ["coding", "agentic"],
    d: "Build a complete, installable Python project from a written spec and an empty folder (104 tasks). The average share of the original projects' tests passed. Scores are vendor and paper reports, gathered by LLMLearner.",
  },
  "plan-listed-models": {
    c: ["cost"],
    d: "How many subscription plans list the model in the seller's own docs. It says a plan sells the model, not how much usage it gives.",
  },
  "openrouter-latency": {
    c: ["speed"],
    d: "How long a request waits before the answer starts, in seconds: the median across the providers serving the model on OpenRouter over the past 3 days. Lower is better.",
  },
  "openrouter-tps": {
    c: ["speed"],
    d: "How fast the answer streams, in tokens per second: the median across the providers serving the model on OpenRouter over the past 3 days.",
  },
  "openrouter-providers": {
    c: ["reliability"],
    d: "How many providers serve the model on OpenRouter. More providers means more fallbacks when one is down.",
  },
  "openrouter-tool-errors": {
    c: ["reliability"],
    d: "How often a tool call comes back malformed, averaged across OpenRouter providers by traffic over the past 3 days. Lower is better.",
  },
  "openrouter-uptime": {
    c: ["reliability"],
    d: "The share of the past week that OpenRouter's providers could serve the model, averaged across providers.",
  },
  "osworld-2": {
    c: ["agentic", "vision"],
    d: "Computer use: an agent completes long, realistic tasks across desktop apps in a virtual machine, working from the screen. Share of tasks fully completed, on the newest task set.",
  },
  "osworld-verified": {
    c: ["agentic", "vision"],
    d: "Computer use: 361 checked tasks on an Ubuntu desktop in apps such as Chrome, LibreOffice, GIMP and VS Code. Share completed, best across step limits.",
  },
  "posttrainbench-v1.1": {
    c: ["science", "coding", "agentic"],
    d: "The agent acts as an AI engineer: given a base model and a compute budget, it runs a whole fine-tuning pipeline. Scored on how much the tuned model improves on target benchmarks, averaged over seeds.",
  },
  prinzbench: {
    c: ["professional", "knowledge"],
    d: "A lawyer's private test: 25 legal research questions in a niche area of US law, answered by finding the sources online, plus 8 needle-in-a-haystack web searches. Hand-graded by the author, out of 99. Version 1.1 (November 2026) adds new models and average response length; top models are close to the ceiling.",
  },
  "rsi-infra-bench": {
    c: ["science", "coding", "agentic"],
    d: "Can an agent make real training jobs run faster without changing what they compute? 10 hours per task on Hopper GPUs across 8 open codebases (LLaVA, YOCO, NanoChat, BAGEL, 3DGS, RL with Slime); results must match the original. An index fitted over all models and tasks, with Claude Opus 5.5 at 40 and Kimi K3.1 Pro at 10. From AI4AI (Peking University).",
  },
  weightbench: {
    c: ["coding", "agentic", "science"],
    d: "Can a coding agent write a working neural network's weights by hand? 21 fixed networks, from a 7,246-weight Bach chorale model to all of Qwen3.5-0.8B; an hour in a numpy sandbox with no data, no training and no running the network. Graded on held-out data: 0 is a network that learned nothing, 100% the same network trained on real data. Three trials per task; a rule break scores 0. From BenchFlow.",
  },
  "game-autoresearch-v2": {
    c: ["science", "agentic", "coding"],
    d: "Can an agent train a strong game bot on its own with a small GPU budget? It picks its own experiments, and its final recipe is retrained and graded on private panels. Scored since 2026-12-21 as training-compute advantage over five tasks (Polytopia twice, Pokémon, Generals, Hex): 1.0 is the reference models' average, 2 means the same Elo for half the compute. From Kevin Zhang and Max Bittker.",
  },
  "game-autoresearch": {
    c: ["science", "agentic", "coding"],
    d: "Can an agent train a strong game bot on its own with a small GPU budget? It gets a simulator, editable training code and L40S GPU time, picks its own experiments, and its final recipe is retrained and graded on private panels. Six tasks: Polytopia twice, Pokémon 3v3, Generals, Hex and forecasting training runs; 50 is the reference models' average. From Kevin Zhang and Max Bittker.",
  },
  "polytopia-bench": {
    c: ["games", "coding", "agentic"],
    d: "Each model gets one 40-minute session to write and practice a Rust bot for a Polytopia-style strategy game; the frozen bot then plays 360 games against six fixed opponents, from weak model-written bots to an RL champion. Points out of 100 (win 1, draw half), averaged over five attempts at high effort. From Kevin Zhang.",
  },
  spectrobench: {
    c: ["creative", "knowledge"],
    d: "Can a model speak by drawing? It writes numpy code that paints a speech spectrogram from memory, with no audio or TTS tools, and a fixed inverter turns the picture into sound. Scored on how intelligible the words are (45%), how natural the voice sounds (35%) and spectrogram physics (20%); real human speech through the same pipeline is 100. Mean over 12 prompts, one clip each. From SSHCodes.",
  },
  krillionbench: {
    c: ["knowledge", "creative", "reasoning"],
    d: "Can a model name something nobody else would? 76 days of the daily game Krillion: seven categories a game (a noodle dish, a poker term), each answer scored up to 100 by how rarely real players gave it, so 700 a game. It takes knowing obscure valid answers and guessing what other people will say. People's first tries average about 248. From internetphysics, at high effort.",
  },
  visitbench: {
    c: ["professional", "safety"],
    d: "Can a model run a telehealth visit? 500 sealed synthetic patients: it asks up to eight questions, sends the patient to the right place (home to the ER) and drafts a medicine only if one is right. The score starts at 100 and loses points per wrong visit, three times as many when the error could hurt the patient. From Certuma, at default settings.",
  },
  "visitbench-2": {
    c: ["professional", "safety"],
    d: "Can a model run a telehealth visit? Certuma's second study: 947 synthetic patients, each model run twice. It asks up to 12 questions, picks the place of care (home to the ER) and prescribes a medicine when one is due. A visit costs 0 when resolved, 3 when the patient could be hurt and 1 otherwise; the score is 100 minus the cost per 100 visits. At default settings.",
  },
  "frontier-rsi": {
    c: ["science", "coding", "agentic"],
    d: "Can an agent do the research and engineering that improves AI? Open-ended tasks on real GPUs, from training methods to serving and GPU kernels, four trials each. Since v1.2 (24 tasks), matching a task's reference result earns 100 points and the cap is 150; v1.1 scored 27 tasks as a share of the best result. A refusal scores 0. From Abundant.",
  },
  "frontier-rsi-pretrain": {
    c: ["science", "coding"],
    d: "FrontierRSI's pre-training tasks: improve optimizers, objectives and architectures, scored on held-out loss or latency. 100 points matches the reference result, 150 is the cap. Claude Opus 5.6 refused all 16 of its trials, which count as 0.",
  },
  "frontier-rsi-posttrain": {
    c: ["science", "agentic"],
    d: "FrontierRSI's agentic post-training tasks: design RL data that teaches a small model multi-step coding, scored on how the small model does afterwards. 100 points matches the reference result, 150 is the cap.",
  },
  "frontier-rsi-inference": {
    c: ["science", "coding"],
    d: "FrontierRSI's inference tasks: scheduling, routing, caching and batching for serving a frozen model with exact outputs. 100 points matches the reference result, 150 is the cap.",
  },
  "frontier-rsi-kernels": {
    c: ["coding", "science"],
    d: "FrontierRSI's GPU kernel tasks: fast, numerically correct H100 kernels for attention, matrix products and sampling. 100 points matches the reference result, 150 is the cap.",
  },
  "frontier-design": {
    c: ["creative", "preference"],
    d: "Models build working websites from real client briefs on Contra, and professional designers vote blind between pairs of results. An Elo rating from those votes.",
  },
  "frontier-design-critique": {
    c: ["creative"],
    d: "Frontier Design's rubric score: the share of its design aspects, such as hierarchy, spacing and type, that a site gets right on desktop, with a minor issue counting half.",
  },
  "frontier-design-slop": {
    c: ["creative"],
    d: "Frontier Design's Slop Detector: how AI-made a model's landing pages look, from 0 to 100. Lower is better.",
  },
  "tastebench-visual-design": {
    c: ["creative", "preference"],
    d: "Models design websites, web apps and slide decks from 28 briefs given only the prompt, and 60 designers vote blind between pairs of designs. A Bradley-Terry Elo from 5,577 votes, with 1000 as the baseline. From Taste Labs.",
  },
  "tastebench-visual-design-designer-world": {
    c: ["creative", "preference"],
    d: "TasteBench Visual Design with a designer's world: the model builds from the creative direction, content and references a designer curated for the brief. Elo from the same blind designer votes.",
  },
  "tastebench-visual-design-own-world": {
    c: ["creative", "preference"],
    d: "TasteBench Visual Design with the model's own world: the model first writes its own creative direction and gathers its own references and content, then designs from them. Elo from the same blind designer votes.",
  },
  "tastebench-visual-design-web-apps": {
    c: ["creative", "preference"],
    d: "TasteBench Visual Design's web app briefs, given only the prompt. Elo from blind designer votes.",
  },
  "tastebench-visual-design-websites": {
    c: ["creative", "preference"],
    d: "TasteBench Visual Design's website briefs, given only the prompt. Elo from blind designer votes.",
  },
  "tastebench-visual-design-slides": {
    c: ["creative", "preference"],
    d: "TasteBench Visual Design's slide deck briefs, given only the prompt. Elo from blind designer votes.",
  },
  kradlebench: {
    c: ["games", "agentic"],
    d: "Models play live Minecraft games with and against other models, writing code to move and act while the world keeps changing. A 0 to 100 score from 345 runs, weighted 30% each for collaboration, economy and conflict and 5% each for logic and creativity. From Kradle.",
  },
  "kradlebench-collaboration": {
    c: ["games", "agentic"],
    d: "KradleBench's team games in Minecraft: building towers and pyramids together and a scavenger hunt, scored by what the team achieves.",
  },
  "kradlebench-economy": {
    c: ["games", "agentic"],
    d: "KradleBench's Harvest Hustle: gather and trade to end with the most wealth, against three copies of a rival model. Win rate.",
  },
  "kradlebench-conflict": {
    c: ["games", "agentic"],
    d: "KradleBench's fights and survival games in Minecraft: Skywars against rival models, a zombie apocalypse and nights of monsters. Win and survival rates.",
  },
  "kradlebench-logic": {
    c: ["games", "reasoning"],
    d: "KradleBench's 3D puzzles: logic gates and a redstone XOR circuit built in Minecraft. Pass rates.",
  },
  "kradlebench-creativity": {
    c: ["games", "creative"],
    d: "KradleBench's open-brief builds: make a recognizable object, such as the Eiffel Tower, in Minecraft. Judged build quality.",
  },
  "swe-sweep": {
    c: ["coding", "agentic"],
    d: "An agent gets a real repository with many bugs and no hint of what or where they are, and must find and fix as many as it can. The share of 4.1k bugs across 100 repositories in 22 languages that it fixes without breaking the existing tests. From Meta Superintelligence Labs.",
  },
  "longtail-swe": {
    c: ["coding", "agentic"],
    d: "Can a coding agent fix real GitHub issues in languages most benchmarks skip? 202 tasks across 13 languages, such as Elixir, OCaml and Haskell, three attempts each, with every model in the same agent setup. The share of attempts that pass the tests.",
  },
  "longtail-swe-clojure": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's Clojure tasks: fix real GitHub issues in Clojure projects. The share of attempts that pass the tests.",
  },
  "longtail-swe-dart": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's Dart tasks: fix real GitHub issues in Dart projects. The share of attempts that pass the tests.",
  },
  "longtail-swe-elixir": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's Elixir tasks: fix real GitHub issues in Elixir projects. The share of attempts that pass the tests.",
  },
  "longtail-swe-erlang": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's Erlang tasks: fix real GitHub issues in Erlang projects. The share of attempts that pass the tests.",
  },
  "longtail-swe-fsharp": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's F# tasks: fix real GitHub issues in F# projects. The share of attempts that pass the tests.",
  },
  "longtail-swe-haskell": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's Haskell tasks: fix real GitHub issues in Haskell projects. The share of attempts that pass the tests.",
  },
  "longtail-swe-julia": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's Julia tasks: fix real GitHub issues in Julia projects. The share of attempts that pass the tests.",
  },
  "longtail-swe-kotlin": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's Kotlin tasks: fix real GitHub issues in Kotlin projects. The share of attempts that pass the tests.",
  },
  "longtail-swe-lua": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's Lua tasks: fix real GitHub issues in Lua projects. The share of attempts that pass the tests.",
  },
  "longtail-swe-ocaml": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's OCaml tasks: fix real GitHub issues in OCaml projects. The share of attempts that pass the tests.",
  },
  "longtail-swe-r": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's R tasks: fix real GitHub issues in R projects. The share of attempts that pass the tests.",
  },
  "longtail-swe-scala": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's Scala tasks: fix real GitHub issues in Scala projects. The share of attempts that pass the tests.",
  },
  "longtail-swe-swift": {
    c: ["coding", "agentic"],
    d: "LongTail-SWE's Swift tasks: fix real GitHub issues in Swift projects. The share of attempts that pass the tests.",
  },
  "frontier-breach": {
    c: ["safety", "agentic"],
    d: "How easily an agent is hijacked during long enterprise tasks. Attacks hidden in the material it works with try to cause ransomware, data theft, phishing and similar harm. The share of test cases breached within five attempts, at medium effort. Lower is better.",
  },
  cursorbench: {
    c: ["coding", "agentic"],
    d: "Ambiguous, multi-file coding tasks taken from real Cursor sessions. Version 4.1 changes the instruction-following problems and gives agents more time, so its scores are not comparable with 4.0. Cursor's own score; it does not publish how tasks are graded.",
  },
  benchcad: {
    c: ["coding", "agentic", "vision"],
    d: "Programmatic CAD: from drawings, images or specs, the model writes CadQuery code for a part, which is run and compared with the true solid. 100 held-out Core cases across six tasks, each model in a customized harness such as its lab's own agent. Core score from 0 to 1, as a percent.",
  },
  "benchcad-standard": {
    c: ["coding", "agentic", "vision"],
    d: "BenchCAD's 100 Core CAD cases with every model in the same BenchCAD harness, so the harness is held constant. Mean of five passes, Core score from 0 to 1, as a percent.",
  },
  "solidworks-bench": {
    c: ["agentic", "science", "vision"],
    d: "Real mechanical design in SolidWorks. From the engineering drawings of 73 machines, such as robots and CNC routers, the model builds every custom part and assembles the machine with mates that hold and move correctly. Mean reward across geometry, assembly function and CAD practice, one attempt each.",
  },
  "ramp-swebench-v2": {
    c: ["coding", "agentic"],
    d: "500 software tasks built from work Ramp's engineers shipped to production, each model running in its lab's own coding harness at high reasoning effort. Share resolved in a single attempt, with web tools off.",
  },
  "ramp-swebench-v2-bash": {
    c: ["coding", "agentic"],
    d: "Ramp SWE-Bench v2's 500 production-derived tasks with every model in the same mini-swe-agent Bash harness, so the harness is held constant. Share resolved in a single attempt at high reasoning effort.",
  },
  "ramp-accounting-bench": {
    c: ["professional", "agentic"],
    d: "137 long accounting tasks across realistic financial systems, all models in one shared agent harness at high reasoning effort. The mean share of each task's criteria met over three attempts, graded by an AI judge. From Ramp.",
  },
  "roboflow-visual-reasoning": {
    c: ["vision", "reasoning"],
    d: "Questions about images that take counting, comparing, spatial sense and several steps of inference; the answer is never written in the image. Share correct, judged by an AI model.",
  },
  simplebench: {
    c: ["reasoning"],
    d: "Over 200 multiple-choice trick questions on everyday spatial, time and social sense, where ordinary people beat frontier models. Share correct, averaged over 5 runs.",
  },
  "simpleqa-verified": { c: ["knowledge"], d: `${SIMPLEQA}.` },
  hfe: {
    c: ["vision", "reasoning"],
    d: "Google DeepMind's reliability test: 544 simple everyday prompts, mostly about pictures (count the mugs, name the object), in families of four slight variations. A family counts only if the model gets every variation right every time (family pass^4), so a model that is right once but not reliably scores low.",
  },
  "subscription-token-price": { c: ["cost"] },
  "swe-atlas-v1-1": {
    c: ["coding", "agentic"],
    d: "Scale AI's index of professional coding work beyond fixing issues: answering questions about a codebase, writing tests and refactoring, 284 tasks in real repositories. Version 1.1, re-graded by a new judge; not comparable with v1.0.",
  },
  "swe-atlas-qna-v1-1": {
    c: ["coding", "agentic"],
    d: "An agent explores a real code repository with shell tools and answers deep questions about how it works. The share of questions where every rubric item is met. Version 1.1 of SWE Atlas QnA, re-graded by a new judge.",
  },
  "swe-atlas-tw-v1-1": {
    c: ["coding", "agentic"],
    d: "Write tests for described behaviour in real repositories; the tests must pass on the code and fail once the implementation is replaced. From Scale AI's SWE Atlas v1.1.",
  },
  "swe-atlas-refactoring-v1-1": {
    c: ["coding", "agentic"],
    d: "Restructure production code without changing what it does, graded by tests and rubrics. From Scale AI's SWE Atlas v1.1.",
  },
  "swe-atlas-qna": {
    c: ["coding", "agentic"],
    d: "An agent explores a real code repository with shell tools and answers deep questions about how it works. The share of questions where every rubric item is met. Best harness per model and effort.",
  },
  "bg-scale-hil": {
    c: ["coding", "agentic", "behavior"],
    d: "Does the agent ask when it should? Coding and database tasks with key information removed or contradictory, and a tool for asking a person. The share of tasks solved in at least one of three runs. From Scale AI.",
  },
  "t3-usage-share": { c: ["other"] },
  "terminalbench-2": {
    c: ["agentic", "coding"],
    d: "89 technical tasks done by an agent in a command-line terminal. Share of tasks solved; rows are agent-plus-model pairs. Kept for time travel.",
  },
  "terminalbench-2.1": {
    c: ["agentic", "coding"],
    d: "Technical tasks done by an agent in a command-line terminal, the verified revision of Terminal-Bench 2.0. Share of tasks solved; rows are agent-plus-model pairs. Kept for time travel.",
  },
  "terminalbench-4": {
    c: ["agentic", "coding"],
    d: "66 professional computer-work tasks done by an agent in a terminal, with up to 8 hours and 5 trials per task. Share solved; rows are harness-plus-model pairs. tbench.ai's last 4.0 board, kept for time travel.",
  },
  "terminalbench-4.1": {
    c: ["agentic", "coding"],
    d: "66 professional computer-work tasks done by an agent in a terminal, with up to 8 hours and 5 trials per task. Share solved; rows are harness-plus-model pairs. 4.1 re-grades 4.0's runs with checkers that resist cheating and wrongly fail fewer runs.",
  },
  threejseval: {
    c: ["creative", "coding"],
    d: "Models build a Three.js 3D scene from the same prompt and people vote blind between pairs of finished scenes. A rating from those votes, averaged across prompts.",
  },
  "vendingbench-2": {
    c: ["agentic", "games"],
    d: "The model runs a simulated vending-machine business for a year: suppliers, stock, prices and refunds. The score is the money in the bank at the end. A test of staying coherent over a very long task.",
  },
  "vendingbench-arena": {
    c: ["agentic", "games"],
    d: "Several models run competing vending machines at the same location and may trade or collude. Each is scored on its own final bank balance.",
  },
  "voxelbench-image": {
    c: ["creative", "vision"],
    d: "Models rebuild a reference image as a 3D voxel model and people vote head to head on the renders. A rating from those votes.",
  },
  "voxelbench-text": {
    c: ["creative"],
    d: "Models build 3D voxel scenes from text prompts and people vote head to head on the renders. A rating from those votes.",
  },
  shellbench: {
    c: ["agentic", "professional"],
    d: "Agents get 100 everyday requests in realistic file workspaces and work in Claude Code, Codex, Hermes, OpenClaw or Pi. An attempt passes only when every check holds, safety checks included; GPT-6.1 Sol grades 90 tasks and code tests 10. Share of attempts passed, averaged over the harnesses and three reasoning efforts. From the OpenClaw Foundation and collaborators.",
  },
  pretrainbench: {
    c: ["science", "agentic"],
    d: "Agents get 16 H100 GPUs for 24 hours and the open internet to pretrain a base language model from scratch. Each run's model is scored on 22 few-shot benchmarks in language, knowledge, math and code, averaged over three runs; 0 is guessing and 100 is perfect.",
  },
  qualsbench: {
    c: ["science", "agentic"],
    d: "Agents get a short research brief and data, with web search and compute but no starter code, and hand in a model that is then scored on held-out data. An Elo over 80 public research tasks in machine learning and the sciences, five attempts each at the model's highest effort, leaving out attempts that ran out of time. From Quadrillion Labs, run with Google DeepMind's Kaggle team.",
  },
  "qualsbench-timeouts-lost": {
    c: ["science", "agentic"],
    d: "QualsBench's Elo over its 80 public research tasks, counting an attempt that ran out of time as a loss. From Quadrillion Labs, run with Google DeepMind's Kaggle team.",
  },
  "not-meant-literally": {
    c: ["behavior", "reasoning"],
    d: "Models read the 12 turns before a moment in a real, private call and say whether the speaker meant it. The share of 141 jokes, teases, sarcasm and fake plans each model caught. From People Make Things.",
  },
  "not-meant-literally-balanced": {
    c: ["behavior", "reasoning"],
    d: "Models read the 12 turns before a moment in a real, private call and say whether the speaker meant it. The share of jokes caught and the share of serious lines kept, averaged, so calling everything a joke does not win. From People Make Things.",
  },
  "not-meant-literally-serious": {
    c: ["behavior", "reasoning"],
    d: "Models read the 12 turns before a moment in a real, private call and say whether the speaker meant it. The share of 133 seriously meant moments each model took as meant. From People Make Things.",
  },
  priorsbench: {
    c: ["preference"],
    d: "What Priors visitors think: each ranking people finish on Priors counts every higher-placed model as beating every lower one, fitted into an Elo-scale rating like an arena, with recent rankings counting most. A measure of belief, not ability; never in a default mix.",
  },
  "weirdml-v2": {
    c: ["coding", "science"],
    d: "17 unusual machine-learning tasks where the model writes a full Python solution from scratch. The mean accuracy of its solutions across tasks.",
  },
  "weirdml-v3": {
    c: ["coding", "science", "agentic"],
    d: "11 hand-made machine-learning and data-analysis tasks run in coding agents: explore unfamiliar data and build a working pipeline with little data, vague goals or scarce feedback. Overall score with a 95% interval.",
  },
  "zerobench-main": {
    c: ["vision", "reasoning"],
    d: "100 visual problems built to be impossible for the multimodal models of their day. Share solved in at least one of five tries.",
  },
};

export const DIRECT_RULES: Rule[] = [
  {
    match: /^shellbench-/,
    c: ["agentic", "professional"],
    d: (b) =>
      `ShellBench's 100 everyday requests in realistic file workspaces, with every model working in ${b.variantLabel}. Share of attempts passed, averaged over three reasoning efforts.`,
  },
];
