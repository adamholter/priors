/** Runs once when a server starts, before its first request. */
export async function register() {
  // Written this way round so the edge build leaves the import out.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const [{ ServerResponse }, { letBackRestore }] = await Promise.all([
      import("node:http"),
      import("@/lib/instant-back"),
    ]);
    letBackRestore(ServerResponse.prototype);
  }
}
