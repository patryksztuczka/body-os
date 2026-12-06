import { cn } from "@body-os/ui/lib/utils";
import { useId } from "react";

import { m } from "../../paraglide/messages.js";

export const BrandMark = ({ className }: { readonly className?: string }) => {
  const id = useId();
  const face = `${id}-face`;
  const blush = `${id}-blush`;
  const shade = `${id}-shade`;
  const lens = `${id}-lens`;

  return (
    <svg
      viewBox="0 0 512 512"
      aria-hidden="true"
      className={cn("size-8 shrink-0 rounded-[9px]", className)}
    >
      <defs>
        <linearGradient id={face} x1="512" y1="0" x2="0" y2="512" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#c3bae9" />
          <stop offset="0.24" stopColor="#8598d9" />
          <stop offset="0.62" stopColor="#4964a7" />
          <stop offset="1" stopColor="#3d549d" />
        </linearGradient>
        <radialGradient id={blush} cx="400" cy="92" r="230" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#f6cce6" stopOpacity="0.75" />
          <stop offset="1" stopColor="#f6cce6" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={shade} cx="256" cy="470" r="300" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#1b2236" stopOpacity="0.35" />
          <stop offset="1" stopColor="#1b2236" stopOpacity="0" />
        </radialGradient>
        <clipPath id={lens}>
          <circle cx="256" cy="256" r="112" />
        </clipPath>
      </defs>
      <rect width="512" height="512" rx="116" fill={`url(#${face})`} />
      <rect width="512" height="512" rx="116" fill={`url(#${blush})`} />
      <rect width="512" height="512" rx="116" fill={`url(#${shade})`} />
      <circle cx="256" cy="256" r="148" fill="none" stroke="#fdfdff" strokeWidth="32" />
      <g clipPath={`url(#${lens})`}>
        <rect x="140" y="140" width="232" height="232" fill="#fdfdff" fillOpacity="0.2" />
        <path
          d="M130 262 C172 214 214 214 256 256 S340 298 382 250 L382 382 L130 382 Z"
          fill="#fdfdff"
        />
      </g>
    </svg>
  );
};

export const Wordmark = ({ className }: { readonly className?: string }) => (
  <span className={cn("inline-flex items-center gap-3", className)}>
    <BrandMark className="shadow-[0_8px_16px_-8px_rgba(20,30,90,0.55),0_0_0_1px_rgba(255,255,255,0.25)]" />
    <span className="font-serif text-[22px] leading-[26px] font-medium tracking-[-0.01em]">
      {m.app_title()}
    </span>
  </span>
);
