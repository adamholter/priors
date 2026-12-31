"use client";
import { useState } from "react";
import { endpoint } from "./content";
import { Answer, Code, Params, Rows, Seg, Split, useCall, useHook, useLive, VIEWS } from "./parts";

/** One address of the API: what it takes, what comes back, and the live answer beside them. */
export function Call({ id, title }: { id: string; title: string }) {
  const e = endpoint(id)!,
    call = useCall(e),
    live = useLive(call.path),
    [view, setView] = useState<"table" | "json">("json");
  return (
    <Split
      title={title}
      lead={e.what}
      side={
        <>
          <Code of={call.code} />
          <div className="dx-answer" aria-busy={live.busy} tabIndex={0} role="region" aria-label="Answer">
            <div className="dx-code-bar">
              <span>Answer</span>
              {e.table && live.csv === undefined && <Seg label="View" value={view} set={setView} of={VIEWS} />}
            </div>
            <Answer e={e} live={live} view={view} />
          </div>
        </>
      }
      after={
        <>
          <h2>What comes back</h2>
          <Rows of={e.fields} />
          {e.note && <p>{e.note}</p>}
        </>
      }
    >
      <p className="dx-path">
        <b>GET</b> /api/v1{e.path}
      </p>
      {e.params.length > 0 && <Params e={e} values={call.values} set={call.set} />}
    </Split>
  );
}

export function MakeHook({ title }: { title: string }) {
  const { form, code } = useHook();
  return (
    <Split
      title={title}
      lead="Priors sends your server a message when something changes, so you don't have to keep checking. Free, with no key."
      side={<Code of={code} />}
    >
      {form}
      <p>
        The address has to be public, and it gets a test message right away. The answer holds an <code>id</code> and a{" "}
        <code>secret</code>. Save the secret, because it is shown once.
      </p>
    </Split>
  );
}
