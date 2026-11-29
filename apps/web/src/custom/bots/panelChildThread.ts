import { createContext } from "react";

/** True for a thread opened in a sprint's or coordinator's panel (BotThreadsChild). Like a side
    chat it is embedded, but it runs in its own checkout, so its composer names the branch. */
export const PanelChildThreadContext = createContext(false);
