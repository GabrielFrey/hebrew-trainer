/**
 * Routes the device can answer from the on-device session.
 * Those stay on the device even when a dev server is reachable, so quitting the app
 * cannot drop lesson results that were only sent to that server.
 * The tutor stays remote-first: it needs the API, and the local handler is only a fallback.
 */
export function deviceFirst(method: string, path: string, local: boolean): boolean {
  if (!local) return false;
  if (method.toUpperCase() === "POST" && path === "/tutor/explain") return false;
  return true;
}
