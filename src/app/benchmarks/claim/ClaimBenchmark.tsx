"use client";
import Link from "next/link";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import {
  IconArrowRight,
  IconBrandX,
  IconCheck,
  IconClock,
  IconMail,
  IconPencil,
  IconSearch,
} from "@tabler/icons-react";
import { api } from "../../../../convex/_generated/api";
import { cleanEmail, cleanRequest, cleanXHandle, MAX_CONTACT, MAX_TEXT } from "../../../../convex/requestRules";
import { authEnabled, convexEnabled } from "@/app/providers";
import { LabLogo } from "@/components/LabLogo";
import { useTheme } from "@/components/Theme";
import { categoryName } from "@/data/categories";
import { track } from "@/lib/analytics";
import { useUser } from "@/lib/auth";
import type { ClaimItem } from "@/lib/benchmark-claim";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { searchBenchmarks } from "@/lib/benchmark-search";
import { requestClient } from "@/lib/request-client";
import { stashReturn } from "@/lib/share";
import "./claim.css";

interface Waiting {
  benchmarkId: string;
}
type Mine = { handle: string | null; editable: string[]; waiting: Waiting[] } | null | undefined;
type Send = (args: {
  kind: "claim";
  benchmarkId: string;
  text: string;
  contact?: string;
  context?: string;
  client?: string;
  website?: string;
}) => Promise<{ ok: true } | { ok: false; error: string }>;

const noChange = () => () => {};
/** False until React runs here: a press on Send before then would post the form the browser's way and lose it. */
const useHydrated = () =>
  useSyncExternalStore(
    noChange,
    () => true,
    () => false,
  );
const inUrl = () => new URLSearchParams(location.search).get("benchmark");

export function ClaimBenchmark({ items }: { items: ClaimItem[] }) {
  return convexEnabled ? <Connected items={items} /> : <Claim items={items} send={null} mine={null} />;
}

function Connected({ items }: { items: ClaimItem[] }) {
  const send = useMutation(api.requests.submit);
  return authEnabled ? <SignedIn items={items} send={send} /> : <Claim items={items} send={send} mine={null} />;
}

function SignedIn({ items, send }: { items: ClaimItem[]; send: Send }) {
  const { isSignedIn } = useUser();
  const { isAuthenticated } = useConvexAuth();
  const mine = useQuery(api.benchmarkPages.mine, isSignedIn && isAuthenticated ? {} : "skip");
  return <Claim items={items} send={send} mine={isSignedIn ? mine : null} />;
}

function Claim({ items, send, mine }: { items: ClaimItem[]; send: Send | null; mine: Mine }) {
  const linked = useSyncExternalStore(noChange, inUrl, () => null);
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const id = picked === undefined ? linked : picked;
  const item = items.find((x) => x.id === id) ?? null;
  const pick = (next: string | null) => {
    setPicked(next);
    const url = new URL(location.href);
    if (next) url.searchParams.set("benchmark", next);
    else url.searchParams.delete("benchmark");
    history.replaceState(history.state, "", url);
  };
  return (
    <div className="grid gap-8">
      <Yours items={items} mine={mine} open={item?.id} />
      {item ? (
        <ClaimForm key={item.id} item={item} send={send} mine={mine} onChange={() => pick(null)} />
      ) : (
        <Finder items={items} onPick={pick} />
      )}
    </div>
  );
}

/** What the signed-in person may edit already, and what they are waiting on. */
function Yours({
  items,
  mine,
  open,
}: {
  items: ClaimItem[];
  mine: Mine;
  /** The benchmark whose own card is showing. */ open?: string;
}) {
  const waits = mine?.waiting.filter((w) => w.benchmarkId !== open) ?? [];
  if (!mine || !(mine.editable.length + waits.length)) return null;
  const name = (id: string) => items.find((x) => x.id === id)?.name ?? id;
  return (
    <section className="ph-no-capture" aria-label="Your benchmarks" data-claim-yours>
      <h2 className="text-[22px] mb-2">Yours</h2>
      <ul className="claim-yours">
        {mine.editable.map((id) => (
          <li key={id}>
            <Link href={benchmarkPath(id) as "/"} className="claim-yours-name">
              {name(id)}
            </Link>
            <Link href={`${benchmarkPath(id)}?edit=1` as "/"} className="btn inline-flex items-center gap-1.5">
              <IconPencil size={15} stroke={1.6} aria-hidden="true" />
              Edit page
            </Link>
          </li>
        ))}
        {waits.map((w) => (
          <li key={w.benchmarkId} className="claim-yours-open">
            <Link href={benchmarkPath(w.benchmarkId) as "/"} className="claim-yours-name">
              {name(w.benchmarkId)}
            </Link>
            <Status />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A claim Adam has to look at himself. */
const Status = () => (
  <span className="claim-wait" role="status">
    <IconClock size={16} stroke={1.6} aria-hidden="true" />
    Waiting for Adam
  </span>
);

const Labs = ({ item }: { item: ClaimItem }) => (
  <span className="claim-labs" title={`Top labs: ${item.labs.map((l) => l.name).join(", ")}`}>
    {item.labs.map((l) => (
      <LabLogo key={l.id} lab={l.id} name={l.name} color={l.color} size={18} />
    ))}
  </span>
);
const SHOWN = 7;

/** Finds the benchmark: a search box over a list, which arrow keys and Enter work too. */
function Finder({ items, onPick }: { items: ClaimItem[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState(""),
    [at, setAt] = useState(0);
  const hits = useMemo(() => searchBenchmarks(items, q, categoryName, { loose: true }), [items, q]);
  const shown = q.trim() ? hits.slice(0, SHOWN) : [],
    list = useId(),
    input = useRef<HTMLInputElement>(null);
  const on = Math.min(at, Math.max(0, shown.length - 1));
  useEffect(() => {
    if (matchMedia("(pointer:fine)").matches) input.current?.focus({ preventScroll: true });
  }, []);
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (shown.length) setAt((on + (e.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (shown[on]) onPick(shown[on].id);
    } else if (e.key === "Escape" && q) {
      e.preventDefault();
      setQ("");
    }
  };
  return (
    <section className="claim-finder" data-claim-finder>
      <label className="claim-search">
        <IconSearch size={20} stroke={1.6} aria-hidden="true" />
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-label="Find your benchmark"
          aria-expanded={shown.length > 0}
          aria-controls={list}
          aria-activedescendant={shown.length ? `${list}-${on}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="Find your benchmark"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setAt(0);
          }}
          onKeyDown={key}
        />
      </label>
      <ul id={list} role="listbox" aria-label="Benchmarks" className="claim-list">
        {shown.map((x, i) => (
          <li
            key={x.id}
            id={`${list}-${i}`}
            role="option"
            aria-selected={i === on}
            className="claim-row"
            onMouseMove={() => setAt(i)}
            onClick={() => onPick(x.id)}
          >
            <span className="claim-row-name">{x.name}</span>
            <span className="claim-row-host">{x.host}</span>
            <Labs item={x} />
            <IconArrowRight size={17} stroke={1.6} aria-hidden="true" className="claim-row-go" />
          </li>
        ))}
      </ul>
      {q.trim() && !shown.length && (
        <p className="claim-none">
          No benchmark matches. <Link href="/request?kind=benchmark">Ask for it to be added</Link>
        </p>
      )}
    </section>
  );
}

type Via = "x" | "email";

function ClaimForm({
  item,
  send,
  mine,
  onChange,
}: {
  item: ClaimItem;
  send: Send | null;
  mine: Mine;
  onChange: () => void;
}) {
  const { dark } = useTheme();
  const [via, setVia] = useState<Via>("x");
  const [contact, setContact] = useState(""),
    [proof, setProof] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  const ready = useHydrated(),
    done = useRef<HTMLHeadingElement>(null),
    field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (state === "done") done.current?.focus();
  }, [state]);
  const reach = via === "x" ? cleanXHandle(contact) : cleanEmail(contact);
  const mineAlready = mine?.editable.includes(item.id),
    waiting = mine?.waiting.find((w) => w.benchmarkId === item.id);

  return (
    <section className="claim-card ph-no-capture" data-claim-card>
      {/* The benchmark's own share card: the same picture its page is shared with. */}
      <a href={benchmarkPath(item.id)} className="claim-shot" tabIndex={-1} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`${benchmarkPath(item.id)}/opengraph-image${dark ? "?c=rankings&scheme=dark" : ""}`}
          alt=""
          width={1200}
          height={630}
        />
      </a>
      <div className="claim-head">
        <div className="min-w-0">
          <h2 className="text-[24px] leading-tight">{item.name}</h2>
          <p className="text-[13.5px] text-ink-2">{item.host}</p>
        </div>
        {state !== "done" && (
          <button type="button" className="btn-quiet shrink-0" onClick={onChange}>
            Change
          </button>
        )}
      </div>
      {state === "done" && !mineAlready ? (
        <div className="claim-body" role="status">
          <h3 ref={done} tabIndex={-1} className="text-[22px] outline-none flex items-center gap-2">
            <IconCheck size={22} stroke={1.8} aria-hidden="true" className="text-indigo" />
            Sent
          </h3>
          <p className="text-[15px] text-ink-2 leading-relaxed">
            Adam will write to {reach} and ask you to show it&rsquo;s yours.
          </p>
          {mine === null && authEnabled && (
            <p className="text-[15px] text-ink-2 leading-relaxed">
              Editing needs a Priors account.{" "}
              <Link href="/sign-in" onClick={stashReturn} className="text-indigo hover:underline">
                Make one
              </Link>{" "}
              and claim it again to edit it right away.
            </p>
          )}
        </div>
      ) : mineAlready ? (
        <div className="claim-body">
          <Link
            href={`${benchmarkPath(item.id)}?edit=1` as "/"}
            className="btn claim-send w-fit inline-flex items-center gap-1.5"
          >
            <IconPencil size={16} stroke={1.6} aria-hidden="true" />
            Edit page
          </Link>
        </div>
      ) : waiting ? (
        <div className="claim-body">
          <Status />
        </div>
      ) : (
        <form
          className="claim-body"
          noValidate
          data-backend={send ? "on" : "off"}
          onSubmit={async (e) => {
            e.preventDefault();
            if (state === "busy") return;
            const website = String(new FormData(e.currentTarget).get("website") ?? "");
            if (!reach) {
              setError(
                contact.trim()
                  ? via === "x"
                    ? "That is not an X handle."
                    : "That is not an email address."
                  : via === "x"
                    ? "Add your X handle."
                    : "Add your email.",
              );
              field.current?.focus();
              return;
            }
            const cleaned = cleanRequest({
              kind: "claim",
              benchmarkId: item.id,
              text: proof,
              contact: reach,
              context: `${item.name} · mypriors.com${benchmarkPath(item.id)}`,
            });
            if (!cleaned.ok) return setError(cleaned.error);
            if (!send) return setError("Claims are not set up on this server.");
            setError("");
            setState("busy");
            try {
              const late = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 15_000));
              const { text, contact: to, context } = cleaned.value;
              const r = await Promise.race([
                send({
                  kind: "claim",
                  benchmarkId: item.id,
                  text,
                  contact: to,
                  context,
                  client: requestClient(),
                  website: website || undefined,
                }),
                late,
              ]);
              if (!r.ok) {
                setError(r.error);
                setState("idle");
                return;
              }
              track("benchmark_claimed", { benchmark: item.id, via });
              setState("done");
            } catch {
              setError("Could not send it. Check your connection and try again.");
              setState("idle");
            }
          }}
        >
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span id="claim-reach" className="text-[14px]">
                Where Adam can reach you
              </span>
              <span className="seg claim-via" role="group" aria-label="X or email">
                <button
                  type="button"
                  aria-pressed={via === "x"}
                  onClick={() => {
                    setVia("x");
                    setError("");
                    field.current?.focus();
                  }}
                >
                  <IconBrandX size={15} stroke={1.8} aria-hidden="true" />X
                </button>
                <button
                  type="button"
                  aria-pressed={via === "email"}
                  onClick={() => {
                    setVia("email");
                    setError("");
                    field.current?.focus();
                  }}
                >
                  <IconMail size={16} stroke={1.6} aria-hidden="true" />
                  Email
                </button>
              </span>
            </div>
            <div className="claim-field">
              {via === "x" && <span aria-hidden="true">@</span>}
              <input
                ref={field}
                name="contact"
                aria-labelledby="claim-reach"
                aria-invalid={!!error && !reach}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={MAX_CONTACT}
                type={via === "email" ? "email" : "text"}
                inputMode={via === "email" ? "email" : "text"}
                autoComplete={via === "email" ? "email" : "off"}
                placeholder={via === "x" ? "yourhandle" : "you@example.com"}
                value={via === "x" ? contact.replace(/^@/, "") : contact}
                onChange={(e) => {
                  setContact(e.target.value);
                  setError("");
                }}
              />
            </div>
          </div>
          <label className="grid gap-2">
            <span className="text-[14px]">
              What shows it&rsquo;s yours <span className="text-grey">(optional)</span>
            </span>
            <textarea
              name="proof"
              rows={3}
              maxLength={MAX_TEXT}
              value={proof}
              onChange={(e) => {
                setProof(e.target.value);
                setError("");
              }}
              placeholder="My name is on the paper, and the leaderboard links to my X."
              className="claim-area"
            />
          </label>
          {/* A trap for scripts that fill every field. People never see or reach it. */}
          <div aria-hidden="true" className="absolute -left-[9999px] w-px h-px overflow-hidden">
            <label>
              Website
              <input name="website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
            </label>
          </div>
          {error && (
            <p role="alert" className="text-[14px] text-[var(--danger)]">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="submit" className="btn claim-send" disabled={!ready || state === "busy"}>
              {state === "busy" ? "Sending…" : "Send claim"}
            </button>
            {mine?.handle ? (
              <span className="text-[13.5px] text-ink-2">
                Sent from mypriors.com/{mine.handle}. You can edit the page right away.
              </span>
            ) : mine === null && authEnabled ? (
              <span className="text-[13.5px] text-ink-2">
                <Link href="/sign-in" onClick={stashReturn} className="text-indigo hover:underline">
                  Sign in
                </Link>{" "}
                to edit it right away
              </span>
            ) : null}
          </div>
        </form>
      )}
    </section>
  );
}
