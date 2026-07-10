import type {
  Faction,
  GameEvent,
  GameState,
  Order,
  ReplaySnapshot,
  TurnReport,
  TurnResolution,
  Unit
} from "../types";
import { oppositeFaction } from "../types";
import { resolveCombat, type CombatSide } from "./combat";
import { clamp, clone, keyedRandom } from "./deterministic";
import {
  addFalseContact,
  clearFalseContacts,
  decayUnobservedIntel,
  updateContact
} from "./intelligence";
import { consumeMovement, edgeMovementCost, isFuelDependent, movementGain } from "./movement";
import { routeForUnit, validateOrder } from "./orders";
import { shortestPath, supplyRank } from "./pathfinding";
import { getRegisteredScenario } from "./scenarioRegistry";
import { traceSupply, updateSupply } from "./supply";

interface UnitRuntime {
  unitId: string;
  order: Order;
  startingStrength: number;
  route: string[];
  routeIndex: number;
  movementBank: number;
  startTick: number;
  reserveReadyTick?: number;
  reserveTriggered: boolean;
  reserveActivated: boolean;
  reserveFailed: boolean;
  feintCreated: boolean;
  halted: boolean;
  lossHaltReported: boolean;
}

interface MovementIntent {
  unitId: string;
  faction: Faction;
  from: string;
  to: string;
  cost: number;
  order: Order;
  interdicted: boolean;
}

type EventInput = Omit<GameEvent, "id" | "tick">;

const mobileOrderTypes = new Set<Order["type"]>(["move", "attack", "withdraw", "redeploy", "breakout"]);

function commanderDelay(state: GameState, unit: Unit): number {
  const commander = state.commanders.find((candidate) => candidate.id === unit.commanderId);
  if (!commander) return 1;
  const assignedCost = state.units
    .filter((candidate) => !candidate.eliminated && candidate.commanderId === commander.id)
    .reduce((sum, candidate) => sum + candidate.commandCost, 0);
  const overload = Math.max(0, assignedCost - commander.commandCapacity);
  return overload > 0 ? Math.max(1, Math.ceil(overload / Math.max(1, commander.commandCapacity))) : 0;
}

function holdOrder(unit: Unit, turn: number): Order {
  return {
    id: `auto-hold-${turn}-${unit.id}`,
    faction: unit.faction,
    unitIds: [unit.id],
    type: "defend",
    path: [unit.regionId],
    targetRegionId: unit.regionId,
    posture: "balanced",
    delay: 0,
    supplyPriority: "normal",
    requestAirSupport: false,
    maintainCohesion: true,
    haltLossThreshold: 35
  };
}

function buildRuntime(state: GameState, axisOrders: Order[], sovietOrders: Order[]): {
  runtime: Map<string, UnitRuntime>;
  ordersByUnit: Map<string, Order>;
  commandNotes: Array<{ unit: Unit; delay: number }>;
  acceptedOrders: Record<Faction, Order[]>;
} {
  const acceptedOrders: Record<Faction, Order[]> = { axis: [], soviet: [] };
  const assigned = new Set<string>();
  for (const [faction, source] of [["axis", axisOrders], ["soviet", sovietOrders]] as const) {
    for (const order of [...source].sort((a, b) => a.id.localeCompare(b.id))) {
      if (order.faction !== faction || !validateOrder(order, state).valid) continue;
      const availableIds = order.unitIds.filter((unitId) => !assigned.has(unitId));
      if (order.type !== "interdict" && availableIds.length === 0) continue;
      const accepted = { ...clone(order), unitIds: availableIds };
      acceptedOrders[faction].push(accepted);
      availableIds.forEach((id) => assigned.add(id));
    }
  }

  const runtime = new Map<string, UnitRuntime>();
  const ordersByUnit = new Map<string, Order>();
  const commandNotes: Array<{ unit: Unit; delay: number }> = [];
  for (const unit of [...state.units].sort((a, b) => a.id.localeCompare(b.id))) {
    if (unit.eliminated) continue;
    const order = [...acceptedOrders.axis, ...acceptedOrders.soviet].find((candidate) => candidate.unitIds.includes(unit.id)) ?? holdOrder(unit, state.turn);
    const overloadDelay = commanderDelay(state, unit);
    const startTick = Math.min(4, order.delay + overloadDelay);
    if (overloadDelay > 0) commandNotes.push({ unit, delay: overloadDelay });
    const route = routeForUnit(order, unit.regionId);
    runtime.set(unit.id, {
      unitId: unit.id,
      order,
      startingStrength: unit.strength,
      route,
      routeIndex: Math.max(1, route.indexOf(unit.regionId) + 1),
      movementBank: 0,
      startTick,
      reserveTriggered: false,
      reserveActivated: order.type !== "reserve",
      reserveFailed: false,
      feintCreated: false,
      halted: false,
      lossHaltReported: false
    });
    ordersByUnit.set(unit.id, order);
  }
  return { runtime, ordersByUnit, commandNotes, acceptedOrders };
}

function movementVisibility(state: GameState, unit: Unit): Faction[] {
  const enemy = oppositeFaction(unit.faction);
  const observed = state.intel[enemy].some((contact) => contact.suspectedUnitId === unit.id && contact.confidence >= 55);
  const adjacent = state.units.some((candidate) => {
    if (candidate.eliminated || candidate.faction !== enemy) return false;
    const region = state.regions.find((item) => item.id === candidate.regionId);
    return candidate.regionId === unit.regionId || region?.neighbors.includes(unit.regionId);
  });
  return observed || adjacent ? [unit.faction, enemy] : [unit.faction];
}

function chooseRetreat(state: GameState, unit: Unit, fromRegionId: string, enemy: Faction): string | undefined {
  const from = state.regions.find((region) => region.id === fromRegionId);
  if (!from) return undefined;
  return [...from.neighbors]
    .filter((regionId) => {
      const region = state.regions.find((candidate) => candidate.id === regionId);
      const enemyPresent = state.units.some((candidate) => !candidate.eliminated && candidate.faction === enemy && candidate.regionId === regionId);
      return region?.controller === unit.faction && !enemyPresent;
    })
    .map((regionId) => {
      const region = state.regions.find((candidate) => candidate.id === regionId)!;
      const trace = traceSupply(state, unit.faction, regionId);
      const friendlyStack = state.units.filter((candidate) => !candidate.eliminated && candidate.faction === unit.faction && candidate.regionId === regionId).length;
      return { regionId, score: supplyRank(trace.level) * 10 + region.roadLevel * 2 - Math.max(0, friendlyStack - region.capacity) * 5 };
    })
    .sort((a, b) => b.score - a.score || a.regionId.localeCompare(b.regionId))[0]?.regionId;
}

function reserveTriggerSatisfied(state: GameState, runtime: UnitRuntime): boolean {
  const unit = state.units.find((candidate) => candidate.id === runtime.unitId);
  if (!unit) return false;
  const trigger = runtime.order.reserveTrigger ?? "adjacent-enemy";
  const region = state.regions.find((candidate) => candidate.id === unit.regionId);
  if (trigger === "adjacent-enemy") {
    return state.units.some(
      (candidate) => !candidate.eliminated && candidate.faction !== unit.faction && (candidate.regionId === unit.regionId || region?.neighbors.includes(candidate.regionId))
    );
  }
  if (trigger === "line-breached" || trigger === "objective-lost") {
    return state.regions.find((candidate) => candidate.id === runtime.order.targetRegionId)?.controller !== unit.faction;
  }
  return state.intel[unit.faction].some(
    (contact) =>
      contact.confidence >= 50 &&
      (contact.estimatedType === "panzer" || contact.estimatedType === "tank") &&
      (contact.regionId === runtime.order.targetRegionId || region?.neighbors.includes(contact.regionId))
  );
}

function orderPostureLabel(order: Order): string {
  return order.posture === "breakthrough" ? "breakthrough posture" : `${order.posture} posture`;
}

export function resolveTurn(
  inputState: GameState,
  ordersAxis: Order[],
  ordersSoviet: Order[],
  seed = inputState.seed
): TurnResolution {
  let state = clone(inputState);
  state.phase = "resolution";
  const scenario = getRegisteredScenario(state.scenarioId);
  const startingControllers = new Map(state.regions.map((region) => [region.id, region.controller]));
  const startingStrength = {
    axis: state.units.filter((unit) => unit.faction === "axis").reduce((sum, unit) => sum + unit.strength, 0),
    soviet: state.units.filter((unit) => unit.faction === "soviet").reduce((sum, unit) => sum + unit.strength, 0)
  };
  const startingScores = { axis: state.resources.axis.score, soviet: state.resources.soviet.score };
  const { runtime, ordersByUnit, commandNotes, acceptedOrders } = buildRuntime(state, ordersAxis, ordersSoviet);
  state.orders = clone(acceptedOrders);
  const allTurnEvents: GameEvent[] = [];
  const snapshots: ReplaySnapshot[] = [];
  let sequence = 0;
  const makeEvent = (tick: number, input: EventInput): GameEvent => {
    const event: GameEvent = { ...input, id: `turn-${state.turn}-tick-${tick}-${String(sequence++).padStart(4, "0")}`, tick };
    allTurnEvents.push(event);
    return event;
  };

  for (const note of commandNotes) {
    const commander = state.commanders.find((candidate) => candidate.id === note.unit.commanderId);
    makeEvent(1, {
      kind: "command",
      title: "Command delay",
      description: `${note.unit.shortName} begins ${note.delay} tick${note.delay === 1 ? "" : "s"} late because ${commander?.name ?? "its headquarters"} is over command capacity.`,
      regionId: note.unit.regionId,
      unitIds: [note.unit.id],
      visibleTo: [note.unit.faction],
      severity: "warning",
      factors: ["Commander over command capacity"]
    });
  }

  for (let tick = 1; tick <= 5; tick += 1) {
    const tickEventStart = allTurnEvents.length;
    const unitById = new Map(state.units.map((unit) => [unit.id, unit]));
    const regionById = new Map(state.regions.map((region) => [region.id, region]));
    const interdictionZones = new Map<string, Set<Faction>>();

    for (const faction of ["axis", "soviet"] as const) {
      for (const order of acceptedOrders[faction].filter((candidate) => candidate.type === "interdict" && tick - 1 >= candidate.delay)) {
        if (state.resources[faction].air <= 0) continue;
        state.resources[faction].air = Math.max(0, state.resources[faction].air - 1);
        const zones = interdictionZones.get(order.targetRegionId) ?? new Set<Faction>();
        zones.add(faction);
        interdictionZones.set(order.targetRegionId, zones);
        if (tick === order.delay + 1) {
          makeEvent(tick, {
            kind: "movement",
            title: "Air interdiction begins",
            description: `${faction === "axis" ? "Axis" : "Soviet"} aircraft are disrupting movement around ${regionById.get(order.targetRegionId)?.name ?? order.targetRegionId}.`,
            regionId: order.targetRegionId,
            unitIds: [],
            visibleTo: [faction],
            severity: "info",
            factors: ["Air mission points committed"]
          });
        }
      }
    }

    for (const entry of [...runtime.values()].sort((a, b) => a.unitId.localeCompare(b.unitId))) {
      const unit = unitById.get(entry.unitId);
      if (!unit || unit.eliminated || entry.halted || tick - 1 < entry.startTick) continue;
      if (entry.order.type === "reserve" && entry.reserveReadyTick !== undefined && tick >= entry.reserveReadyTick && !entry.reserveActivated && !entry.reserveFailed) {
        if (isFuelDependent(unit) && unit.fuel < 8) {
          entry.reserveFailed = true;
          makeEvent(tick, {
            kind: "reserve",
            title: "Reserve failed to move",
            description: `${unit.shortName} received the activation order but lacks enough fuel to respond.`,
            regionId: unit.regionId,
            unitIds: [unit.id],
            visibleTo: [unit.faction],
            severity: "critical",
            factors: ["Fuel shortage"]
          });
        } else {
          entry.reserveActivated = true;
          makeEvent(tick, {
            kind: "reserve",
            title: "Reserve activated",
            description: `${unit.shortName} is moving toward ${regionById.get(entry.order.targetRegionId)?.name ?? entry.order.targetRegionId}.`,
            regionId: unit.regionId,
            unitIds: [unit.id],
            visibleTo: [unit.faction],
            severity: "success",
            factors: ["Reserve trigger confirmed", orderPostureLabel(entry.order)]
          });
        }
      }

      if (entry.order.type === "defend" && unit.regionId === entry.order.targetRegionId) unit.entrenchment = clamp(unit.entrenchment + 2);
      if (entry.order.type === "fortify" && unit.regionId === entry.order.targetRegionId) unit.entrenchment = clamp(unit.entrenchment + 5);
      if (entry.order.type === "feint" && !entry.feintCreated) {
        entry.feintCreated = true;
        const enemy = oppositeFaction(unit.faction);
        addFalseContact(state, enemy, entry.order.targetRegionId, unit.category, 34, `${state.turn}-${entry.order.id}`);
        unit.supply = clamp(unit.supply - 4);
        makeEvent(tick, {
          kind: "command",
          title: "Feint initiated",
          description: `${unit.shortName} is generating signs of an offensive toward ${regionById.get(entry.order.targetRegionId)?.name ?? entry.order.targetRegionId}.`,
          regionId: entry.order.targetRegionId,
          unitIds: [unit.id],
          visibleTo: [unit.faction],
          severity: "info",
          factors: ["False radio traffic", "Visible local movement"]
        });
        makeEvent(tick, {
          kind: "detection",
          title: "Unconfirmed activity",
          description: `Reports suggest enemy preparations near ${regionById.get(entry.order.targetRegionId)?.name ?? entry.order.targetRegionId}.`,
          regionId: entry.order.targetRegionId,
          unitIds: [],
          visibleTo: [enemy],
          severity: "warning"
        });
      }
    }

    const intents: MovementIntent[] = [];
    for (const entry of [...runtime.values()].sort((a, b) => a.unitId.localeCompare(b.unitId))) {
      const unit = unitById.get(entry.unitId);
      if (!unit || unit.eliminated || entry.halted || tick - 1 < entry.startTick) continue;
      const movesAsReserve = entry.order.type === "reserve" && entry.reserveActivated;
      if (!mobileOrderTypes.has(entry.order.type) && !movesAsReserve) continue;
      if (unit.organization < 8 && ["attack", "breakout"].includes(entry.order.type)) continue;
      if (entry.routeIndex >= entry.route.length) continue;
      const to = entry.route[entry.routeIndex];
      if (to === unit.regionId) {
        entry.routeIndex += 1;
        continue;
      }
      const fromRegion = regionById.get(unit.regionId);
      const toRegion = regionById.get(to);
      if (!fromRegion || !toRegion || !fromRegion.neighbors.includes(to)) continue;
      const interdicted = interdictionZones.get(fromRegion.id)?.has(oppositeFaction(unit.faction)) || interdictionZones.get(to)?.has(oppositeFaction(unit.faction)) || false;
      if (isFuelDependent(unit) && unit.fuel < 5) {
        if (tick === Math.max(1, entry.startTick + 1)) {
          makeEvent(tick, {
            kind: "supply",
            title: "Movement halted",
            description: `${unit.shortName} cannot continue because its fuel state is critical.`,
            regionId: unit.regionId,
            unitIds: [unit.id],
            visibleTo: [unit.faction],
            severity: "critical",
            factors: ["Fuel shortage"]
          });
        }
        continue;
      }
      entry.movementBank += movementGain(state, unit, entry.order, interdicted);
      const cost = edgeMovementCost(fromRegion, toRegion, entry.order);
      if (entry.movementBank >= cost) {
        entry.movementBank -= cost;
        intents.push({ unitId: unit.id, faction: unit.faction, from: unit.regionId, to, cost, order: entry.order, interdicted });
      }
    }

    // Reconnaissance observes current and same-tick moving formations before combat.
    for (const entry of [...runtime.values()].filter((candidate) => candidate.order.type === "recon").sort((a, b) => a.unitId.localeCompare(b.unitId))) {
      const reconUnit = unitById.get(entry.unitId);
      if (!reconUnit || reconUnit.eliminated || tick - 1 < entry.startTick) continue;
      const targetRegionId = entry.order.targetRegionId;
      const targets = state.units
        .filter((candidate) => !candidate.eliminated && candidate.faction !== reconUnit.faction)
        .filter((candidate) => candidate.regionId === targetRegionId || intents.some((intent) => intent.unitId === candidate.id && (intent.from === targetRegionId || intent.to === targetRegionId)))
        .sort((a, b) => a.id.localeCompare(b.id));
      const targetRegion = regionById.get(targetRegionId);
      const weather = targetRegion ? state.weather[targetRegion.weatherZone] : "clear";
      const weatherPenalty = weather === "blizzard" ? 0.38 : weather === "mud" || weather === "rain" ? 0.18 : 0;
      const verification = Math.min(0.97, 0.42 + reconUnit.reconnaissance * 0.055 - weatherPenalty);
      if (targets.length === 0) {
        if ((reconUnit.reconnaissance >= 9 && weather === "clear") || keyedRandom(seed, state.turn, tick, entry.order.id, "empty-verification") < verification) {
          const removed = clearFalseContacts(state, reconUnit.faction, targetRegionId);
          if (removed.length > 0) {
            makeEvent(tick, {
              kind: "detection",
              title: "False contact cleared",
              description: `Reconnaissance found no formation near ${targetRegion?.name ?? targetRegionId}; the old report is discarded.`,
              regionId: targetRegionId,
              unitIds: [reconUnit.id],
              visibleTo: [reconUnit.faction],
              severity: "success",
              factors: ["Targeted reconnaissance", "No supporting evidence"]
            });
          }
        }
        continue;
      }
      for (const target of targets) {
        const movingIntent = intents.find((intent) => intent.unitId === target.id);
        const chance = Math.min(0.99, verification + (movingIntent ? 0.12 : 0) - target.concealment * 0.025);
        if (reconUnit.reconnaissance >= 9 && movingIntent && weather === "clear" || keyedRandom(seed, state.turn, tick, entry.order.id, target.id, "detect") < chance) {
          const observedRegion = movingIntent?.to ?? target.regionId;
          updateContact(state, reconUnit.faction, target, observedRegion, "air", Math.round(64 + chance * 28), movingIntent?.to);
          makeEvent(tick, {
            kind: "detection",
            title: "Moving formation detected",
            description: `Reconnaissance reports ${target.category} movement near ${targetRegion?.name ?? targetRegionId}.`,
            regionId: observedRegion,
            unitIds: [reconUnit.id, target.id],
            visibleTo: [reconUnit.faction],
            severity: "success",
            factors: ["Reconnaissance coverage", movingIntent ? "Target was moving" : "Target observed in position"]
          });
        }
      }
    }

    const consumed = new Set<string>();
    const successfulMoves = new Map<string, MovementIntent>();
    const retreatQueue: Array<{ unit: Unit; from: string; enemy: Faction }> = [];
    const edgeGroups = new Map<string, MovementIntent[]>();
    for (const intent of intents) {
      const key = [intent.from, intent.to].sort().join("|");
      const group = edgeGroups.get(key) ?? [];
      group.push(intent);
      edgeGroups.set(key, group);
    }

    const supportsFor = (faction: Faction, targetRegionId: string): Unit[] =>
      [...runtime.values()]
        .filter((entry) => entry.order.type === "support" && entry.order.faction === faction && entry.order.targetRegionId === targetRegionId && tick - 1 >= entry.startTick)
        .map((entry) => unitById.get(entry.unitId))
        .filter((unit): unit is Unit => Boolean(unit && !unit.eliminated && regionById.get(unit.regionId)?.neighbors.includes(targetRegionId)));

    const combatSide = (faction: Faction, participants: Unit[], attackingIds: Set<string>, origins: Map<string, string>, target: string): CombatSide => ({
      faction,
      units: participants.filter((unit) => unit.faction === faction),
      supportUnits: supportsFor(faction, target),
      attackingUnitIds: new Set([...attackingIds].filter((id) => unitById.get(id)?.faction === faction)),
      originByUnit: origins
    });

    for (const [edgeKey, group] of [...edgeGroups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const directions = new Set(group.map((intent) => `${intent.faction}:${intent.from}->${intent.to}`));
      const hasOpposition = group.some((left) => group.some((right) => left.faction !== right.faction && left.from === right.to && left.to === right.from));
      if (!hasOpposition || directions.size < 2) continue;
      group.forEach((intent) => consumed.add(intent.unitId));
      const participants = group.map((intent) => unitById.get(intent.unitId)).filter((unit): unit is Unit => Boolean(unit));
      const attackingIds = new Set(group.map((intent) => intent.unitId));
      const origins = new Map(group.map((intent) => [intent.unitId, intent.from]));
      const axisTarget = group.find((intent) => intent.faction === "axis")?.to ?? group[0].to;
      const result = resolveCombat(
        state,
        axisTarget,
        combatSide("axis", participants, attackingIds, origins, axisTarget),
        combatSide("soviet", participants, attackingIds, origins, axisTarget),
        true,
        seed,
        tick,
        `edge-${edgeKey}`,
        ordersByUnit
      );
      makeEvent(tick, {
        kind: "battle",
        title: "Crossing operations collide",
        description: `Opposing columns met while attempting to cross the same route. ${result.winner ? `${result.winner === "axis" ? "Axis" : "Soviet"} forces gained the initiative.` : "Both operations were checked."}`,
        regionId: axisTarget,
        unitIds: participants.map((unit) => unit.id).sort(),
        visibleTo: ["axis", "soviet"],
        severity: result.winner ? "critical" : "warning",
        factors: result.factors
      });
      for (const axisUnit of participants.filter((unit) => unit.faction === "axis")) {
        for (const target of participants.filter((unit) => unit.faction === "soviet")) updateContact(state, "axis", target, target.regionId, "battle", 92);
        void axisUnit;
      }
      for (const target of participants.filter((unit) => unit.faction === "axis")) updateContact(state, "soviet", target, target.regionId, "battle", 92);
      if (result.winner && result.breakthrough) {
        for (const intent of group.filter((candidate) => candidate.faction === result.winner)) successfulMoves.set(intent.unitId, intent);
        for (const unit of participants.filter((candidate) => candidate.faction !== result.winner)) {
          const entry = runtime.get(unit.id);
          if (entry) entry.halted = true;
          retreatQueue.push({ unit, from: unit.regionId, enemy: result.winner });
        }
      } else group.forEach((intent) => { const entry = runtime.get(intent.unitId); if (entry) entry.halted = true; });
    }

    const movingAway = new Set(intents.filter((intent) => !consumed.has(intent.unitId)).map((intent) => intent.unitId));
    const destinationGroups = new Map<string, MovementIntent[]>();
    for (const intent of intents.filter((candidate) => !consumed.has(candidate.unitId))) {
      const group = destinationGroups.get(intent.to) ?? [];
      group.push(intent);
      destinationGroups.set(intent.to, group);
    }

    for (const [destination, arrivals] of [...destinationGroups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const entrants = arrivals.map((intent) => unitById.get(intent.unitId)).filter((unit): unit is Unit => Boolean(unit && !unit.eliminated));
      const defenders = state.units.filter((unit) => !unit.eliminated && unit.regionId === destination && !movingAway.has(unit.id));
      const factions = new Set([...entrants, ...defenders].map((unit) => unit.faction));
      if (factions.size <= 1) {
        arrivals.forEach((intent) => successfulMoves.set(intent.unitId, intent));
        continue;
      }
      arrivals.forEach((intent) => consumed.add(intent.unitId));
      const participants = [...entrants, ...defenders].sort((a, b) => a.id.localeCompare(b.id));
      const attackingIds = new Set(arrivals.map((intent) => intent.unitId));
      const origins = new Map(arrivals.map((intent) => [intent.unitId, intent.from]));
      const meeting = defenders.length === 0 || defenders.every((unit) => mobileOrderTypes.has(ordersByUnit.get(unit.id)?.type ?? "move"));
      const result = resolveCombat(
        state,
        destination,
        combatSide("axis", participants, attackingIds, origins, destination),
        combatSide("soviet", participants, attackingIds, origins, destination),
        meeting,
        seed,
        tick,
        `region-${destination}`,
        ordersByUnit
      );
      makeEvent(tick, {
        kind: "battle",
        title: meeting ? "Meeting engagement" : "Assault on prepared positions",
        description: result.winner
          ? `${result.winner === "axis" ? "Axis" : "Soviet"} forces ${result.breakthrough ? "achieved a breakthrough" : "won the engagement"} at ${regionById.get(destination)?.name ?? destination}.`
          : `Fighting at ${regionById.get(destination)?.name ?? destination} ended without a decisive result.`,
        regionId: destination,
        unitIds: participants.map((unit) => unit.id),
        visibleTo: ["axis", "soviet"],
        severity: result.winner ? "critical" : "warning",
        factors: result.factors
      });
      for (const target of participants.filter((unit) => unit.faction === "soviet")) updateContact(state, "axis", target, destination, "battle", 94);
      for (const target of participants.filter((unit) => unit.faction === "axis")) updateContact(state, "soviet", target, destination, "battle", 94);
      if (result.winner) {
        arrivals.filter((intent) => intent.faction === result.winner).forEach((intent) => successfulMoves.set(intent.unitId, intent));
        arrivals.filter((intent) => intent.faction !== result.winner).forEach((intent) => { const entry = runtime.get(intent.unitId); if (entry) entry.halted = true; });
        defenders.filter((unit) => unit.faction !== result.winner).forEach((unit) => retreatQueue.push({ unit, from: destination, enemy: result.winner! }));
      } else arrivals.forEach((intent) => { const entry = runtime.get(intent.unitId); if (entry) entry.halted = true; });
    }

    for (const intent of intents) {
      if (!consumed.has(intent.unitId) && !destinationGroups.has(intent.to)) successfulMoves.set(intent.unitId, intent);
      // destinationGroups with no opposition were already marked successful.
    }

    const oldLocations = new Map(state.units.map((unit) => [unit.id, unit.regionId]));
    for (const [unitId, intent] of [...successfulMoves.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const unit = unitById.get(unitId);
      const from = regionById.get(intent.from);
      const to = regionById.get(intent.to);
      const entry = runtime.get(unitId);
      if (!unit || unit.eliminated || !from || !to || !entry) continue;
      unit.regionId = intent.to;
      entry.routeIndex = Math.min(entry.route.length, entry.routeIndex + 1);
      consumeMovement(unit, entry.order, from, to, intent.interdicted);
      makeEvent(tick, {
        kind: "movement",
        title: intent.order.type === "withdraw" ? "Withdrawal movement" : intent.order.type === "redeploy" ? "Strategic redeployment" : "Formation advanced",
        description: `${unit.shortName} moved from ${from.name} to ${to.name}${intent.interdicted ? " under air interdiction" : ""}.`,
        regionId: to.id,
        unitIds: [unit.id],
        visibleTo: movementVisibility(state, unit),
        severity: intent.interdicted ? "warning" : "info",
        factors: intent.interdicted ? ["Air interdiction delayed movement"] : undefined
      });
    }

    // A withdrawal may escape an assault but still suffer a detected pursuit/rear-guard action.
    for (const intent of [...successfulMoves.values()].filter((candidate) => candidate.order.type === "withdraw")) {
      const withdrawing = unitById.get(intent.unitId);
      const pursuer = [...successfulMoves.values()].find((candidate) => candidate.faction !== intent.faction && candidate.to === intent.from);
      const pursuerUnit = pursuer ? unitById.get(pursuer.unitId) : undefined;
      if (!withdrawing || !pursuer || !pursuerUnit) continue;
      const detected = pursuer.order.posture === "aggressive" || pursuer.order.posture === "breakthrough" || keyedRandom(seed, state.turn, tick, intent.unitId, pursuer.unitId, "pursuit") < 0.48;
      if (!detected) continue;
      withdrawing.strength = clamp(withdrawing.strength - 2);
      withdrawing.organization = clamp(withdrawing.organization - 7);
      makeEvent(tick, {
        kind: "retreat",
        title: "Rear guard engaged",
        description: `${pursuerUnit.shortName} detected the withdrawal and inflicted losses on ${withdrawing.shortName}, but could not move a second region this tick.`,
        regionId: intent.from,
        unitIds: [pursuerUnit.id, withdrawing.id],
        visibleTo: ["axis", "soviet"],
        severity: "warning",
        factors: ["Withdrawal detected", "Pursuit limited by operational cohesion"]
      });
    }

    for (const queued of retreatQueue.sort((a, b) => a.unit.id.localeCompare(b.unit.id))) {
      if (queued.unit.eliminated) continue;
      const destination = chooseRetreat(state, queued.unit, queued.from, queued.enemy);
      if (destination) {
        queued.unit.regionId = destination;
        queued.unit.organization = clamp(queued.unit.organization - 5);
        queued.unit.entrenchment = 0;
        makeEvent(tick, {
          kind: "retreat",
          title: "Formation retreats",
          description: `${queued.unit.shortName} withdrew toward ${regionById.get(destination)?.name ?? destination}.`,
          regionId: destination,
          unitIds: [queued.unit.id],
          visibleTo: ["axis", "soviet"],
          severity: "warning",
          factors: ["Retreat route selected toward friendly supply"]
        });
      } else {
        queued.unit.eliminated = true;
        queued.unit.strength = clamp(queued.unit.strength - Math.max(8, Math.round(queued.unit.strength * 0.35)));
        queued.unit.organization = 0;
        makeEvent(tick, {
          kind: "retreat",
          title: "Formation surrenders",
          description: `${queued.unit.shortName} had no legal retreat route and ceased organized resistance.`,
          regionId: queued.from,
          unitIds: [queued.unit.id],
          visibleTo: ["axis", "soviet"],
          severity: "critical",
          factors: ["No friendly retreat route", "Organization collapsed"]
        });
      }
    }

    // Loss limits stop subsequent ticks, while allowing the formation to finish
    // the engagement and occupy/retreat from the ground just contested.
    for (const entry of [...runtime.values()].sort((a, b) => a.unitId.localeCompare(b.unitId))) {
      const unit = unitById.get(entry.unitId);
      if (!unit || unit.eliminated || entry.lossHaltReported) continue;
      const cumulativeLoss = Math.max(0, entry.startingStrength - unit.strength);
      const threshold = Math.max(0, Math.min(100, entry.order.haltLossThreshold));
      const lossLimit = entry.startingStrength * (threshold / 100);
      if (cumulativeLoss <= 0 || cumulativeLoss < lossLimit) continue;
      entry.halted = true;
      entry.lossHaltReported = true;
      makeEvent(tick, {
        kind: "command",
        title: "Loss limit reached",
        description: `${unit.shortName} has halted further operations after losing ${cumulativeLoss} strength points this turn.`,
        regionId: unit.regionId,
        unitIds: [unit.id],
        visibleTo: [unit.faction],
        severity: "warning",
        factors: [`Halt threshold: ${threshold}%`, "Cumulative turn losses"]
      });
    }

    // Control changes only after all movement and retreats have been applied.
    for (const region of [...state.regions].sort((a, b) => a.id.localeCompare(b.id))) {
      const occupiers = state.units.filter((unit) => !unit.eliminated && unit.regionId === region.id);
      const factions = new Set(occupiers.map((unit) => unit.faction));
      if (factions.size !== 1) continue;
      const controller = occupiers[0].faction;
      if (controller !== region.controller) {
        const previous = region.controller;
        region.controller = controller;
        makeEvent(tick, {
          kind: "control",
          title: `${region.name} changes hands`,
          description: `${controller === "axis" ? "Axis" : "Soviet"} forces took control of ${region.name}.`,
          regionId: region.id,
          unitIds: occupiers.map((unit) => unit.id).sort(),
          visibleTo: ["axis", "soviet"],
          severity: region.victoryPoints > 0 || region.supplyHub ? "critical" : "info",
          factors: previous !== controller ? [region.supplyHub ? "Supply hub contested" : "Operational control changed"] : undefined
        });
      }
    }

    const previousSupply = { ...state.supply };
    state = updateSupply(state);
    for (const unit of state.units.filter((candidate) => !candidate.eliminated)) {
      if (state.supply[unit.id] === "cut-off" && previousSupply[unit.id] !== "cut-off") {
        makeEvent(tick, {
          kind: "supply",
          title: "Formation encircled",
          description: `${unit.shortName} can no longer trace a route to a functioning supply hub.`,
          regionId: unit.regionId,
          unitIds: [unit.id],
          visibleTo: [unit.faction, oppositeFaction(unit.faction)],
          severity: "critical",
          factors: ["Final supply route severed"]
        });
      }
      if (state.supply[unit.id] !== "cut-off" && previousSupply[unit.id] === "cut-off") {
        makeEvent(tick, {
          kind: "supply",
          title: "Supply route restored",
          description: `${unit.shortName} has re-established a route to friendly supply.`,
          regionId: unit.regionId,
          unitIds: [unit.id],
          visibleTo: [unit.faction],
          severity: "success",
          factors: [ordersByUnit.get(unit.id)?.type === "breakout" ? "Breakout succeeded" : "Friendly corridor reopened"]
        });
      }
    }

    for (const entry of [...runtime.values()].filter((candidate) => candidate.order.type === "reserve" && !candidate.reserveTriggered && !candidate.reserveFailed)) {
      if (!reserveTriggerSatisfied(state, entry)) continue;
      const unit = state.units.find((candidate) => candidate.id === entry.unitId);
      if (!unit) continue;
      entry.reserveTriggered = true;
      entry.reserveReadyTick = tick + 1 + commanderDelay(state, unit);
      makeEvent(tick, {
        kind: "reserve",
        title: "Reserve trigger received",
        description: `${unit.shortName} has been ordered to prepare for commitment.`,
        regionId: unit.regionId,
        unitIds: [unit.id],
        visibleTo: [unit.faction],
        severity: "warning",
        factors: [`Trigger: ${entry.order.reserveTrigger ?? "adjacent enemy"}`, "Activation begins on a later tick"]
      });
    }

    state.eventLog = [...inputState.eventLog, ...allTurnEvents];
    const tickEvents = allTurnEvents.slice(tickEventStart);
    snapshots.push({ tick, label: `Resolution tick ${tick}`, state: clone(state), events: clone(tickEvents) });
    void oldLocations;
  }

  decayUnobservedIntel(state);
  for (const unit of state.units.filter((candidate) => !candidate.eliminated)) {
    const order = ordersByUnit.get(unit.id);
    const supply = state.supply[unit.id] ?? "supplied";
    const operatedAggressively = order && ["attack", "breakout", "redeploy"].includes(order.type);
    if (!operatedAggressively && supply !== "critical" && supply !== "cut-off") {
      unit.organization = clamp(unit.organization + (supply === "full" || supply === "supplied" ? 6 : 2));
      unit.fatigue = clamp(unit.fatigue - 5);
    }
    if ((supply === "full" || supply === "supplied") && unit.strength < 92 && state.resources[unit.faction].replacements > 0) {
      const replacement = Math.min(2, 92 - unit.strength, state.resources[unit.faction].replacements);
      unit.strength = clamp(unit.strength + replacement);
      state.resources[unit.faction].replacements -= replacement;
    }
  }

  const losses = {
    axis: Math.max(0, startingStrength.axis - state.units.filter((unit) => unit.faction === "axis").reduce((sum, unit) => sum + unit.strength, 0)),
    soviet: Math.max(0, startingStrength.soviet - state.units.filter((unit) => unit.faction === "soviet").reduce((sum, unit) => sum + unit.strength, 0))
  };
  const controlledVp = (faction: Faction) => state.regions.filter((region) => region.controller === faction).reduce((sum, region) => sum + region.victoryPoints, 0);
  let axisScore = controlledVp("axis") * 2 + losses.soviet - Math.round(losses.axis * 0.55);
  let sovietScore = controlledVp("soviet") * 2 + losses.axis - Math.round(losses.soviet * 0.45);
  if (state.regions.find((region) => region.id === "smolensk")?.controller === "axis") axisScore += 24;
  else sovietScore += 16;
  if (state.units.some((unit) => unit.faction === "axis" && state.supply[unit.id] === "cut-off")) sovietScore += 10;
  state.resources.axis.score = axisScore;
  state.resources.soviet.score = sovietScore;
  state.victory.axisScore = axisScore;
  state.victory.sovietScore = sovietScore;

  if (state.turn >= scenario.maximumTurns) {
    state.victory.winner = axisScore === sovietScore ? "draw" : axisScore > sovietScore ? "axis" : "soviet";
    state.victory.reason = axisScore === sovietScore
      ? "The operation ended without a decisive operational advantage."
      : axisScore > sovietScore
        ? "Axis forces achieved the stronger combination of objectives, losses, and supply continuity."
        : "Soviet forces delayed the advance and preserved the stronger operational position.";
    state.phase = "complete";
  } else {
    state.phase = "planning";
    state.turn += 1;
    const date = new Date(`${state.date}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + scenario.turnLengthDays);
    state.date = date.toISOString().slice(0, 10);
    state.activePlanningFaction = state.mode === "local" ? "axis" : state.humanFaction;
  }
  state.weather = clone(scenario.weatherPattern[(state.turn - 1) % scenario.weatherPattern.length] ?? state.weather);
  state.orders = { axis: [], soviet: [] };

  const buildReport = (faction: Faction): TurnReport => {
    const enemy = oppositeFaction(faction);
    const territoryGained = state.regions
      .filter((region) => startingControllers.get(region.id) !== faction && region.controller === faction)
      .map((region) => region.name);
    const territoryLost = state.regions
      .filter((region) => startingControllers.get(region.id) === faction && region.controller !== faction)
      .map((region) => region.name);
    const visibleEvents = allTurnEvents.filter((event) => event.visibleTo.includes(faction));
    const newIntel = visibleEvents.filter((event) => event.kind === "detection").map((event) => event.description);
    const supplyWarnings = state.units
      .filter((unit) => unit.faction === faction && !unit.eliminated && ["low", "critical", "cut-off"].includes(state.supply[unit.id]))
      .map((unit) => `${unit.shortName}: ${state.supply[unit.id]}`);
    const commanderNotes = visibleEvents.filter((event) => event.kind === "command" || event.kind === "reserve").map((event) => event.description);
    const score = faction === "axis" ? axisScore : sovietScore;
    const previousScore = startingScores[faction];
    const friendlyLoss = losses[faction];
    const enemyLoss = losses[enemy];
    return {
      faction,
      headline: territoryGained.length > territoryLost.length ? "Operational gains secured" : territoryLost.length > territoryGained.length ? "The line has contracted" : "The front remains contested",
      summary: `${territoryGained.length} region${territoryGained.length === 1 ? "" : "s"} gained, ${territoryLost.length} lost; ${friendlyLoss} strength points lost.`,
      territoryGained,
      territoryLost,
      friendlyLosses: friendlyLoss,
      estimatedEnemyLosses: `${Math.max(0, enemyLoss - 3)}–${enemyLoss + 4} strength points`,
      majorEvents: visibleEvents.filter((event) => event.severity === "critical" || event.kind === "battle").slice(0, 8),
      supplyWarnings,
      newIntel,
      commanderNotes,
      scoreDelta: score - previousScore
    };
  };

  const reports = { axis: buildReport("axis"), soviet: buildReport("soviet") };
  state.lastReport = clone(reports);
  state.eventLog = [...inputState.eventLog, ...allTurnEvents];
  return { finalState: state, snapshots, reports, seed };
}
