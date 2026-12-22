"use client";
import { useOfferAskPage, type AskPage } from "./page-remote";

/** Placed on a page that shows a ranking: the ask bar can then answer for that ranking and change it. */
export function AskPageRemote(props: AskPage) {
  useOfferAskPage(props);
  return null;
}
