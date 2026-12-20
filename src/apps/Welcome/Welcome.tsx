import { useId, useState } from 'react';
import { Button } from '../../components/ui/controls';
import { attempt } from '../../core/dialogs/alertStore';
import { PROFILE, safeUrl, type Profile, type ProfileLink } from '../../portfolio/profile';
import { openPortfolio, restorePortfolio } from '../../portfolio/seed';
import './welcome.css';

/** A link that opens outside SEVEN OS. Anything but https: or mailto: is not rendered at all. */
export function ExternalLink({ link }: { link: ProfileLink }) {
  const href = safeUrl(link.url);
  if (!href) return null;
  return (
    <a className="s7-welcome__link" href={href} target="_blank" rel="noopener noreferrer">
      {link.label}
    </a>
  );
}

export function Welcome() {
  return <WelcomeContent profile={PROFILE} />;
}

export function WelcomeContent({ profile }: { profile: Profile }) {
  const [busy, setBusy] = useState(false);
  const papersId = useId();
  const links = profile.simpleView ? [...profile.links, profile.simpleView] : profile.links;

  const restore = async () => {
    setBusy(true);
    await attempt(() => restorePortfolio());
    setBusy(false);
  };

  return (
    <div className="s7-welcome">
      <header className="s7-welcome__head">
        {profile.photo && (
          <img className="s7-welcome__photo" src={`${import.meta.env.BASE_URL}${profile.photo}`} alt={profile.name} width={96} height={144} />
        )}
        <div className="s7-welcome__intro">
          {profile.eyebrow && <p className="s7-welcome__eyebrow">{profile.eyebrow}</p>}
          <h2 className="s7-welcome__name">{profile.name}</h2>
          {profile.headline && <p className="s7-welcome__headline">{profile.headline}</p>}
          {profile.roles.length > 0 && <p className="s7-welcome__roles">{profile.roles.join(' · ')}</p>}
        </div>
      </header>

      {profile.summary && <p>{profile.summary}</p>}

      <div className="s7-welcome__actions">
        <Button isDefault onClick={() => openPortfolio()}>Open Portfolio Folder</Button>
        <Button disabled={busy} onClick={() => void restore()}>Restore Portfolio</Button>
      </div>
      <p className="s7-welcome__note">The Portfolio folder in Seven HD has my projects, pictures and a video. Restore Portfolio adds a fresh copy.</p>

      {links.length > 0 && (
        <nav aria-label="Links">
          <ul className="s7-welcome__links">
            {links.map((l) => <li key={l.url}><ExternalLink link={l} /></li>)}
          </ul>
        </nav>
      )}

      {profile.statistics.length > 0 && (
        <ul className="s7-welcome__stats" aria-label="At a glance">
          {profile.statistics.map((s) => (
            <li key={`${s.value}${s.label}`} className="s7-welcome__stat">
              <strong className="s7-welcome__value">{s.value}</strong>
              <span className="s7-welcome__label">{s.label}</span>
              {s.detail && <span className="s7-welcome__detail">{s.detail}</span>}
            </li>
          ))}
        </ul>
      )}

      {profile.lookingFor && <p>{profile.lookingFor}</p>}

      {profile.papers.length > 0 && (
        <section aria-labelledby={papersId}>
          <h3 id={papersId} className="s7-welcome__heading">Posters and papers</h3>
          <ul className="s7-welcome__links">
            {profile.papers.map((l) => <li key={l.url}><ExternalLink link={l} /></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
