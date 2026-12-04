/** Trust the browser only after two-step is not still due. */
export function shouldTrustDeviceNow(stay: boolean, due: boolean) {
  return stay && !due;
}

export function newDeviceHash() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const DEVICE_COOKIE = "pulse-device";
export const DEVICE_MAX_AGE = 60 * 60 * 24 * 7;
