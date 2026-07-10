import type {
  Commander,
  Faction,
  IntelContact,
  Region,
  Scenario,
  Terrain,
  Unit,
  UnitCategory,
  WeatherByZone
} from "../game/types";

interface RegionSeed {
  id: string;
  name: string;
  terrain: Terrain;
  city?: number;
  hub?: boolean;
  vp?: number;
  rail?: number;
}

const regionRows: RegionSeed[][] = [
  [
    { id: "polotsk", name: "Polotsk", terrain: "urban", city: 2, rail: 2, vp: 1 },
    { id: "nevel", name: "Nevel", terrain: "forest", rail: 2 },
    { id: "velikiye-luki", name: "Velikiye Luki", terrain: "urban", city: 2, rail: 2, vp: 2 },
    { id: "toropets", name: "Toropets", terrain: "forest", rail: 1 },
    { id: "bely", name: "Bely", terrain: "forest" },
    { id: "rzhev", name: "Rzhev", terrain: "urban", city: 2, rail: 2, vp: 2 },
    { id: "zubtsov", name: "Zubtsov", terrain: "hills", rail: 1 }
  ],
  [
    { id: "lepel", name: "Lepel", terrain: "forest", rail: 1 },
    { id: "gorodok", name: "Gorodok", terrain: "forest" },
    { id: "vitebsk", name: "Vitebsk", terrain: "urban", city: 3, rail: 2, vp: 2 },
    { id: "demidov", name: "Demidov", terrain: "forest" },
    { id: "dukhovshchina", name: "Dukhovshchina", terrain: "forest", rail: 1 },
    { id: "yartsevo", name: "Yartsevo", terrain: "clear", rail: 2 },
    { id: "vyazma", name: "Vyazma", terrain: "urban", city: 3, hub: true, vp: 4, rail: 3 }
  ],
  [
    { id: "minsk", name: "Minsk", terrain: "urban", city: 4, hub: true, vp: 3, rail: 3 },
    { id: "borisov", name: "Borisov", terrain: "urban", city: 2, rail: 3, vp: 1 },
    { id: "senno", name: "Senno", terrain: "clear", rail: 2 },
    { id: "orsha", name: "Orsha", terrain: "urban", city: 3, hub: true, vp: 3, rail: 3 },
    { id: "rudnya", name: "Rudnya", terrain: "clear", rail: 2 },
    { id: "smolensk", name: "Smolensk", terrain: "urban", city: 4, hub: true, vp: 5, rail: 3 },
    { id: "dorogobuzh", name: "Dorogobuzh", terrain: "hills", rail: 2 }
  ],
  [
    { id: "cherven", name: "Cherven", terrain: "marsh", rail: 1 },
    { id: "berezino", name: "Berezino", terrain: "marsh" },
    { id: "shklov", name: "Shklov", terrain: "clear", rail: 1 },
    { id: "mogilev", name: "Mogilev", terrain: "urban", city: 3, hub: true, vp: 2, rail: 2 },
    { id: "mstislavl", name: "Mstislavl", terrain: "forest" },
    { id: "krasny", name: "Krasny", terrain: "clear", rail: 1 },
    { id: "yelnya", name: "Yelnya", terrain: "hills", rail: 1, vp: 1 }
  ],
  [
    { id: "bobruisk", name: "Bobruisk", terrain: "urban", city: 3, hub: true, vp: 2, rail: 2 },
    { id: "bykhov", name: "Bykhov", terrain: "marsh", rail: 2 },
    { id: "chaussy", name: "Chaussy", terrain: "forest", rail: 1 },
    { id: "krichev", name: "Krichev", terrain: "urban", city: 2, rail: 1 },
    { id: "klimovichi", name: "Klimovichi", terrain: "forest" },
    { id: "roslavl", name: "Roslavl", terrain: "urban", city: 2, rail: 2, vp: 1 },
    { id: "spas-demensk", name: "Spas-Demensk", terrain: "forest", rail: 1 }
  ],
  [
    { id: "zhlobin", name: "Zhlobin", terrain: "marsh", rail: 2 },
    { id: "rogachev", name: "Rogachev", terrain: "marsh", rail: 1 },
    { id: "gomel-north", name: "Gomel North", terrain: "forest", rail: 2 },
    { id: "surazh", name: "Surazh", terrain: "forest" },
    { id: "unecha", name: "Unecha", terrain: "clear", rail: 1 },
    { id: "trubchevsk", name: "Trubchevsk", terrain: "forest", rail: 1 },
    { id: "bryansk", name: "Bryansk", terrain: "urban", city: 4, hub: true, vp: 4, rail: 3 }
  ]
];

const riverPairs = new Set([
  "borisov|senno",
  "berezino|shklov",
  "bobruisk|bykhov",
  "nevel|polotsk",
  "gorodok|vitebsk",
  "orsha|rudnya",
  "mogilev|mstislavl",
  "bykhov|chaussy"
]);

const jitter = (row: number, col: number, vertex: number) => ((row * 37 + col * 53 + vertex * 19) % 15) - 7;

function buildRegions(): Region[] {
  const lookup = new Map<string, { row: number; col: number }>();
  regionRows.forEach((row, rowIndex) => row.forEach((region, colIndex) => lookup.set(region.id, { row: rowIndex, col: colIndex })));

  return regionRows.flatMap((row, rowIndex) =>
    row.map((seed, colIndex) => {
      const x = 42 + colIndex * 154 + (rowIndex % 2 ? 42 : 0);
      const y = 42 + rowIndex * 102;
      const w = 146;
      const h = 94;
      const candidates = [
        [rowIndex, colIndex - 1],
        [rowIndex, colIndex + 1],
        [rowIndex - 1, colIndex],
        [rowIndex + 1, colIndex],
        [rowIndex - 1, colIndex + (rowIndex % 2 ? 1 : -1)],
        [rowIndex + 1, colIndex + (rowIndex % 2 ? 1 : -1)]
      ];
      const neighbors = candidates
        .map(([candidateRow, candidateCol]) => regionRows[candidateRow]?.[candidateCol]?.id)
        .filter((value): value is string => Boolean(value));
      const controller: Faction = colIndex <= 1 ? "axis" : "soviet";
      const riverEdges = neighbors.filter((neighbor) => riverPairs.has([seed.id, neighbor].sort().join("|")));

      return {
        id: seed.id,
        name: seed.name,
        center: { x: x + w / 2, y: y + h / 2 },
        polygon: [
          { x: x + 7 + jitter(rowIndex, colIndex, 0), y: y + 2 },
          { x: x + w * 0.55 + jitter(rowIndex, colIndex, 1), y: y + 1 },
          { x: x + w - 3, y: y + 17 + jitter(rowIndex, colIndex, 2) },
          { x: x + w - 1, y: y + h * 0.67 + jitter(rowIndex, colIndex, 3) },
          { x: x + w * 0.72 + jitter(rowIndex, colIndex, 4), y: y + h - 1 },
          { x: x + w * 0.2 + jitter(rowIndex, colIndex, 5), y: y + h - 2 },
          { x: x + 2, y: y + h * 0.62 + jitter(rowIndex, colIndex, 6) },
          { x: x + 1, y: y + 20 + jitter(rowIndex, colIndex, 7) }
        ],
        neighbors,
        controller,
        terrain: seed.terrain,
        weatherZone: rowIndex < 2 ? "north" : rowIndex < 4 ? "central" : "south",
        roadLevel: seed.city ? 2 : seed.terrain === "marsh" ? 0 : 1,
        railLevel: seed.rail ?? 0,
        railOwner: seed.rail ? controller : null,
        cityLevel: seed.city ?? 0,
        supplyHub: seed.hub ?? false,
        victoryPoints: seed.vp ?? 0,
        riverEdges,
        fortificationLevel: controller === "soviet" && colIndex === 2 ? 1 : 0,
        capacity: seed.city ? 5 : seed.terrain === "marsh" ? 2 : 3
      };
    })
  );
}

const baseStats: Record<UnitCategory, Pick<Unit, "mobility" | "armor" | "antiArmor" | "firepower" | "defense" | "reconnaissance" | "concealment">> = {
  infantry: { mobility: 2, armor: 0, antiArmor: 2, firepower: 6, defense: 8, reconnaissance: 3, concealment: 6 },
  guards: { mobility: 2, armor: 1, antiArmor: 4, firepower: 8, defense: 9, reconnaissance: 4, concealment: 6 },
  motorized: { mobility: 4, armor: 2, antiArmor: 3, firepower: 7, defense: 5, reconnaissance: 6, concealment: 3 },
  panzer: { mobility: 5, armor: 9, antiArmor: 8, firepower: 9, defense: 6, reconnaissance: 7, concealment: 2 },
  tank: { mobility: 4, armor: 8, antiArmor: 8, firepower: 8, defense: 6, reconnaissance: 5, concealment: 2 },
  cavalry: { mobility: 4, armor: 0, antiArmor: 2, firepower: 5, defense: 5, reconnaissance: 8, concealment: 6 },
  artillery: { mobility: 2, armor: 0, antiArmor: 4, firepower: 10, defense: 3, reconnaissance: 2, concealment: 3 },
  recon: { mobility: 5, armor: 2, antiArmor: 2, firepower: 3, defense: 3, reconnaissance: 10, concealment: 8 },
  hq: { mobility: 3, armor: 0, antiArmor: 1, firepower: 2, defense: 4, reconnaissance: 5, concealment: 5 }
};

function unit(
  id: string,
  name: string,
  shortName: string,
  faction: Faction,
  category: UnitCategory,
  regionId: string,
  commanderId?: string,
  overrides: Partial<Unit> = {}
): Unit {
  return {
    id,
    name,
    shortName,
    faction,
    category,
    regionId,
    strength: 92,
    organization: faction === "axis" ? 82 : 72,
    morale: 76,
    fatigue: 12,
    experience: faction === "axis" ? 72 : 58,
    supply: 84,
    fuel: ["panzer", "tank", "motorized", "recon"].includes(category) ? 78 : 100,
    ...baseStats[category],
    entrenchment: faction === "soviet" ? 18 : 8,
    commandCost: ["panzer", "tank"].includes(category) ? 2 : 1,
    commanderId,
    statusEffects: [],
    ...overrides
  };
}

const commanders: Commander[] = [
  { id: "ax-guderian", name: "Heinz Guderian", faction: "axis", rank: "Generaloberst", commandCapacity: 6, planning: 9, initiative: 9, offense: 9, defense: 6, logistics: 6, adaptability: 8, caution: 3, traits: ["Armored warfare", "Fast exploitation"], experience: 86 },
  { id: "ax-kluge", name: "Günther von Kluge", faction: "axis", rank: "Field Marshal", commandCapacity: 7, planning: 8, initiative: 7, offense: 8, defense: 7, logistics: 7, adaptability: 7, caution: 6, traits: ["Methodical", "Combined arms"], experience: 82 },
  { id: "ax-lemelsen", name: "Joachim Lemelsen", faction: "axis", rank: "General", commandCapacity: 5, planning: 7, initiative: 8, offense: 8, defense: 6, logistics: 6, adaptability: 7, caution: 4, traits: ["Mobile command"], experience: 75 },
  { id: "ax-weichs", name: "Maximilian von Weichs", faction: "axis", rank: "General", commandCapacity: 6, planning: 7, initiative: 6, offense: 7, defense: 8, logistics: 8, adaptability: 6, caution: 7, traits: ["Logistician"], experience: 77 },
  { id: "su-timoshenko", name: "Semyon Timoshenko", faction: "soviet", rank: "Marshal", commandCapacity: 7, planning: 7, initiative: 6, offense: 7, defense: 8, logistics: 6, adaptability: 7, caution: 6, traits: ["Defense in depth", "Reorganizer"], experience: 80 },
  { id: "su-konev", name: "Ivan Konev", faction: "soviet", rank: "Lieutenant General", commandCapacity: 6, planning: 7, initiative: 8, offense: 8, defense: 7, logistics: 6, adaptability: 8, caution: 4, traits: ["Counterattack", "Adaptable"], experience: 76 },
  { id: "su-lukin", name: "Mikhail Lukin", faction: "soviet", rank: "Lieutenant General", commandCapacity: 5, planning: 6, initiative: 7, offense: 6, defense: 8, logistics: 5, adaptability: 7, caution: 6, traits: ["Tenacious defense"], experience: 72 },
  { id: "su-yeremenko", name: "Andrey Yeremenko", faction: "soviet", rank: "Lieutenant General", commandCapacity: 5, planning: 6, initiative: 8, offense: 8, defense: 6, logistics: 5, adaptability: 8, caution: 3, traits: ["Aggressive reserve"], experience: 74 }
];

const units: Unit[] = [
  unit("ax-7p", "7th Panzer Division", "7 Pz", "axis", "panzer", "borisov", "ax-guderian"),
  unit("ax-18p", "18th Panzer Division", "18 Pz", "axis", "panzer", "lepel", "ax-guderian", { fuel: 68 }),
  unit("ax-20p", "20th Panzer Division", "20 Pz", "axis", "panzer", "nevel", "ax-lemelsen"),
  unit("ax-29m", "29th Motorized Division", "29 Mot", "axis", "motorized", "minsk", "ax-guderian"),
  unit("ax-10m", "10th Motorized Division", "10 Mot", "axis", "motorized", "polotsk", "ax-lemelsen"),
  unit("ax-17i", "17th Infantry Division", "17 Inf", "axis", "infantry", "cherven", "ax-kluge"),
  unit("ax-23i", "23rd Infantry Division", "23 Inf", "axis", "infantry", "bobruisk", "ax-weichs"),
  unit("ax-31i", "31st Infantry Division", "31 Inf", "axis", "infantry", "berezino", "ax-kluge"),
  unit("ax-78i", "78th Infantry Division", "78 Inf", "axis", "infantry", "gorodok", "ax-kluge"),
  unit("ax-4r", "4th Reconnaissance Group", "4 Rec", "axis", "recon", "borisov", "ax-guderian"),
  unit("ax-3a", "3rd Artillery Command", "3 Art", "axis", "artillery", "minsk", "ax-kluge"),
  unit("ax-2hq", "2nd Panzer Group HQ", "2 PG", "axis", "hq", "minsk", "ax-guderian"),
  unit("su-1m", "1st Moscow Motor Rifle Division", "1 Mot", "soviet", "motorized", "orsha", "su-timoshenko"),
  unit("su-57t", "57th Tank Division", "57 Tk", "soviet", "tank", "senno", "su-konev", { organization: 66 }),
  unit("su-50i", "50th Rifle Division", "50 Rif", "soviet", "infantry", "vitebsk", "su-lukin"),
  unit("su-64i", "64th Rifle Division", "64 Rif", "soviet", "infantry", "mogilev", "su-lukin"),
  unit("su-73i", "73rd Rifle Division", "73 Rif", "soviet", "infantry", "shklov", "su-timoshenko"),
  unit("su-100i", "100th Rifle Division", "100 Rif", "soviet", "guards", "smolensk", "su-timoshenko"),
  unit("su-127i", "127th Rifle Division", "127 Rif", "soviet", "infantry", "rudnya", "su-konev"),
  unit("su-129i", "129th Rifle Division", "129 Rif", "soviet", "infantry", "demidov", "su-lukin"),
  unit("su-101t", "101st Tank Division", "101 Tk", "soviet", "tank", "yelnya", "su-yeremenko", { concealment: 8 }),
  unit("su-20m", "20th Mechanized Corps", "20 Mech", "soviet", "motorized", "vyazma", "su-yeremenko", { organization: 62, armor: 6 }),
  unit("su-6c", "6th Cavalry Division", "6 Cav", "soviet", "cavalry", "krichev", "su-konev"),
  unit("su-5a", "5th Artillery Group", "5 Art", "soviet", "artillery", "smolensk", "su-timoshenko")
];

const contact = (
  viewer: Faction,
  suspectedUnitId: string | undefined,
  regionId: string,
  confidence: number,
  source: IntelContact["source"],
  isFalseContact = false
): IntelContact => {
  const target = units.find((candidate) => candidate.id === suspectedUnitId);
  return {
    contactId: `${viewer}-${suspectedUnitId ?? regionId}-contact`,
    suspectedUnitId,
    regionId,
    lastObservedTurn: 0,
    confidence,
    estimatedStrengthMin: Math.max(20, (target?.strength ?? 60) - 25),
    estimatedStrengthMax: Math.min(100, (target?.strength ?? 60) + 18),
    estimatedType: confidence > 65 ? target?.category : undefined,
    source,
    isFalseContact,
    state: confidence > 82 ? "identified" : confidence > 60 ? "confirmed" : confidence > 35 ? "unconfirmed" : "possible"
  };
};

const weatherPattern: WeatherByZone[] = [
  { north: "rain", central: "clear", south: "clear" },
  { north: "rain", central: "rain", south: "clear" },
  { north: "mud", central: "rain", south: "rain" },
  { north: "mud", central: "mud", south: "rain" },
  { north: "clear", central: "rain", south: "clear" },
  { north: "clear", central: "clear", south: "clear" },
  { north: "rain", central: "clear", south: "clear" }
];

export const smolenskScenario: Scenario = {
  id: "smolensk-corridor",
  name: "The Smolensk Corridor",
  subtitle: "A fictionalized operational scenario · July 1941",
  description: "Axis mobile groups must rupture layered Soviet defenses without outrunning their rail supply. Soviet armies must trade space for time, preserve reserves, and punish exposed spearheads.",
  startDate: "1941-07-10",
  turnLengthDays: 3,
  maximumTurns: 7,
  briefing: {
    axis: "The frontier has broken, but the easy miles are over. Force the Berezina and Dnieper corridors, seize Smolensk, and keep a continuous supply route to Minsk.",
    soviet: "Western Front is reforming under pressure. Delay the armored thrusts, deny Smolensk, and release the concealed operational reserve only when the German flank is exposed."
  },
  objectives: {
    axis: ["Capture Smolensk", "Open the Minsk–Orsha rail corridor", "Avoid more than 28% strength losses", "Keep a supplied mobile formation east of Orsha"],
    soviet: ["Hold or contest Smolensk through turn 7", "Preserve at least one armored reserve", "Inflict 24% Axis losses", "Cut an Axis spearhead from supply"]
  },
  regions: buildRegions(),
  units,
  commanders,
  initialIntel: {
    axis: [
      contact("axis", "su-50i", "vitebsk", 74, "air"),
      contact("axis", "su-57t", "senno", 52, "ground"),
      contact("axis", "su-1m", "orsha", 83, "radio"),
      contact("axis", "su-64i", "mogilev", 45, "partisan"),
      contact("axis", undefined, "dukhovshchina", 28, "radio", true)
    ],
    soviet: [
      contact("soviet", "ax-7p", "borisov", 81, "air"),
      contact("soviet", "ax-18p", "lepel", 57, "ground"),
      contact("soviet", "ax-29m", "minsk", 68, "radio"),
      contact("soviet", "ax-23i", "bobruisk", 38, "partisan"),
      contact("soviet", undefined, "gorodok", 25, "radio", true)
    ]
  },
  weatherPattern
};

export const getScenarioRegion = (id: string) => smolenskScenario.regions.find((region) => region.id === id);
