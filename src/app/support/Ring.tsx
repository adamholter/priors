"use client";
/** The page's body: the portrait inside this month's bill. The ring is closed because the bill is paid; the outer arc is your amount. */
import { IconBrandGithub } from "@tabler/icons-react";
import { useState } from "react";
import { BILL, COSTS, type CostId } from "./costs";
import { ShareButton } from "./ShareButton";

/** One link per monthly amount. All three go to the Buy Me a Coffee page until each tier has its own link. */
const COFFEE = "https://buymeacoffee.com/adamholter";
const TIERS = [{ usd: 5, href: COFFEE }, { usd: 25, href: COFFEE }, { usd: 50, href: COFFEE }];
const R = 198, OUT = 231, C = 2 * Math.PI * R, CO = 2 * Math.PI * OUT, GAP = 2.4;
const PAID = COSTS.filter((c) => c.usd > 0), TOTAL = PAID.reduce((t, c) => t + c.usd, 0);
const STARTS = PAID.map((_, i) => PAID.slice(0, i).reduce((t, c) => t + c.usd, 0) / TOTAL);

const XLogo = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>;

export function Ring({ lead }: { lead: string }) {
  const [usd, setUsd] = useState(5);
  // A cost line that is lit follows the pointer on a mouse, and a press pins it.
  const [pin, setPin] = useState<CostId | null>(null), [hover, setHover] = useState<CostId | null>(null);
  const lit = hover ?? pin, line = COSTS.find((c) => c.id === lit), toggle = (id: CostId) => { setHover(null); setPin((p) => (p === id ? null : id)); };
  const pointer = (id: CostId) => ({ onPointerEnter: (e: React.PointerEvent) => { if (e.pointerType === "mouse") setHover(id); }, onPointerLeave: () => setHover(null), onClick: () => toggle(id) });
  return <div className="sp spr">
    <header className="spr-head"><h1>Priors costs ${BILL} a month. Supporters cover all of it.</h1></header>
    <p className="sp-lead spr-lead">{lead}</p>
    <section className="spr-stage">
      <figure className="spr-ring">
        <div className="spr-dial">
          <svg viewBox="0 0 480 480" role="img" aria-label={`A closed ring divided by this month's bill of $${BILL}: ${PAID.map((c) => `${c.name} ${c.note}`).join(", ")}. An outer arc shows $${usd} at the same scale.`}>
            <g transform="rotate(-90 240 240)">
              {PAID.map((c, i) => { const len = c.usd / TOTAL * C; return <circle key={c.id} className={`spr-seg c-${c.id}`} data-dim={(lit && lit !== c.id) || undefined} cx={240} cy={240} r={R} strokeDasharray={`${Math.max(1.5, len - GAP)} ${C}`} strokeDashoffset={-(STARTS[i] * C)} {...pointer(c.id)}><title>{`${c.name}: ${c.note} a month`}</title></circle>; })}
              <circle className="spr-track" cx={240} cy={240} r={OUT} />
              <circle className="spr-yours" cx={240} cy={240} r={OUT} strokeDasharray={`${usd / BILL * CO} ${CO}`} />
            </g>
          </svg>
          <a className="sp-x spr-face" href="https://x.com/AdamHoltererer" target="_blank" rel="noreferrer" aria-label="Adam Holter on X">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/support/adam.jpg" alt="Adam Holter" width={400} height={400} /><XLogo /></a>
        </div>
        <figcaption>
          <b>Adam Holter, who builds Priors</b>
          <span aria-live="polite">{line ? `${line.name}: ${line.note}${line.usd ? ` of $${BILL}` : ""}` : `Paid by supporters: $${BILL} · Paid by me: $0`}</span>
        </figcaption>
      </figure>
      <div className="spr-bill">
        <div className="sp-titlerow"><h2>This month&rsquo;s bill</h2><span>${BILL} a month</span></div>
        <div className="sp-head"><h3>Where the money goes</h3><p>Every line, in full.</p></div>
        <ul className="sp-lines">{COSTS.map((c) => <li key={c.id}>
          <button type="button" className={`sp-line c-${c.id}`} aria-pressed={pin === c.id} data-lit={lit === c.id || undefined} {...pointer(c.id)}>
            <i className="sp-swatch" aria-hidden="true" /><span className="sp-line-name">{c.name}</span><span className="sp-line-usd">{c.note}</span><span className="sp-line-detail">{c.detail}</span>
          </button>
        </li>)}</ul>
        <p className="sp-growth">Hosting and analytics grow with traffic, so the bill rises as more people use Priors.</p>
      </div>
    </section>
    <section className="sp-card spr-pledge">
      <div className="spr-pledge-head"><h2 className="sp-card-title">Support Priors</h2><span><i aria-hidden="true" />Outer arc: your ${usd}, same scale</span></div>
      <div className="spr-pledge-row">
        <div className="sp-amounts" role="radiogroup" aria-label="Monthly amount">
          {TIERS.map((t) => <button key={t.usd} type="button" role="radio" aria-checked={t.usd === usd} className="sp-amount" onClick={() => setUsd(t.usd)}>${t.usd}<span>a month</span></button>)}
        </div>
        <a className="sp-give" href={(TIERS.find((t) => t.usd === usd) ?? TIERS[0]).href} target="_blank" rel="noreferrer">Support Priors for ${usd} a month</a>
      </div>
      <p className="sp-note">Cancel any time. Supporters cover the whole bill today, and more support keeps it covered as Priors grows.</p>
    </section>
    <section className="spr-extra">
      <div className="sp-head"><h2>What extra support does</h2><p>The bill is covered, and the first goal is funded.</p></div>
      <div className="sp-head spr-goal"><h3>Keeping you signed in: funded</h3><p>Supporters fund Clerk Pro, so sign-ins last months instead of logging everyone out every 7 days. Support beyond the bill keeps Priors covered as traffic grows.</p></div>
    </section>
    <section className="sp-after spr-after"><p>Can&rsquo;t give right now? Sending Priors to someone who ranks models also helps.</p><span><ShareButton /><a className="sp-gh" href="https://github.com/adamholter/priors" target="_blank" rel="noreferrer"><IconBrandGithub size={18} stroke={1.6} aria-hidden="true" />Source on GitHub</a></span></section>
  </div>;
}
