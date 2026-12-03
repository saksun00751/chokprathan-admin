/** Names of the provider icons kept as files in this project (the member site checks the same shape). */
const ICON_NAME = /^icon-[a-z0-9-]{1,20}-[0-9a-f]{8}\.webp$/;

export const isIconName = (v: unknown): v is string => typeof v === "string" && ICON_NAME.test(v);

/** "CQ9_LIVECASINO" + 8 hex digits -> "icon-cq9-livecasino-0a1b2c3d.webp": readable in the folder, and fits the column. */
export function iconName(productId: string, hex: string) {
  const slug = productId.toLowerCase().replace(/[^a-z0-9]/g, "-").slice(0, 20);
  return `icon-${slug}-${hex}.webp`;
}
