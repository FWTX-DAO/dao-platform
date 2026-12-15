export function portalProviderOrigin() {
  const setting = process.env.PORTAL_PROVIDER_ORIGIN;
  if (!setting) return undefined;
  const url = new URL(setting);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Invalid portal provider origin");
  }
  return url.origin;
}
