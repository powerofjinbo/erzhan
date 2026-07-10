import type { Faction, GameState, Region, SupplyLevel } from "../types";
import { clone, clamp } from "./deterministic";
import { defaultEdgeCost } from "./pathfinding";

export interface SupplyTrace {
  supplied: boolean;
  level: SupplyLevel;
  path: string[];
  sourceRegionId?: string;
  cost: number;
}

const levelForCost = (cost: number): SupplyLevel => {
  if (!Number.isFinite(cost)) return "cut-off";
  if (cost <= 2) return "full";
  if (cost <= 5) return "supplied";
  if (cost <= 8) return "strained";
  if (cost <= 12) return "low";
  return "critical";
};

function supplySources(regions: Region[], faction: Faction): Region[] {
  return regions.filter(
    (region) => region.controller === faction && region.supplyHub && (region.railLevel === 0 || region.railOwner === faction)
  );
}

export function traceSupply(state: GameState, faction: Faction, fromRegionId: string): SupplyTrace {
  const byId = new Map(state.regions.map((region) => [region.id, region]));
  const start = byId.get(fromRegionId);
  if (!start || start.controller !== faction) return { supplied: false, level: "cut-off", path: [], cost: Infinity };
  const sources = new Set(supplySources(state.regions, faction).map((region) => region.id));
  if (sources.has(fromRegionId)) return { supplied: true, level: "full", path: [fromRegionId], sourceRegionId: fromRegionId, cost: 0 };
  if (sources.size === 0) return { supplied: false, level: "cut-off", path: [], cost: Infinity };

  const distance = new Map<string, number>([[fromRegionId, 0]]);
  const previous = new Map<string, string>();
  const open = new Set<string>([fromRegionId]);
  let found: string | undefined;
  while (open.size > 0) {
    const currentId = [...open].sort((a, b) => (distance.get(a) ?? Infinity) - (distance.get(b) ?? Infinity) || a.localeCompare(b))[0];
    open.delete(currentId);
    if (sources.has(currentId)) {
      found = currentId;
      break;
    }
    const current = byId.get(currentId);
    if (!current) continue;
    for (const neighborId of [...current.neighbors].sort()) {
      const neighbor = byId.get(neighborId);
      if (!neighbor || neighbor.controller !== faction) continue;
      const railBonus = current.railOwner === faction && neighbor.railOwner === faction && current.railLevel > 0 && neighbor.railLevel > 0 ? 2 : 0;
      const congestion = state.units.filter((unit) => !unit.eliminated && unit.regionId === neighborId).length > neighbor.capacity ? 2 : 0;
      const edge = Math.max(1, defaultEdgeCost(current, neighbor) - railBonus + congestion);
      const candidate = (distance.get(currentId) ?? Infinity) + edge;
      if (candidate < (distance.get(neighborId) ?? Infinity)) {
        distance.set(neighborId, candidate);
        previous.set(neighborId, currentId);
        open.add(neighborId);
      }
    }
  }
  if (!found) return { supplied: false, level: "cut-off", path: [], cost: Infinity };
  // `previous` points from each discovered node back toward `fromRegionId`.
  const path = [found];
  let cursor = found;
  while (cursor !== fromRegionId) {
    const predecessor = previous.get(cursor);
    if (!predecessor) break;
    path.push(predecessor);
    cursor = predecessor;
  }
  if (path.at(-1) !== fromRegionId) {
    path.length = 0;
    cursor = fromRegionId;
    path.push(cursor);
    const guard = new Set<string>();
    while (!sources.has(cursor) && !guard.has(cursor)) {
      guard.add(cursor);
      const next = [...byId.get(cursor)!.neighbors]
        .filter((id) => previous.get(id) === cursor)
        .sort((a, b) => (distance.get(a) ?? Infinity) - (distance.get(b) ?? Infinity) || a.localeCompare(b))[0];
      if (!next) break;
      path.push(next);
      cursor = next;
    }
  } else path.reverse();
  const cost = distance.get(found) ?? Infinity;
  return { supplied: true, level: levelForCost(cost), path, sourceRegionId: found, cost };
}

const supplyDelta: Record<SupplyLevel, number> = {
  full: 8,
  supplied: 4,
  strained: -3,
  low: -8,
  critical: -12,
  "cut-off": -18
};

export function updateSupply(state: GameState): GameState {
  const next = clone(state);
  next.supply = {};
  for (const unit of [...next.units].sort((a, b) => a.id.localeCompare(b.id))) {
    if (unit.eliminated) continue;
    const trace = traceSupply(next, unit.faction, unit.regionId);
    next.supply[unit.id] = trace.level;
    unit.supply = clamp(unit.supply + supplyDelta[trace.level]);
    if (trace.level === "cut-off") {
      if (!unit.statusEffects.includes("encircled")) unit.statusEffects.push("encircled");
    } else unit.statusEffects = unit.statusEffects.filter((effect) => effect !== "encircled");
  }
  return next;
}
