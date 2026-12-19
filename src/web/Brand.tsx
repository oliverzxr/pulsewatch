import lockup from './brand/pulsewatch-lockup-dark.svg?url';

export function Brand({ href, label }: { href: string; label: string }) {
  return <a className="brand" href={href} aria-label={label}>
    <img src={lockup} width="144" height="32" alt="" />
  </a>;
}
