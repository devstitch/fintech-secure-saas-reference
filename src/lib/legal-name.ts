/** Self-registered customers have no legal name until one is collected; never render an empty link/cell. */
export function legalNameOrPlaceholder(name: string | null | undefined): string {
  return name?.trim() ? name : "Name not provided";
}
