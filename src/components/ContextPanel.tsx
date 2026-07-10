import { useState } from "react";
import {
  AlertTriangle,
  Binoculars,
  Check,
  ChevronRight,
  Clock3,
  Crosshair,
  Eye,
  Flag,
  MapPinned,
  Radio,
  Route,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import type {
  IntelContact,
  Order,
  Posture,
  Region,
  SupplyLevel,
  Unit,
} from "../game/types";

export type ContextPanelTab = "operation" | "intelligence" | "region" | "objectives";

export interface ContextPanelProps {
  region?: Region | null;
  contact?: IntelContact | null;
  order?: Order | null;
  orderUnits?: Unit[];
  currentTurn?: number;
  supplyLevel?: SupplyLevel;
  objectives?: string[];
  completedObjectives?: string[];
  activeTab?: ContextPanelTab;
  onTabChange?: (tab: ContextPanelTab) => void;
  onOrderChange?: (changes: Partial<Order>) => void;
  onDeleteOrder?: (order: Order) => void;
  onFocusRegion?: (region: Region) => void;
}

const tabDefinitions: Array<{
  id: ContextPanelTab;
  label: string;
  icon: typeof Route;
}> = [
  { id: "operation", label: "Order", icon: Route },
  { id: "intelligence", label: "Intel", icon: Binoculars },
  { id: "region", label: "Region", icon: MapPinned },
  { id: "objectives", label: "Goals", icon: Flag },
];

const orderTypeLabels: Record<Order["type"], string> = {
  move: "Movement route",
  attack: "Offensive operation",
  support: "Supporting attack",
  defend: "Defensive line",
  fortify: "Fortification order",
  reserve: "Operational reserve",
  withdraw: "Fighting withdrawal",
  recon: "Reconnaissance mission",
  feint: "Deception operation",
  interdict: "Air interdiction zone",
  redeploy: "Strategic redeployment",
  breakout: "Encirclement breakout",
};

const confidenceLabel = (confidence: number) => {
  const normalized = confidence > 1 ? confidence / 100 : confidence;
  if (normalized >= 0.8) return "Very high";
  if (normalized >= 0.6) return "High";
  if (normalized >= 0.36) return "Medium";
  return "Low";
};

const sourceLabels: Record<IntelContact["source"], string> = {
  ground: "Ground observation",
  air: "Aerial reconnaissance",
  radio: "Radio interception",
  battle: "Battle contact",
  partisan: "Partisan report",
};

const terrainLabels: Record<Region["terrain"], string> = {
  clear: "Clear country",
  forest: "Forest",
  marsh: "Marsh",
  hills: "Hills",
  urban: "Urban",
  steppe: "Open steppe",
};

function ContextEmpty({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="context-empty">
      <span>{icon}</span>
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}

export function ContextPanel({
  region,
  contact,
  order,
  orderUnits = [],
  currentTurn = 1,
  supplyLevel,
  objectives = [],
  completedObjectives = [],
  activeTab,
  onTabChange,
  onOrderChange,
  onDeleteOrder,
  onFocusRegion,
}: ContextPanelProps) {
  const [internalTab, setInternalTab] = useState<ContextPanelTab>("operation");
  const selectedTab = activeTab ?? internalTab;
  const setSelectedTab = (tab: ContextPanelTab) => {
    if (activeTab === undefined) setInternalTab(tab);
    onTabChange?.(tab);
  };

  return (
    <aside className="context-panel panel-surface" aria-label="Map context and order details">
      <div className="context-tabs" role="tablist" aria-label="Context panel sections">
        {tabDefinitions.map(({ id, label, icon: Icon }) => {
          const hasContent =
            id === "operation" ? Boolean(order) :
              id === "intelligence" ? Boolean(contact) :
                id === "region" ? Boolean(region) : objectives.length > 0;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selectedTab === id}
              className={selectedTab === id ? "is-active" : ""}
              onClick={() => setSelectedTab(id)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
              {hasContent && <i aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <div className="context-panel__body">
        {selectedTab === "operation" && (
          order ? (
            <section className="operation-editor" aria-label="Selected operation">
              <header className="context-title">
                <span className={`order-emblem order-emblem--${order.type}`} aria-hidden="true">
                  {order.type.slice(0, 2).toUpperCase()}
                </span>
                <div>
                  <span className="panel-kicker">{orderTypeLabels[order.type]}</span>
                  <h2>{order.type.replace("-", " ")}</h2>
                  <p>{orderUnits.length || order.unitIds.length} formation{(orderUnits.length || order.unitIds.length) === 1 ? "" : "s"} assigned</p>
                </div>
              </header>

              {orderUnits.length > 0 && (
                <div className="operation-unit-list">
                  {orderUnits.map((unit) => (
                    <span key={unit.id}><i className={`faction--${unit.faction}`}>{unit.shortName.slice(0, 3)}</i>{unit.shortName}</span>
                  ))}
                </div>
              )}

              <div className="field-grid">
                <label>
                  <span>Engagement posture</span>
                  <select
                    value={order.posture}
                    onChange={(event) => onOrderChange?.({ posture: event.target.value as Posture })}
                  >
                    <option value="avoid">Avoid contact</option>
                    <option value="cautious">Cautious</option>
                    <option value="balanced">Balanced</option>
                    <option value="aggressive">Aggressive</option>
                    <option value="breakthrough">Breakthrough</option>
                    <option value="hold">Hold at all costs</option>
                  </select>
                </label>
                <label>
                  <span>Start delay</span>
                  <select
                    value={order.delay}
                    onChange={(event) => onOrderChange?.({ delay: Number(event.target.value) })}
                  >
                    {[0, 1, 2, 3, 4].map((delay) => <option key={delay} value={delay}>{delay === 0 ? "Start immediately" : `Tick ${delay + 1}`}</option>)}
                  </select>
                </label>
                <label>
                  <span>Supply priority</span>
                  <select
                    value={order.supplyPriority}
                    onChange={(event) => onOrderChange?.({ supplyPriority: event.target.value as Order["supplyPriority"] })}
                  >
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </label>
                <label>
                  <span>Halt after losses</span>
                  <div className="range-field">
                    <input
                      type="range"
                      min="10"
                      max="70"
                      step="1"
                      value={order.haltLossThreshold}
                      onChange={(event) => onOrderChange?.({ haltLossThreshold: Number(event.target.value) })}
                    />
                    <b>{order.haltLossThreshold}%</b>
                  </div>
                </label>
              </div>

              {order.type === "reserve" && (
                <label className="full-field">
                  <span>Reserve trigger</span>
                  <select
                    value={order.reserveTrigger ?? "line-breached"}
                    onChange={(event) => onOrderChange?.({ reserveTrigger: event.target.value as NonNullable<Order["reserveTrigger"]> })}
                  >
                    <option value="adjacent-enemy">Enemy enters adjacent region</option>
                    <option value="line-breached">Friendly line is breached</option>
                    <option value="armor-detected">Enemy armor is detected</option>
                    <option value="objective-lost">Objective is lost</option>
                  </select>
                </label>
              )}

              <div className="toggle-stack">
                <label>
                  <input
                    type="checkbox"
                    checked={order.requestAirSupport}
                    onChange={(event) => onOrderChange?.({ requestAirSupport: event.target.checked })}
                  />
                  <span><Crosshair size={16} aria-hidden="true" /><b>Request air support</b><small>Subject to weather, fuel, and availability.</small></span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={order.maintainCohesion}
                    onChange={(event) => onOrderChange?.({ maintainCohesion: event.target.checked })}
                  />
                  <span><ShieldAlert size={16} aria-hidden="true" /><b>Maintain cohesion</b><small>Advance more slowly to reduce separation.</small></span>
                </label>
              </div>

              <div className="operation-risk-note">
                <AlertTriangle size={17} aria-hidden="true" />
                <p><strong>Estimates, not guarantees.</strong> Arrival and contact depend on weather, command delay, and unseen opposition.</p>
              </div>

              <button type="button" className="danger-button" onClick={() => onDeleteOrder?.(order)}>
                <Trash2 size={16} aria-hidden="true" /> Delete order
              </button>
            </section>
          ) : (
            <ContextEmpty icon={<Route size={28} aria-hidden="true" />} title="No operation selected">
              Select an arrow on the map, or choose an order below and draw across adjacent provinces.
            </ContextEmpty>
          )
        )}

        {selectedTab === "intelligence" && (
          contact ? (
            <section className="intel-dossier" data-tutorial-id="intel-contact">
              <header className="context-title">
                <span className={`intel-emblem intel-emblem--${contact.state}`} aria-hidden="true">
                  {contact.estimatedType?.slice(0, 2).toUpperCase() ?? "?"}
                </span>
                <div>
                  <span className="panel-kicker">Enemy contact</span>
                  <h2>{contact.estimatedType ? `Possible ${contact.estimatedType} formation` : "Unknown formation"}</h2>
                  <p>{contact.state.replace("-", " ")} report</p>
                </div>
              </header>

              <div className="confidence-display">
                <div className="confidence-display__ring" style={{ "--confidence": `${Math.max(6, Math.min(100, contact.confidence > 1 ? contact.confidence : contact.confidence * 100))}%` } as React.CSSProperties}>
                  <Eye size={21} aria-hidden="true" />
                </div>
                <span><small>Intelligence confidence</small><strong>{confidenceLabel(contact.confidence)}</strong></span>
              </div>

              <dl className="intel-facts">
                <div><dt><Clock3 size={14} aria-hidden="true" /> Last observed</dt><dd>{Math.max(0, currentTurn - contact.lastObservedTurn)} turn{currentTurn - contact.lastObservedTurn === 1 ? "" : "s"} ago</dd></div>
                <div><dt><ActivityIcon /> Estimated strength</dt><dd>{contact.estimatedStrengthMin}–{contact.estimatedStrengthMax}%</dd></div>
                <div><dt><Radio size={14} aria-hidden="true" /> Source</dt><dd>{sourceLabels[contact.source]}</dd></div>
                {contact.estimatedDirection && <div><dt><Route size={14} aria-hidden="true" /> Possible movement</dt><dd>{contact.estimatedDirection}</dd></div>}
              </dl>

              <div className="intel-caveat">
                <span>?</span>
                <p>This marker is a command estimate. It may be outdated, misidentified, or deliberately deceptive.</p>
              </div>
            </section>
          ) : (
            <ContextEmpty icon={<Binoculars size={28} aria-hidden="true" />} title="No contact selected">
              Select a red intelligence marker to inspect its age, source, and estimated strength.
            </ContextEmpty>
          )
        )}

        {selectedTab === "region" && (
          region ? (
            <section className="region-dossier">
              <header className="context-title">
                <span className={`region-emblem terrain--${region.terrain}`} aria-hidden="true"><MapPinned size={21} /></span>
                <div>
                  <span className="panel-kicker">{terrainLabels[region.terrain]}</span>
                  <h2>{region.name}</h2>
                  <p>{region.controller === "axis" ? "German" : "Soviet"} controlled</p>
                </div>
              </header>

              <div className="region-stat-grid">
                <div><span>Road</span><strong>{region.roadLevel}/3</strong></div>
                <div><span>Rail</span><strong>{region.railLevel}/3</strong></div>
                <div><span>Capacity</span><strong>{region.capacity}</strong></div>
                <div><span>Fortification</span><strong>{region.fortificationLevel}/3</strong></div>
                <div><span>City</span><strong>{region.cityLevel}/3</strong></div>
                <div><span>Supply</span><strong>{supplyLevel?.replace("-", " ") ?? "Unknown"}</strong></div>
              </div>

              <div className="region-tags">
                {region.supplyHub && <span>Supply hub</span>}
                {region.victoryPoints > 0 && <span>{region.victoryPoints} victory points</span>}
                {region.riverEdges.length > 0 && <span>River crossings</span>}
                {region.railOwner && <span>{region.railOwner === "axis" ? "German" : "Soviet"} rail control</span>}
              </div>

              <button type="button" className="secondary-button" onClick={() => onFocusRegion?.(region)}>
                <Crosshair size={16} aria-hidden="true" /> Center map here
              </button>
            </section>
          ) : (
            <ContextEmpty icon={<MapPinned size={28} aria-hidden="true" />} title="No province selected">
              Select a province to inspect terrain, infrastructure, capacity, and supply.
            </ContextEmpty>
          )
        )}

        {selectedTab === "objectives" && (
          <section className="objective-list">
            <header>
              <span className="panel-kicker">Operational directive</span>
              <h2>Scenario objectives</h2>
              <p>Victory depends on timing and force preservation, not territory alone.</p>
            </header>
            {objectives.length > 0 ? (
              <ol>
                {objectives.map((objective, index) => {
                  const complete = completedObjectives.includes(objective);
                  return (
                    <li key={objective} className={complete ? "is-complete" : ""}>
                      <i>{complete ? <Check size={15} aria-hidden="true" /> : index + 1}</i>
                      <span>{objective}</span>
                      <ChevronRight size={15} aria-hidden="true" />
                    </li>
                  );
                })}
              </ol>
            ) : (
              <ContextEmpty icon={<Flag size={28} aria-hidden="true" />} title="No objectives loaded">
                Scenario goals will appear here once the operation begins.
              </ContextEmpty>
            )}
          </section>
        )}
      </div>
    </aside>
  );
}

function ActivityIcon() {
  return <span className="inline-strength-icon" aria-hidden="true">%</span>;
}
