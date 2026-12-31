// Which release this code belongs to: set once per build in next.config.ts, so the page in a tab and
// the server can tell when a newer version has gone live.
export const RELEASE = process.env.ABM_RELEASE || "dev";
