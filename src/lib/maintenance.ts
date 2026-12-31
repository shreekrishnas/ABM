// Maintenance mode: while updates are being made, everyone except Super Admins sees a plain
// "Updating ABM" screen instead of the app (src/components/shell/Updates.tsx). Super Admins (the people making the
// updates) keep full access and see a banner saying the mode is on.
// Switched on by setting MAINTENANCE_MODE=true on the deployment; nothing else changes.

export const maintenanceOn = () => process.env.MAINTENANCE_MODE === "true";

/** The line shown to everyone who is held at the maintenance screen. */
export const maintenanceText = () =>
  process.env.MAINTENANCE_MESSAGE?.trim() ||
  "";
