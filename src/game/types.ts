export type Faction = "axis" | "soviet";
export type GameMode = "single" | "local";
export type Phase = "briefing" | "planning" | "handoff" | "resolution" | "aftermath" | "complete";
export type Terrain = "clear" | "forest" | "marsh" | "hills" | "urban" | "steppe";
export type Weather = "clear" | "rain" | "mud" | "snow" | "blizzard" | "frozen";
export type UnitCategory = "infantry" | "guards" | "motorized" | "panzer" | "tank" | "cavalry" | "artillery" | "recon" | "hq";
export type SupplyLevel = "full" | "supplied" | "strained" | "low" | "critical" | "cut-off";
export type IntelSource = "ground" | "air" | "radio" | "battle" | "partisan";
export type IntelState = "possible" | "unconfirmed" | "confirmed" | "identified" | "observed";
export type OrderType =
  | "move"
  | "attack"
  | "support"
  | "defend"
  | "fortify"
  | "reserve"
  | "withdraw"
  | "recon"
  | "feint"
  | "interdict"
  | "redeploy"
  | "breakout";
export type Posture = "avoid" | "cautious" | "balanced" | "aggressive" | "breakthrough" | "hold";
export type Overlay = "control" | "terrain" | "supply" | "weather" | "rail" | "intel" | "objectives";

export interface Point {
  x: number;
  y: number;
}

export interface Region {
  id: string;
  name: string;
  polygon: Point[];
  center: Point;
  neighbors: string[];
  controller: Faction;
  terrain: Terrain;
  weatherZone: "north" | "central" | "south";
  roadLevel: number;
  railLevel: number;
  railOwner: Faction | null;
  cityLevel: number;
  supplyHub: boolean;
  victoryPoints: number;
  riverEdges: string[];
  fortificationLevel: number;
  capacity: number;
}

export interface Commander {
  id: string;
  name: string;
  faction: Faction;
  rank: string;
  commandCapacity: number;
  planning: number;
  initiative: number;
  offense: number;
  defense: number;
  logistics: number;
  adaptability: number;
  caution: number;
  traits: string[];
  experience: number;
}

export interface Unit {
  id: string;
  name: string;
  shortName: string;
  faction: Faction;
  category: UnitCategory;
  regionId: string;
  strength: number;
  organization: number;
  morale: number;
  fatigue: number;
  experience: number;
  supply: number;
  fuel: number;
  mobility: number;
  armor: number;
  antiArmor: number;
  firepower: number;
  defense: number;
  reconnaissance: number;
  entrenchment: number;
  concealment: number;
  commandCost: number;
  commanderId?: string;
  statusEffects: string[];
  eliminated?: boolean;
}

export interface IntelContact {
  contactId: string;
  suspectedUnitId?: string;
  regionId: string;
  lastObservedTurn: number;
  confidence: number;
  estimatedStrengthMin: number;
  estimatedStrengthMax: number;
  estimatedType?: UnitCategory;
  estimatedDirection?: string;
  source: IntelSource;
  isFalseContact: boolean;
  state: IntelState;
}

export interface Order {
  id: string;
  faction: Faction;
  unitIds: string[];
  type: OrderType;
  path: string[];
  targetRegionId: string;
  posture: Posture;
  delay: number;
  supplyPriority: "low" | "normal" | "high" | "critical";
  requestAirSupport: boolean;
  maintainCohesion: boolean;
  haltLossThreshold: number;
  reserveTrigger?: "adjacent-enemy" | "line-breached" | "armor-detected" | "objective-lost";
}

export interface FactionResources {
  replacements: number;
  equipment: number;
  fuel: number;
  air: number;
  score: number;
}

export interface WeatherByZone {
  north: Weather;
  central: Weather;
  south: Weather;
}

export interface VictoryState {
  winner: Faction | "draw" | null;
  reason: string;
  axisScore: number;
  sovietScore: number;
}

export interface GameSettings {
  colorblind: boolean;
  highContrast: boolean;
  reducedMotion: boolean;
  textScale: number;
  soundVolume: number;
}

export interface GameState {
  scenarioId: string;
  mode: GameMode;
  humanFaction: Faction;
  activePlanningFaction: Faction;
  phase: Phase;
  turn: number;
  date: string;
  seed: number;
  regions: Region[];
  units: Unit[];
  commanders: Commander[];
  intel: Record<Faction, IntelContact[]>;
  orders: Record<Faction, Order[]>;
  resources: Record<Faction, FactionResources>;
  weather: WeatherByZone;
  supply: Record<string, SupplyLevel>;
  eventLog: GameEvent[];
  lastReport: Record<Faction, TurnReport | null>;
  victory: VictoryState;
  settings: GameSettings;
}

export type EventKind =
  | "movement"
  | "battle"
  | "detection"
  | "supply"
  | "reserve"
  | "retreat"
  | "control"
  | "weather"
  | "command"
  | "reinforcement";

export interface GameEvent {
  id: string;
  tick: number;
  kind: EventKind;
  title: string;
  description: string;
  regionId?: string;
  unitIds: string[];
  visibleTo: Faction[];
  severity: "info" | "warning" | "critical" | "success";
  factors?: string[];
}

export interface TurnReport {
  faction: Faction;
  headline: string;
  summary: string;
  territoryGained: string[];
  territoryLost: string[];
  friendlyLosses: number;
  estimatedEnemyLosses: string;
  majorEvents: GameEvent[];
  supplyWarnings: string[];
  newIntel: string[];
  commanderNotes: string[];
  scoreDelta: number;
}

export interface ReplaySnapshot {
  tick: number;
  label: string;
  state: GameState;
  events: GameEvent[];
}

export interface TurnResolution {
  finalState: GameState;
  snapshots: ReplaySnapshot[];
  reports: Record<Faction, TurnReport>;
  seed: number;
}

export interface Scenario {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  startDate: string;
  turnLengthDays: number;
  maximumTurns: number;
  briefing: Record<Faction, string>;
  objectives: Record<Faction, string[]>;
  regions: Region[];
  units: Unit[];
  commanders: Commander[];
  initialIntel: Record<Faction, IntelContact[]>;
  weatherPattern: WeatherByZone[];
}

export interface OrderValidation {
  valid: boolean;
  impossible: string[];
  warnings: string[];
}

export const oppositeFaction = (faction: Faction): Faction => (faction === "axis" ? "soviet" : "axis");
