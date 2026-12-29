"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ComponentProps } from "react";

/** A pointer crossing a list on its way elsewhere does not rest this long on a row. */
const REST_MS = 60;

/**
 * A link whose whole page is fetched once a visitor rests a pointer on it, focuses or touches it, so the click finds it ready. Pages rendered per
 * request are otherwise fetched only after the click. Nobody who does not reach for the link pays for it.
 */
export function WarmLink(props: ComponentProps<typeof Link>) {
  const [warm, setWarm] = useState(false);
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  const heat = () => setWarm(true),
    leave = () => clearTimeout(rest.current);
  useEffect(() => leave, []);
  return (
    <Link
      {...props}
      prefetch={warm ? true : props.prefetch}
      onPointerEnter={(e) => {
        props.onPointerEnter?.(e);
        leave();
        if (!warm) rest.current = setTimeout(heat, REST_MS);
      }}
      onPointerLeave={(e) => {
        props.onPointerLeave?.(e);
        leave();
      }}
      onPointerDown={(e) => {
        props.onPointerDown?.(e);
        heat();
      }}
      onFocus={(e) => {
        props.onFocus?.(e);
        heat();
      }}
      onTouchStart={(e) => {
        props.onTouchStart?.(e);
        heat();
      }}
    />
  );
}
