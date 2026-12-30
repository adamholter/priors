"use client";
/** Sharing a finished ranking: one button that opens the post with its text written and the image attached, and the plain link and image beside it. */
import { IconBrandX, IconDownload, IconLink, IconShare } from "@tabler/icons-react";
import { shareCardToX, shareText } from "@/lib/share";
import { track } from "@/lib/analytics";
import { copyLink } from "@/lib/short-link";
import { useMedia } from "@/onboarding/list-hooks";
import "@/components/share-menu.css";

interface Shared {
  imageUrl: string;
  link: string;
  /** Where the button sits, for analytics. */ from: string;
  onMessage: (text: string) => void;
}

/** A phone opens its own share sheet, whatever app the ranking goes to; a desktop opens the draft on X. */
export function ShareButton({
  imageUrl,
  link,
  from,
  onMessage,
  top,
  note,
  className,
}: Shared & { top: string[]; /** A line about the ranking for the post text. */ note?: string; className: string }) {
  const sheet = useMedia("(pointer: coarse)");
  return (
    <button
      type="button"
      className={`share-go ${className}`}
      onClick={async () => {
        track("share_card_shared", { target: sheet ? "sheet" : "x", from });
        onMessage(
          await shareCardToX({ imageUrl, text: shareText(top, undefined, note), url: link, fileName: "my-priors.png" }),
        );
      }}
    >
      {sheet ? "Share your ranking" : "Share on X"}
      {sheet ? (
        <IconShare size={20} stroke={1.7} aria-hidden="true" />
      ) : (
        <IconBrandX size={20} stroke={1.7} aria-hidden="true" />
      )}
    </button>
  );
}

export function ShareLinks({ imageUrl, link, from, onMessage }: Shared) {
  return (
    <>
      <button
        type="button"
        className="text-control"
        onClick={async () => {
          track("share_card_shared", { target: "link", from });
          try {
            await copyLink(link);
            onMessage("Link copied.");
          } catch {
            onMessage("Could not copy the link. Try again.");
          }
        }}
      >
        <IconLink size={17} stroke={1.6} aria-hidden="true" />
        Copy link
      </button>
      <a
        className="text-control"
        href={imageUrl}
        download="my-priors.png"
        onClick={() => track("share_card_shared", { target: "download", from })}
      >
        <IconDownload size={17} stroke={1.6} aria-hidden="true" />
        Download
      </a>
    </>
  );
}
