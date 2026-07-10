import type { Faction, GameState, Order, Region, SupplyLevel, Unit, Weather } from "../types";
import { clamp, keyedRandom } from "./deterministic";

export interface CombatSide {
  faction: Faction;
  units: Unit[];
  supportUnits: Unit[];
  attackingUnitIds: Set<string>;
  originByUnit: Map<string, string>;
}

export interface CombatResult {
  winner: Faction | null;
  breakthrough: boolean;
  ratio: number;
  losses: Record<Faction, number>;
  factors: string[];
}

const supplyFactor: Record<SupplyLevel, number> = {
  full: 1.08,
  supplied: 1,
  strained: 0.88,
  low: 0.7,
  critical: 0.5,
  "cut-off": 0.34
};

const attackWeather: Record<Weather, number> = {
  clear: 1,
  rain: 0.9,
  mud: 0.72,
  snow: 0.8,
  blizzard: 0.6,
  frozen: 0.9
};

const defenseTerrain: Record<Region["terrain"], number> = {
  clear: 1,
  steppe: 1,
  forest: 1.2,
  hills: 1.22,
  urban: 1.3,
  marsh: 1.16
};

const supplyPriorityCombat: Record<Order["supplyPriority"], number> = {
  low: 0.96,
  normal: 1,
  high: 1.03,
  critical: 1.05
};

const airSupportWeather: Record<Exclude<Weather, "blizzard">, number> = {
  clear: 1.1,
  rain: 1.05,
  mud: 1.06,
  snow: 1.06,
  frozen: 1.08
};

function commanderFactor(state: GameState, unit: Unit, attacking: boolean): number {
  const commander = state.commanders.find((candidate) => candidate.id === unit.commanderId);
  if (!commander) return 0.92;
  const commandedCost = state.units
    .filter((candidate) => !candidate.eliminated && candidate.commanderId === commander.id)
    .reduce((sum, candidate) => sum + candidate.commandCost, 0);
  const overload = Math.max(0, commandedCost - commander.commandCapacity);
  const skill = attacking ? commander.offense : commander.defense;
  return Math.max(0.68, 0.88 + skill * 0.025 - overload * 0.045);
}

function unitPower(
  state: GameState,
  unit: Unit,
  region: Region,
  attacking: boolean,
  originId: string | undefined,
  meeting: boolean
): { power: number; factors: string[] } {
  const factors: string[] = [];
  const readiness = (unit.strength / 100) * (unit.organization / 100) * (unit.morale / 100);
  let base = attacking ? unit.firepower + unit.armor * 0.42 + unit.antiArmor * 0.2 : unit.defense + unit.firepower * 0.48 + unit.antiArmor * 0.25;
  let modifier = supplyFactor[state.supply[unit.id] ?? "supplied"];
  const supply = state.supply[unit.id] ?? "supplied";
  if (["low", "critical", "cut-off"].includes(supply)) factors.push(`${unit.shortName}: ${supply} supply`);
  modifier *= Math.max(0.46, 1 - unit.fatigue / 145);
  if (unit.fatigue >= 45) factors.push(`${unit.shortName}: heavy fatigue`);
  modifier *= commanderFactor(state, unit, attacking);

  const weather = state.weather[region.weatherZone];
  if (attacking) {
    modifier *= attackWeather[weather];
    if (weather !== "clear") factors.push(`${unit.shortName}: ${weather} slowed the attack`);
    if (originId) {
      const origin = state.regions.find((candidate) => candidate.id === originId);
      if (origin?.riverEdges.includes(region.id) || region.riverEdges.includes(originId)) {
        modifier *= 0.68;
        factors.push(`${unit.shortName}: river crossing`);
      }
    }
  } else if (!meeting) {
    modifier *= defenseTerrain[region.terrain];
    modifier *= 1 + Math.min(60, unit.entrenchment + region.fortificationLevel * 12) / 100;
    if (defenseTerrain[region.terrain] > 1.05) factors.push(`${unit.shortName}: favorable ${region.terrain} defense`);
    if (unit.entrenchment >= 20 || region.fortificationLevel > 0) factors.push(`${unit.shortName}: prepared positions`);
  }
  if (meeting) {
    base += unit.reconnaissance * 0.25;
    const commander = state.commanders.find((candidate) => candidate.id === unit.commanderId);
    modifier *= 0.9 + (commander?.initiative ?? 5) * 0.02;
  }
  return { power: Math.max(0.01, base * readiness * modifier), factors };
}

export function resolveCombat(
  state: GameState,
  regionId: string,
  axis: CombatSide,
  soviet: CombatSide,
  meeting: boolean,
  seed: number,
  tick: number,
  engagementId: string,
  ordersByUnit: Map<string, Order>
): CombatResult {
  const region = state.regions.find((candidate) => candidate.id === regionId);
  if (!region) return { winner: null, breakthrough: false, ratio: 1, losses: { axis: 0, soviet: 0 }, factors: ["Invalid battle region"] };

  const weather = state.weather[region.weatherZone];
  const grantAirSupport = (side: CombatSide): { factor: number; note?: string } => {
    const label = side.faction === "axis" ? "Axis" : "Soviet";
    const requested = [...side.units, ...side.supportUnits].some((unit) => ordersByUnit.get(unit.id)?.requestAirSupport);
    if (!requested) return { factor: 1 };
    if (weather === "blizzard") return { factor: 1, note: `${label} air support grounded by blizzard` };
    if (state.resources[side.faction].air <= 0) return { factor: 1, note: `${label} air support unavailable` };
    state.resources[side.faction].air -= 1;
    return {
      factor: airSupportWeather[weather],
      note: `${label} air support committed (${weather} weather)`
    };
  };

  const airSupport = {
    axis: grantAirSupport(axis),
    soviet: grantAirSupport(soviet)
  };

  const calculate = (side: CombatSide) => {
    const factors: string[] = [];
    let power = 0;
    for (const unit of [...side.units].sort((a, b) => a.id.localeCompare(b.id))) {
      const attacking = side.attackingUnitIds.has(unit.id);
      const result = unitPower(state, unit, region, attacking, side.originByUnit.get(unit.id), meeting);
      const order = ordersByUnit.get(unit.id);
      const priorityFactor = order ? supplyPriorityCombat[order.supplyPriority] : 1;
      power += result.power * priorityFactor;
      factors.push(...result.factors);
      if (order?.supplyPriority && order.supplyPriority !== "normal") {
        factors.push(`${unit.shortName}: ${order.supplyPriority} supply priority`);
      }
      const posture = order?.posture;
      if (posture === "aggressive" || posture === "breakthrough") power *= 1.04;
      if (posture === "cautious") power *= 0.96;
    }
    for (const support of side.supportUnits) {
      const priority = ordersByUnit.get(support.id)?.supplyPriority ?? "normal";
      power += unitPower(state, support, region, true, support.regionId, meeting).power * 0.55 * supplyPriorityCombat[priority];
    }
    const grantedAir = airSupport[side.faction];
    power *= grantedAir.factor;
    if (grantedAir.note) factors.push(grantedAir.note);
    return { power, factors };
  };

  const axisPower = calculate(axis);
  const sovietPower = calculate(soviet);
  const axisJitter = 0.96 + keyedRandom(seed, state.turn, tick, engagementId, "axis-combat") * 0.08;
  const sovietJitter = 0.96 + keyedRandom(seed, state.turn, tick, engagementId, "soviet-combat") * 0.08;
  const ratio = (axisPower.power * axisJitter) / Math.max(0.01, sovietPower.power * sovietJitter);
  const winner: Faction | null = ratio >= 1.2 ? "axis" : ratio <= 0.83 ? "soviet" : null;
  const breakthrough = ratio >= 1.65 || ratio <= 0.61;
  const axisPressure = Math.min(1.8, 1 / Math.max(0.25, ratio));
  const sovietPressure = Math.min(1.8, Math.max(0.25, ratio));
  const losses = {
    axis: Math.round(3 + axisPressure * 5 + (winner === "soviet" ? 3 : 0)),
    soviet: Math.round(3 + sovietPressure * 5 + (winner === "axis" ? 3 : 0))
  };

  for (const [faction, side] of [["axis", axis], ["soviet", soviet]] as const) {
    for (const unit of side.units) {
      const posture = ordersByUnit.get(unit.id)?.posture;
      const postureLoss = posture === "aggressive" || posture === "breakthrough" || posture === "hold" ? 1.15 : posture === "cautious" ? 0.86 : 1;
      const strengthLoss = Math.max(1, Math.round(losses[faction] * postureLoss * (0.75 + keyedRandom(seed, tick, engagementId, unit.id, "loss") * 0.5)));
      unit.strength = clamp(unit.strength - strengthLoss);
      unit.organization = clamp(unit.organization - strengthLoss * 2 - (winner && winner !== faction ? 7 : 2));
      unit.morale = clamp(unit.morale - (winner && winner !== faction ? 5 : 2));
      unit.fatigue = clamp(unit.fatigue + 7);
      if (unit.strength <= 3) unit.eliminated = true;
    }
  }

  const factors = [...axisPower.factors, ...sovietPower.factors];
  if (meeting) factors.unshift("Both operations arrived simultaneously");
  if (axis.supportUnits.length + soviet.supportUnits.length > 0) factors.push("Adjacent formations provided supporting fire");
  if (winner) factors.unshift(`${winner === "axis" ? "Axis" : "Soviet"} effective power advantage (${ratio.toFixed(2)}:1 Axis/Soviet)`);
  else factors.unshift("Neither side achieved a decisive effective-power advantage");
  return { winner, breakthrough, ratio, losses, factors: [...new Set(factors)].slice(0, 7) };
}
