"use client";
/** The figures with a choice in them: whose cost, whose time, which benchmark. */
import { useState } from "react";
import { useLabColor } from "@/components/chart/echarts";
import { CostRows, minutes, money, percent, priceOf, QualityBuild, TimeRows } from "./MethodFigures";
import type { Bench, CostExample, Part, SpeedExample } from "./method-types";

export function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; name: string }[];
  onChange: (id: T) => void;
}) {
  return (
    <div className="mth-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button type="button" role="radio" key={o.id} aria-checked={o.id === value} onClick={() => onChange(o.id)}>
          {o.name}
        </button>
      ))}
    </div>
  );
}

export function BenchSelect({
  list,
  value,
  onChange,
}: {
  list: Bench[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <label className="mth-pick">
      <span>Benchmark</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {list.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}, {b.score}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CostFigure({ examples }: { examples: CostExample[] }) {
  const [id, setId] = useState(examples[0]?.id ?? ""),
    [basis, setBasis] = useState<"subscription" | "api">("subscription"),
    [countFree, setCountFree] = useState(true),
    color = useLabColor();
  const c = examples.find((x) => x.id === id) ?? examples[0];
  if (!c) return null;
  const p = priceOf(c, basis, countFree),
    free = basis === "subscription" && c.free && countFree;
  return (
    <div className="mth-fig">
      <div className="mth-controls">
        <Seg
          label="Pricing"
          value={basis}
          onChange={setBasis}
          options={[
            { id: "subscription", name: "Subscription" },
            { id: "api", name: "API" },
          ]}
        />
        {examples.some((x) => x.free) && (
          <label className="mth-check">
            <input
              type="checkbox"
              checked={countFree}
              disabled={basis === "api"}
              onChange={(e) => setCountFree(e.target.checked)}
            />
            Count free tiers
          </label>
        )}
      </div>
      <div className="mth-equation" aria-live="polite">
        <span>
          <b className="num">{money(c.api)}</b>
          <em>measured per task, at API price</em>
        </span>
        {basis === "subscription" && (
          <>
            <i>×</i>
            <span>
              <b className="num">{free ? "0%" : percent(p.ratio)}</b>
              <em>{free ? "free today" : p.how.replace(/^[\d.]+% of API price/, "of API price")}</em>
            </span>
          </>
        )}
        <i>=</i>
        <span className="mth-result">
          <b className="num">{money(p.value)}</b>
          <em>{c.name}, per task</em>
        </span>
      </div>
      <CostRows
        examples={examples}
        basis={basis}
        countFree={countFree}
        selected={c.id}
        onPick={setId}
        colorOf={(x) => (x.color ? color(x.labId, x.color) : undefined)}
      />
      <p className="mth-note">
        Artificial Analysis cost per task for the default mix&rsquo;s best models. Grey is API price, color is what this
        setting charges.
      </p>
    </div>
  );
}

export function TimeFigure({ examples }: { examples: SpeedExample[] }) {
  const [id, setId] = useState(examples[0]?.id ?? "");
  const s = examples.find((x) => x.id === id) ?? examples[0];
  if (!s) return null;
  return (
    <div className="mth-fig">
      <div className="mth-equation" aria-live="polite">
        <span>
          <b className="num">{Math.round(s.tokens).toLocaleString("en-US")}</b>
          <em>output tokens per task</em>
        </span>
        <i>÷</i>
        <span>
          <b className="num">{Math.round(s.speed)}</b>
          <em>tokens a second</em>
        </span>
        <i>=</i>
        <span className="mth-result">
          <b className="num">{minutes(s.seconds)}</b>
          <em>{s.name}, per task</em>
        </span>
      </div>
      <TimeRows examples={examples} selected={s.id} onPick={setId} />
      <p className="mth-note">
        Artificial Analysis time per Intelligence Index task for the default mix&rsquo;s best models.
      </p>
    </div>
  );
}

export function BuildPicker({ list, parts }: { list: Bench[]; parts: Part[] }) {
  const [id, setId] = useState(list.find((b) => b.id === "aa-hle-diamond")?.id ?? list[0]?.id ?? "");
  const b = list.find((x) => x.id === id) ?? list[0];
  if (!b) return null;
  return (
    <div className="mth-fig">
      <BenchSelect list={list} value={b.id} onChange={setId} />
      <QualityBuild b={b} parts={parts} />
    </div>
  );
}
