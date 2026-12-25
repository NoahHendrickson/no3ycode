/** What Home's active threads are grouped by, as the Mac's Group by — see
    `.fork/customizations.yaml#no3y-thread-grouping`. */
export type No3yThreadGrouping = "status" | "folder" | "none";

export const NO3Y_THREAD_GROUPING_OPTIONS: ReadonlyArray<{
  readonly id: No3yThreadGrouping;
  readonly label: string;
}> = [
  { id: "status", label: "Status" },
  { id: "folder", label: "Folder" },
  { id: "none", label: "None" },
];

export const isNo3yThreadGrouping = (value: unknown): value is No3yThreadGrouping =>
  NO3Y_THREAD_GROUPING_OPTIONS.some((option) => option.id === value);
