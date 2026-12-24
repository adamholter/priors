/**
 * The day tests read when they need a real snapshot: a finished one, whose file never changes. A test on `latest` turns CI red
 * when a scrape moves the data, on a commit that changed no code. Move it forward by hand when a test needs newer data.
 */
export const FINISHED_DAY = "2026-12-22";
