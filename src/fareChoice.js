// Is a flight better booked with points or with cash? Paying cash earns points back, so those count
// against the cash price. A point is worth `cents`, the same estimate used on Home.
import { basePoints } from "./atmosRules";

export function compareFare({ cash, points, fees = 0, miles = 0, flights = 1, method, bonus = 0, saver = false, cents }) {
  const each = (award) =>
    method === "price"
      ? basePoints("price", { award, dollars: cash, pointsUsed: points })
      : method === "segments"
        ? 500 * flights
        : miles;
  const cashBase = saver ? 0 : each(false);
  const earned = Math.round(cashBase * (1 + bonus));
  const worth = cents / 100;
  const cashCost = cash - earned * worth;
  const pointsCost = fees + points * worth;
  const gap = cashCost - pointsCost; // above zero, points win
  const close = Math.abs(gap) < Math.max(10, cash * 0.05);
  return {
    earned,
    cashCost,
    pointsCost,
    pick: close ? "same" : gap > 0 ? "points" : "cash",
    ahead: Math.abs(gap),
    perPoint: points + earned > 0 ? ((cash - fees) / (points + earned)) * 100 : 0,
    statusCash: cashBase,
    statusPoints: Math.round(each(true)),
  };
}
