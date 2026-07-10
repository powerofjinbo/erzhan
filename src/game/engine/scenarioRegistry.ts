import { smolenskScenario } from "../../data/smolensk";
import type { Scenario } from "../types";

const registry = new Map<string, Scenario>([[smolenskScenario.id, smolenskScenario]]);

export function registerScenario(scenario: Scenario): void {
  registry.set(scenario.id, scenario);
}

export function getRegisteredScenario(id: string): Scenario {
  const scenario = registry.get(id);
  if (!scenario) throw new Error(`Scenario '${id}' is not registered.`);
  return scenario;
}

