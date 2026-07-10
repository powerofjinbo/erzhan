import type { Faction, GameMode, GameState, Scenario } from "../types";
import { clone } from "./deterministic";
import { registerScenario } from "./scenarioRegistry";
import { updateSupply } from "./supply";

const defaultSettings = {
  colorblind: false,
  highContrast: false,
  reducedMotion: false,
  textScale: 1,
  soundVolume: 0.55
};

export function createInitialState(
  scenario: Scenario,
  mode: GameMode = "single",
  humanFaction: Faction = "axis",
  seed = 19410710
): GameState {
  registerScenario(scenario);
  const base: GameState = {
    scenarioId: scenario.id,
    mode,
    humanFaction,
    activePlanningFaction: mode === "local" ? "axis" : humanFaction,
    phase: "briefing",
    turn: 1,
    date: scenario.startDate,
    seed,
    regions: clone(scenario.regions),
    units: clone(scenario.units),
    commanders: clone(scenario.commanders),
    intel: clone(scenario.initialIntel),
    orders: { axis: [], soviet: [] },
    resources: {
      axis: { replacements: 42, equipment: 36, fuel: 68, air: 6, score: 0 },
      soviet: { replacements: 62, equipment: 52, fuel: 58, air: 5, score: 0 }
    },
    weather: clone(scenario.weatherPattern[0] ?? { north: "clear", central: "clear", south: "clear" }),
    supply: {},
    eventLog: [],
    lastReport: { axis: null, soviet: null },
    victory: { winner: null, reason: "", axisScore: 0, sovietScore: 0 },
    settings: clone(defaultSettings)
  };
  return updateSupply(base);
}

