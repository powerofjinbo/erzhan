import type { GameState, Order, Region, SupplyLevel, Unit, Weather } from "../types";
import { clamp } from "./deterministic";

const terrainCost: Record<Region["terrain"], number> = {
  clear: 3,
  steppe: 3,
  forest: 5,
  hills: 5,
  urban: 5,
  marsh: 7
};

const supplyMovement: Record<SupplyLevel, number> = {
  full: 1,
  supplied: 0.92,
  strained: 0.78,
  low: 0.58,
  critical: 0.34,
  "cut-off": 0.16
};

const weatherFoot: Record<Weather, number> = {
  clear: 1,
  rain: 0.86,
  mud: 0.72,
  snow: 0.8,
  blizzard: 0.52,
  frozen: 0.9
};

const weatherMobile: Record<Weather, number> = {
  clear: 1,
  rain: 0.72,
  mud: 0.38,
  snow: 0.62,
  blizzard: 0.42,
  frozen: 0.88
};

const supplyPriorityMovement: Record<Order["supplyPriority"], number> = {
  low: 0.94,
  normal: 1,
  high: 1.04,
  critical: 1.08
};

export const isFuelDependent = (unit: Unit): boolean => ["panzer", "tank", "motorized", "recon"].includes(unit.category);

export function edgeMovementCost(from: Region, to: Region, order: Order): number {
  const river = from.riverEdges.includes(to.id) || to.riverEdges.includes(from.id);
  let cost = terrainCost[to.terrain] * 100 + (river ? 220 : 0) - Math.min(2, to.roadLevel) * 55;
  if (order.type === "redeploy") cost = Math.round(cost * 0.72);
  return Math.max(160, cost);
}

export function movementGain(state: GameState, unit: Unit, order: Order, interdicted: boolean): number {
  const region = state.regions.find((candidate) => candidate.id === unit.regionId);
  if (!region) return 0;
  const weather = state.weather[region.weatherZone];
  const mobile = isFuelDependent(unit);
  const weatherFactor = (mobile ? weatherMobile : weatherFoot)[weather];
  const supplyFactor = supplyMovement[state.supply[unit.id] ?? "supplied"];
  const fatigueFactor = Math.max(0.4, 1 - unit.fatigue / 145);
  const priorityFactor = supplyPriorityMovement[order.supplyPriority];
  const postureFactor = order.posture === "breakthrough" ? 1.08 : order.maintainCohesion ? 0.92 : 1;
  const redeployFactor = order.type === "redeploy" ? 1.75 : 1;
  const interdictionFactor = interdicted ? (order.type === "redeploy" ? 0.48 : 0.72) : 1;
  return Math.max(
    0,
    Math.round(
      unit.mobility * 100 * weatherFactor * supplyFactor * fatigueFactor * priorityFactor * postureFactor * redeployFactor * interdictionFactor
    )
  );
}

export function consumeMovement(unit: Unit, order: Order, from: Region, to: Region, interdicted: boolean): void {
  unit.fatigue = clamp(unit.fatigue + (order.type === "redeploy" ? 3 : order.type === "attack" || order.type === "breakout" ? 5 : 2));
  if (isFuelDependent(unit)) {
    const river = from.riverEdges.includes(to.id) || to.riverEdges.includes(from.id);
    unit.fuel = clamp(unit.fuel - (5 + (river ? 2 : 0) + (interdicted ? 2 : 0)));
  }
  if (order.type === "redeploy") unit.organization = clamp(unit.organization - (interdicted ? 5 : 2));
}
