import type { Schedule } from "@/core/rules/types";

const DAY_MIN = 24 * 60;

/**
 * The clock time a result is due: closing time plus the delay, for staff who set the delay in minutes.
 * A many-rounds day answers for its first round. Null while the form holds nothing usable.
 */
export function drawClock(schedule: Schedule, delayMin: number): { time: string; nextDay: boolean } | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(schedule.kind === "interval" ? schedule.firstClose : schedule.close);
  if (!m || !Number.isInteger(delayMin) || delayMin < 0 || delayMin > DAY_MIN) return null;
  const total = Number(m[1]) * 60 + Number(m[2]) + delayMin;
  const pad = (n: number) => String(n).padStart(2, "0");
  return { time: `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`, nextDay: total >= DAY_MIN };
}
