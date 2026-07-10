import type { TutorialStep as OverlayTutorialStep } from "../components";
import type {
  Faction,
  GameState,
  Order,
  OrderType,
  Posture,
  Region,
  SupplyLevel,
  Unit
} from "../game/types";
import { traceSupply } from "../game/engine/supply";
import { tutorialSteps } from "./tutorial";

const supplyOrder: SupplyLevel[] = ["cut-off", "critical", "low", "strained", "supplied", "full"];

export function visibleRegionIds(state: GameState, faction: Faction): string[] {
  const visible = new Set<string>();
  const regionById = new Map(state.regions.map((region) => [region.id, region]));

  state.regions.forEach((region) => {
    if (region.controller === faction) {
      visible.add(region.id);
      region.neighbors.forEach((neighbor) => visible.add(neighbor));
    }
  });
  state.units.forEach((unit) => {
    if (unit.faction !== faction || unit.eliminated) return;
    visible.add(unit.regionId);
    regionById.get(unit.regionId)?.neighbors.forEach((neighbor) => visible.add(neighbor));
  });
  state.intel[faction].forEach((contact) => visible.add(contact.regionId));
  return [...visible];
}

export function supplyByRegion(state: GameState, faction: Faction): Record<string, SupplyLevel> {
  const result: Record<string, SupplyLevel> = {};
  state.regions.forEach((region) => {
    if (region.controller === faction) result[region.id] = traceSupply(state, faction, region.id).level;
  });
  state.units.forEach((unit) => {
    if (unit.faction !== faction || unit.eliminated) return;
    const level = state.supply[unit.id] ?? "strained";
    const existing = result[unit.regionId];
    if (!existing || supplyOrder.indexOf(level) < supplyOrder.indexOf(existing)) result[unit.regionId] = level;
  });
  return result;
}

const defaultPosture: Record<OrderType, Posture> = {
  move: "avoid",
  attack: "balanced",
  support: "balanced",
  defend: "hold",
  fortify: "hold",
  reserve: "cautious",
  withdraw: "cautious",
  recon: "avoid",
  feint: "cautious",
  interdict: "balanced",
  redeploy: "avoid",
  breakout: "breakthrough"
};

export function createOrder(
  state: GameState,
  faction: Faction,
  type: OrderType,
  units: Unit[],
  drawnPath: string[]
): Order {
  const path = drawnPath.filter((regionId, index) => index === 0 || regionId !== drawnPath[index - 1]);
  const origin = units[0]?.regionId ?? path[0];
  if (!origin) throw new Error("Cannot create an order without a formation or route origin.");
  if (origin && path[0] !== origin) path.unshift(origin);
  const targetRegionId = path.at(-1) ?? origin;
  const orderNumber = state.orders[faction].reduce((highest, order) => {
    const match = order.id.match(/-(\d+)$/);
    return Math.max(highest, match ? Number(match[1]) : 0);
  }, 0) + 1;

  return {
    id: `op-${state.turn}-${faction}-${orderNumber}`,
    faction,
    unitIds: units.map((unit) => unit.id).sort(),
    type,
    path,
    targetRegionId,
    posture: defaultPosture[type],
    delay: 0,
    supplyPriority: ["attack", "breakout"].includes(type) ? "high" : "normal",
    requestAirSupport: type === "attack" && state.resources[faction].air > 0,
    maintainCohesion: type !== "breakout",
    haltLossThreshold: type === "attack" ? 28 : 18,
    reserveTrigger: type === "reserve" ? "line-breached" : undefined
  };
}

export function findRegion(state: GameState, id: string | null | undefined): Region | null {
  return state.regions.find((region) => region.id === id) ?? null;
}

export function formatOperationalDate(value: string): string {
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "DATE UNKNOWN";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
    .format(date)
    .toUpperCase();
}

const tutorialTargets: Record<(typeof tutorialSteps)[number]["target"], { selector?: string; placement?: OverlayTutorialStep["placement"] }> = {
  unit: { selector: ".strategic-map__unit.unit--friendly", placement: "right" },
  readiness: { selector: "[data-tutorial-id='unit-readiness']", placement: "right" },
  move: { selector: "[data-tutorial-id='order-move']", placement: "top" },
  attack: { selector: "[data-tutorial-id='order-attack']", placement: "top" },
  intel: { selector: ".strategic-map__contact", placement: "left" },
  recon: { selector: "[data-tutorial-id='order-recon']", placement: "top" },
  reserve: { selector: "[data-tutorial-id='order-reserve']", placement: "top" },
  commit: { selector: "[data-tutorial-id='commit-operation']", placement: "bottom" },
  replay: { selector: "[data-tutorial-id='replay-play']", placement: "top" },
  report: { placement: "center" }
};

export const uiTutorialSteps: OverlayTutorialStep[] = tutorialSteps.map((step) => ({
  id: step.id,
  eyebrow: step.eyebrow,
  title: step.title,
  body: step.body,
  hint: step.hint,
  targetSelector: tutorialTargets[step.target].selector,
  placement: tutorialTargets[step.target].placement
}));
