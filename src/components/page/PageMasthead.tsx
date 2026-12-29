import { avatarSrc } from "@/lib/avatar";
import { InlineText } from "./PageEdit";
import type { Profile } from "./profile";

/** Whose page this is: picture, name, links and bio, typed over in place while the owner edits. */
export function PageMasthead({
  profile: p,
  surface,
  accent,
  editing,
  change,
}: {
  profile: Profile;
  surface: string;
  accent: string;
  editing: boolean;
  change: (edit: (now: Profile) => Profile) => void;
}) {
  return (
    <section className={`flex items-start gap-4 sm:gap-5 ${p.bannerUrl ? "-mt-8 sm:-mt-10" : ""}`}>
      {p.avatarUrl ? (
        <img
          src={avatarSrc(p.avatarUrl, 80)}
          alt=""
          className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover shrink-0"
          style={{ boxShadow: `0 0 0 4px ${surface}` }}
        />
      ) : (
        <div
          className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-hair-2 grid place-items-center serif text-3xl text-ink-2 shrink-0"
          style={{ boxShadow: `0 0 0 4px ${surface}` }}
        >
          {p.displayName[0]}
        </div>
      )}
      <div className={`grid gap-1 sm:gap-1.5 min-w-0 ${p.bannerUrl ? "pt-9 sm:pt-11" : ""}`}>
        <h1 className="text-[28px] sm:text-[34px] leading-tight">
          {editing ? (
            <InlineText
              editing
              label="Your name"
              value={p.displayName}
              onChange={(displayName) => change((now) => ({ ...now, displayName }))}
            />
          ) : (
            p.displayName
          )}
        </h1>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px] text-ink-2">
          <span className="mono text-grey max-sm:hidden">mypriors.com/{p.handle}</span>
          {p.socials?.map((s) => (
            <a
              key={s.url}
              href={s.url}
              target="_blank"
              rel="noreferrer"
              className="hover:text-ink"
              style={{ color: accent }}
            >
              {s.label}
            </a>
          ))}
        </div>
        {editing ? (
          <InlineText
            editing
            multiline
            label="Bio"
            value={p.bio ?? ""}
            placeholder="A sentence or two about how you pick models."
            className="text-[15px] text-ink-2 w-full max-w-[62ch] mt-1"
            onChange={(bio) => change((now) => ({ ...now, bio: bio || undefined }))}
          />
        ) : (
          p.bio && <p className="text-[15px] text-ink-2 max-w-[62ch] sm:mt-1">{p.bio}</p>
        )}
      </div>
    </section>
  );
}
