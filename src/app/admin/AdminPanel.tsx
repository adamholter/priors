"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import type { FunctionReturnType } from "convex/server";
import { IconCheck, IconExternalLink, IconRefresh, IconX } from "@tabler/icons-react";
import type { api } from "../../../convex/_generated/api";
import { benchmarkPath } from "@/lib/benchmark-slug";
import { stashReturn } from "@/lib/share";
import "./admin.css";

type Data = FunctionReturnType<typeof api.claims.adminOverview>;
type Claim = Data["claims"][number];
interface Site {
  benchmarks: number;
  models: number;
  generatedAt: string | null;
  failing: { id: string; since: string | null }[];
}
interface Bench {
  id: string;
  name: string;
  url: string;
}

export function SignInToAdmin({ other }: { other: boolean }) {
  return (
    <div className="max-w-[480px] mx-auto px-4 py-24 grid gap-4 justify-items-start">
      <h1 className="text-[32px] leading-tight">Admin</h1>
      {other ? (
        <p className="text-ink-2">This account can&rsquo;t open it.</p>
      ) : (
        <Link href="/sign-in" onClick={stashReturn} className="btn">
          Sign in
        </Link>
      )}
    </div>
  );
}

const noChange = () => () => {};
/** A time as this browser writes it. Empty in the server's HTML, whose clock is elsewhere. */
function When({ t }: { t: number | string }) {
  const on = useSyncExternalStore(
    noChange,
    () => true,
    () => false,
  );
  return (
    <time className="cap whitespace-nowrap">
      {on
        ? new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
        : ""}
    </time>
  );
}
/** A link only when it really is one. Claimants type these. */
function Out({ url, children }: { url: string; children: ReactNode }) {
  let safe = false;
  try {
    safe = /^https?:$/.test(new URL(url).protocol);
  } catch {
    /* not a link */
  }
  return safe ? (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="admin-out">
      {children}
      <IconExternalLink size={14} stroke={1.6} aria-hidden="true" />
    </a>
  ) : (
    <span>{children}</span>
  );
}

type Send = (body: Record<string, unknown>) => Promise<string | null>;

export function AdminPanel({ data, benchmarks, site }: { data: Data; benchmarks: Bench[]; site: Site }) {
  const router = useRouter();
  const [tab, setTab] = useState<"claims" | "creators" | "requests">("claims");
  const [error, setError] = useState("");
  const send: Send = async (body) => {
    setError("");
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const r = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !r?.ok) {
        const e = r?.error ?? "That did not work. Try again.";
        setError(e);
        return e;
      }
      router.refresh();
      return null;
    } catch {
      const e = "Could not reach the server.";
      setError(e);
      return e;
    }
  };
  const nameOf = (id: string) => benchmarks.find((b) => b.id === id)?.name ?? `${id} (not on Priors)`;
  const open = data.claims.filter((c) => c.status !== "done"),
    closed = data.claims.filter((c) => c.status === "done");
  const s = data.stats;
  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-8 py-10 grid gap-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-[36px] leading-tight">Admin</h1>
        <button
          type="button"
          className="icon-btn"
          aria-label="Refresh"
          title="Refresh"
          onClick={() => router.refresh()}
        >
          <IconRefresh size={18} stroke={1.6} />
        </button>
      </div>
      <dl className="admin-stats">
        <Stat label="Open claims" value={s.openClaims} />
        <Stat label="Creators" value={s.creators} />
        <Stat label="Open requests" value={s.openRequests} />
        <Stat label="Published pages" value={s.pages} sub={`${s.pagesWeek} new this week`} bars={s.signups} />
        <Stat label="Pages edited this week" value={s.pagesEditedWeek} />
        <Stat label="Stars" value={s.stars} />
        <Stat label="Benchmarks" value={site.benchmarks} />
        <Stat label="Models" value={site.models} />
        <div>
          <dt>Data updated</dt>
          <dd>{site.generatedAt ? <When t={site.generatedAt} /> : "?"}</dd>
          <p className={site.failing.length ? "admin-bad" : ""}>
            {site.failing.length
              ? `${site.failing.length} source${site.failing.length === 1 ? "" : "s"} failing: ${site.failing.map((f) => f.id).join(", ")}`
              : "All sources read"}
          </p>
        </div>
      </dl>
      <div className="admin-tabs" role="tablist">
        {(
          [
            ["claims", `Claims`, open.length],
            ["creators", "Creators", data.creators.length],
            ["requests", "Requests", s.openRequests],
          ] as const
        ).map(([id, label, n]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {label}
            <span className="num">{n}</span>
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="admin-bad">
          {error}
        </p>
      )}
      {tab === "claims" && (
        <section className="grid gap-5">
          {open.length ? (
            open.map((c) => (
              <ClaimCard
                key={c.id}
                c={c}
                name={nameOf(c.benchmarkId)}
                site={benchmarks.find((b) => b.id === c.benchmarkId)?.url}
                send={send}
              />
            ))
          ) : (
            <p className="text-ink-2">No open claims.</p>
          )}
          {closed.length > 0 && (
            <ul className="admin-list">
              {closed.map((c) => (
                <li key={c.id}>
                  <Link href={benchmarkPath(c.benchmarkId) as "/"}>{nameOf(c.benchmarkId)}</Link>
                  <span className="text-ink-2">{c.sentBy ? `mypriors.com/${c.sentBy}` : c.contact}</span>
                  <span className={c.outcome === "declined" ? "text-grey" : ""}>
                    {c.text === "access removed" ? c.text : (c.outcome ?? "closed")}
                  </span>
                  <When t={c.createdAt} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {tab === "creators" && <Creators data={data} benchmarks={benchmarks} nameOf={nameOf} send={send} />}
      {tab === "requests" && (
        <ul className="grid gap-4">
          {data.requests.length ? (
            data.requests.map((r) => (
              <li key={r.id} className={`admin-card ${r.status === "done" ? "is-done" : ""}`}>
                <div className="admin-row">
                  <b className="capitalize">{r.kind}</b>
                  {r.benchmarkId && <Link href={benchmarkPath(r.benchmarkId) as "/"}>{nameOf(r.benchmarkId)}</Link>}
                  {r.creator && <span className="text-ink-2">From its creator</span>}
                  <span className="text-ink-2">
                    {[r.handle ? `mypriors.com/${r.handle}` : "", r.contact ?? ""].filter(Boolean).join(" · ")}
                  </span>
                  <When t={r.createdAt} />
                </div>
                <p className="whitespace-pre-wrap break-words">{r.text}</p>
                {r.url && (
                  <p>
                    <Out url={r.url}>{r.url}</Out>
                  </p>
                )}
                {r.context && <p className="cap break-words">{r.context}</p>}
                {r.files > 0 && (
                  <p className="cap">
                    {r.files} file{r.files === 1 ? "" : "s"} in ~/priors/requests/files/{r.id}
                  </p>
                )}
                <div className="admin-acts">
                  {r.status === "done" ? (
                    <button
                      type="button"
                      className="btn-quiet"
                      onClick={() => send({ do: "request", id: r.id, status: "new" })}
                    >
                      Reopen
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => send({ do: "request", id: r.id, status: "done" })}
                    >
                      Done
                    </button>
                  )}
                </div>
              </li>
            ))
          ) : (
            <li className="text-ink-2">No requests.</li>
          )}
        </ul>
      )}
    </div>
  );
}

function Stat({ label, value, sub, bars }: { label: string; value: number; sub?: string; bars?: number[] }) {
  const max = Math.max(1, ...(bars ?? []));
  return (
    <div>
      <dt>{label}</dt>
      <dd className="num">{value.toLocaleString("en-US")}</dd>
      {sub && <p>{sub}</p>}
      {bars && (
        <svg
          viewBox={`0 0 ${bars.length * 4} 24`}
          preserveAspectRatio="none"
          className="admin-bars"
          role="img"
          aria-label="New pages per day, last 30 days"
        >
          {bars.map((n, i) => (
            <rect
              key={i}
              x={i * 4}
              y={24 - Math.max(n ? 2 : 0.6, (n / max) * 24)}
              width={3}
              height={Math.max(n ? 2 : 0.6, (n / max) * 24)}
            />
          ))}
        </svg>
      )}
    </div>
  );
}

/** Press once to arm, again to do it: for what cannot be taken back with one press. */
function Sure({
  label,
  sure,
  className = "btn-quiet",
  onDo,
}: {
  label: ReactNode;
  sure: string;
  className?: string;
  onDo: () => void;
}) {
  const [armed, setArmed] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onBlur={() => setArmed(false)}
      onClick={() => {
        if (armed) {
          setArmed(false);
          onDo();
        } else setArmed(true);
      }}
    >
      {armed ? sure : label}
    </button>
  );
}

const SAYS = { maker: "Looks like the maker", unsure: "Not sure", not_maker: "Doesn’t look like the maker" } as const;

function ClaimCard({ c, name, site, send }: { c: Claim; name: string; site?: string; send: Send }) {
  const [handle, setHandle] = useState(c.sentBy ?? "");
  return (
    <article className="admin-card" data-claim={c.id}>
      <div className="admin-row">
        <h2 className="text-[22px] leading-tight">
          <Link href={benchmarkPath(c.benchmarkId) as "/"}>{name}</Link>
        </h2>
        {site && <Out url={site}>{site.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</Out>}
        <When t={c.createdAt} />
      </div>
      <dl className="admin-facts">
        <dt>Contact</dt>
        <dd>
          {c.contact.startsWith("@") ? <Out url={`https://x.com/${c.contact.slice(1)}`}>{c.contact}</Out> : c.contact}
        </dd>
        <dt>Sent from</dt>
        <dd>{c.sentBy ? <Link href={`/${c.sentBy}` as "/"}>mypriors.com/{c.sentBy}</Link> : "No account"}</dd>
        {c.text && (
          <>
            <dt>Their words</dt>
            <dd className="whitespace-pre-wrap break-words">{c.text}</dd>
          </>
        )}
        {c.url && (
          <>
            <dt>Proof link</dt>
            <dd className="break-all">
              <Out url={c.url}>{c.url}</Out>
            </dd>
          </>
        )}
        {c.review && (
          <>
            <dt>Review</dt>
            <dd>
              <b className="font-medium">
                {c.review.codeFound ? "Code found" : "Code not found"} · {SAYS[c.review.verdict]}
              </b>
              <br />
              {c.review.notes}
            </dd>
          </>
        )}
      </dl>
      <div className="admin-acts">
        <label className="admin-to">
          <span>Give access to mypriors.com/</span>
          <input
            className="inp"
            aria-label="Priors page to give access to"
            value={handle}
            onChange={(e) =>
              setHandle(
                e.target.value
                  .toLowerCase()
                  .replace(/[^a-z0-9-]/g, "")
                  .slice(0, 30),
              )
            }
            placeholder="handle"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <Sure
          className="btn"
          label={
            <span className="inline-flex items-center gap-1.5">
              <IconCheck size={15} stroke={1.8} aria-hidden="true" />
              Approve
            </span>
          }
          sure={handle ? `Give ${handle} this page` : "Type a handle first"}
          onDo={() => {
            if (handle) void send({ do: "approve", id: c.id, handle });
          }}
        />
        <Sure
          label={
            <span className="inline-flex items-center gap-1.5">
              <IconX size={15} stroke={1.8} aria-hidden="true" />
              Decline
            </span>
          }
          sure="Decline it"
          onDo={() => void send({ do: "decline", id: c.id })}
        />
      </div>
    </article>
  );
}

function Creators({
  data,
  benchmarks,
  nameOf,
  send,
}: {
  data: Data;
  benchmarks: Bench[];
  nameOf: (id: string) => string;
  send: Send;
}) {
  const [bench, setBench] = useState(""),
    [handle, setHandle] = useState("");
  const id = benchmarks.find((b) => b.id === bench || b.name.toLowerCase() === bench.trim().toLowerCase())?.id;
  return (
    <section className="grid gap-5">
      <form
        className="admin-card admin-acts"
        onSubmit={async (e) => {
          e.preventDefault();
          if (id && handle && !(await send({ do: "grant", benchmarkId: id, handle }))) {
            setBench("");
            setHandle("");
          }
        }}
      >
        <label className="admin-to grow">
          <span>Benchmark</span>
          <input
            className="inp"
            list="admin-benchmarks"
            value={bench}
            onChange={(e) => setBench(e.target.value)}
            aria-label="Benchmark"
          />
        </label>
        <datalist id="admin-benchmarks">
          {benchmarks.map((b) => (
            <option key={b.id} value={b.name} />
          ))}
        </datalist>
        <label className="admin-to">
          <span>mypriors.com/</span>
          <input
            className="inp"
            value={handle}
            onChange={(e) =>
              setHandle(
                e.target.value
                  .toLowerCase()
                  .replace(/[^a-z0-9-]/g, "")
                  .slice(0, 30),
              )
            }
            aria-label="Priors page"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
        <button type="submit" className="btn" disabled={!id || !handle}>
          Give access
        </button>
      </form>
      {data.creators.length ? (
        <ul className="admin-list">
          {data.creators.map((g) => (
            <li key={`${g.benchmarkId} ${g.handle}`}>
              <Link href={benchmarkPath(g.benchmarkId) as "/"}>{nameOf(g.benchmarkId)}</Link>
              <span className="text-ink-2">
                {g.handle ? <Link href={`/${g.handle}` as "/"}>{g.name ?? g.handle}</Link> : "Deleted page"}
              </span>
              <span className="text-ink-2">
                {g.editedAt ? (
                  <>
                    {g.blocks} block{g.blocks === 1 ? "" : "s"}, edited <When t={g.editedAt} />
                  </>
                ) : (
                  "Not edited"
                )}
              </span>
              <span className="admin-acts">
                {g.handle && (
                  <Sure
                    label="Remove access"
                    sure="Remove it"
                    onDo={() => void send({ do: "revoke", benchmarkId: g.benchmarkId, handle: g.handle })}
                  />
                )}
                {g.editedAt && (
                  <Sure
                    label="Clear page"
                    sure="Delete their edits"
                    onDo={() => void send({ do: "clear", benchmarkId: g.benchmarkId })}
                  />
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-2">No creators yet.</p>
      )}
    </section>
  );
}
