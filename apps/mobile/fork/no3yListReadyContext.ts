import { createContext } from "react";

/** True once the thread feed's list has reported ready; only a rising sent bubble reads it. */
export const No3yListReadyContext = createContext(false);
