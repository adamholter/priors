const CLIENT_KEY = "priors:request-client";
/** A random id this browser keeps, so the server can space out requests from one sender. It names nobody. */
export function requestClient(): string | undefined {
  try {
    let id = localStorage.getItem(CLIENT_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(CLIENT_KEY, id);
    }
    return id;
  } catch {
    return undefined;
  }
}
