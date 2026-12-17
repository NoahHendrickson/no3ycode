/** Native presentations cover the dock, including any pages pushed inside them. */
let presentations: ReadonlySet<string> = new Set();

export function registerNo3yPresentations(names: Iterable<string>): void {
  // ConnectionsNew chooses its sheet height at runtime and has no static options.
  presentations = new Set([...names, "ConnectionsNew"]);
}

export function no3yDockRoutes<Route extends { readonly name: string }>(
  routes: ReadonlyArray<Route>,
): ReadonlyArray<Route> {
  const first = routes.findIndex((route) => presentations.has(route.name));
  return first < 0 ? routes : routes.slice(0, first);
}
