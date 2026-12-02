/** Money movements the member starts themselves; they carry no staff id. */
const MEMBER_TYPES = new Set(["bet", "withdraw", "cashback_claim", "aff_transfer", "voucher", "game"]);

export type TxActor = { by: "staff"; name: string } | { by: "member" } | { by: "system" };

/** Who made a ledger row: the staff member recorded on it, otherwise the member or the system by type. */
export function txActor(type: string, actorId: number | null, staff: string | null): TxActor {
  if (actorId !== null) return { by: "staff", name: staff ?? `#${actorId}` };
  return { by: MEMBER_TYPES.has(type) ? "member" : "system" };
}
