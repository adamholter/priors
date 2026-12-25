/**
 * Lets a server's other requests through in the middle of a long calculation, which otherwise answers nobody until it ends. A page takes a few
 * dozen turns of the event loop to draw, so one turn here would leave it waiting for a few dozen more steps. With nobody waiting it costs nothing.
 */
export async function giveWay(turns = 25): Promise<void> {
  for (let i = 0; i < turns; i++) await new Promise((next) => setImmediate(next));
}
