import { NO3Y_MARK_PATH } from "@t3tools/shared/forkNo3yMark";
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
      <path d={NO3Y_MARK_PATH} fill="currentColor" />
    </svg>
  );
}
