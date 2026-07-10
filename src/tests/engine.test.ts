import { describe, expect, it } from "vitest";
import { generateAIOrders } from "../game/ai";
import {
  canonicalStringify,
  createFactionView,
  createInitialState,
  decayIntel,
  resolveTurn,
  traceSupply,
  updateSupply,
  validateOrders
} from "../game/engine";
import { deserialize, serialize } from "../game/persistence";
import type { Commander, Faction, GameState, IntelContact, Order, Region, Scenario, Unit, UnitCategory } from "../game/types";
import { smolenskScenario } from "../data/smolensk";

const polygon = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 }
];

const region = (
  id: string,
  neighbors: string[],
  controller: Faction,
  overrides: Partial<Region> = {}
): Region => ({
  id,
  name: id.toUpperCase(),
  polygon,
  center: { x: id.charCodeAt(0) * 2, y: 10 },
  neighbors,
  controller,
  terrain: "clear",
  weatherZone: "central",
  roadLevel: 1,
  railLevel: 1,
  railOwner: controller,
  cityLevel: 0,
  supplyHub: false,
  victoryPoints: 0,
  riverEdges: [],
  fortificationLevel: 0,
  capacity: 4,
  ...overrides
});

const baseRegions = (): Region[] => [
  region("a", ["b", "e"], "axis", { supplyHub: true, victoryPoints: 1 }),
  region("b", ["a", "c", "e"], "axis"),
  region("c", ["b", "d", "f"], "soviet"),
  region("d", ["c", "f"], "soviet", { supplyHub: true, victoryPoints: 3, cityLevel: 2 }),
  region("e", ["a", "b", "f"], "axis"),
  region("f", ["e", "c", "d"], "axis")
];

const commanders: Commander[] = [
  { id: "axis-c", name: "Axis Commander", faction: "axis", rank: "General", commandCapacity: 20, planning: 8, initiative: 8, offense: 8, defense: 7, logistics: 7, adaptability: 8, caution: 4, traits: [], experience: 70 },
  { id: "soviet-c", name: "Soviet Commander", faction: "soviet", rank: "General", commandCapacity: 20, planning: 7, initiative: 7, offense: 7, defense: 8, logistics: 7, adaptability: 7, caution: 6, traits: [], experience: 70 }
];

const unit = (
  id: string,
  faction: Faction,
  regionId: string,
  category: UnitCategory = "infantry",
  overrides: Partial<Unit> = {}
): Unit => ({
  id,
  name: id,
  shortName: id,
  faction,
  category,
  regionId,
  strength: 85,
  organization: 78,
  morale: 76,
  fatigue: 8,
  experience: 65,
  supply: 85,
  fuel: 80,
  mobility: 10,
  armor: category === "tank" || category === "panzer" ? 8 : 0,
  antiArmor: 4,
  firepower: 8,
  defense: 8,
  reconnaissance: category === "recon" ? 10 : 4,
  entrenchment: 8,
  concealment: 4,
  commandCost: 1,
  commanderId: faction === "axis" ? "axis-c" : "soviet-c",
  statusEffects: [],
  ...overrides
});

let fixtureIndex = 0;
function fixture(units: Unit[], mutateRegions?: (regions: Region[]) => void, maximumTurns = 3): GameState {
  const regions = baseRegions();
  mutateRegions?.(regions);
  const scenario: Scenario = {
    id: `engine-fixture-${fixtureIndex++}`,
    name: "Engine fixture",
    subtitle: "Tests",
    description: "Deterministic fixture",
    startDate: "1941-07-10",
    turnLengthDays: 3,
    maximumTurns,
    briefing: { axis: "", soviet: "" },
    objectives: { axis: [], soviet: [] },
    regions,
    units,
    commanders: structuredClone(commanders),
    initialIntel: { axis: [], soviet: [] },
    weatherPattern: [
      { north: "clear", central: "clear", south: "clear" },
      { north: "rain", central: "rain", south: "clear" }
    ]
  };
  const state = createInitialState(scenario, "single", "axis", 41);
  state.phase = "planning";
  return state;
}

function order(
  id: string,
  faction: Faction,
  unitId: string,
  type: Order["type"],
  path: string[],
  targetRegionId = path.at(-1) ?? path[0],
  overrides: Partial<Order> = {}
): Order {
  return {
    id,
    faction,
    unitIds: unitId ? [unitId] : [],
    type,
    path,
    targetRegionId,
    posture: "balanced",
    delay: 0,
    supplyPriority: "normal",
    requestAirSupport: false,
    maintainCohesion: true,
    haltLossThreshold: 30,
    ...overrides
  };
}

const findUnit = (state: GameState, id: string) => state.units.find((candidate) => candidate.id === id)!;
const turnEvents = (state: GameState) => state.eventLog.filter((event) => event.id.startsWith("turn-1-"));

describe("deterministic simultaneous resolver", () => {
  it("creates one meeting engagement when opponents enter the same empty region", () => {
    const state = fixture([unit("axis-1", "axis", "a"), unit("soviet-1", "soviet", "c")]);
    const result = resolveTurn(
      state,
      [order("a-to-b", "axis", "axis-1", "attack", ["a", "b"])],
      [order("s-to-b", "soviet", "soviet-1", "attack", ["c", "b"])],
      7
    );
    const meetings = turnEvents(result.finalState).filter((event) => event.title === "Meeting engagement");
    expect(meetings).toHaveLength(1);
    expect(meetings[0].unitIds).toEqual(["axis-1", "soviet-1"]);
  });

  it("lets a defender withdraw while an attacker occupies the vacated objective", () => {
    const state = fixture([unit("axis-1", "axis", "b"), unit("soviet-1", "soviet", "c")]);
    const result = resolveTurn(
      state,
      [order("attack-c", "axis", "axis-1", "attack", ["b", "c"], "c", { posture: "aggressive" })],
      [order("withdraw-d", "soviet", "soviet-1", "withdraw", ["c", "d"])],
      9
    );
    expect(findUnit(result.finalState, "axis-1").regionId).toBe("c");
    expect(findUnit(result.finalState, "soviet-1").regionId).toBe("d");
    expect(turnEvents(result.finalState).some((event) => event.title === "Rear guard engaged")).toBe(true);
  });

  it("resolves opposite movement across one edge as a crossing engagement", () => {
    const state = fixture([unit("axis-1", "axis", "b"), unit("soviet-1", "soviet", "c")]);
    const result = resolveTurn(
      state,
      [order("axis-cross", "axis", "axis-1", "attack", ["b", "c"])],
      [order("soviet-cross", "soviet", "soviet-1", "attack", ["c", "b"])],
      11
    );
    expect(turnEvents(result.finalState).some((event) => event.title === "Crossing operations collide")).toBe(true);
    expect([findUnit(result.finalState, "axis-1").regionId, findUnit(result.finalState, "soviet-1").regionId]).not.toEqual(["c", "b"]);
  });

  it("activates a reserve on the tick after its objective is breached", () => {
    const state = fixture([unit("axis-1", "axis", "b"), unit("reserve", "soviet", "d")]);
    const result = resolveTurn(
      state,
      [order("breach", "axis", "axis-1", "attack", ["b", "c"])],
      [order("reserve", "soviet", "reserve", "reserve", ["d", "c"], "c", { reserveTrigger: "objective-lost" })],
      13
    );
    const triggered = turnEvents(result.finalState).find((event) => event.title === "Reserve trigger received");
    const activated = turnEvents(result.finalState).find((event) => event.title === "Reserve activated");
    expect(triggered?.tick).toBe(1);
    expect(activated?.tick).toBeGreaterThan(triggered?.tick ?? 99);
  });

  it("records a reserve activation failure when a mobile reserve has no fuel", () => {
    const state = fixture([unit("axis-1", "axis", "b"), unit("reserve", "soviet", "d", "tank", { fuel: 0 })]);
    const result = resolveTurn(
      state,
      [order("breach", "axis", "axis-1", "attack", ["b", "c"])],
      [order("reserve", "soviet", "reserve", "reserve", ["d", "c"], "c", { reserveTrigger: "objective-lost" })],
      15
    );
    expect(turnEvents(result.finalState).some((event) => event.title === "Reserve failed to move" && event.factors?.includes("Fuel shortage"))).toBe(true);
    expect(findUnit(result.finalState, "reserve").regionId).toBe("d");
  });

  it("marks a formation encircled when its final hub is captured", () => {
    const state = fixture([unit("axis-1", "axis", "f"), unit("pocket", "soviet", "c")]);
    const result = resolveTurn(state, [order("take-hub", "axis", "axis-1", "attack", ["f", "d"])], [], 17);
    expect(result.finalState.supply.pocket).toBe("cut-off");
    expect(findUnit(result.finalState, "pocket").statusEffects).toContain("encircled");
    expect(turnEvents(result.finalState).some((event) => event.title === "Formation encircled")).toBe(true);
  });

  it("allows a strong encircled formation to break out and restore supply", () => {
    const state = fixture(
      [
        unit("breakout", "soviet", "c", "guards", { strength: 100, organization: 100, morale: 95, firepower: 22, defense: 16, mobility: 12, concealment: 2 }),
        unit("screen", "axis", "d", "infantry", { strength: 18, organization: 18, morale: 35, firepower: 2, defense: 2 })
      ],
      (regions) => {
        regions.find((candidate) => candidate.id === "d")!.controller = "axis";
        regions.find((candidate) => candidate.id === "d")!.railOwner = "soviet";
      }
    );
    const encircled = updateSupply(state);
    expect(encircled.supply.breakout).toBe("cut-off");
    const result = resolveTurn(
      encircled,
      [],
      [order("breakout", "soviet", "breakout", "breakout", ["c", "d"], "d", { posture: "breakthrough" })],
      19
    );
    expect(findUnit(result.finalState, "breakout").regionId).toBe("d");
    expect(result.finalState.supply.breakout).not.toBe("cut-off");
  });

  it("lets high-quality reconnaissance detect a moving formation", () => {
    const state = fixture([unit("recon", "axis", "a", "recon"), unit("target", "soviet", "c", "motorized", { concealment: 0 })]);
    const result = resolveTurn(
      state,
      [order("recon-b", "axis", "recon", "recon", ["a", "b"], "b")],
      [order("target-b", "soviet", "target", "move", ["c", "b"])],
      21
    );
    const contact = result.finalState.intel.axis.find((candidate) => candidate.suspectedUnitId === "target");
    expect(contact?.confidence).toBeGreaterThan(60);
    expect(contact?.estimatedDirection).toBe("b");
    expect(turnEvents(result.finalState).some((event) => event.title === "Moving formation detected")).toBe(true);
  });

  it("decays stale intelligence through confidence states", () => {
    const contact: IntelContact = {
      contactId: "old",
      suspectedUnitId: "target",
      regionId: "c",
      lastObservedTurn: 0,
      confidence: 74,
      estimatedStrengthMin: 50,
      estimatedStrengthMax: 70,
      estimatedType: "tank",
      source: "air",
      isFalseContact: false,
      state: "identified"
    };
    const once = decayIntel([contact]);
    const fourTurns = decayIntel([contact], 4);
    expect(once[0].confidence).toBe(63);
    expect(once[0].estimatedStrengthMin).toBeLessThan(contact.estimatedStrengthMin);
    expect(fourTurns[0].estimatedType).toBeUndefined();
    expect(fourTurns[0].state).toBe("unconfirmed");
  });

  it("removes a false contact after reliable verification of an empty region", () => {
    const state = fixture([unit("recon", "axis", "a", "recon")]);
    state.intel.axis.push({
      contactId: "false-b",
      regionId: "b",
      lastObservedTurn: 0,
      confidence: 44,
      estimatedStrengthMin: 30,
      estimatedStrengthMax: 70,
      source: "radio",
      isFalseContact: true,
      state: "unconfirmed"
    });
    const result = resolveTurn(state, [order("verify", "axis", "recon", "recon", ["a", "b"], "b")], [], 23);
    expect(result.finalState.intel.axis.some((contact) => contact.contactId === "false-b")).toBe(false);
    expect(turnEvents(result.finalState).some((event) => event.title === "False contact cleared")).toBe(true);
  });

  it("delays a river crossing relative to an equivalent clear route", () => {
    const state = fixture(
      [unit("clear", "axis", "a", "infantry", { mobility: 3 }), unit("river", "axis", "e", "infantry", { mobility: 3 })],
      (regions) => {
        regions.find((candidate) => candidate.id === "e")!.riverEdges = ["f"];
        regions.find((candidate) => candidate.id === "f")!.riverEdges = ["e"];
      }
    );
    const result = resolveTurn(
      state,
      [order("clear", "axis", "clear", "move", ["a", "b"]), order("river", "axis", "river", "move", ["e", "f"])],
      [],
      25
    );
    const clearTick = turnEvents(result.finalState).find((event) => event.kind === "movement" && event.unitIds.includes("clear"))?.tick;
    const riverTick = turnEvents(result.finalState).find((event) => event.kind === "movement" && event.unitIds.includes("river"))?.tick;
    expect(riverTick).toBeGreaterThan(clearTick ?? 99);
  });

  it("slows motorized formations more than infantry in mud", () => {
    const state = fixture([unit("foot", "axis", "a", "infantry", { mobility: 4 }), unit("motor", "axis", "a", "motorized", { mobility: 4 })]);
    state.weather.central = "mud";
    const result = resolveTurn(
      state,
      [order("foot", "axis", "foot", "move", ["a", "b"]), order("motor", "axis", "motor", "move", ["a", "b"])],
      [],
      27
    );
    const footTick = turnEvents(result.finalState).find((event) => event.kind === "movement" && event.unitIds.includes("foot"))?.tick;
    const motorTick = turnEvents(result.finalState).find((event) => event.kind === "movement" && event.unitIds.includes("motor"))?.tick;
    expect(motorTick).toBeGreaterThan(footTick ?? 99);
  });

  it("uses supply priority to change operational movement tempo", () => {
    const state = fixture([
      unit("priority-low", "axis", "a", "infantry", { mobility: 2.7 }),
      unit("priority-critical", "axis", "a", "infantry", { mobility: 2.7 })
    ]);
    const result = resolveTurn(
      state,
      [
        order("priority-low", "axis", "priority-low", "move", ["a", "b"], "b", { supplyPriority: "low" }),
        order("priority-critical", "axis", "priority-critical", "move", ["a", "b"], "b", { supplyPriority: "critical" })
      ],
      [],
      28
    );
    const lowTick = turnEvents(result.finalState).find((event) => event.kind === "movement" && event.unitIds.includes("priority-low"))?.tick;
    const criticalTick = turnEvents(result.finalState).find((event) => event.kind === "movement" && event.unitIds.includes("priority-critical"))?.tick;
    expect(criticalTick).toBe(1);
    expect(lowTick).toBeGreaterThan(criticalTick ?? 99);
  });

  it("spends air points when support is granted and grounds requested support in a blizzard", () => {
    const state = fixture([
      unit("air-attacker", "axis", "b", "infantry", { strength: 100, organization: 95, morale: 90, firepower: 24 }),
      unit("air-defender", "soviet", "c", "infantry", { strength: 55, organization: 60, defense: 6, firepower: 5 })
    ]);
    const attack = order("air-attack", "axis", "air-attacker", "attack", ["b", "c"], "c", { requestAirSupport: true });
    const startingAir = state.resources.axis.air;
    const supported = resolveTurn(state, [attack], [], 30);
    const supportedBattle = turnEvents(supported.finalState).find((event) => event.kind === "battle");
    expect(supported.finalState.resources.axis.air).toBe(startingAir - 1);
    expect(supportedBattle?.factors?.some((factor) => factor.includes("Axis air support committed"))).toBe(true);

    const blizzardState = structuredClone(state);
    blizzardState.weather.central = "blizzard";
    const grounded = resolveTurn(blizzardState, [attack], [], 30);
    const groundedBattle = turnEvents(grounded.finalState).find((event) => event.kind === "battle");
    expect(grounded.finalState.resources.axis.air).toBe(startingAir);
    expect(groundedBattle?.factors).toContain("Axis air support grounded by blizzard");
  });

  it("halts later movement after cumulative turn losses reach the order threshold", () => {
    const state = fixture([
      unit("loss-limited", "axis", "a", "infantry", {
        strength: 30,
        organization: 100,
        morale: 100,
        firepower: 100,
        defense: 20,
        mobility: 10
      }),
      unit("screen", "soviet", "b", "infantry", {
        strength: 8,
        organization: 20,
        morale: 20,
        firepower: 1,
        defense: 1
      })
    ]);
    const cautiousLimit = order("loss-limit", "axis", "loss-limited", "attack", ["a", "b", "c"], "c", { haltLossThreshold: 10 });
    const permissiveLimit = { ...cautiousLimit, id: "loss-limit-high", haltLossThreshold: 70 };

    const halted = resolveTurn(state, [cautiousLimit], [], 32);
    const continued = resolveTurn(state, [permissiveLimit], [], 32);

    expect(turnEvents(halted.finalState).some((event) => event.title === "Loss limit reached" && event.unitIds.includes("loss-limited"))).toBe(true);
    expect(findUnit(halted.finalState, "loss-limited").regionId).toBe("b");
    expect(findUnit(continued.finalState, "loss-limited").regionId).toBe("c");
  });

  it("creates an execution delay when a commander is over capacity", () => {
    const state = fixture([unit("axis-1", "axis", "a", "infantry", { commandCost: 3 })]);
    state.commanders.find((commander) => commander.id === "axis-c")!.commandCapacity = 1;
    const result = resolveTurn(state, [order("move", "axis", "axis-1", "move", ["a", "b"])], [], 29);
    const commandEvent = turnEvents(result.finalState).find((event) => event.title === "Command delay");
    const movementEvent = turnEvents(result.finalState).find((event) => event.kind === "movement" && event.unitIds.includes("axis-1"));
    expect(commandEvent?.factors).toContain("Commander over command capacity");
    expect(movementEvent?.tick).toBeGreaterThan(1);
  });

  it("delays strategic redeployment under air interdiction", () => {
    const state = fixture([unit("rail", "axis", "a", "infantry", { mobility: 2 })]);
    const redeploy = order("rail", "axis", "rail", "redeploy", ["a", "b"]);
    const baseline = resolveTurn(state, [redeploy], [], 31);
    const interdicted = resolveTurn(
      state,
      [redeploy],
      [order("interdict", "soviet", "", "interdict", [], "b")],
      31
    );
    const baselineTick = turnEvents(baseline.finalState).find((event) => event.kind === "movement" && event.unitIds.includes("rail"))?.tick;
    const interdictedTick = turnEvents(interdicted.finalState).find((event) => event.kind === "movement" && event.unitIds.includes("rail"))?.tick;
    expect(interdictedTick).toBeGreaterThan(baselineTick ?? 99);
  });

  it("does not recover organization while critically undersupplied", () => {
    const state = fixture([unit("isolated", "axis", "a", "infantry", { organization: 44 })], (regions) => {
      for (const candidate of regions) if (candidate.controller === "axis") candidate.supplyHub = false;
    });
    const supplied = updateSupply(state);
    expect(supplied.supply.isolated).toBe("cut-off");
    const startingOrganization = findUnit(supplied, "isolated").organization;
    const result = resolveTurn(supplied, [], [], 33);
    expect(findUnit(result.finalState, "isolated").organization).toBeLessThanOrEqual(startingOrganization);
  });

  it("round-trips the complete game state through a checksummed JSON save", () => {
    const state = fixture([unit("axis-1", "axis", "a"), unit("soviet-1", "soviet", "d")]);
    state.orders.axis = [order("move", "axis", "axis-1", "move", ["a", "b"])];
    const saved = serialize(state);
    expect(deserialize(saved)).toEqual(state);
    expect(() => deserialize(saved.replace("engine-fixture", "tampered-fixture"))).toThrow(/checksum/i);
  });

  it("returns identical results for the same seed regardless of order-array permutation", () => {
    const state = fixture([unit("axis-1", "axis", "a"), unit("axis-2", "axis", "e"), unit("soviet-1", "soviet", "d")]);
    const axisOrders = [order("one", "axis", "axis-1", "move", ["a", "b"]), order("two", "axis", "axis-2", "move", ["e", "f"])];
    const first = resolveTurn(state, axisOrders, [], 35);
    const second = resolveTurn(state, [...axisOrders].reverse(), [], 35);
    expect(canonicalStringify(first)).toBe(canonicalStringify(second));
  });

  it("AI planning is invariant to hidden enemy positions and opponent orders", () => {
    const stateA = fixture([unit("axis-1", "axis", "a"), unit("soviet-1", "soviet", "c")]);
    const stateB = structuredClone(stateA);
    findUnit(stateB, "soviet-1").regionId = "d";
    stateB.orders.soviet = [order("hidden", "soviet", "soviet-1", "attack", ["d", "c"])];
    const viewA = createFactionView(stateA, "axis");
    const viewB = createFactionView(stateB, "axis");
    expect(viewA).toEqual(viewB);
    expect(generateAIOrders(viewA, 37)).toEqual(generateAIOrders(viewB, 37));
  });
});

describe("engine validation and logistics invariants", () => {
  it("projects false reports as ordinary contacts without exposing hidden truth", () => {
    const state = createInitialState(smolenskScenario, "single", "axis", 19410710);
    const falseReport = state.intel.axis.find((contact) => contact.isFalseContact)!;
    const projected = createFactionView(state, "axis").contacts.find((contact) => contact.contactId === falseReport.contactId)!;
    expect(projected).toBeDefined();
    expect(projected.isFalseContact).toBe(false);
    expect(projected).not.toHaveProperty("suspectedUnitId");
  });

  it("rejects disconnected and conflicting orders", () => {
    const state = fixture([unit("axis-1", "axis", "a")]);
    const invalid = order("invalid", "axis", "axis-1", "move", ["a", "d"]);
    const duplicate = order("duplicate", "axis", "axis-1", "defend", ["a"]);
    const result = validateOrders([invalid, duplicate], state);
    expect(result.valid).toBe(false);
    expect(result.impossible.some((message) => /disconnected|conflicting/.test(message))).toBe(true);
  });

  it("returns an explicit path and cost for supplied units", () => {
    const state = fixture([unit("axis-1", "axis", "b")]);
    const trace = traceSupply(state, "axis", "b");
    expect(trace.supplied).toBe(true);
    expect(trace.path[0]).toBe("b");
    expect(trace.path.at(-1)).toBe("a");
    expect(trace.cost).toBeGreaterThan(0);
  });

  it("runs the complete Smolensk scenario AI-versus-AI to a terminal result", () => {
    let state = createInitialState(smolenskScenario, "single", "axis", 19410710);
    state.phase = "planning";
    let resolvedTurns = 0;
    while (state.phase !== "complete" && resolvedTurns < smolenskScenario.maximumTurns) {
      const axisOrders = generateAIOrders(createFactionView(state, "axis"), 1000 + resolvedTurns);
      const sovietOrders = generateAIOrders(createFactionView(state, "soviet"), 2000 + resolvedTurns);
      expect(validateOrders(axisOrders, state).valid).toBe(true);
      expect(validateOrders(sovietOrders, state).valid).toBe(true);
      state = resolveTurn(state, axisOrders, sovietOrders, 3000 + resolvedTurns).finalState;
      resolvedTurns += 1;
      expect(state.units.every((candidate) => state.regions.some((region) => region.id === candidate.regionId))).toBe(true);
      expect(state.units.every((candidate) => candidate.strength >= 0 && candidate.strength <= 100)).toBe(true);
    }
    expect(state.phase).toBe("complete");
    expect(state.victory.winner).not.toBeNull();
    expect(resolvedTurns).toBe(smolenskScenario.maximumTurns);
  });
});
