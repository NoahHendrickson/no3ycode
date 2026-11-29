/**
 * The Coordinator pill's glyph, hand-drawn in Figma (Basic UI kit, node 558:7566): workflow-square-10
 * with its top node filled, the coordinator over its threads. Drawn at 16px; `currentColor` takes
 * the pill's ink.
 */
import type { SVGProps } from "react";

export function CoordinatorIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      // Lucide's default size, as the icon shim keeps; a size class overrides it.
      width={24}
      height={24}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
      className={
        props.className
          ? `lucide lucide-coordinator ${props.className}`
          : "lucide lucide-coordinator"
      }
    >
      <path
        d="M6.46271 2.4131C7.21073 1.68841 7.58473 1.32607 8.04227 1.33332C8.49973 1.34056 8.86207 1.71457 9.5868 2.46258C10.3115 3.2106 10.6738 3.5846 10.6665 4.04212C10.6593 4.49962 10.2853 4.86196 9.53727 5.58665C8.78927 6.31134 8.41527 6.67366 7.95773 6.66644C7.50027 6.65919 7.13793 6.28518 6.41322 5.53716C5.68853 4.78915 5.32619 4.41514 5.33344 3.95764C5.34069 3.50012 5.71469 3.13778 6.46271 2.4131Z"
        fill="currentColor"
        strokeWidth={1.33}
      />
      <path d="M4.66667 8.99988C4.66667 9.92034 3.92047 10.6665 3 10.6665C2.07953 10.6665 1.33333 9.92034 1.33333 8.99988C1.33333 8.07941 2.07953 7.33321 3 7.33321C3.92047 7.33321 4.66667 8.07941 4.66667 8.99988Z" />
      <path d="M14.6667 8.99988C14.6667 8.07941 13.9205 7.33321 13 7.33321C12.0795 7.33321 11.3333 8.07941 11.3333 8.99988C11.3333 9.92034 12.0795 10.6665 13 10.6665C13.9205 10.6665 14.6667 9.92034 14.6667 8.99988Z" />
      <path d="M8 6.66654V11.3332" />
      <path d="M6.33333 5.66654L4.33333 7.66653" />
      <path d="M9.66667 5.66654L11.6667 7.66653" />
      <path d="M6.33333 12.9332C6.33333 12.1789 6.33333 11.8019 6.56765 11.5675C6.80193 11.3332 7.17907 11.3332 7.93333 11.3332H8.06667C8.82093 11.3332 9.19807 11.3332 9.43233 11.5675C9.66667 11.8019 9.66667 12.1789 9.66667 12.9332V13.0665C9.66667 13.8208 9.66667 14.1979 9.43233 14.4322C9.19807 14.6665 8.82093 14.6665 8.06667 14.6665H7.93333C7.17907 14.6665 6.80193 14.6665 6.56765 14.4322C6.33333 14.1979 6.33333 13.8208 6.33333 13.0665V12.9332Z" />
    </svg>
  );
}
