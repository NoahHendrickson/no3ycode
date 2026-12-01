// Types for commit-checks.mjs, which vite.config.ts and scripts/check-changed.ts import.
export declare const ownedLintReads: (path: string) => boolean;
export declare const designLintReads: (path: string) => boolean;
export declare const forkStagedLints: (files: ReadonlyArray<string>) => string[];
