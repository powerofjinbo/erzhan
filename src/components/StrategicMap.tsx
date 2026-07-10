import { useEffect, useMemo, useRef, useState } from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  WheelEvent as ReactWheelEvent,
} from "react";
import { LocateFixed, Minus, Plus } from "lucide-react";
import type {
  Faction,
  IntelContact,
  Order,
  OrderType,
  Overlay,
  Point,
  Region,
  SupplyLevel,
  Unit,
  UnitCategory,
  WeatherByZone,
} from "../game/types";

export interface MapCamera {
  x: number;
  y: number;
  scale: number;
}

export type MapInteractionMode = "select" | "route" | "pan";

export interface StrategicMapProps {
  regions: Region[];
  units?: Unit[];
  contacts?: IntelContact[];
  orders?: Order[];
  viewFaction: Faction;
  currentTurn?: number;
  activeOverlays?: Overlay[];
  supplyByRegion?: Record<string, SupplyLevel>;
  weather?: WeatherByZone;
  visibleRegionIds?: string[];
  selectedRegionId?: string | null;
  selectedUnitIds?: string[];
  selectedOrderId?: string | null;
  hoveredRegionId?: string | null;
  interactionMode?: MapInteractionMode;
  camera?: MapCamera;
  viewBox?: string;
  className?: string;
  showMapControls?: boolean;
  showLegend?: boolean;
  onCameraChange?: (camera: MapCamera) => void;
  onRegionSelect?: (region: Region, additive: boolean) => void;
  onRegionHover?: (region: Region | null) => void;
  onRegionPointerDown?: (region: Region) => void;
  onRegionPointerEnter?: (region: Region) => void;
  onRegionPointerUp?: (region: Region) => void;
  onUnitSelect?: (unit: Unit, additive: boolean) => void;
  onContactSelect?: (contact: IntelContact) => void;
  onOrderSelect?: (order: Order) => void;
  onBackgroundSelect?: () => void;
}

interface MapSegment {
  id: string;
  start: Point;
  end: Point;
  level: number;
  owner?: Faction | null;
}

interface RiverSegment {
  id: string;
  points: Point[];
}

const DEFAULT_CAMERA: MapCamera = { x: 0, y: 0, scale: 1 };

const unitGlyphs: Record<UnitCategory, string> = {
  infantry: "II",
  guards: "G",
  motorized: "M",
  panzer: "Pz",
  tank: "T",
  cavalry: "C",
  artillery: "A",
  recon: "R",
  hq: "HQ",
};

const orderGlyphs: Record<OrderType, string> = {
  move: "M",
  attack: "A",
  support: "S",
  defend: "D",
  fortify: "F",
  reserve: "R",
  withdraw: "W",
  recon: "RC",
  feint: "FT",
  interdict: "I",
  redeploy: "RR",
  breakout: "B",
};

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

const polygonPoints = (points: Point[]) => points.map((point) => `${point.x},${point.y}`).join(" ");

const pointsEqual = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 0.75;

const toSmoothPath = (points: Point[], tension = 0.72): string => {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  const commands = [`M ${points[0].x} ${points[0].y}`];
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] ?? points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] ?? p2;
    const scale = tension / 6;
    const controlOne = {
      x: p1.x + (p2.x - p0.x) * scale,
      y: p1.y + (p2.y - p0.y) * scale,
    };
    const controlTwo = {
      x: p2.x - (p3.x - p1.x) * scale,
      y: p2.y - (p3.y - p1.y) * scale,
    };
    commands.push(
      `C ${controlOne.x} ${controlOne.y}, ${controlTwo.x} ${controlTwo.y}, ${p2.x} ${p2.y}`,
    );
  }
  return commands.join(" ");
};

const createInfrastructureSegments = (
  regions: Region[],
  kind: "road" | "rail",
): MapSegment[] => {
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const segments: MapSegment[] = [];

  regions.forEach((region) => {
    region.neighbors.forEach((neighborId) => {
      if (region.id.localeCompare(neighborId) >= 0) return;
      const neighbor = regionById.get(neighborId);
      if (!neighbor) return;
      const level = Math.min(
        kind === "road" ? region.roadLevel : region.railLevel,
        kind === "road" ? neighbor.roadLevel : neighbor.railLevel,
      );
      if (level <= 0) return;
      segments.push({
        id: `${kind}-${region.id}-${neighborId}`,
        start: region.center,
        end: neighbor.center,
        level,
        owner: kind === "rail" && region.railOwner === neighbor.railOwner ? region.railOwner : null,
      });
    });
  });

  return segments;
};

const createRiverSegments = (regions: Region[]): RiverSegment[] => {
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const segments: RiverSegment[] = [];

  regions.forEach((region) => {
    region.riverEdges.forEach((neighborId) => {
      if (region.id.localeCompare(neighborId) >= 0) return;
      const neighbor = regionById.get(neighborId);
      if (!neighbor) return;
      const shared = region.polygon.filter((point) =>
        neighbor.polygon.some((candidate) => pointsEqual(point, candidate)),
      );

      if (shared.length >= 2) {
        segments.push({ id: `river-${region.id}-${neighborId}`, points: [shared[0], shared.at(-1)!] });
        return;
      }

      const midpoint = {
        x: (region.center.x + neighbor.center.x) / 2,
        y: (region.center.y + neighbor.center.y) / 2,
      };
      const delta = { x: neighbor.center.x - region.center.x, y: neighbor.center.y - region.center.y };
      const length = Math.max(1, Math.hypot(delta.x, delta.y));
      const normal = { x: -delta.y / length, y: delta.x / length };
      segments.push({
        id: `river-${region.id}-${neighborId}`,
        points: [
          { x: midpoint.x - normal.x * 32, y: midpoint.y - normal.y * 32 },
          { x: midpoint.x + normal.x * 32, y: midpoint.y + normal.y * 32 },
        ],
      });
    });
  });

  return segments;
};

const orderRegionIds = (order: Order) => {
  const ids = [...order.path];
  if (ids.at(-1) !== order.targetRegionId) ids.push(order.targetRegionId);
  return ids;
};

const getContactGlyph = (contact: IntelContact) => {
  if (contact.state === "possible") return "?";
  if (!contact.estimatedType) return "?";
  return unitGlyphs[contact.estimatedType];
};

const activationKey = (event: ReactKeyboardEvent, activate: () => void) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  activate();
};

const directionalRegion = (
  current: Region,
  regions: Region[],
  regionById: Map<string, Region>,
  key: string,
) => {
  const score = (candidate: Region) => {
    const dx = candidate.center.x - current.center.x;
    const dy = candidate.center.y - current.center.y;
    const primary = key === "ArrowRight" ? dx : key === "ArrowLeft" ? -dx : key === "ArrowDown" ? dy : -dy;
    const cross = key === "ArrowRight" || key === "ArrowLeft" ? Math.abs(dy) : Math.abs(dx);
    if (primary <= 2) return Number.POSITIVE_INFINITY;
    return Math.hypot(dx, dy) + (cross / primary) * 90;
  };

  const nearest = (candidates: Region[]) =>
    candidates
      .map((candidate) => ({ candidate, score: score(candidate) }))
      .filter(({ score: candidateScore }) => Number.isFinite(candidateScore))
      .sort((a, b) => a.score - b.score)[0]?.candidate;

  const adjacent = current.neighbors
    .map((id) => regionById.get(id))
    .filter((region): region is Region => Boolean(region));
  return nearest(adjacent) ?? nearest(regions);
};

/**
 * Presentational operational map. Pass only units, contacts, and orders that are
 * valid for `viewFaction`; the component deliberately performs no hidden-state lookup.
 */
export function StrategicMap({
  regions,
  units = [],
  contacts = [],
  orders = [],
  viewFaction,
  currentTurn = 1,
  activeOverlays = ["terrain", "control", "rail", "objectives"],
  supplyByRegion = {},
  weather,
  visibleRegionIds,
  selectedRegionId = null,
  selectedUnitIds = [],
  selectedOrderId = null,
  hoveredRegionId = null,
  interactionMode = "select",
  camera,
  viewBox = "0 0 1200 760",
  className = "",
  showMapControls = true,
  showLegend = true,
  onCameraChange,
  onRegionSelect,
  onRegionHover,
  onRegionPointerDown,
  onRegionPointerEnter,
  onRegionPointerUp,
  onUnitSelect,
  onContactSelect,
  onOrderSelect,
  onBackgroundSelect,
}: StrategicMapProps) {
  const [internalCamera, setInternalCamera] = useState<MapCamera>(DEFAULT_CAMERA);
  const [keyboardRegionId, setKeyboardRegionId] = useState<string | null>(
    () => selectedRegionId ?? regions[0]?.id ?? null,
  );
  const activeCamera = camera ?? internalCamera;
  const svgRef = useRef<SVGSVGElement>(null);
  const regionElements = useRef(new Map<string, SVGPolygonElement>());
  const panStart = useRef<{ pointerX: number; pointerY: number; camera: MapCamera } | null>(null);
  const regionById = useMemo(() => new Map(regions.map((region) => [region.id, region])), [regions]);
  const visibleSet = useMemo(
    () => (visibleRegionIds ? new Set(visibleRegionIds) : null),
    [visibleRegionIds],
  );
  const selectedUnits = useMemo(() => new Set(selectedUnitIds), [selectedUnitIds]);
  const overlays = useMemo(() => new Set(activeOverlays), [activeOverlays]);
  const roads = useMemo(() => createInfrastructureSegments(regions, "road"), [regions]);
  const rails = useMemo(() => createInfrastructureSegments(regions, "rail"), [regions]);
  const rivers = useMemo(() => createRiverSegments(regions), [regions]);
  const unitsByRegion = useMemo(() => {
    const grouped = new Map<string, Unit[]>();
    units
      .filter((unit) => !unit.eliminated)
      .forEach((unit) => grouped.set(unit.regionId, [...(grouped.get(unit.regionId) ?? []), unit]));
    return grouped;
  }, [units]);
  const contactsByRegion = useMemo(() => {
    const grouped = new Map<string, IntelContact[]>();
    contacts.forEach((contact) =>
        grouped.set(contact.regionId, [...(grouped.get(contact.regionId) ?? []), contact]),
      );
    return grouped;
  }, [contacts]);

  useEffect(() => {
    if (selectedRegionId && regionById.has(selectedRegionId)) {
      setKeyboardRegionId(selectedRegionId);
      return;
    }
    if (!keyboardRegionId || !regionById.has(keyboardRegionId)) {
      setKeyboardRegionId(regions[0]?.id ?? null);
    }
  }, [keyboardRegionId, regionById, regions, selectedRegionId]);

  const moveKeyboardRegion = (current: Region, key: string) => {
    const target = key === "Home"
      ? regions[0]
      : key === "End"
        ? regions.at(-1)
        : directionalRegion(current, regions, regionById, key);
    if (!target) return;
    setKeyboardRegionId(target.id);
    window.requestAnimationFrame(() => regionElements.current.get(target.id)?.focus());
  };

  const updateCamera = (next: MapCamera) => {
    const normalized = { ...next, scale: clamp(next.scale, 0.72, 2.7) };
    if (!camera) setInternalCamera(normalized);
    onCameraChange?.(normalized);
  };

  const handleWheel = (event: ReactWheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const multiplier = event.deltaY > 0 ? 0.9 : 1.1;
    updateCamera({ ...activeCamera, scale: activeCamera.scale * multiplier });
  };

  const handleMapPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    const canPan = interactionMode === "pan" || event.button === 1 || event.altKey;
    if (!canPan) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    panStart.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      camera: activeCamera,
    };
  };

  const handleMapPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!panStart.current) return;
    const bounds = svgRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const [, , width = 1200, height = 760] = viewBox.split(/\s+/).map(Number);
    const factorX = width / Math.max(bounds.width, 1);
    const factorY = height / Math.max(bounds.height, 1);
    updateCamera({
      ...panStart.current.camera,
      x: panStart.current.camera.x + (event.clientX - panStart.current.pointerX) * factorX,
      y: panStart.current.camera.y + (event.clientY - panStart.current.pointerY) * factorY,
    });
  };

  const handleMapPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!panStart.current) return;
    panStart.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <section
      className={`strategic-map-shell ${className}`.trim()}
      aria-label="Strategic operations map"
      data-interaction-mode={interactionMode}
    >
      <svg
        ref={svgRef}
        className="strategic-map"
        viewBox={viewBox}
        role="application"
        aria-label="Eastern Front province map"
        aria-describedby="strategic-map-keyboard-help"
        onWheel={handleWheel}
        onPointerDown={handleMapPointerDown}
        onPointerMove={handleMapPointerMove}
        onPointerUp={handleMapPointerUp}
        onPointerCancel={handleMapPointerUp}
      >
        <defs>
          <filter id="map-paper-grain" x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="3" seed="17" />
            <feColorMatrix type="saturate" values="0" />
            <feBlend mode="multiply" in="SourceGraphic" />
          </filter>
          <filter id="map-selection-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <pattern id="control-axis-hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
            <rect width="10" height="10" fill="var(--axis-control)" fillOpacity="0.12" />
            <line x1="0" y1="0" x2="0" y2="10" stroke="var(--axis-ink)" strokeOpacity="0.22" strokeWidth="2" />
          </pattern>
          <pattern id="control-soviet-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
            <rect width="9" height="9" fill="var(--soviet-control)" fillOpacity="0.11" />
            <line x1="0" y1="0" x2="0" y2="9" stroke="var(--soviet-ink)" strokeOpacity="0.22" strokeWidth="2" />
          </pattern>
          <pattern id="fog-hatch" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="13" height="13" fill="var(--fog-fill)" fillOpacity="0.63" />
            <line x1="0" y1="0" x2="0" y2="13" stroke="var(--fog-line)" strokeOpacity="0.23" strokeWidth="1.3" />
          </pattern>
          <marker id="map-arrow-friendly" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
            <path d="M 1 1 L 11 6 L 1 11 z" fill="var(--friendly-ink)" />
          </marker>
          <marker id="map-arrow-hostile" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
            <path d="M 1 1 L 11 6 L 1 11 z" fill="var(--hostile-ink)" />
          </marker>
        </defs>

        <rect
          className="strategic-map__background"
          width="1200"
          height="760"
          onClick={onBackgroundSelect}
        />

        <g transform={`translate(${activeCamera.x} ${activeCamera.y}) scale(${activeCamera.scale})`}>
          <g className={`strategic-map__terrain-layer ${overlays.has("terrain") ? "" : "is-muted"}`}>
            {regions.map((region) => (
              <path
                key={`terrain-${region.id}`}
                d={`M ${region.polygon.map((point) => `${point.x} ${point.y}`).join(" L ")} Z`}
                className={`strategic-map__province terrain--${region.terrain}`}
                data-region-id={region.id}
              />
            ))}
          </g>

          {overlays.has("weather") && weather && (
            <g className="strategic-map__weather-layer" aria-hidden="true">
              {regions.map((region) => (
                <polygon
                  key={`weather-${region.id}`}
                  points={polygonPoints(region.polygon)}
                  className={`strategic-map__weather-region weather--${weather[region.weatherZone]}`}
                />
              ))}
            </g>
          )}

          {overlays.has("control") && (
            <g className="strategic-map__control-layer" aria-hidden="true">
              {regions.map((region) => (
                <polygon
                  key={`control-${region.id}`}
                  points={polygonPoints(region.polygon)}
                  className={`strategic-map__control-region controller--${region.controller}`}
                />
              ))}
            </g>
          )}

          {overlays.has("supply") && (
            <g className="strategic-map__supply-layer" aria-hidden="true">
              {regions.map((region) => (
                <polygon
                  key={`supply-${region.id}`}
                  points={polygonPoints(region.polygon)}
                  className={`strategic-map__supply-region supply--${supplyByRegion[region.id] ?? "supplied"}`}
                />
              ))}
            </g>
          )}

          <g className="strategic-map__road-layer" aria-hidden="true">
            {roads.map((segment) => (
              <line
                key={segment.id}
                x1={segment.start.x}
                y1={segment.start.y}
                x2={segment.end.x}
                y2={segment.end.y}
                className={`strategic-map__road road--${segment.level}`}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>

          {overlays.has("rail") && (
            <g className="strategic-map__rail-layer" aria-hidden="true">
              {rails.map((segment) => (
                <g key={segment.id} className={`strategic-map__rail rail-owner--${segment.owner ?? "none"}`}>
                  <line
                    x1={segment.start.x}
                    y1={segment.start.y}
                    x2={segment.end.x}
                    y2={segment.end.y}
                    className="strategic-map__rail-bed"
                    vectorEffect="non-scaling-stroke"
                  />
                  <line
                    x1={segment.start.x}
                    y1={segment.start.y}
                    x2={segment.end.x}
                    y2={segment.end.y}
                    className="strategic-map__rail-track"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              ))}
            </g>
          )}

          <g className="strategic-map__river-layer" aria-hidden="true">
            {rivers.map((segment) => (
              <path
                key={segment.id}
                d={toSmoothPath(segment.points)}
                className="strategic-map__river"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>

          <g className="strategic-map__border-layer" aria-hidden="true">
            {regions.map((region) => (
              <polygon
                key={`border-${region.id}`}
                points={polygonPoints(region.polygon)}
                className="strategic-map__province-border"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>

          {visibleSet && (
            <g className="strategic-map__fog-layer" aria-hidden="true">
              {regions
                .filter((region) => !visibleSet.has(region.id))
                .map((region) => (
                  <polygon
                    key={`fog-${region.id}`}
                    points={polygonPoints(region.polygon)}
                    className="strategic-map__fog-region"
                  />
                ))}
            </g>
          )}

          <g className="strategic-map__interaction-layer">
            {regions.map((region) => {
              const supply = supplyByRegion[region.id];
              return (
                <polygon
                  key={`interaction-${region.id}`}
                  ref={(element) => {
                    if (element) regionElements.current.set(region.id, element);
                    else regionElements.current.delete(region.id);
                  }}
                  points={polygonPoints(region.polygon)}
                  className={`strategic-map__region-hit ${selectedRegionId === region.id ? "is-selected" : ""} ${hoveredRegionId === region.id ? "is-hovered" : ""}`}
                  role="button"
                  tabIndex={keyboardRegionId === region.id ? 0 : -1}
                  data-region-id={region.id}
                  aria-label={`${region.name}. ${region.terrain} terrain. ${region.controller} controlled.${region.supplyHub ? " Supply hub." : ""}${supply ? ` Supply ${supply}.` : ""}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onRegionSelect?.(region, event.shiftKey || event.metaKey || event.ctrlKey);
                  }}
                  onFocus={() => {
                    setKeyboardRegionId(region.id);
                    onRegionHover?.(region);
                  }}
                  onKeyDown={(event) => {
                    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
                      event.preventDefault();
                      moveKeyboardRegion(region, event.key);
                      return;
                    }
                    activationKey(event, () =>
                      onRegionSelect?.(region, event.shiftKey || event.metaKey || event.ctrlKey),
                    );
                  }}
                  onPointerDown={() => onRegionPointerDown?.(region)}
                  onPointerEnter={() => {
                    onRegionHover?.(region);
                    onRegionPointerEnter?.(region);
                  }}
                  onPointerLeave={() => onRegionHover?.(null)}
                  onPointerUp={() => onRegionPointerUp?.(region)}
                />
              );
            })}
          </g>

          <g className="strategic-map__order-layer">
            {orders.map((order) => {
              const points = orderRegionIds(order)
                .map((regionId) => regionById.get(regionId)?.center)
                .filter((point): point is Point => Boolean(point));
              const friendly = order.faction === viewFaction;
              if (points.length === 1) {
                const target = points[0];
                const draft = order.id === "draft-operation";
                return (
                  <g
                    key={order.id}
                    transform={`translate(${target.x} ${target.y})`}
                    className={`strategic-map__order strategic-map__stationary-order order--${order.type} ${friendly ? "order--friendly" : "order--hostile"} ${selectedOrderId === order.id ? "is-selected" : ""} ${draft ? "is-draft" : ""}`}
                    role="button"
                    tabIndex={-1}
                    style={draft ? { pointerEvents: "none" } : undefined}
                    aria-label={`${order.type} order in ${regionById.get(order.targetRegionId)?.name ?? "objective"}`}
                    onClick={(event) => { event.stopPropagation(); onOrderSelect?.(order); }}
                    onKeyDown={(event) => activationKey(event, () => onOrderSelect?.(order))}
                  >
                    <circle className="strategic-map__stationary-zone" r={order.type === "interdict" ? 46 : order.type === "reserve" ? 34 : 27} />
                    <circle className="strategic-map__stationary-badge" r="12" />
                    <text className="strategic-map__stationary-glyph" y="1">{orderGlyphs[order.type]}</text>
                  </g>
                );
              }
              if (points.length < 2) return null;
              const path = toSmoothPath(points);
              const target = points.at(-1)!;
              const marker = order.type === "defend" || order.type === "reserve" ? undefined : `url(#map-arrow-${friendly ? "friendly" : "hostile"})`;
              return (
                <g
                  key={order.id}
                  className={`strategic-map__order order--${order.type} ${friendly ? "order--friendly" : "order--hostile"} ${selectedOrderId === order.id ? "is-selected" : ""} ${order.id === "draft-operation" ? "is-draft" : ""}`}
                  role="button"
                  tabIndex={-1}
                  style={order.id === "draft-operation" ? { pointerEvents: "none" } : undefined}
                  aria-label={`${order.type} order to ${regionById.get(order.targetRegionId)?.name ?? "objective"}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOrderSelect?.(order);
                  }}
                  onKeyDown={(event) => activationKey(event, () => onOrderSelect?.(order))}
                >
                  <path d={path} className="strategic-map__order-hitbox" vectorEffect="non-scaling-stroke" />
                  <path
                    d={path}
                    className="strategic-map__order-path"
                    markerEnd={marker}
                    vectorEffect="non-scaling-stroke"
                  />
                  <g className="strategic-map__order-badge" transform={`translate(${target.x} ${target.y})`}>
                    <circle r="11" />
                    <text y="0.5">{orderGlyphs[order.type]}</text>
                  </g>
                </g>
              );
            })}
          </g>

          <g className="strategic-map__region-symbol-layer" aria-hidden="true">
            {regions.map((region) => (
              <g key={`symbols-${region.id}`} transform={`translate(${region.center.x} ${region.center.y})`}>
                {region.cityLevel > 0 && (
                  <circle
                    className={`strategic-map__city city--${Math.min(region.cityLevel, 3)}`}
                    r={4 + Math.min(region.cityLevel, 3) * 1.6}
                    cy="-15"
                  />
                )}
                {region.supplyHub && <path className="strategic-map__hub" d="M -6 -22 h 12 v 8 h -12 z M -3 -18 h 6" />}
                {overlays.has("objectives") && region.victoryPoints > 0 && (
                  <g className="strategic-map__objective" transform="translate(22 -17)">
                    <path d="M 0 8 V -8 M 1 -7 L 12 -3 L 1 1 Z" />
                    <text x="15" y="1">{region.victoryPoints}</text>
                  </g>
                )}
              </g>
            ))}
          </g>

          <g className="strategic-map__label-layer" aria-hidden="true">
            {regions.map((region) => (
              <text
                key={`label-${region.id}`}
                x={region.center.x}
                y={region.center.y + 20}
                className={`strategic-map__region-label ${region.cityLevel > 0 ? "is-city" : ""}`}
              >
                {region.name}
              </text>
            ))}
          </g>

          <g className="strategic-map__contact-layer">
            {[...contactsByRegion.entries()].flatMap(([regionId, regionContacts]) => {
              const region = regionById.get(regionId);
              if (!region) return [];
              return regionContacts.slice(0, 3).map((contact, index) => {
                const confidence = clamp(contact.confidence > 1 ? contact.confidence / 100 : contact.confidence, 0.04, 1);
                const age = Math.max(0, currentTurn - contact.lastObservedTurn);
                const x = region.center.x + 24 + index * 24;
                const y = region.center.y - 34 - (index % 2) * 9;
                return (
                  <g
                    key={contact.contactId}
                    transform={`translate(${x} ${y})`}
                    className={`strategic-map__contact contact--${contact.state}`}
                    role="button"
                    tabIndex={-1}
                    aria-label={`${contact.state} enemy contact in ${region.name}, ${Math.round(confidence * 100)} percent confidence, last observed ${age} turns ago`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onContactSelect?.(contact);
                    }}
                    onKeyDown={(event) => activationKey(event, () => onContactSelect?.(contact))}
                  >
                    <circle className="strategic-map__contact-ring-back" r="19" />
                    <circle
                      className="strategic-map__contact-ring"
                      r="19"
                      pathLength="100"
                      strokeDasharray={`${confidence * 100} 100`}
                    />
                    <path className="strategic-map__contact-frame" d="M 0 -14 L 14 0 L 0 14 L -14 0 Z" />
                    <text className="strategic-map__contact-glyph" y="1">{getContactGlyph(contact)}</text>
                    <text className="strategic-map__contact-age" y="30">T−{age}</text>
                  </g>
                );
              });
            })}
          </g>

          <g className="strategic-map__unit-layer">
            {[...unitsByRegion.entries()].flatMap(([regionId, regionUnits]) => {
              const region = regionById.get(regionId);
              if (!region) return [];
              return regionUnits.slice(0, 3).map((unit, index) => {
                const x = region.center.x - 44 + index * 44;
                const y = region.center.y - 13 - (index % 2) * 5;
                const isFriendly = unit.faction === viewFaction;
                return (
                  <g
                    key={unit.id}
                    transform={`translate(${x} ${y})`}
                    className={`strategic-map__unit unit--${isFriendly ? "friendly" : "hostile"} faction--${unit.faction} ${selectedUnits.has(unit.id) ? "is-selected" : ""}`}
                    role="button"
                    tabIndex={-1}
                    aria-label={`${unit.name}, ${unit.category}, strength ${Math.round(unit.strength)}, organization ${Math.round(unit.organization)}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onUnitSelect?.(unit, event.shiftKey || event.metaKey || event.ctrlKey);
                    }}
                    onKeyDown={(event) =>
                      activationKey(event, () => onUnitSelect?.(unit, event.shiftKey || event.metaKey || event.ctrlKey))
                    }
                  >
                    <rect className="strategic-map__counter-shadow" x="-22" y="-14" width="44" height="29" rx="1" />
                    <rect className="strategic-map__counter" x="-22" y="-14" width="44" height="29" rx="1" />
                    <text className="strategic-map__counter-glyph" y="-1">{unitGlyphs[unit.category]}</text>
                    <text className="strategic-map__counter-name" y="9">{unit.shortName}</text>
                    <rect className="strategic-map__counter-strength-track" x="-18" y="11" width="36" height="2.5" />
                    <rect
                      className="strategic-map__counter-strength"
                      x="-18"
                      y="11"
                      width={36 * clamp(unit.strength / 100, 0, 1)}
                      height="2.5"
                    />
                    {unit.statusEffects.length > 0 && <circle className="strategic-map__counter-alert" cx="20" cy="-12" r="4" />}
                  </g>
                );
              });
            })}
            {[...unitsByRegion.entries()].map(([regionId, regionUnits]) => {
              if (regionUnits.length <= 3) return null;
              const region = regionById.get(regionId);
              if (!region) return null;
              return (
                <g key={`stack-${regionId}`} className="strategic-map__stack-count" transform={`translate(${region.center.x + 18} ${region.center.y - 48})`}>
                  <circle r="10" />
                  <text y="1">+{regionUnits.length - 3}</text>
                </g>
              );
            })}
          </g>

        </g>
      </svg>

      {showMapControls && (
        <div className="strategic-map__controls" aria-label="Map view controls">
          <button type="button" className="icon-button" onClick={() => updateCamera({ ...activeCamera, scale: activeCamera.scale * 1.15 })} aria-label="Zoom in">
            <Plus size={17} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button" onClick={() => updateCamera({ ...activeCamera, scale: activeCamera.scale / 1.15 })} aria-label="Zoom out">
            <Minus size={17} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button" onClick={() => updateCamera(DEFAULT_CAMERA)} aria-label="Reset map view">
            <LocateFixed size={17} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="strategic-map__north" aria-hidden="true">
        <span>N</span>
        <i />
      </div>

      {showLegend && (
        <div className="strategic-map__legend" aria-label="Map legend">
          <span><i className="legend-swatch legend-swatch--friendly" /> Friendly</span>
          <span><i className="legend-swatch legend-swatch--contact" /> Contact</span>
          <span><i className="legend-line legend-line--rail" /> Rail</span>
          <span><i className="legend-line legend-line--river" /> River</span>
        </div>
      )}

      <div className="sr-only" aria-live="polite">
        {hoveredRegionId ? `${regionById.get(hoveredRegionId)?.name ?? "Region"} highlighted` : ""}
      </div>
      <p id="strategic-map-keyboard-help" className="sr-only">
        Use the arrow keys to move between provinces. Press Enter or Space to select a province or place the active order.
      </p>
    </section>
  );
}
