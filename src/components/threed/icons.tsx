/* The measure glyphs and the few controls `/3d` draws. */
import type { ReactNode } from "react";

const base = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;
export const Svg = ({ children, size = 18 }: { children: ReactNode; size?: number }) => (
  <svg {...base} width={size} height={size}>
    {children}
  </svg>
);

export function MeasureIcon({ name, size }: { name: string; size?: number }) {
  switch (name) {
    case "score":
      return (
        <Svg size={size}>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="4.5" />
          <circle cx="12" cy="12" r="0.8" fill="currentColor" />
        </Svg>
      );
    case "cost":
      return (
        <Svg size={size}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M14.6 9.2c-.5-.9-1.5-1.4-2.7-1.4-1.5 0-2.6.8-2.6 2 0 3 5.4 1.4 5.4 4.4 0 1.2-1.1 2-2.8 2-1.3 0-2.4-.6-2.9-1.6M12 6.2v1.6M12 16.4v1.4" />
        </Svg>
      );
    case "time":
      return (
        <Svg size={size}>
          <circle cx="12" cy="12.5" r="7.5" />
          <path d="M12 8.5v4l2.6 1.6M9.5 3.5h5" />
        </Svg>
      );
    case "speed":
      return (
        <Svg size={size}>
          <path d="M4.5 17a8.5 8.5 0 1 1 15 0" />
          <path d="m12 13 3.8-4.2" />
          <circle cx="12" cy="13.2" r="1" fill="currentColor" />
        </Svg>
      );
    case "latency":
      return (
        <Svg size={size}>
          <path d="M13 3 6 13.5h5.2L10.5 21 18 10.2h-5.4z" />
        </Svg>
      );
    case "tokens":
      return (
        <Svg size={size}>
          <path d="M5 7h14M5 12h14M5 17h9" />
        </Svg>
      );
    case "uptime":
      return (
        <Svg size={size}>
          <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />
        </Svg>
      );
    case "usage":
      return (
        <Svg size={size}>
          <circle cx="9" cy="9" r="3" />
          <path d="M3.5 19c.5-3 2.7-5 5.5-5s5 2 5.5 5M16 6.5a3 3 0 0 1 0 5.8M17.5 14.2c1.8.7 3 2.4 3.3 4.8" />
        </Svg>
      );
    case "age":
      return (
        <Svg size={size}>
          <rect x="4" y="5.5" width="16" height="14" rx="2" />
          <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
        </Svg>
      );
    default:
      return (
        <Svg size={size}>
          <circle cx="12" cy="12" r="7" />
        </Svg>
      );
  }
}

export const ICONS = {
  chevron: (
    <Svg size={14}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  ),
  close: (
    <Svg size={16}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Svg>
  ),
  reset: (
    <Svg size={16}>
      <path d="M4 12a8 8 0 0 1 13.6-5.7M18 4v4h-4M20 12a8 8 0 0 1-13.6 5.7M6 20v-4h4" />
    </Svg>
  ),
  arrow: (
    <Svg size={14}>
      <path d="M5 12h14m-5-5 5 5-5 5" />
    </Svg>
  ),
} as const;
