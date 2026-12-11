const NETWORK_FETCH = /^(?:failed to fetch|load failed|network request failed)$/i;

/** Browser fetch failures have no useful message. Ask for a retry instead. */
export function friendlyFetchError(error: unknown, fallback: string, network = fallback) {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const text = message.trim();
  if (NETWORK_FETCH.test(text) || /^networkerror\b/i.test(text)) return network;
  return text || fallback;
}

export const LOOKUP_NETWORK_ERROR = "The lookup could not be completed, please try again.";
