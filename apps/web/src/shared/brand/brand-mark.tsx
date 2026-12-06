import { cn } from "@body-os/ui/lib/utils";
import { useId } from "react";

export const BrandMark = ({ className }: { readonly className?: string }) => {
  const id = useId();
  const [base, glow, shade, lens] = [`${id}-base`, `${id}-glow`, `${id}-shade`, `${id}-lens`];

  return (
    <svg
      viewBox="0 0 512 512"
      aria-hidden="true"
      focusable="false"
      className={cn("size-8 shrink-0", className)}
    >
      <defs>
        <linearGradient id={base} x1="512" y1="0" x2="0" y2="512" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#C3BAE9" />
          <stop offset="0.24" stopColor="#8598D9" />
          <stop offset="0.62" stopColor="#4964A7" />
          <stop offset="1" stopColor="#3D549D" />
        </linearGradient>
        <radialGradient id={glow} cx="400" cy="92" r="230" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#F6CCE6" stopOpacity="0.75" />
          <stop offset="1" stopColor="#F6CCE6" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={shade} cx="256" cy="470" r="300" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#1B2236" stopOpacity="0.35" />
          <stop offset="1" stopColor="#1B2236" stopOpacity="0" />
        </radialGradient>
        <clipPath id={lens}>
          <circle cx="256" cy="256" r="112" />
        </clipPath>
      </defs>
      <rect width="512" height="512" rx="116" fill={`url(#${base})`} />
      <rect width="512" height="512" rx="116" fill={`url(#${glow})`} />
      <rect width="512" height="512" rx="116" fill={`url(#${shade})`} />
      <circle cx="256" cy="256" r="148" fill="none" stroke="#FDFDFF" strokeWidth="32" />
      <g clipPath={`url(#${lens})`}>
        <rect x="140" y="140" width="232" height="232" fill="#FDFDFF33" />
        <path
          d="M130 262 C172 214 214 214 256 256 S340 298 382 250 L382 382 L130 382 Z"
          fill="#FDFDFF"
        />
      </g>
    </svg>
  );
};
