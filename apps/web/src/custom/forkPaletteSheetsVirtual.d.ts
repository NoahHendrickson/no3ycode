declare module "virtual:fork-palette-sheets" {
  export const enabled: boolean;
  export const palettes: Readonly<{
    basic: readonly string[];
    "cool-darker": readonly string[];
    inlet: readonly string[];
  }>;
  export const post: readonly string[];
}
