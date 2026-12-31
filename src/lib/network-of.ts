import { isIP } from "node:net";

/** IPv6 devices can change addresses within a /64. Normalize compressed forms before taking that prefix. */
export function networkOf(ip: string | null): string | null {
  if (!ip) return null;
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6) return null;
  const [start, end] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::");
  const left = start ? start.split(":") : [],
    right = end ? end.split(":") : [];
  return [...left, ...Array(8 - left.length - right.length).fill("0"), ...right].slice(0, 4).join(":");
}
