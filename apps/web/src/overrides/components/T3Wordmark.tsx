import type { SVGProps } from "react";

/**
 * Fork brand glyph — see `.fork/customizations.yaml#fork-brand-name`. The no3y mark in
 * currentColor where upstream draws its "T3" letters on the auth pages, 3px a cell at 16px.
 */
export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      viewBox="-0.5 -0.5 16 16"
      shapeRendering="crispEdges"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M0 0H3V3H0ZM3 3H6V6H9V3H12V9H9V12H12V15H3V12H6V9H3ZM12 0H15V3H12ZM3 9V12H0V9ZM12 9H15V12H12Z"
        fill="currentColor"
      />
    </svg>
  );
}
