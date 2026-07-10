import type {
  Commander,
  Faction,
  FactionResources,
  GameEvent,
  GameState,
  IntelContact,
  Order,
  Region,
  SupplyLevel,
  TurnReport,
  Unit,
  VictoryState,
  WeatherByZone
} from "../types";
import { clone } from "./deterministic";

export interface FactionView {
  scenarioId: string;
  faction: Faction;
  turn: number;
  date: string;
  phase: GameState["phase"];
  seed: number;
  regions: Region[];
  friendlyUnits: Unit[];
  commanders: Commander[];
  contacts: IntelContact[];
  ownOrders: Order[];
  resources: FactionResources;
  supply: Record<string, SupplyLevel>;
  weather: WeatherByZone;
  events: GameEvent[];
  report: TurnReport | null;
  victory: VictoryState;
}

export function createFactionView(state: GameState, faction: Faction): FactionView {
  const friendlyIds = new Set(state.units.filter((unit) => unit.faction === faction).map((unit) => unit.id));
  return clone({
    scenarioId: state.scenarioId,
    faction,
    turn: state.turn,
    date: state.date,
    phase: state.phase,
    seed: state.seed,
    regions: state.regions,
    friendlyUnits: state.units.filter((unit) => unit.faction === faction),
    commanders: state.commanders.filter((commander) => commander.faction === faction),
    contacts: state.intel[faction].map(({ suspectedUnitId: _hiddenId, isFalseContact: _hiddenTruth, ...contact }) => ({
      ...contact,
      isFalseContact: false
    })),
    ownOrders: state.orders[faction],
    resources: state.resources[faction],
    supply: Object.fromEntries(Object.entries(state.supply).filter(([unitId]) => friendlyIds.has(unitId))),
    weather: state.weather,
    events: state.eventLog.filter((event) => event.visibleTo.includes(faction)),
    report: state.lastReport[faction],
    victory: state.victory
  });
}
