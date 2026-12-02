"use client";
import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * A link whose whole page is fetched once a visitor points at, focuses or touches it, so the click finds it ready. Pages rendered per
 * request are otherwise fetched only after the click. Nobody who does not reach for the link pays for it.
 */
export function WarmLink(props: ComponentProps<typeof Link>) {
  const [warm, setWarm] = useState(false);
  const heat = () => setWarm(true);
  return <Link {...props} prefetch={warm ? true : props.prefetch} onPointerEnter={heat} onFocus={heat} onTouchStart={heat} />;
}
