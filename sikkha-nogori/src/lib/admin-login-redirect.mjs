const allowedDestinations = new Set(["/admin/dashboard", "/admin"]);
export function normalizeAdminRedirect(value) {
  if (typeof value !== "string") return null;
  const candidate = value.trim();
  return allowedDestinations.has(candidate) ? candidate : null;
}
export function resolveAdminLanding({ requestedDestination, hasDashboard, hasProducts }) {
  const requested = normalizeAdminRedirect(requestedDestination);
  if (requested === "/admin/dashboard" && hasDashboard) return requested;
  if (requested === "/admin" && hasProducts) return requested;
  if (hasDashboard) return "/admin/dashboard";
  if (hasProducts) return "/admin";
  return null;
}
