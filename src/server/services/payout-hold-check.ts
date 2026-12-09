import "server-only";
import { q1 } from "@/server/db";

/**
 * Reading payout_holds, for the paths every payout goes through. The table is admin migration 10 and
 * needs its own grant: until both are in place no hold can exist (recording one fails first), so a
 * missing table (1146) or grant (1142) means "nothing is held" and payouts carry on as before.
 */
const absent = (error: unknown) => {
  const errno = (error as { errno?: number }).errno;
  return errno === 1146 || errno === 1142;
};

/** Run `withHolds`, or `without` while payout_holds cannot be read. */
export async function orWithoutHolds<T>(withHolds: () => Promise<T>, without: () => Promise<T>): Promise<T> {
  try {
    return await withHolds();
  } catch (error) {
    if (!absent(error)) throw error;
    return without();
  }
}

/** The round's result waits for staff to approve its payout. */
export const payoutHeld = (roundId: number) =>
  orWithoutHolds(
    async () => !!(await q1("SELECT 1 FROM payout_holds WHERE round_id = ? AND approved_at IS NULL AND withdrawn_at IS NULL", roundId)),
    async () => false,
  );
