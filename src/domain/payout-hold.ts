/**
 * A result recorded from the result API may wait for a person before anything is paid (the "record,
 * staff approve the payout" mode of auto-pay). The hold is a row in `payout_holds`: open while neither
 * approved nor withdrawn. Settlement, guesses and the scheduler skip a round whose hold is open.
 */

/** SQL true when the round `alias` waits for its payout to be approved. */
export const payoutHeldSql = (alias = "r") =>
  `EXISTS (SELECT 1 FROM payout_holds h WHERE h.round_id = ${alias}.id AND h.approved_at IS NULL AND h.withdrawn_at IS NULL)`;

/** SQL true when staff withdrew the API's result of round `alias`: the system must not record it again. */
export const resultWithdrawnSql = (alias = "r") =>
  `EXISTS (SELECT 1 FROM payout_holds h WHERE h.round_id = ${alias}.id AND h.withdrawn_at IS NOT NULL)`;

/** A hold waiting this long is sent to LINE once. */
export const APPROVAL_LATE_MS = 30 * 60_000;
