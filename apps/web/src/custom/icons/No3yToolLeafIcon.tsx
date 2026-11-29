/**
 * The no3y tool mark — see `.fork/customizations.yaml#fork-no3y-tool-leaf`.
 *
 * Marks transcript rows for no3y's own tools. Traced from the pixel leaf in the Noey Brand
 * Figma (h7PWAQCOhl8NwRoFTs3Cbu, node 170:5336) through its outline cells' centres, 1.5 units
 * per cell, as lucide-style line art so it takes the row's ink and stroke like its neighbours.
 */
import type { SVGProps } from "react";

export function No3yToolLeafIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <path d="M12 3 18 9v7.5L13.5 21h-3L6 16.5V9z" />
      <path d="M12 6v15" />
      <path d="m9 11.5 3 3 3-3" />
    </svg>
  );
}
