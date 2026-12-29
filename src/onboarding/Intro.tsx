"use client";
/** How it works: three steps, each drawn small from today's lineup and default mix, advancing until the visitor picks one. */
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { preload } from "react-dom";
import { IconCheck } from "@tabler/icons-react";
import { INTRO_CARDS } from "@/lib/share-designs";
import { Arrow, CloseButton, Mark, labStyle, type Describe } from "./parts";
import { nameStep } from "./view";

const STEP_MS = [3200, 3400, 5200];
const STEPS = [
  { n: "01", title: "Pick the better model", body: "Two at a time. Tap, swipe or press ← →. Skip any you don’t know." },
  {
    n: "02",
    title: "We find the evidence",
    body: "Your calls become a ranking. Priors searches thousands of benchmark mixes for the one that reproduces it.",
  },
  {
    n: "03",
    title: "Share your leaderboard",
    body: "Every model ranked by your index, live, with a card ready to post.",
  },
];

/** Mounted while the dialog is open, so each opening starts at the first step. */
export function Intro({
  pair,
  info,
  mix,
  dark,
  onClose,
}: {
  pair: string[];
  info: Describe;
  mix: { name: string; share: number }[];
  dark: boolean;
  onClose: () => void;
}) {
  const [step, setStep] = useState(0);
  const card = (c: string) => `/intro/${c}${dark ? "-dark" : ""}.png`;
  // The cards are step three: fetched now, they are there when it arrives.
  INTRO_CARDS.forEach((c) => preload(card(c), { as: "image" }));
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setStep((s) => (s + 1) % STEPS.length), STEP_MS[step]);
    return () => clearTimeout(t);
  }, [step]);
  return (
    <div className="ob-intro-grid">
      <div className="ob-intro-stage" aria-hidden="true">
        {step === 0 ? (
          <div className="ob-demo ob-demo-duel" key="duel">
            <span className="ob-demo-cap">Which is better?</span>
            <div>
              {pair.map((id, i) => {
                const m = info(id);
                return (
                  <div key={id} className={i ? "pass" : "pick"} style={labStyle(m)}>
                    <Mark m={m} size={44} />
                    <span data-long={nameStep(m.name)}>{m.name}</span>
                    <em>
                      <IconCheck size={13} stroke={2.2} />
                      Better
                    </em>
                  </div>
                );
              })}
            </div>
          </div>
        ) : step === 1 ? (
          <div className="ob-demo ob-demo-fit" key="fit">
            <p>
              <span className="ob-demo-cap">Benchmarks that agree</span>
              <em>Matches your order ✓</em>
            </p>
            {mix.map((b, i) => (
              <div
                key={b.name}
                style={{ "--w": `${Math.round(b.share * 100)}%`, "--d": `${i * 110}ms` } as CSSProperties}
              >
                <span>{b.name}</span>
                <span className="num">{Math.round(b.share * 100)}%</span>
                <b>
                  <i />
                </b>
              </div>
            ))}
          </div>
        ) : (
          <div className="ob-demo ob-demo-cards" key="cards">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {INTRO_CARDS.map((c, i) => (
              <img key={c} src={card(c)} alt="" width={1200} height={630} style={{ "--i": i } as CSSProperties} />
            ))}
          </div>
        )}
      </div>
      <div className="ob-intro-copy">
        <h2 id="intro-heading">
          Your gut calls, <em>backed by benchmarks.</em>
        </h2>
        <ol className="ob-intro-steps">
          {STEPS.map((s, i) => (
            <li key={s.n}>
              <button type="button" aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)}>
                <span className="num">{s.n}</span>
                <span>
                  <strong>{s.title}</strong>
                  <span>{s.body}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <div className="ob-intro-end">
          <button type="button" className="primary-action" onClick={onClose}>
            Start choosing <Arrow />
          </button>
          <span>
            About a minute. No sign-in. ·{" "}
            <Link href="/privacy" prefetch={false}>
              Privacy
            </Link>
          </span>
        </div>
      </div>
      <CloseButton onClose={onClose} />
    </div>
  );
}
