import { safeUrl, type ProfileLink } from './profile';

/** A link that opens outside SEVEN OS, in a new tab. Anything but https: or mailto: is not rendered at all. */
export function ExternalLink({ link, className = 's7-welcome__link' }: { link: ProfileLink; className?: string }) {
  const href = safeUrl(link.url);
  if (!href) return null;
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {link.label}
    </a>
  );
}
