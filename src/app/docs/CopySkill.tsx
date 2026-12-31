"use client";
import { useState } from "react";

/** Copy the skill, with a concrete request added so a single paste does the job. */
export function CopySkill({ md }: { md: string }) {
  const [ask, setAsk] = useState(""),
    [state, setState] = useState<"" | "Copied" | "Could not copy. Download it instead.">("");
  const copy = async () => {
    const text =
      md.replace(/<!-- If the user pasted a request below this line, do that. -->\s*$/, "") +
      (ask.trim() ? `\n## Request\n\n${ask.trim()}\n` : "");
    try {
      await navigator.clipboard.writeText(text);
      setState("Copied");
      setTimeout(() => setState(""), 1600);
    } catch {
      setState("Could not copy. Download it instead.");
    }
  };
  return (
    <div className="dx-ask">
      <label className="dx-url">
        What you want, to paste along with it (optional)
        <input
          value={ask}
          onChange={(e) => setAsk(e.target.value)}
          placeholder="Add Vending-Bench 2 to my Priors page"
          spellCheck={false}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" onClick={copy}>
          {state === "Copied" ? "Copied" : "Copy the skill"}
        </button>
        <a className="btn-quiet" href="/skill/SKILL.md" download="SKILL.md">
          Download
        </a>
        <span role="status">{state === "Copied" ? <span className="sr-only">Copied</span> : state}</span>
      </div>
    </div>
  );
}
