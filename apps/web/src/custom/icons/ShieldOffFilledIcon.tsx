/**
 * Full access's filled shield, hand-drawn in Figma (no3y-code, node 34:8042) for the composer's
 * permissions chip; the icon set's shield-off has no filled form. One filled outline drawn at
 * 12px, so it scales without a stroke to keep in step. `currentColor` takes the chip's ink.
 */
import type { SVGProps } from "react";

import { useForkIconFills } from "../forkIconStyle";
import { ShieldOffIcon } from "./lucide-hugeicons";

/** Full access's shield in the picked icon style. */
export function FullAccessShieldIcon(props: SVGProps<SVGSVGElement>) {
  return useForkIconFills("styled") ? (
    <ShieldOffFilledIcon {...props} />
  ) : (
    <ShieldOffIcon {...props} />
  );
}

export function ShieldOffFilledIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      // Lucide's default size, as the icon shim keeps; a size class overrides it.
      width={24}
      height={24}
      viewBox="0 0 12 12"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
      className={
        props.className
          ? `lucide lucide-shield-off-filled ${props.className}`
          : "lucide lucide-shield-off-filled"
      }
    >
      <path
        d="M0.730469 0.735352C0.876915 0.588906 1.1143 0.588907 1.26074 0.735352L11.2607 10.7344C11.4072 10.8808 11.4072 11.1182 11.2607 11.2646C11.1143 11.4111 10.8769 11.4111 10.7305 11.2646L9.02441 9.55859C8.27025 10.2819 7.44464 10.7907 6.87402 11.0918C6.58168 11.2461 6.35023 11.375 5.99609 11.375C5.64194 11.375 5.41055 11.2461 5.11816 11.0918C4.46567 10.7474 3.47554 10.1346 2.64453 9.23438C1.81096 8.33134 1.12113 7.11965 1.12109 5.5918V4.13965C1.12109 3.73822 1.12062 3.40722 1.14844 3.14453C1.17677 2.87724 1.23832 2.6292 1.39844 2.41699C1.46812 2.32474 1.55209 2.2474 1.64648 2.18164L0.730469 1.26562C0.584177 1.11933 0.58448 0.881834 0.730469 0.735352ZM5.99609 0.625C6.1734 0.625008 6.35489 0.679554 6.53906 0.749023C6.72778 0.82023 6.96444 0.925548 7.25977 1.05664L7.59863 1.2002C7.95715 1.3465 8.37091 1.49614 8.82422 1.625C9.27365 1.75276 9.63636 1.85575 9.91016 1.96191C10.1814 2.06712 10.4281 2.19686 10.5938 2.41602C10.7541 2.62835 10.8154 2.87702 10.8438 3.14453C10.8716 3.40724 10.8711 3.73817 10.8711 4.13965V5.5918C10.8711 6.13846 10.7822 6.64683 10.6289 7.11621C10.5891 7.23817 10.4895 7.33148 10.3652 7.36328C10.2411 7.39484 10.109 7.36119 10.0156 7.27344L4.23926 1.83691C4.14623 1.74937 4.10447 1.62068 4.12793 1.49512C4.15151 1.3695 4.23697 1.26372 4.35547 1.21582C4.48882 1.16193 4.61568 1.1089 4.7334 1.05664C5.02852 0.925637 5.2645 0.820193 5.45312 0.749023C5.63728 0.679563 5.81877 0.625001 5.99609 0.625Z"
        fill="currentColor"
      />
    </svg>
  );
}
