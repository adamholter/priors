/** The part of the address after `#`, decoded. Empty when there is none, or when it is not valid (`#100%`). */
export const hashAnchor = (hash: string): string => {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return "";
  }
};
