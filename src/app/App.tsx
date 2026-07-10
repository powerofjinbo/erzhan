import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Binoculars,
  CheckCircle2,
  Download,
  Eye,
  FileUp,
  Flag,
  Layers3,
  Map as MapIcon,
  RotateCcw,
  Save,
  Shield,
  TrainFront,
  Volume2,
  X
} from "lucide-react";
import {
  CommitOperationModal,
  ContextPanel,
  GameModal,
  HandoffModal,
  OrderToolbar,
  ReplayControls,
  StrategicMap,
  TopBar,
  TutorialOverlay,
  TurnReportModal,
  UnitPanel
} from "../components";
import type { ContextPanelTab, MapCamera, ReplaySpeed } from "../components";
import { smolenskScenario } from "../data/smolensk";
import { generateAIOrders } from "../game/ai";
import { playCue, unlockAudio } from "../game/audio";
import {
  createFactionView,
  createInitialState,
  resolveTurn,
  shortestPath,
  validateOrders
} from "../game/engine";
import { deserialize, serialize } from "../game/persistence";
import type {
  Faction,
  GameEvent,
  GameMode,
  GameSettings,
  GameState,
  IntelContact,
  Order,
  OrderType,
  Overlay,
  Region,
  TurnResolution,
  Unit
} from "../game/types";
import { oppositeFaction } from "../game/types";
import MapMiniature from "./MapMiniature";
import StartScreen from "./StartScreen";
import {
  createOrder,
  findRegion,
  formatOperationalDate,
  supplyByRegion,
  uiTutorialSteps,
  visibleRegionIds
} from "./uiState";

const SAVE_KEY = "erzhan:autosave:v1";
const DEFAULT_CAMERA: MapCamera = { x: 0, y: 0, scale: 1 };

type ToastTone = "neutral" | "success" | "warning";

interface ToastMessage {
  id: number;
  text: string;
  tone: ToastTone;
}

const overlayButtons: Array<{ id: Overlay; label: string; icon: typeof Layers3 }> = [
  { id: "control", label: "Control", icon: Flag },
  { id: "terrain", label: "Terrain", icon: MapIcon },
  { id: "supply", label: "Supply", icon: Shield },
  { id: "weather", label: "Weather", icon: Eye },
  { id: "rail", label: "Rail", icon: TrainFront },
  { id: "intel", label: "Intel", icon: Eye },
  { id: "objectives", label: "Goals", icon: Layers3 }
];

function isEditableTarget(target: EventTarget | null) {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

function safeLocalStorage() {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export default function App() {
  const [game, setGame] = useState<GameState | null>(null);
  const [resolution, setResolution] = useState<TurnResolution | null>(null);
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([]);
  const [activeUnitId, setActiveUnitId] = useState<string | null>(null);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [hoveredRegionId, setHoveredRegionId] = useState<string | null>(null);
  const [activeOrderType, setActiveOrderType] = useState<OrderType | null>(null);
  const [draftPath, setDraftPath] = useState<string[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [undoStack, setUndoStack] = useState<Order[][]>([]);
  const [activeOverlays, setActiveOverlays] = useState<Overlay[]>(["control", "terrain", "rail", "intel", "objectives"]);
  const [rightTab, setRightTab] = useState<ContextPanelTab>("objectives");
  const [showAdvancedOrders, setShowAdvancedOrders] = useState(false);
  const [camera, setCamera] = useState<MapCamera>(DEFAULT_CAMERA);
  const [commitOpen, setCommitOpen] = useState(false);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [handoffOpen, setHandoffOpen] = useState(false);
  const [handoffPurpose, setHandoffPurpose] = useState<"planning" | "report">("planning");
  const [localReportShared, setLocalReportShared] = useState(false);
  const [reportFaction, setReportFaction] = useState<Faction | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [eventLogOpen, setEventLogOpen] = useState(false);
  const [victoryOpen, setVictoryOpen] = useState(false);
  const [replayTick, setReplayTick] = useState(0);
  const [replaySpeed, setReplaySpeed] = useState<ReplaySpeed>(1);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySettled, setReplaySettled] = useState(false);
  const [followAction, setFollowAction] = useState(true);
  const [showPlanGhosts, setShowPlanGhosts] = useState(true);
  const [lockedOrders, setLockedOrders] = useState<Order[]>([]);
  const [tutorialRequested, setTutorialRequested] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialIndex, setTutorialIndex] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [hasAutosave, setHasAutosave] = useState(() => Boolean(safeLocalStorage()?.getItem(SAVE_KEY)));
  const importRef = useRef<HTMLInputElement>(null);
  const toastSequence = useRef(0);
  const suppressRegionClickRef = useRef(false);

  const notify = useCallback((text: string, tone: ToastTone = "neutral") => {
    const id = ++toastSequence.current;
    setToasts((current) => [...current.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 3300);
  }, []);

  const viewFaction: Faction = game
    ? (game.phase === "aftermath" || game.phase === "complete") && reportFaction
      ? reportFaction
      : game.mode === "local"
        ? game.activePlanningFaction
        : game.humanFaction
    : "axis";
  const displayState = game && resolution
    ? resolution.snapshots[Math.min(replayTick, resolution.snapshots.length - 1)]?.state ?? game
    : game;
  const factionView = useMemo(
    () => displayState ? createFactionView(displayState, viewFaction) : null,
    [displayState, viewFaction]
  );
  const ownOrders = game?.orders[viewFaction] ?? [];
  const selectedUnits = factionView?.friendlyUnits.filter((unit) => selectedUnitIds.includes(unit.id)) ?? [];
  const selectedOrder = ownOrders.find((order) => order.id === selectedOrderId) ?? null;
  const selectedContact = factionView?.contacts.find((contact) => contact.contactId === selectedContactId) ?? null;
  const selectedRegion = displayState ? findRegion(displayState, selectedRegionId) : null;
  const validation = game ? validateOrders(ownOrders, game) : { valid: true, impossible: [], warnings: [] };
  const regionalSupply = useMemo(
    () => displayState ? supplyByRegion(displayState, viewFaction) : {},
    [displayState, viewFaction]
  );
  const visibleRegions = useMemo(
    () => displayState ? visibleRegionIds(displayState, viewFaction) : [],
    [displayState, viewFaction]
  );

  const draftOrder = useMemo(() => {
    if (!game || !activeOrderType || draftPath.length === 0) return null;
    if (activeOrderType === "interdict") {
      const targetRegionId = draftPath.at(-1)!;
      return {
        id: "draft-operation",
        faction: viewFaction,
        unitIds: [],
        type: "interdict" as const,
        path: [targetRegionId],
        targetRegionId,
        posture: "balanced" as const,
        delay: 0,
        supplyPriority: "normal" as const,
        requestAirSupport: false,
        maintainCohesion: true,
        haltLossThreshold: 25
      };
    }
    if (selectedUnits.length === 0) return null;
    try {
      return { ...createOrder(game, viewFaction, activeOrderType, selectedUnits, draftPath), id: "draft-operation" };
    } catch {
      return null;
    }
  }, [activeOrderType, draftPath, game, selectedUnits, viewFaction]);
  const mapOrders = game?.phase === "resolution"
    ? showPlanGhosts ? lockedOrders : []
    : [...ownOrders, ...(draftOrder ? [draftOrder] : [])];
  const visibleEvents = useMemo(
    () => resolution
      ? resolution.snapshots.flatMap((snapshot) => snapshot.events).filter((event) => event.visibleTo.includes(viewFaction))
      : factionView?.events ?? [],
    [factionView?.events, resolution, viewFaction]
  );
  const currentReplayEvents = resolution?.snapshots[Math.min(replayTick, resolution.snapshots.length - 1)]?.events
    .filter((event) => event.visibleTo.includes(viewFaction)) ?? [];
  const currentReplayEvent = currentReplayEvents.at(-1) ?? null;
  const supplyWarnings = factionView?.friendlyUnits.filter((unit) => {
    const level = displayState?.supply[unit.id];
    return level === "critical" || level === "cut-off";
  }).length ?? 0;
  const completedObjectives = useMemo(() => {
    if (!displayState) return [];
    const completed: string[] = [];
    const smolensk = displayState.regions.find((region) => region.id === "smolensk");
    const orsha = displayState.regions.find((region) => region.id === "orsha");
    if (viewFaction === "axis" && smolensk?.controller === "axis") completed.push("Capture Smolensk");
    if (viewFaction === "axis" && orsha?.controller === "axis") completed.push("Open the Minsk–Orsha rail corridor");
    const scenarioEndedOnSchedule = game?.phase === "complete"
      && game.turn >= smolenskScenario.maximumTurns;
    if (viewFaction === "soviet" && scenarioEndedOnSchedule && smolensk?.controller === "soviet") {
      completed.push("Hold or contest Smolensk through turn 7");
    }
    return completed;
  }, [displayState, game?.phase, game?.turn, viewFaction]);

  const resetUiSelection = useCallback(() => {
    setSelectedUnitIds([]);
    setActiveUnitId(null);
    setSelectedRegionId(null);
    setSelectedOrderId(null);
    setSelectedContactId(null);
    setActiveOrderType(null);
    setDraftPath([]);
    setIsDrawing(false);
    setUndoStack([]);
  }, []);

  const saveState = useCallback((state: GameState, quiet = false) => {
    try {
      const checkpoint: GameState = state.phase === "resolution" ? { ...state, phase: "planning" } : state;
      safeLocalStorage()?.setItem(SAVE_KEY, serialize(checkpoint));
      setHasAutosave(true);
      if (!quiet) notify("Operation saved to this browser.", "success");
    } catch {
      if (!quiet) notify("The save could not be written.", "warning");
    }
  }, [notify]);

  const startGame = useCallback((mode: GameMode, faction: Faction, tutorial: boolean) => {
    unlockAudio();
    const seed = 19410710;
    const initial = createInitialState(smolenskScenario, mode, faction, seed);
    setGame(initial);
    setResolution(null);
    setBriefingOpen(true);
    setTutorialRequested(tutorial);
    setTutorialOpen(false);
    setTutorialIndex(0);
    setLocalReportShared(false);
    setReportFaction(null);
    setCamera(DEFAULT_CAMERA);
    resetUiSelection();
    saveState(initial, true);
    playCue("radio", initial.settings.soundVolume);
  }, [resetUiSelection, saveState]);

  const continueAutosave = useCallback(() => {
    try {
      const raw = safeLocalStorage()?.getItem(SAVE_KEY);
      if (!raw) return;
      const restored = deserialize(raw);
      const loaded = restored.phase === "resolution" ? { ...restored, phase: "planning" as const } : restored;
      setGame(loaded);
      setResolution(null);
      setBriefingOpen(loaded.phase === "briefing");
      setReportOpen(loaded.phase === "aftermath");
      setVictoryOpen(loaded.phase === "complete");
      setReportFaction(loaded.phase === "aftermath" || loaded.phase === "complete" ? (loaded.mode === "local" ? loaded.activePlanningFaction : loaded.humanFaction) : null);
      setHandoffOpen(loaded.phase === "handoff");
      setHandoffPurpose("planning");
      resetUiSelection();
      notify("Autosave restored.", "success");
    } catch {
      safeLocalStorage()?.removeItem(SAVE_KEY);
      setHasAutosave(false);
      notify("The autosave was invalid and has been removed.", "warning");
    }
  }, [notify, resetUiSelection]);

  const beginPlanning = useCallback(() => {
    setBriefingOpen(false);
    setGame((current) => current ? { ...current, phase: "planning" } : current);
    if (tutorialRequested) setTutorialOpen(true);
    if (game) playCue("confirm", game.settings.soundVolume);
  }, [game, tutorialRequested]);

  const replaceFactionOrders = useCallback((nextOrders: Order[], recordUndo = true) => {
    if (!game) return;
    if (recordUndo) setUndoStack((stack) => [...stack.slice(-18), game.orders[viewFaction]]);
    setGame((current) => current ? {
      ...current,
      orders: { ...current.orders, [viewFaction]: nextOrders }
    } : current);
  }, [game, viewFaction]);

  const selectUnit = useCallback((unit: Unit, additive: boolean) => {
    if (!game || game.phase !== "planning" || unit.faction !== viewFaction) return;
    const currentUnits = game.units.filter((candidate) => selectedUnitIds.includes(candidate.id));
    const canAdd = additive && (currentUnits.length === 0 || currentUnits.every((candidate) => candidate.regionId === unit.regionId));
    setSelectedUnitIds((current) => {
      if (canAdd) return current.includes(unit.id) ? current.filter((id) => id !== unit.id) : [...current, unit.id];
      return [unit.id];
    });
    setActiveUnitId(unit.id);
    setSelectedRegionId(unit.regionId);
    setSelectedContactId(null);
  }, [game, selectedUnitIds, viewFaction]);

  const chooseOrderType = useCallback((type: OrderType) => {
    if (type === "interdict" && (game?.resources[viewFaction].air ?? 0) <= 0) {
      notify("No air mission points remain for interdiction.", "warning");
      return;
    }
    if (type !== "interdict" && selectedUnits.length === 0) {
      notify("Select a friendly formation before drawing an order.", "warning");
      return;
    }
    setActiveOrderType(type);
    setSelectedOrderId(null);
    setRightTab("operation");
    setDraftPath(type === "interdict" ? [] : [selectedUnits[0].regionId]);
  }, [game?.resources, notify, selectedUnits, viewFaction]);

  const startRoute = useCallback((region: Region) => {
    if (!game || game.phase !== "planning" || !activeOrderType) return;
    if (activeOrderType === "interdict") {
      setDraftPath([region.id]);
      setIsDrawing(true);
      playCue("pencil", game.settings.soundVolume);
      return;
    }
    if (selectedUnits.length === 0) return;
    const origin = selectedUnits[0].regionId;
    const initialPath = shortestPath(game, origin, region.id, { allowEnemyControlled: true });
    setDraftPath(initialPath.length > 0 ? initialPath : [origin]);
    setIsDrawing(true);
    playCue("pencil", game.settings.soundVolume);
  }, [activeOrderType, game, selectedUnits]);

  const extendRoute = useCallback((region: Region) => {
    if (!game || !isDrawing || !activeOrderType) return;
    setDraftPath((current) => {
      const last = current.at(-1);
      if (!last || last === region.id) return current;
      const extension = shortestPath(game, last, region.id, {
        allowEnemyControlled: true,
        requireRail: activeOrderType === "redeploy"
      });
      return extension.length > 1 ? [...current, ...extension.slice(1)] : current;
    });
  }, [activeOrderType, game, isDrawing]);

  const finishRoute = useCallback((region: Region, suppressPointerClick = true) => {
    if (!game || !activeOrderType) return;
    if (activeOrderType === "interdict") {
      const orderNumber = ownOrders.reduce((highest, candidate) => {
        const match = candidate.id.match(/-(\d+)$/);
        return Math.max(highest, match ? Number(match[1]) : 0);
      }, 0) + 1;
      const order: Order = {
        id: `op-${game.turn}-${viewFaction}-${orderNumber}`,
        faction: viewFaction,
        unitIds: [],
        type: "interdict",
        path: [region.id],
        targetRegionId: region.id,
        posture: "balanced",
        delay: 0,
        supplyPriority: "normal",
        requestAirSupport: false,
        maintainCohesion: true,
        haltLossThreshold: 25
      };
      replaceFactionOrders([...ownOrders, order]);
      setSelectedOrderId(order.id);
      setSelectedRegionId(region.id);
      setRightTab("operation");
      if (suppressPointerClick) suppressRegionClickRef.current = true;
      setActiveOrderType(null);
      setDraftPath([]);
      setIsDrawing(false);
      playCue("confirm", game.settings.soundVolume);
      notify(`INTERDICTION zone assigned over ${region.name}.`, "success");
      return;
    }
    if (selectedUnits.length === 0) return;
    const currentPath = draftPath.length > 0 ? draftPath : [selectedUnits[0].regionId, region.id];
    const last = currentPath.at(-1);
    const extension = last && last !== region.id
      ? shortestPath(game, last, region.id, { allowEnemyControlled: true, requireRail: activeOrderType === "redeploy" })
      : [];
    const finalPath = extension.length > 1 ? [...currentPath, ...extension.slice(1)] : currentPath;
    const order = createOrder(game, viewFaction, activeOrderType, selectedUnits, finalPath);
    const assigned = new Set(order.unitIds);
    const nextOrders = [...ownOrders.filter((candidate) => !candidate.unitIds.some((id) => assigned.has(id))), order];
    replaceFactionOrders(nextOrders);
    setSelectedOrderId(order.id);
    setSelectedRegionId(order.targetRegionId);
    setRightTab("operation");
    if (suppressPointerClick) suppressRegionClickRef.current = true;
    setActiveOrderType(null);
    setDraftPath([]);
    setIsDrawing(false);
    playCue("confirm", game.settings.soundVolume);
    notify(`${order.type.toUpperCase()} order assigned to ${selectedUnits.map((unit) => unit.shortName).join(", ")}.`, "success");
  }, [activeOrderType, draftPath, game, notify, ownOrders, replaceFactionOrders, selectedUnits, viewFaction]);

  const undoOrders = useCallback(() => {
    const previous = undoStack.at(-1);
    if (!previous) return;
    replaceFactionOrders(previous, false);
    setUndoStack((stack) => stack.slice(0, -1));
    setSelectedOrderId(null);
  }, [replaceFactionOrders, undoStack]);

  const deleteSelectedOrder = useCallback(() => {
    if (!selectedOrder) return;
    replaceFactionOrders(ownOrders.filter((order) => order.id !== selectedOrder.id));
    setSelectedOrderId(null);
    notify("Order removed from the operation.");
  }, [notify, ownOrders, replaceFactionOrders, selectedOrder]);

  const lockAndResolve = useCallback(() => {
    if (!game) return;
    const faction = viewFaction;
    if (game.mode === "local" && faction === "axis") {
      saveState({ ...game, phase: "handoff", activePlanningFaction: "soviet" }, true);
      setGame({ ...game, phase: "handoff", activePlanningFaction: "soviet" });
      setCommitOpen(false);
      setHandoffPurpose("planning");
      setHandoffOpen(true);
      setToasts([]);
      resetUiSelection();
      playCue("confirm", game.settings.soundVolume);
      return;
    }

    let prepared: GameState = { ...game, phase: "planning" };
    if (game.mode === "single") {
      const aiFaction = oppositeFaction(game.humanFaction);
      const aiSafeState: GameState = {
        ...prepared,
        orders: { axis: [], soviet: [] }
      };
      const aiOrders = generateAIOrders(createFactionView(aiSafeState, aiFaction), game.seed + game.turn * 101);
      prepared = { ...prepared, orders: { ...prepared.orders, [aiFaction]: aiOrders } };
    }

    saveState(prepared, true);
    try {
      const resolved = resolveTurn(prepared, prepared.orders.axis, prepared.orders.soviet, prepared.seed);
      const result: TurnResolution = {
        ...resolved,
        snapshots: [
          { tick: 0, label: "Orders locked", state: { ...prepared, phase: "resolution" }, events: [] },
          ...resolved.snapshots
        ]
      };
      setLockedOrders(prepared.orders[faction]);
      setReportFaction(faction);
      setResolution(result);
      setGame({ ...prepared, phase: "resolution" });
      setReplayTick(0);
      setReplaySettled(false);
      setReplayPlaying(!prepared.settings.reducedMotion);
      setCommitOpen(false);
      setTutorialOpen((open) => open);
      resetUiSelection();
      playCue("confirm", prepared.settings.soundVolume);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Resolution failed.", "warning");
    }
  }, [game, notify, resetUiSelection, saveState, viewFaction]);

  const finishReplay = useCallback(() => {
    if (!game || !resolution || replaySettled) return;
    const firstReportFaction = reportFaction ?? (game.mode === "local" ? game.activePlanningFaction : game.humanFaction);
    const next: GameState = {
      ...resolution.finalState,
      activePlanningFaction: game.mode === "local" ? firstReportFaction : resolution.finalState.activePlanningFaction,
      phase: resolution.finalState.victory.winner ? "complete" : "aftermath"
    };
    setReplayPlaying(false);
    setReplaySettled(true);
    setGame(next);
    setReportOpen(true);
    setReportFaction(firstReportFaction);
    saveState(next, true);
    playCue("radio", next.settings.soundVolume);
  }, [game, replaySettled, reportFaction, resolution, saveState]);

  useEffect(() => {
    if (!resolution || !replayPlaying) return;
    const maxTick = resolution.snapshots.length - 1;
    if (replayTick >= maxTick) {
      setReplayPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setReplayTick((tick) => Math.min(maxTick, tick + 1)), 950 / replaySpeed);
    return () => window.clearTimeout(timer);
  }, [replayPlaying, replaySpeed, replayTick, resolution]);

  useEffect(() => {
    if (!game || game.phase !== "resolution" || !currentReplayEvent) return;
    if (currentReplayEvent.kind === "battle") playCue("battle", game.settings.soundVolume);
    else if (currentReplayEvent.kind === "detection") playCue("radio", game.settings.soundVolume);
  }, [currentReplayEvent, game]);

  useEffect(() => {
    if (!followAction || !currentReplayEvent?.regionId || !displayState) return;
    const region = displayState.regions.find((candidate) => candidate.id === currentReplayEvent.regionId);
    if (region) setCamera({ x: 600 - region.center.x, y: 330 - region.center.y, scale: 1.08 });
  }, [currentReplayEvent, displayState, followAction]);

  const continueAfterReport = useCallback(() => {
    if (!game) return;
    setReportOpen(false);
    if (game.mode === "local" && !localReportShared) {
      setLocalReportShared(true);
      setReportFaction("axis");
      setHandoffPurpose("report");
      setHandoffOpen(true);
      setToasts([]);
      setGame({ ...game, phase: "handoff", activePlanningFaction: "axis" });
      resetUiSelection();
      return;
    }
    if (game.victory.winner) {
      setVictoryOpen(true);
      return;
    }
    const next: GameState = {
      ...game,
      phase: "briefing",
      activePlanningFaction: game.mode === "local" ? "axis" : game.humanFaction,
      orders: { axis: [], soviet: [] }
    };
    setGame(next);
    setResolution(null);
    setReplayTick(0);
    setReplaySettled(false);
    setLockedOrders([]);
    setLocalReportShared(false);
    setReportFaction(null);
    setBriefingOpen(true);
    resetUiSelection();
    saveState(next, true);
  }, [game, localReportShared, resetUiSelection, saveState]);

  const restartScenario = useCallback(() => {
    if (!game) return;
    const restarted = createInitialState(smolenskScenario, game.mode, game.humanFaction, game.seed);
    setGame(restarted);
    setResolution(null);
    setVictoryOpen(false);
    setMenuOpen(false);
    setBriefingOpen(true);
    setTutorialOpen(false);
    setTutorialRequested(false);
    setLocalReportShared(false);
    setReportFaction(null);
    resetUiSelection();
  }, [game, resetUiSelection]);

  const exitToTitle = useCallback(() => {
    setGame(null);
    setResolution(null);
    setMenuOpen(false);
    setVictoryOpen(false);
    setReportOpen(false);
    setLocalReportShared(false);
    setReportFaction(null);
    setBriefingOpen(false);
    setTutorialOpen(false);
    resetUiSelection();
  }, [resetUiSelection]);

  const exportSave = useCallback(() => {
    if (!game) return;
    const exportState: GameState = game.phase === "resolution" ? { ...game, phase: "planning" } : game;
    const blob = new Blob([serialize(exportState)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `erzhan-turn-${game.turn}-omniscient-save.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    notify("Save exported. Local multiplayer saves contain authoritative state.", "warning");
  }, [game, notify]);

  const importSave = useCallback(async (file: File) => {
    try {
      const restored = deserialize(await file.text());
      const loaded = restored.phase === "resolution" ? { ...restored, phase: "planning" as const } : restored;
      setGame(loaded);
      setResolution(null);
      setMenuOpen(false);
      setBriefingOpen(loaded.phase === "briefing");
      setReportOpen(loaded.phase === "aftermath");
      setVictoryOpen(loaded.phase === "complete");
      setReportFaction(loaded.phase === "aftermath" || loaded.phase === "complete" ? (loaded.mode === "local" ? loaded.activePlanningFaction : loaded.humanFaction) : null);
      setHandoffOpen(loaded.phase === "handoff");
      setHandoffPurpose("planning");
      resetUiSelection();
      saveState(loaded, true);
      notify("Save imported successfully.", "success");
    } catch {
      notify("That file is not a valid ERZHAN save.", "warning");
    }
  }, [notify, resetUiSelection, saveState]);

  const updateSettings = useCallback((changes: Partial<GameSettings>) => {
    setGame((current) => current ? { ...current, settings: { ...current.settings, ...changes } } : current);
  }, []);

  useEffect(() => {
    if (!game) return;
    const root = document.documentElement;
    root.dataset.colorblind = String(game.settings.colorblind);
    root.dataset.highContrast = String(game.settings.highContrast);
    root.dataset.reducedMotion = String(game.settings.reducedMotion);
    root.dataset.textScale = String(Math.round(game.settings.textScale * 100));
  }, [game]);

  const cycleCommander = useCallback((_commander: unknown, unit: Unit) => {
    if (!game || game.phase !== "planning") return;
    const candidates = game.commanders.filter((commander) => commander.faction === unit.faction);
    const currentIndex = candidates.findIndex((commander) => commander.id === unit.commanderId);
    const next = candidates[(currentIndex + 1) % candidates.length];
    if (!next) return;
    setGame((current) => current ? {
      ...current,
      units: current.units.map((candidate) => candidate.id === unit.id ? { ...candidate, commanderId: next.id } : candidate)
    } : current);
    notify(`${next.name} assigned to ${unit.shortName}.`, "success");
  }, [game, notify]);

  const selectContact = useCallback((contact: IntelContact) => {
    setSelectedContactId(contact.contactId);
    setSelectedRegionId(contact.regionId);
    setSelectedOrderId(null);
    setRightTab("intelligence");
  }, []);

  const tutorialStep = uiTutorialSteps[tutorialIndex] ?? null;
  const blockingModalOpen = commitOpen || briefingOpen || handoffOpen || reportOpen || settingsOpen || menuOpen || eventLogOpen || victoryOpen;
  const tutorialCanAdvance = useMemo(() => {
    const target = tutorialStep?.id;
    if (!target) return true;
    if (target === "select-unit" || target === "read-readiness") return selectedUnitIds.length > 0;
    if (target === "draw-move") return ownOrders.some((order) => order.type === "move");
    if (target === "draw-attack") return ownOrders.some((order) => order.type === "attack");
    if (target === "inspect-intel") return Boolean(selectedContactId);
    if (target === "order-recon") return ownOrders.some((order) => order.type === "recon");
    if (target === "place-reserve") return ownOrders.some((order) => order.type === "reserve");
    if (target === "commit") return game?.phase === "resolution" || game?.phase === "aftermath" || game?.phase === "complete";
    if (target === "watch-replay") return replayTick > 0 || replaySettled;
    if (target === "read-report") return reportOpen;
    return true;
  }, [game?.phase, ownOrders, replaySettled, replayTick, reportOpen, selectedContactId, selectedUnitIds.length, tutorialStep?.id]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (!game || isEditableTarget(event.target)) return;
      if (blockingModalOpen) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undoOrders();
        return;
      }
      if (event.key === "Escape") {
        setActiveOrderType(null);
        setDraftPath([]);
        setIsDrawing(false);
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        if (selectedOrder) deleteSelectedOrder();
        return;
      }
      if (game.phase === "resolution" && event.code === "Space") {
        event.preventDefault();
        setReplayPlaying((playing) => !playing);
        return;
      }
      if (game.phase !== "planning") return;
      const orderKeys: Record<string, OrderType> = { m: "move", a: "attack", d: "defend", r: "recon", v: "reserve", w: "withdraw" };
      const type = orderKeys[event.key.toLowerCase()];
      if (type) chooseOrderType(type);
      if (event.key.toLowerCase() === "i") {
        setActiveOverlays((current) => current.includes("intel") ? current.filter((overlay) => overlay !== "intel") : [...current, "intel"]);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [blockingModalOpen, chooseOrderType, deleteSelectedOrder, game, selectedOrder, undoOrders]);

  if (!game || !displayState || !factionView) {
    return <StartScreen onStart={startGame} hasAutosave={hasAutosave} onContinue={continueAutosave} />;
  }

  const report = resolution?.reports[viewFaction] ?? game.lastReport[viewFaction];
  const reportTurn = resolution?.snapshots[0]?.state.turn ?? game.turn;
  const maxReplayTick = Math.max(0, (resolution?.snapshots.length ?? 1) - 1);

  return (
    <main
      className="game-shell"
      data-colorblind={game.settings.colorblind}
      data-high-contrast={game.settings.highContrast}
      data-reduced-motion={game.settings.reducedMotion}
      data-text-scale={Math.round(game.settings.textScale * 100)}
    >
      <TopBar
        phase={game.phase}
        turn={game.turn}
        maximumTurns={smolenskScenario.maximumTurns}
        date={formatOperationalDate(game.date)}
        faction={viewFaction}
        weather={displayState.weather}
        orderCount={ownOrders.length}
        warningCount={validation.warnings.length}
        impossibleCount={validation.impossible.length}
        supplyWarningCount={supplyWarnings}
        seed={game.seed}
        canCommit={game.phase === "planning" && ownOrders.length > 0}
        onCommit={() => setCommitOpen(true)}
        onSave={() => saveState(game)}
        onSettings={() => setSettingsOpen(true)}
        onMenu={() => setMenuOpen(true)}
      />

      <UnitPanel
        units={selectedUnits}
        commanders={factionView.commanders}
        orders={ownOrders}
        activeUnitId={activeUnitId}
        onActiveUnitChange={(unit) => setActiveUnitId(unit.id)}
        onCommanderSelect={cycleCommander}
        onClearSelection={() => {
          setSelectedUnitIds([]);
          setActiveUnitId(null);
        }}
      />

      <StrategicMap
        regions={displayState.regions}
        units={factionView.friendlyUnits.filter((unit) => !unit.eliminated)}
        contacts={activeOverlays.includes("intel") ? factionView.contacts : []}
        orders={mapOrders}
        viewFaction={viewFaction}
        currentTurn={displayState.turn}
        activeOverlays={activeOverlays}
        supplyByRegion={regionalSupply}
        weather={displayState.weather}
        visibleRegionIds={visibleRegions}
        selectedRegionId={selectedRegionId}
        selectedUnitIds={selectedUnitIds}
        selectedOrderId={selectedOrderId}
        hoveredRegionId={hoveredRegionId}
        interactionMode={activeOrderType ? "route" : "select"}
        camera={camera}
        onCameraChange={setCamera}
        onRegionSelect={(region) => {
          if (suppressRegionClickRef.current) {
            suppressRegionClickRef.current = false;
            return;
          }
          if (activeOrderType) {
            finishRoute(region, false);
            return;
          }
          setSelectedRegionId(region.id);
          setSelectedContactId(null);
          if (!activeOrderType) {
            setSelectedOrderId(null);
            setRightTab("region");
          }
        }}
        onRegionHover={(region) => setHoveredRegionId(region?.id ?? null)}
        onRegionPointerDown={startRoute}
        onRegionPointerEnter={extendRoute}
        onRegionPointerUp={finishRoute}
        onUnitSelect={selectUnit}
        onContactSelect={selectContact}
        onOrderSelect={(order) => {
          if (order.id === "draft-operation") return;
          setSelectedOrderId(order.id);
          setSelectedRegionId(order.targetRegionId);
          setRightTab("operation");
        }}
        onBackgroundSelect={() => {
          setSelectedRegionId(null);
          setSelectedContactId(null);
        }}
      />

      <ContextPanel
        region={selectedRegion}
        contact={selectedContact}
        order={selectedOrder}
        orderUnits={selectedOrder ? factionView.friendlyUnits.filter((unit) => selectedOrder.unitIds.includes(unit.id)) : []}
        currentTurn={displayState.turn}
        supplyLevel={selectedRegion ? regionalSupply[selectedRegion.id] : undefined}
        objectives={smolenskScenario.objectives[viewFaction]}
        completedObjectives={completedObjectives}
        activeTab={rightTab}
        onTabChange={setRightTab}
        onOrderChange={(changes) => {
          if (!selectedOrder) return;
          replaceFactionOrders(ownOrders.map((order) => order.id === selectedOrder.id ? { ...order, ...changes } : order));
        }}
        onDeleteOrder={() => deleteSelectedOrder()}
        onFocusRegion={(region) => {
          setSelectedRegionId(region.id);
          setCamera({ x: 600 - region.center.x, y: 330 - region.center.y, scale: 1.08 });
        }}
      />

      {game.phase === "resolution" ? (
        <ReplayControls
          isPlaying={replayPlaying}
          tick={replayTick}
          maxTick={maxReplayTick}
          speed={replaySpeed}
          currentEvent={currentReplayEvent}
          visibleEventCount={visibleEvents.length}
          followAction={followAction}
          showPlanGhosts={showPlanGhosts}
          onPlayPause={() => setReplayPlaying((playing) => !playing)}
          onStepBackward={() => setReplayTick((tick) => Math.max(0, tick - 1))}
          onStepForward={() => setReplayTick((tick) => Math.min(maxReplayTick, tick + 1))}
          onSeek={setReplayTick}
          onSpeedChange={setReplaySpeed}
          onFollowActionChange={setFollowAction}
          onShowPlanGhostsChange={setShowPlanGhosts}
          onOpenEventLog={() => setEventLogOpen(true)}
          onFinish={finishReplay}
        />
      ) : (
        <OrderToolbar
          activeOrderType={activeOrderType}
          enabled={game.phase === "planning"}
          showAdvanced={showAdvancedOrders}
          canUndo={undoStack.length > 0}
          canDelete={Boolean(selectedOrder)}
          hint={selectedUnits.length === 0 ? "Select a friendly counter, choose an order, then draw on the map." : undefined}
          onSelectOrderType={chooseOrderType}
          onToggleAdvanced={() => setShowAdvancedOrders((show) => !show)}
          onUndo={undoOrders}
          onDelete={deleteSelectedOrder}
          onCancel={() => {
            setActiveOrderType(null);
            setDraftPath([]);
            setIsDrawing(false);
          }}
        />
      )}

      <div className="overlay-switcher" aria-label="Map overlays">
        {overlayButtons.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={activeOverlays.includes(id) ? "is-active" : ""}
            onClick={() => setActiveOverlays((current) => current.includes(id) ? current.filter((overlay) => overlay !== id) : [...current, id])}
            aria-pressed={activeOverlays.includes(id)}
            title={`${label} overlay`}
          >
            <Icon size={14} /><span>{label}</span>
          </button>
        ))}
      </div>

      <MapMiniature regions={displayState.regions} viewFaction={viewFaction} selectedRegionId={selectedRegionId} onResetView={() => setCamera(DEFAULT_CAMERA)} />

      <CommitOperationModal open={commitOpen} orders={ownOrders} validation={validation} onClose={() => setCommitOpen(false)} onConfirm={lockAndResolve} />
      <HandoffModal
        open={handoffOpen}
        incomingFaction={game.activePlanningFaction}
        outgoingFaction={oppositeFaction(game.activePlanningFaction)}
        actionLabel={handoffPurpose === "report" ? "Open Axis operational report" : undefined}
        onReveal={() => {
          setHandoffOpen(false);
          if (handoffPurpose === "report") {
            setReportOpen(true);
            setGame((current) => current ? { ...current, phase: "aftermath" } : current);
          } else {
            setBriefingOpen(true);
            setGame((current) => current ? { ...current, phase: "briefing" } : current);
          }
        }}
      />
      <TurnReportModal
        open={reportOpen}
        report={report}
        regions={displayState.regions}
        turn={reportTurn}
        onContinue={continueAfterReport}
        onEventSelect={(event) => {
          if (event.regionId) setSelectedRegionId(event.regionId);
          setReportOpen(false);
          setEventLogOpen(true);
        }}
      />

      <GameModal
        open={briefingOpen}
        title={`Turn ${game.turn} · Intelligence briefing`}
        eyebrow={`${viewFaction === "axis" ? "German" : "Soviet"} field command · ${formatOperationalDate(game.date)}`}
        description={smolenskScenario.briefing[viewFaction]}
        size="large"
        footer={<button className="primary-button primary-button--large" onClick={beginPlanning}><Binoculars size={16} /> Begin secret planning</button>}
      >
        <div className="briefing-grid">
          <section>
            <span className="panel-kicker">Known situation</span>
            <h3>{factionView.contacts.length} enemy reports remain active</h3>
            <div className="briefing-contacts">
              {factionView.contacts.slice(0, 5).map((contact) => (
                <button key={contact.contactId} onClick={() => { selectContact(contact); setBriefingOpen(false); setGame((current) => current ? { ...current, phase: "planning" } : current); }}>
                  <span>{contact.estimatedType?.slice(0, 3).toUpperCase() ?? "?"}</span>
                  <b>{displayState.regions.find((region) => region.id === contact.regionId)?.name}</b>
                  <small>{Math.round(contact.confidence)}% confidence · {contact.source}</small>
                </button>
              ))}
            </div>
          </section>
          <section>
            <span className="panel-kicker">Operational objectives</span>
            <ol className="briefing-objectives">
              {smolenskScenario.objectives[viewFaction].map((objective, index) => <li key={objective}><i>{index + 1}</i><span>{objective}</span></li>)}
            </ol>
          </section>
          <section className="briefing-forecast">
            <span className="panel-kicker">Forecast & logistics</span>
            <div><b>{displayState.weather.north}</b><small>Northern sector</small></div>
            <div><b>{displayState.weather.central}</b><small>Central sector</small></div>
            <div><b>{displayState.weather.south}</b><small>Southern sector</small></div>
            <p className={supplyWarnings > 0 ? "has-warning" : ""}><AlertTriangle size={15} /> {supplyWarnings || "No"} critical supply warning{supplyWarnings === 1 ? "" : "s"}</p>
          </section>
        </div>
      </GameModal>

      <GameModal
        open={settingsOpen}
        title="Field accessibility"
        eyebrow="Display & audio"
        description="These settings affect presentation only. They never alter the simulation result."
        onClose={() => setSettingsOpen(false)}
        footer={<button className="primary-button" onClick={() => setSettingsOpen(false)}>Apply settings</button>}
      >
        <div className="settings-list">
          <label><span><b>Colorblind palette</b><small>Cyan and orange faction inks plus patterns</small></span><input type="checkbox" checked={game.settings.colorblind} onChange={(event) => updateSettings({ colorblind: event.target.checked })} /></label>
          <label><span><b>High contrast</b><small>Removes grain and strengthens map boundaries</small></span><input type="checkbox" checked={game.settings.highContrast} onChange={(event) => updateSettings({ highContrast: event.target.checked })} /></label>
          <label><span><b>Reduced motion</b><small>Resolution begins paused and transitions become discrete</small></span><input type="checkbox" checked={game.settings.reducedMotion} onChange={(event) => updateSettings({ reducedMotion: event.target.checked })} /></label>
          <label className="range-setting"><span><b>Text scale</b><small>{Math.round(game.settings.textScale * 100)}%</small></span><input type="range" min="1" max="1.3" step="0.15" value={game.settings.textScale} onChange={(event) => updateSettings({ textScale: Number(event.target.value) })} /></label>
          <label className="range-setting"><span><b><Volume2 size={15} /> Sound effects</b><small>{Math.round(game.settings.soundVolume * 100)}%</small></span><input type="range" min="0" max="1" step="0.05" value={game.settings.soundVolume} onChange={(event) => updateSettings({ soundVolume: Number(event.target.value) })} /></label>
        </div>
      </GameModal>

      <GameModal open={menuOpen} title="Command menu" eyebrow="ERZHAN" onClose={() => setMenuOpen(false)} size="small">
        <div className="command-menu">
          <button onClick={() => saveState(game)}><Save size={17} /><span><b>Save operation</b><small>Store a local browser checkpoint</small></span></button>
          <button onClick={exportSave}><Download size={17} /><span><b>Export JSON save</b><small>Contains authoritative state; keep hidden in local play</small></span></button>
          <button onClick={() => importRef.current?.click()}><FileUp size={17} /><span><b>Import JSON save</b><small>Validate and restore a checkpoint</small></span></button>
          <button onClick={restartScenario}><RotateCcw size={17} /><span><b>Restart scenario</b><small>Return to the opening briefing</small></span></button>
          <button onClick={exitToTitle}><X size={17} /><span><b>Exit to title</b><small>Your last manual save remains available</small></span></button>
        </div>
      </GameModal>

      <GameModal open={eventLogOpen} title="Resolution event log" eyebrow={`Turn ${reportTurn}`} onClose={() => { setEventLogOpen(false); if (game.phase === "aftermath" || game.phase === "complete") setReportOpen(true); }} size="large">
        <div className="event-log-list">
          {visibleEvents.length === 0 ? <p>No events are visible to this command.</p> : visibleEvents.map((event: GameEvent) => (
            <button key={event.id} onClick={() => { if (event.regionId) setSelectedRegionId(event.regionId); setEventLogOpen(false); if (game.phase === "aftermath" || game.phase === "complete") setReportOpen(true); }}>
              <i className={`event-severity--${event.severity}`} />
              <span><small>TICK {event.tick} · {event.kind}</small><b>{event.title}</b><p>{event.description}</p>{event.factors?.length ? <em>{event.factors.join(" · ")}</em> : null}</span>
            </button>
          ))}
        </div>
      </GameModal>

      <GameModal
        open={victoryOpen}
        title={game.victory.winner === "draw" ? "Operational stalemate" : `${game.victory.winner === viewFaction ? "Victory" : "Defeat"} in the corridor`}
        eyebrow="Scenario complete"
        description={game.victory.reason}
        tone={game.victory.winner === viewFaction ? "success" : "warning"}
        size="large"
        footer={<><button className="secondary-button" onClick={exitToTitle}>Return to title</button><button className="primary-button" onClick={restartScenario}><RotateCcw size={15} /> Replay scenario</button></>}
      >
        <div className="victory-summary">
          <div><span>AXIS SCORE</span><strong>{game.victory.axisScore}</strong></div>
          <i>—</i>
          <div><span>SOVIET SCORE</span><strong>{game.victory.sovietScore}</strong></div>
          <p>The result reflects objectives, losses, supply continuity, preserved formations, and the operational timetable.</p>
        </div>
      </GameModal>

      <TutorialOverlay
        open={tutorialOpen}
        step={tutorialStep}
        stepIndex={tutorialIndex}
        totalSteps={uiTutorialSteps.length}
        canAdvance={tutorialCanAdvance}
        onBack={() => setTutorialIndex((index) => Math.max(0, index - 1))}
        onNext={() => {
          if (tutorialIndex >= uiTutorialSteps.length - 1) setTutorialOpen(false);
          else setTutorialIndex((index) => index + 1);
        }}
        onSkip={() => setTutorialOpen(false)}
      />

      <input
        ref={importRef}
        hidden
        type="file"
        tabIndex={-1}
        aria-hidden="true"
        accept="application/json,.json"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void importSave(file);
          event.target.value = "";
        }}
      />

      <div className="toast-region" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => <div key={toast.id} className={`toast toast--${toast.tone}`}>{toast.tone === "success" ? <CheckCircle2 size={15} /> : toast.tone === "warning" ? <AlertTriangle size={15} /> : null}{toast.text}</div>)}
      </div>
    </main>
  );
}
