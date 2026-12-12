import type { SVGProps } from "react";

/** Schlichte Strich-Icons (24×24), Farbe über currentColor. */
function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {children}
    </svg>
  );
}

export const IconPlus = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>;
export const IconMenu = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M4 6h16M4 12h16M4 18h16" /></Icon>;
export const IconClose = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M6 6l12 12M18 6L6 18" /></Icon>;
export const IconCheck = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>;
export const IconArrowRight = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Icon>;
export const IconArrowLeft = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M19 12H5M11 6l-6 6 6 6" /></Icon>;
export const IconAlert = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M12 3.5l9 16H3z" /><path d="M12 10v4M12 17h.01" /></Icon>;
export const IconCamera = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M4 8h3l1.5-2h7L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></Icon>
);
export const IconCar = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M5 16.5V12l2-5h10l2 5v4.5" /><path d="M3.5 16.5h17" /><path d="M5 12h14" /><circle cx="7.5" cy="17.5" r="1.5" /><circle cx="16.5" cy="17.5" r="1.5" /></Icon>
);
export const IconReceipt = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6M9 16h3" /></Icon>
);
export const IconCalendar = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></Icon>
);
export const IconInvoice = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5" /><path d="M10 13h6M10 17h6" /></Icon>
);
export const IconBank = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M3 9.5L12 4l9 5.5" /><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8" /><path d="M3 20.5h18" /></Icon>
);
export const IconChevronLeft = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M14.5 6l-6 6 6 6" /></Icon>;
export const IconChevronRight = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M9.5 6l6 6-6 6" /></Icon>;
export const IconGrid = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></Icon>
);
export const IconQuote = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5" /><path d="M10 14.5l2 2 4-4" /></Icon>
);
export const IconIncome = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M12 4v10M7.5 9.5L12 14l4.5-4.5" /><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" /></Icon>
);
export const IconChart = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M4 20h16" /><path d="M7 16v-5M12 16V7M17 16v-8" /></Icon>;
export const IconUsers = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><circle cx="9" cy="8.5" r="3.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.5c1.8.9 3 2.9 3 5.5" /></Icon>
);
export const IconTag = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M3.5 12.5v-8a1 1 0 0 1 1-1h8l8 8-9 9z" /><circle cx="8" cy="8" r="1.5" /></Icon>
);
export const IconFolder = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2.5h8a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 19.5H5a1.5 1.5 0 0 1-1.5-1.5z" /></Icon>
);
export const IconSliders = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></Icon>
);
export const IconLogout = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14" /><path d="M10 8l-4 4 4 4M6 12h9" /></Icon>
);
export const IconClock = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Icon>
);
export const IconPhone = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M6.5 3.5h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z" /></Icon>
);
export const IconMail = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="M4 7l8 6 8-6" /></Icon>
);
export const IconNavigate = (p: SVGProps<SVGSVGElement>) => <Icon {...p}><path d="M20 4L3.5 11l7 2.5L13 20.5z" /></Icon>;
export const IconSun = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></Icon>
);
export const IconMore = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none" /></Icon>
);
export const IconInbox = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M4 13.5L6.5 5.5h11l2.5 8V19H4z" /><path d="M4 13.5h4.5l1 2h5l1-2H20" /></Icon>
);
export const IconRepeat = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M17 3.5l3 3-3 3" /><path d="M4 11.5v-2a3 3 0 0 1 3-3h13" /><path d="M7 20.5l-3-3 3-3" /><path d="M20 12.5v2a3 3 0 0 1-3 3H4" /></Icon>
);
export const IconSearch = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.4-4.4" /></Icon>
);
export const IconBuilding = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M5 20.5V5.5l8-2v17M13 9h6v11.5" /><path d="M3 20.5h18M8.5 8h1.5M8.5 11.5h1.5M8.5 15h1.5M16 12.5h.5M16 16h.5" /></Icon>
);
export const IconPercent = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M18.5 5.5l-13 13" /><circle cx="7" cy="7" r="2.5" /><circle cx="17" cy="17" r="2.5" /></Icon>
);
export const IconShield = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M12 3.5l7 2.5v5.5c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6z" /><path d="M9 12l2 2 4-4" /></Icon>
);
export const IconArchive = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><rect x="3.5" y="4.5" width="17" height="4.5" rx="1" /><path d="M5 9v10.5h14V9M10 13h4" /></Icon>
);
export const IconSparkle = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M12 3.5l1.9 5.2 5.1 1.8-5.1 1.8L12 17.5l-1.9-5.2L5 10.5l5.1-1.8z" /><path d="M18.5 16v4M16.5 18h4" /></Icon>
);
export const IconInfo = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.5h.01" /></Icon>
);
