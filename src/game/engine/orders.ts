import type { GameState, Order, OrderValidation } from "../types";

const stationary = new Set<Order["type"]>(["defend", "fortify", "support", "interdict"]);

export function routeForUnit(order: Order, unitRegionId: string): string[] {
  const route = [...order.path];
  if (route[0] !== unitRegionId) route.unshift(unitRegionId);
  if (!stationary.has(order.type) && order.targetRegionId && route.at(-1) !== order.targetRegionId) route.push(order.targetRegionId);
  return route.filter((id, index) => index === 0 || id !== route[index - 1]);
}

export function validateOrder(order: Order, state: GameState): OrderValidation {
  const impossible: string[] = [];
  const warnings: string[] = [];
  const regionById = new Map(state.regions.map((region) => [region.id, region]));
  const units = order.unitIds.map((id) => state.units.find((unit) => unit.id === id));

  if (order.faction !== "axis" && order.faction !== "soviet") impossible.push("Order has no valid issuing faction.");
  if (order.type !== "interdict" && order.unitIds.length === 0) impossible.push("Select at least one formation.");
  if (!regionById.has(order.targetRegionId)) impossible.push("The target region does not exist.");
  if (units.some((unit) => !unit)) impossible.push("One or more assigned formations do not exist.");
  if (units.some((unit) => unit && unit.faction !== order.faction)) impossible.push("An order cannot command an enemy formation.");
  if (units.some((unit) => unit?.eliminated)) impossible.push("An eliminated formation cannot receive orders.");
  if (order.delay < 0 || order.delay > 4) impossible.push("Order delay must be between zero and four ticks.");

  for (const unit of units) {
    if (!unit || stationary.has(order.type)) continue;
    const route = routeForUnit(order, unit.regionId);
    for (let index = 1; index < route.length; index += 1) {
      const previous = regionById.get(route[index - 1]);
      const next = regionById.get(route[index]);
      if (!previous || !next || !previous.neighbors.includes(next.id)) {
        impossible.push(`${unit.shortName}'s route contains a disconnected leg.`);
        break;
      }
      if (order.type === "redeploy" && (previous.railLevel <= 0 || next.railLevel <= 0)) {
        impossible.push(`${unit.shortName}'s strategic redeployment leaves the rail network.`);
        break;
      }
    }
    if (unit.fuel < 12 && ["attack", "redeploy", "breakout"].includes(order.type) && ["panzer", "tank", "motorized", "recon"].includes(unit.category)) {
      warnings.push(`${unit.shortName} may fail for lack of fuel.`);
    }
    if ((state.supply[unit.id] === "critical" || state.supply[unit.id] === "cut-off") && ["attack", "redeploy"].includes(order.type)) {
      warnings.push(`${unit.shortName} is critically undersupplied.`);
    }
  }
  if (order.path.some((regionId, index) => {
    if (index === 0) return false;
    const previous = regionById.get(order.path[index - 1]);
    return previous?.riverEdges.includes(regionId);
  })) warnings.push("The operation crosses a river and may be delayed.");

  return { valid: impossible.length === 0, impossible: [...new Set(impossible)], warnings: [...new Set(warnings)] };
}

export function validateOrders(orders: Order[], state: GameState): OrderValidation {
  const impossible: string[] = [];
  const warnings: string[] = [];
  const assignments = new Map<string, string>();
  for (const order of [...orders].sort((left, right) => left.id.localeCompare(right.id))) {
    const result = validateOrder(order, state);
    impossible.push(...result.impossible.map((message) => `${order.id}: ${message}`));
    warnings.push(...result.warnings.map((message) => `${order.id}: ${message}`));
    for (const unitId of order.unitIds) {
      const existing = assignments.get(unitId);
      if (existing) impossible.push(`${unitId} has conflicting primary orders (${existing} and ${order.id}).`);
      else assignments.set(unitId, order.id);
    }
  }

  for (const faction of ["axis", "soviet"] as const) {
    const factionOrders = orders.filter((order) => order.faction === faction);
    const requestedMissions = factionOrders.reduce(
      (total, order) => total + (order.type === "interdict" ? 1 : 0) + (order.requestAirSupport ? 1 : 0),
      0
    );
    const availableMissions = Math.max(0, state.resources[faction].air);
    if (requestedMissions > availableMissions) {
      const excess = requestedMissions - availableMissions;
      const factionLabel = faction === "axis" ? "Axis" : "Soviet";
      impossible.push(
        `${factionLabel} air plan requests ${requestedMissions} missions, but only ${availableMissions} air point${availableMissions === 1 ? " is" : "s are"} available. Remove ${excess} interdiction or air-support request${excess === 1 ? "" : "s"}.`
      );
    }
  }
  return { valid: impossible.length === 0, impossible, warnings };
}
