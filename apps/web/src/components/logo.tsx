import { useId, type SVGProps } from "react";

/** Zeichen der App: abgerundetes Quadrat im Farbverlauf mit einem schlichten „K“. Gleiches Motiv wie app/icon.svg. */
export function Logo(props: SVGProps<SVGSVGElement>) {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" {...props}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--logo-a, #48484a)" }} />
          <stop offset="1" style={{ stopColor: "var(--logo-b, #1d1d1f)" }} />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id})`} />
      <path d="M12 9.5v13M20.5 9.5L13.2 16l7.8 6.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
