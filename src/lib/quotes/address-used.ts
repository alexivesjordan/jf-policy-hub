/** Shown on a quote so the postcode can be checked against the address it came from. */
export function addressUsedNote(input: { source: "delivery" | "customer"; postcode: string; address?: string | null }) {
  const label = input.source === "customer" ? "Customer address" : "Delivery address";
  const compact = input.postcode.replace(/\s+/g, "").toUpperCase();
  const place = (input.address ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part && part.replace(/\s+/g, "").toUpperCase() !== compact && !/^(united kingdom|england|uk)$/i.test(part))
    .join(", ");
  return [label, input.postcode, place].filter(Boolean).join(" · ");
}
