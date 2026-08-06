export function isDesktop() {
  return Boolean(window.keen?.isDesktop);
}

export async function desktopCall(method, payload) {
  if (!window.keen?.[method]) {
    throw new Error('Desktop API unavailable. Launch KEEN with npm run app.');
  }
  return window.keen[method](payload);
}
