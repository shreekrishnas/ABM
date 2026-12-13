// Maintenance mode: while updates are being made, everyone except Super Admins sees a plain
// "Updates are being done" screen instead of the app. Super Admins (the people making the
// updates) keep full access and see a banner saying the mode is on.
// Switched on by setting MAINTENANCE_MODE=true on the deployment; nothing else changes.

export const maintenanceOn = () => process.env.MAINTENANCE_MODE === "true";

/** The line shown to everyone who is held at the maintenance screen. */
export const maintenanceText = () =>
  process.env.MAINTENANCE_MESSAGE?.trim() ||
  "We're making improvements to the app right now. Your data is safe and nothing you've done is lost. Please check back shortly.";
