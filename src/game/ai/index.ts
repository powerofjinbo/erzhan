import type { Faction, Order, Posture, Region, Unit } from "../types";
import { hash32, keyedRandom } from "../engine/deterministic";
import { shortestPath } from "../engine/pathfinding";
import type { FactionView } from "../engine/views";

function makeOrder(
  view: FactionView,
  unit: Unit,
  type: Order["type"],
  path: string[],
  targetRegionId: string,
  posture: Posture = "balanced"
): Order {
  return {
    id: `ai-${view.turn}-${unit.id}-${type}`,
    faction: view.faction,
    unitIds: [unit.id],
    type,
    path,
    targetRegionId,
    posture,
    delay: 0,
    supplyPriority: type === "attack" || type === "breakout" ? "high" : "normal",
    requestAirSupport: type === "attack" && view.resources.air > 0,
    maintainCohesion: posture !== "breakthrough",
    haltLossThreshold: posture === "aggressive" || posture === "breakthrough" ? 38 : 25
  };
}

function nearestRegion(view: FactionView, unit: Unit, candidates: Region[], allowEnemyControlled: boolean): { region: Region; path: string[] } | undefined {
  return candidates
    .map((region) => ({
      region,
      path: shortestPath(view.regions, unit.regionId, region.id, { faction: view.faction, allowEnemyControlled })
    }))
    .filter((candidate) => candidate.path.length > 0)
    .sort((a, b) => a.path.length - b.path.length || b.region.victoryPoints - a.region.victoryPoints || a.region.id.localeCompare(b.region.id))[0];
}

function objectiveScore(view: FactionView, region: Region): number {
  const contact = view.contacts
    .filter((candidate) => candidate.regionId === region.id)
    .reduce((sum, candidate) => sum + ((candidate.estimatedStrengthMin + candidate.estimatedStrengthMax) / 2) * (candidate.confidence / 100), 0);
  return region.victoryPoints * 16 + (region.supplyHub ? 24 : 0) + region.railLevel * 4 - contact * 0.35;
}

/**
 * Plans strictly from a faction projection. The type deliberately has no enemy
 * unit array, authoritative state, or opponent order set.
 */
export function generateAIOrders(view: FactionView, seed = view.seed): Order[] {
  const faction = view.faction;
  const enemy: Faction = faction === "axis" ? "soviet" : "axis";
  const units = [...view.friendlyUnits].filter((unit) => !unit.eliminated).sort((a, b) => a.id.localeCompare(b.id));
  const friendlyHubs = view.regions.filter((region) => region.controller === faction && region.supplyHub);
  const enemyObjectives = view.regions
    .filter((region) => region.controller === enemy && (region.victoryPoints > 0 || region.supplyHub))
    .sort((a, b) => objectiveScore(view, b) - objectiveScore(view, a) || a.id.localeCompare(b.id));
  const knownThreatRegions = new Set(view.contacts.filter((contact) => contact.confidence >= 40).map((contact) => contact.regionId));
  const threatenedFriendly = view.regions
    .filter((region) => region.controller === faction)
    .filter((region) => knownThreatRegions.has(region.id) || region.neighbors.some((neighbor) => knownThreatRegions.has(neighbor)))
    .sort((a, b) => b.victoryPoints - a.victoryPoints || Number(b.supplyHub) - Number(a.supplyHub) || a.id.localeCompare(b.id));

  const orders: Order[] = [];
  const reserveCandidate = units
    .filter((unit) => ["panzer", "tank", "motorized", "cavalry"].includes(unit.category) && unit.organization >= 45 && unit.fuel >= 20)
    .sort((a, b) => b.mobility + b.organization / 20 - (a.mobility + a.organization / 20) || a.id.localeCompare(b.id))[0];

  for (const unit of units) {
    const supply = view.supply[unit.id] ?? "supplied";
    if (unit.organization < 28 || supply === "critical" || supply === "cut-off") {
      const safe = nearestRegion(view, unit, friendlyHubs, false);
      if (safe && safe.path.length > 1) orders.push(makeOrder(view, unit, supply === "cut-off" ? "breakout" : "withdraw", safe.path, safe.region.id, "cautious"));
      else orders.push(makeOrder(view, unit, "defend", [unit.regionId], unit.regionId, "hold"));
      continue;
    }

    if (unit.id === reserveCandidate?.id && threatenedFriendly.length > 0) {
      const response = nearestRegion(view, unit, threatenedFriendly, false);
      if (response) {
        orders.push({
          ...makeOrder(view, unit, "reserve", response.path, response.region.id, "balanced"),
          reserveTrigger: knownThreatRegions.size > 0 ? "adjacent-enemy" : "objective-lost"
        });
        continue;
      }
    }

    if (unit.category === "recon") {
      const targetId = view.contacts
        .filter((contact) => contact.confidence < 75)
        .sort((a, b) => a.confidence - b.confidence || a.regionId.localeCompare(b.regionId))[0]?.regionId ?? enemyObjectives[0]?.id;
      if (targetId) {
        const path = shortestPath(view.regions, unit.regionId, targetId, { faction, allowEnemyControlled: true });
        if (path.length > 0) {
          orders.push(makeOrder(view, unit, "recon", path, targetId, "avoid"));
          continue;
        }
      }
    }

    const adjacentEnemy = view.regions
      .filter((region) => view.regions.find((candidate) => candidate.id === unit.regionId)?.neighbors.includes(region.id))
      .filter((region) => region.controller === enemy)
      .sort((a, b) => objectiveScore(view, b) - objectiveScore(view, a) || a.id.localeCompare(b.id))[0];
    if (unit.category === "artillery" && adjacentEnemy) {
      orders.push(makeOrder(view, unit, "support", [unit.regionId], adjacentEnemy.id, "balanced"));
      continue;
    }

    if (adjacentEnemy) {
      const estimatedOpposition = view.contacts
        .filter((contact) => contact.regionId === adjacentEnemy.id)
        .reduce((sum, contact) => sum + (contact.estimatedStrengthMin + contact.estimatedStrengthMax) / 2, 0);
      const aggression = faction === "axis" ? 1.12 : 0.94;
      const favorable = unit.strength * (unit.organization / 100) * aggression >= Math.max(28, estimatedOpposition * 0.75);
      const posture: Posture = favorable && ["panzer", "tank"].includes(unit.category) ? "breakthrough" : favorable ? "aggressive" : "cautious";
      if (favorable || keyedRandom(seed, view.turn, unit.id, adjacentEnemy.id, "risk") > 0.55) {
        orders.push(makeOrder(view, unit, "attack", [unit.regionId, adjacentEnemy.id], adjacentEnemy.id, posture));
      } else orders.push(makeOrder(view, unit, "defend", [unit.regionId], unit.regionId, "balanced"));
      continue;
    }

    const current = view.regions.find((region) => region.id === unit.regionId);
    if (current && (current.victoryPoints >= 3 || current.supplyHub) && threatenedFriendly.some((region) => region.id === current.id)) {
      orders.push(makeOrder(view, unit, "fortify", [unit.regionId], unit.regionId, "hold"));
      continue;
    }

    const target = nearestRegion(view, unit, enemyObjectives.slice(0, 6), true);
    if (target && target.path.length > 1) {
      const path = target.path.slice(0, Math.min(target.path.length, 4));
      const final = path.at(-1)!;
      const finalRegion = view.regions.find((region) => region.id === final)!;
      const type: Order["type"] = finalRegion.controller === enemy ? "attack" : "move";
      const roll = hash32(seed, view.turn, unit.id, final);
      const posture: Posture = type === "attack" && roll % 3 === 0 ? "aggressive" : "balanced";
      orders.push(makeOrder(view, unit, type, path, final, posture));
    } else orders.push(makeOrder(view, unit, "defend", [unit.regionId], unit.regionId, "balanced"));
  }

  const sortedOrders = orders.sort((a, b) => a.id.localeCompare(b.id));
  const allocatedOrders: Order[] = [];
  let remainingAirMissions = Math.max(0, view.resources.air);
  for (const order of sortedOrders) {
    if (order.type === "interdict") {
      if (remainingAirMissions <= 0) continue;
      remainingAirMissions -= 1;
    }
    if (order.requestAirSupport) {
      if (remainingAirMissions > 0) {
        remainingAirMissions -= 1;
        allocatedOrders.push(order);
      } else {
        allocatedOrders.push({ ...order, requestAirSupport: false });
      }
    } else {
      allocatedOrders.push(order);
    }
  }
  return allocatedOrders;
}
