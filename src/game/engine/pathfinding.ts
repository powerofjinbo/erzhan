import type { Faction, GameState, Region, SupplyLevel } from "../types";

export interface PathOptions {
  faction?: Faction;
  allowEnemyControlled?: boolean;
  requireRail?: boolean;
  blockedRegionIds?: Iterable<string>;
  edgeCost?: (from: Region, to: Region) => number;
}

const terrainCost: Record<Region["terrain"], number> = {
  clear: 1,
  steppe: 1,
  forest: 2,
  hills: 2,
  urban: 2,
  marsh: 4
};

export function defaultEdgeCost(from: Region, to: Region): number {
  const river = from.riverEdges.includes(to.id) || to.riverEdges.includes(from.id);
  return Math.max(1, terrainCost[to.terrain] + (river ? 2 : 0) - Math.min(1, to.roadLevel));
}

export function shortestPath(
  regionsOrState: Region[] | GameState,
  startId: string,
  targetId: string,
  options: PathOptions = {}
): string[] {
  const regions = Array.isArray(regionsOrState) ? regionsOrState : regionsOrState.regions;
  const byId = new Map(regions.map((region) => [region.id, region]));
  if (!byId.has(startId) || !byId.has(targetId)) return [];
  if (startId === targetId) return [startId];

  const blocked = new Set(options.blockedRegionIds ?? []);
  const distances = new Map<string, number>([[startId, 0]]);
  const previous = new Map<string, string>();
  const open = new Set<string>([startId]);

  while (open.size > 0) {
    const currentId = [...open].sort((left, right) => {
      const delta = (distances.get(left) ?? Infinity) - (distances.get(right) ?? Infinity);
      return delta || left.localeCompare(right);
    })[0];
    open.delete(currentId);
    if (currentId === targetId) break;
    const current = byId.get(currentId);
    if (!current) continue;

    for (const neighborId of [...current.neighbors].sort()) {
      const neighbor = byId.get(neighborId);
      if (!neighbor || blocked.has(neighborId)) continue;
      if (options.faction && !options.allowEnemyControlled && neighbor.controller !== options.faction && neighborId !== targetId) continue;
      if (options.requireRail && (current.railLevel <= 0 || neighbor.railLevel <= 0)) continue;
      const candidate = (distances.get(currentId) ?? Infinity) + (options.edgeCost?.(current, neighbor) ?? defaultEdgeCost(current, neighbor));
      if (candidate < (distances.get(neighborId) ?? Infinity)) {
        distances.set(neighborId, candidate);
        previous.set(neighborId, currentId);
        open.add(neighborId);
      }
    }
  }

  if (!previous.has(targetId)) return [];
  const path = [targetId];
  let cursor = targetId;
  while (cursor !== startId) {
    const parent = previous.get(cursor);
    if (!parent) return [];
    path.unshift(parent);
    cursor = parent;
  }
  return path;
}

export const supplyRank = (level: SupplyLevel): number =>
  ({ full: 6, supplied: 5, strained: 4, low: 3, critical: 2, "cut-off": 1 })[level];

