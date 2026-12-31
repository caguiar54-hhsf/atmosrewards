import React from "react";
import { ChevronRight, Plus } from "lucide-react";
import { byGroup, byPayer, costItems, sumCosts } from "./costGroups";

const payers = (items, money) => {
  const split = byPayer(items);
  if (split.length < 2) return split[0]?.[0] === "Not marked" ? "" : split[0]?.[0] || "";
  return split.map(([name, v]) => `${name} ${money(v)}`).join(", ");
};

export default function TripCosts({ trip, points, money, onFlights, receipts, onReceipts }) {
  const items = costItems(trip);
  const groups = byGroup(items);
  const flights = groups.find((g) => g.id === "flights");
  const rest = groups.filter((g) => g !== flights);
  const pointsText = points ? `${points.toLocaleString()} points` : "";
  const total = sumCosts(items);
  // The flights line says who paid even before there's an amount.
  const flightsPaid = [trip.paidWork && "Work", trip.paidPersonal && "Personal"].filter(Boolean).join(" and ");
  return (
    <div className="card trip-costs">
      <button onClick={onFlights}>
        <span>
          Flights
          {flightsPaid && <small>{flightsPaid}</small>}
        </span>
        {flights || pointsText ? (
          <strong className="num num-sm">
            {[pointsText, flights && money(flights.amount)].filter(Boolean).join(" + ")}
            <ChevronRight size={16} />
          </strong>
        ) : (
          <span className="link-text">
            <Plus size={16} /> Add cost
          </span>
        )}
      </button>
      {rest.map((g) => (
        <div key={g.id}>
          <span>
            {g.name}
            {payers(g.items, money) && <small>{payers(g.items, money)}</small>}
          </span>
          <strong className="num num-sm">{money(g.amount)}</strong>
        </div>
      ))}
      {rest.length > 0 && (
        <div className="trip-total">
          <span>
            <strong>Total</strong>
            {byPayer(items).length > 1 && <small>{payers(items, money)}</small>}
          </span>
          <strong className="num num-sm">{[pointsText, money(total)].filter(Boolean).join(" + ")}</strong>
        </div>
      )}
      <button onClick={onReceipts}>
        <span>
          Receipts
          {receipts.missing > 0 && receipts.count > 0 && <small>{receipts.missing} still needed</small>}
        </span>
        {receipts.count ? (
          <strong className="num num-sm">
            {receipts.count}
            <ChevronRight size={16} />
          </strong>
        ) : (
          <span className="link-text">
            <Plus size={16} /> Add
          </span>
        )}
      </button>
    </div>
  );
}
