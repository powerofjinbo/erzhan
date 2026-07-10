import type { GameState } from "../types";
import { canonicalStringify, clone, hash32 } from "../engine/deterministic";

interface SaveEnvelope {
  format: "fog-of-orders-save";
  schemaVersion: 1;
  checksum: string;
  state: GameState;
}

function checksum(state: GameState): string {
  return hash32(canonicalStringify(state)).toString(16).padStart(8, "0");
}

function assertGameState(value: unknown): asserts value is GameState {
  if (!value || typeof value !== "object") throw new Error("Save data does not contain a game state.");
  const state = value as Partial<GameState>;
  if (typeof state.scenarioId !== "string" || typeof state.turn !== "number" || typeof state.seed !== "number") {
    throw new Error("Save data has an invalid game header.");
  }
  if (!Array.isArray(state.regions) || !Array.isArray(state.units) || !Array.isArray(state.commanders)) {
    throw new Error("Save data is missing scenario entities.");
  }
  if (!state.orders || !Array.isArray(state.orders.axis) || !Array.isArray(state.orders.soviet)) {
    throw new Error("Save data has invalid order sets.");
  }
  if (!state.intel || !Array.isArray(state.intel.axis) || !Array.isArray(state.intel.soviet)) {
    throw new Error("Save data has invalid intelligence records.");
  }
}

export function serialize(state: GameState): string {
  const clean = clone(state);
  const envelope: SaveEnvelope = {
    format: "fog-of-orders-save",
    schemaVersion: 1,
    checksum: checksum(clean),
    state: clean
  };
  return canonicalStringify(envelope);
}

export function deserialize(serialized: string): GameState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new Error("Save data is not valid JSON.");
  }
  const candidate = parsed as Partial<SaveEnvelope>;
  if (candidate.format !== "fog-of-orders-save" || candidate.schemaVersion !== 1 || !candidate.state) {
    throw new Error("Unsupported save format or schema version.");
  }
  assertGameState(candidate.state);
  if (candidate.checksum !== checksum(candidate.state)) throw new Error("Save checksum mismatch; the data may be damaged.");
  return clone(candidate.state);
}

