"use client";
import { IconCheck, IconChevronRight, IconCopy } from "@tabler/icons-react";
import { createContext, useContext, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import {
  EVENTS,
  hookCode,
  pathOf,
  snippets,
  TOPIC_NAMES,
  WATCHES,
  type Endpoint,
  type Row,
  type Snippet,
} from "./content";

/** The language picked once holds on every snippet. */
export const Lang = createContext<[string, (v: string) => void]>(["curl", () => {}]);

export function Code({ of }: { of: Snippet[] }) {
  const [lang, setLang] = useContext(Lang),
    [own, setOwn] = useState<string>(),
    [done, setDone] = useState(false);
  const at = of.find((s) => s.name === own) ?? of.find((s) => s.name === lang) ?? of[0];
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(at.code);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      /* the text is selectable */
    }
  };
  return (
    <div className="dx-code">
      <div className="dx-code-bar">
        <div className="dx-tabs" role="group" aria-label="Language">
          {of.length < 2 && <span>{at.name}</span>}
          {(of.length < 2 ? [] : of).map((s) => (
            <button
              key={s.name}
              type="button"
              aria-pressed={s === at}
              onClick={() => {
                setOwn(s.name);
                setLang(s.name);
              }}
            >
              {s.name}
            </button>
          ))}
        </div>
        <button type="button" className="dx-icon" onClick={copy} aria-label={done ? "Copied" : "Copy"} title="Copy">
          {done ? <IconCheck size={17} /> : <IconCopy size={17} />}
        </button>
      </div>
      <pre tabIndex={0}>{at.code}</pre>
    </div>
  );
}

const scalar = (v: unknown) =>
  typeof v === "string" ? (
    <span className="dx-str">&quot;{v}&quot;</span>
  ) : (
    <span className="dx-num">{JSON.stringify(v)}</span>
  );
/** One value of an answer. Long lists show their first row and fold the rest. */
function Value({ name, v, depth, open: first }: { name?: string; v: unknown; depth: number; open: boolean }) {
  const [open, setOpen] = useState(first),
    [all, setAll] = useState(false);
  const key = name !== undefined && <span className="dx-key">{name}: </span>;
  if (v === null || typeof v !== "object")
    return (
      <div className="dx-line">
        {key}
        {scalar(v)}
      </div>
    );
  const list = Array.isArray(v),
    items = list ? v.map((x, i) => [String(i), x] as const) : Object.entries(v),
    [a, z] = list ? "[]" : "{}";
  if (!items.length)
    return (
      <div className="dx-line">
        {key}
        {a + z}
      </div>
    );
  const cap = all ? items.length : list ? 6 : 40;
  return (
    <div>
      <button type="button" className="dx-line dx-fold" aria-expanded={open} onClick={() => setOpen(!open)}>
        <IconChevronRight size={13} aria-hidden="true" />
        {key}
        {open ? a : `${a} ${list ? `${items.length} ${items.length === 1 ? "item" : "items"}` : peek(v as Row)} ${z}`}
      </button>
      {open && (
        <>
          <div className="dx-in">
            {items.slice(0, cap).map(([k, x], i) => (
              <Value
                key={k}
                name={list ? undefined : k}
                v={x}
                depth={depth + 1}
                open={depth < 1 ? !list || i === 0 : list ? i === 0 && depth < 2 : false}
              />
            ))}
            {items.length > cap && (
              <button type="button" className="dx-more" onClick={() => setAll(true)}>
                {items.length - cap} more
              </button>
            )}
          </div>
          <div className="dx-line">{z}</div>
        </>
      )}
    </div>
  );
}
const peek = (v: Row) => {
  const name = v.name ?? v.id ?? v.benchmark ?? v.topic;
  return typeof name === "string"
    ? name
    : `${Object.keys(v).length} ${Object.keys(v).length === 1 ? "field" : "fields"}`;
};
export const Json = ({ data }: { data: unknown }) => (
  <div className="dx-json">
    <Value v={data} depth={0} open />
  </div>
);

export interface Live {
  data?: Row;
  csv?: string;
  error?: string;
  busy: boolean;
}
/** The answer to a call from this server, read again shortly after its address changes. */
export function useLive(path: string): Live {
  const [got, setGot] = useState<{ path: string } & Omit<Live, "busy">>();
  useEffect(() => {
    const stop = new AbortController(),
      wait = setTimeout(async () => {
        try {
          const r = await fetch(path, { signal: stop.signal });
          if (r.headers.get("content-type")?.includes("csv")) return setGot({ path, csv: await r.text() });
          const { notice: _, ...data } = (await r.json()) as Row;
          setGot(r.ok ? { path, data } : { path, error: String(data.error ?? `Error ${r.status}`) });
        } catch (e) {
          if (!stop.signal.aborted) setGot({ path, error: e instanceof Error ? e.message : "No answer" });
        }
      }, 250);
    return () => {
      clearTimeout(wait);
      stop.abort();
    };
  }, [path]);
  return { ...got, busy: got?.path !== path };
}

export function Answer({ e, live, view }: { e: Endpoint; live: Live; view: "table" | "json" }) {
  if (live.error) return <p className="dx-wait">{live.error}</p>;
  if (live.csv !== undefined)
    return (
      <pre className="dx-csv" tabIndex={0}>
        {live.csv.split("\n").slice(0, 60).join("\n")}
      </pre>
    );
  if (!live.data) return <p className="dx-wait">Loading</p>;
  if (view === "table" && e.table) return <Table e={e} data={live.data} />;
  return <Json key={JSON.stringify(live.data.version ?? "") + e.id} data={live.data} />;
}
function Table({ e, data }: { e: Endpoint; data: Row }) {
  const rows = e.table!.list(data),
    cols = e.table!.cols.filter(([, get]) => rows.some((r) => get(r) !== undefined));
  return (
    <table className="dx-table">
      <thead>
        <tr>
          {cols.map(([name]) => (
            <th key={name} data-col={name}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.slice(0, 60).map((r, i) => (
          <tr key={i}>
            {cols.map(([name, get]) => (
              <td key={name} data-col={name} data-num={/^\$|^-?[\d.]+$/.test(String(get(r) ?? "")) || undefined}>
                {get(r) ?? ""}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A control for each parameter of a call. */
export function Params({
  e,
  values,
  set,
}: {
  e: Endpoint;
  values: Record<string, string>;
  set: (name: string, v: string) => void;
}) {
  const id = useId();
  return (
    <dl className="dx-params">
      {e.params.map((p) => (
        <div key={p.name}>
          <dt>
            <label htmlFor={`${id}${p.name}`}>{p.name}</label>
          </dt>
          <dd>{p.what}</dd>
          <div className="dx-control">
            {p.kind === "flag" ? (
              <input
                id={`${id}${p.name}`}
                type="checkbox"
                checked={values[p.name] === "1"}
                onChange={(x) => set(p.name, x.target.checked ? "1" : "")}
              />
            ) : p.kind === "pick" ? (
              <select id={`${id}${p.name}`} value={values[p.name] ?? ""} onChange={(x) => set(p.name, x.target.value)}>
                <option value="">{p.name === "format" ? "json" : "rank"}</option>
                {p.options!.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            ) : (
              <>
                <input
                  id={`${id}${p.name}`}
                  type={p.kind === "number" ? "number" : "text"}
                  min={p.kind === "number" ? 0 : undefined}
                  value={values[p.name] ?? ""}
                  list={p.kind === "topic" ? `${id}topics` : undefined}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(x) => set(p.name, x.target.value)}
                />
                {p.kind === "topic" && (
                  <datalist id={`${id}topics`}>
                    {TOPIC_NAMES.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                )}
              </>
            )}
          </div>
        </div>
      ))}
    </dl>
  );
}
export const useCall = (e: Endpoint) => {
  const [values, setValues] = useState(e.start),
    path = pathOf(e, values),
    code = useMemo(() => snippets(path), [path]);
  return { values, path, code, set: (name: string, v: string) => setValues((x) => ({ ...x, [name]: v })) };
};

export const Seg = <T extends string>({
  value,
  set,
  of,
  label,
}: {
  value: T;
  set: (v: T) => void;
  of: readonly (readonly [T, string])[];
  label: string;
}) => (
  <div className="dx-tabs" role="group" aria-label={label}>
    {of.map(([id, name]) => (
      <button key={id} type="button" aria-pressed={id === value} onClick={() => set(id)}>
        {name}
      </button>
    ))}
  </div>
);
export const VIEWS = [
  ["table", "Table"],
  ["json", "JSON"],
] as const;

export const Rows = ({ of }: { of: [string, string][] }) => (
  <dl className="dx-rows">
    {of.map(([name, what]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{what}</dd>
      </div>
    ))}
  </dl>
);
/** A docs page: its text, with code beside it on a wide screen. */
export const Split = ({
  title,
  lead,
  children,
  side,
  after,
}: {
  title: string;
  lead?: ReactNode;
  children?: ReactNode;
  side?: ReactNode;
  /** Under the text on a wide screen, under the code on a narrow one. */ after?: ReactNode;
}) => (
  <article className={side ? "dx-split" : "dx-one"}>
    <div className="dx-text">
      <h1>{title}</h1>
      {lead && <p className="dx-lead">{lead}</p>}
      {children}
    </div>
    {side && <div className="dx-side">{side}</div>}
    {after && <div className="dx-text dx-after">{after}</div>}
  </article>
);

/** Tick what to be told about, and the command writes itself. */
export function useHook() {
  const [events, setEvents] = useState(["leader.changed", "benchmark.added"]),
    [watch, setWatch] = useState<number[]>([]),
    [url, setUrl] = useState("");
  const code = hookCode({
    url: url.trim() || "https://your-server.com/priors",
    ...(events.length ? { events } : {}),
    ...(watch.length ? { watch: watch.map((i) => WATCHES[i].watch) } : {}),
  });
  const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const form = (
    <div className="dx-hook">
      <label className="dx-url">
        Your address
        <input
          type="url"
          value={url}
          placeholder="https://your-server.com/priors"
          spellCheck={false}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <fieldset>
        <legend>Tell me when</legend>
        {EVENTS.map(([id, what]) => (
          <label key={id}>
            <input type="checkbox" checked={events.includes(id)} onChange={() => setEvents(flip(events, id))} />
            {what}
          </label>
        ))}
        {WATCHES.map((w, i) => (
          <label key={w.name}>
            <input type="checkbox" checked={watch.includes(i)} onChange={() => setWatch(flip(watch, i))} />
            {w.name}
          </label>
        ))}
      </fieldset>
    </div>
  );
  return { form, code };
}
