"use client";
/** `/3d`: one ranking as a landscape. One row of controls, then the surface sized to the window with its answers beside it. */
import { useCallback, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { useLightDismiss } from "@/lib/useLightDismiss";
import { measureOf, metaFor, plain } from "@/lib/three-d";
import { HOME, MAP } from "@/lib/terrain";
import { SiteHeader } from "../SiteHeader";
import { SiteFooter } from "../SiteFooter";
import { SidePicker } from "../compare/SidePicker";
import { ICONS, MeasureIcon } from "./icons";
import { useConsoleWord, useGlide } from "./hooks";
import { Terrain, homeEl, type Probe } from "./Terrain";
import { Radar } from "./Radar";
import { useField, type ThreeProps } from "./useField";
import "../compare/compare.css";
import "./threed.css";

export function ThreeDApp(props: ThreeProps) {
  const state = useField(props),
    { loading, error, retry, field } = state;
  const [selected, setSelected] = useState<string | null>(null);
  const [probe, setProbe] = useState<Probe | null>(null);
  const [beaten, setBeaten] = useState(false);
  const cam = useGlide<[number, number, number]>([HOME.az, HOME.el, 1], 800);
  const flat = cam.value[1] > 72;
  // Leaving the radar mounts the surface, whose opening turn has to end on the view that was asked for.
  const [map, setMap] = useState(false);
  const view = (to: typeof HOME) => {
    setMap(to === MAP);
    cam.to([to.az, to === HOME ? homeEl() : to.el, 1]);
  };
  // Typing Ethan in the console turns the radar round to @EthanBuckle10's chart, best at the center; again turns it back.
  useConsoleWord("Ethan", () => {
    const on = !(state.radar && state.centerBest);
    state.setRadar(true);
    state.setCenterBest(on);
    track("threed_view_changed", { view: on ? "ethan" : "radar" });
    return on
      ? "Closer to the center is better now, as on @EthanBuckle10's chart. Type Ethan again to turn it back."
      : "Farther out is better again.";
  });
  return (
    <div className="t3d">
      {state.probe}
      <SiteHeader />
      <main className="t3d-main">
        <div className="t3d-bar">
          <h1>3D</h1>
          <div className="t3d-rank">
            <SidePicker
              tone="a"
              label="Ranking"
              value={state.choice}
              sources={state.sources}
              onPick={(c) => {
                state.pick(c);
                setSelected(null);
                setProbe(null);
              }}
            />
          </div>
          <AxisBar state={state} />
          <div className="t3d-tools">
            <button
              type="button"
              className="t3d-btn"
              aria-pressed={state.allEfforts}
              onClick={() => state.setAllEfforts(!state.allEfforts)}
            >
              All efforts
            </button>
            <button
              type="button"
              className="t3d-btn"
              aria-pressed={beaten}
              aria-label="Beaten models"
              onClick={() => setBeaten((v) => !v)}
            >
              <span>
                Beaten<span className="t3d-wide"> models</span>
              </span>
            </button>
            <div className="t3d-seg" role="group" aria-label="View">
              <button
                type="button"
                aria-pressed={!state.radar && !flat}
                onClick={() => {
                  state.setRadar(false);
                  view(HOME);
                  track("threed_view_changed", { view: "3d" });
                }}
              >
                3D
              </button>
              <button
                type="button"
                aria-pressed={!state.radar && flat}
                onClick={() => {
                  state.setRadar(false);
                  view(MAP);
                  track("threed_view_changed", { view: "map" });
                }}
              >
                Map
              </button>
              <button
                type="button"
                aria-pressed={state.radar}
                onClick={() => {
                  state.setRadar(true);
                  track("threed_view_changed", { view: "radar" });
                }}
              >
                Radar
              </button>
            </div>
          </div>
        </div>
        {loading ? (
          <div role="status" aria-busy={!error} className="t3d-wait">
            <div className="load-bar t3d-wait-bar" />
            <p className="cap">
              {error ? (
                <>
                  {error}{" "}
                  <button type="button" className="underline" onClick={retry}>
                    Retry
                  </button>
                </>
              ) : (
                "Loading benchmark data…"
              )}
            </p>
          </div>
        ) : !field ? (
          <p className="t3d-empty">
            This ranking does not have three measures with enough models to chart. Choose another ranking above.
          </p>
        ) : state.radar ? (
          <Radar
            field={field}
            centerBest={state.centerBest}
            selected={selected && field.byId.has(selected) ? selected : null}
            setSelected={setSelected}
          />
        ) : (
          <Terrain
            field={field}
            cam={cam}
            map={map}
            selected={selected && field.byId.has(selected) ? selected : null}
            setSelected={setSelected}
            probe={probe}
            setProbe={setProbe}
            beaten={beaten}
          />
        )}
      </main>
      <SiteFooter />
    </div>
  );
}

const ROLES = ["Across", "Height", "Back"] as const;

/** The three axes as three buttons, height first, each opening the list of measures. */
function AxisBar({ state }: { state: ReturnType<typeof useField> }) {
  const [open, setOpen] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(null), []);
  useLightDismiss(root, close);
  if (state.options.length < 3) return <div className="t3d-axes" />;
  return (
    <div ref={root} className="t3d-axes" role="group" aria-label="Axes">
      {([1, 0, 2] as const).map((i) => {
        const name = state.axes[i],
          label = plain(state.options.find((o) => o.name === name)?.label ?? name);
        return (
          <div key={i} className="t3d-axis">
            <button
              type="button"
              className="t3d-btn"
              aria-haspopup="listbox"
              aria-expanded={open === i}
              aria-label={`${ROLES[i]}: ${label}. Change`}
              onClick={() => setOpen(open === i ? null : i)}
            >
              <span className="t3d-glyph">
                <MeasureIcon name={name} size={16} />
              </span>
              <span className="t3d-axis-text">
                <span className="t3d-role">{ROLES[i]}</span>
                <span className="t3d-value t3d-long">{label}</span>
                <span className="t3d-value t3d-short">{measureOf(name, label).short}</span>
              </span>
              <span className="t3d-chev">{ICONS.chevron}</span>
            </button>
            {open === i && (
              <div className="t3d-menu" role="listbox" aria-label={ROLES[i]}>
                {state.options.map((o) => (
                  <button
                    key={o.name}
                    type="button"
                    role="option"
                    aria-selected={o.name === name}
                    className="t3d-opt"
                    onClick={() => {
                      state.setAxis(i, o.name);
                      setOpen(null);
                    }}
                  >
                    <span className="t3d-glyph">
                      <MeasureIcon name={o.name} />
                    </span>
                    <span>{plain(o.label)}</span>
                    <small>{metaFor(o.name).better} is better</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
