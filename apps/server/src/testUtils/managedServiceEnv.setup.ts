// fork:begin fork-commit-checks — see .fork/customizations.yaml#fork-commit-checks
// oxlint-disable-next-line effecttsgo/node-builtin-import -- a test setup file runs before any Effect runtime exists.
import * as NodeFS from "node:fs";
// fork:end fork-commit-checks
import { SERVICE_LAUNCHER_CONTEXT_ENV } from "../cloud/serviceProtocol.ts";

// Agents inside a managed T3 service inherit its home and launcher context; CI has neither.
for (const name of ["T3CODE_HOME", "T3_BOOT_SERVICE_UNIT", SERVICE_LAUNCHER_CONTEXT_ENV]) {
  delete process.env[name];
}

// fork:begin fork-commit-checks — see .fork/customizations.yaml#fork-commit-checks
// macOS's TMPDIR runs through the /var -> /private/var symlink, and tests compare temp paths with realpaths.
if (process.env.TMPDIR) process.env.TMPDIR = NodeFS.realpathSync(process.env.TMPDIR);
// fork:end fork-commit-checks
