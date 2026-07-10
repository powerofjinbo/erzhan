import { Activity, ChevronRight, Fuel, Gauge, Shield, UserRound, X } from "lucide-react";
import type { CSSProperties } from "react";
import type { Commander, Order, Unit } from "../game/types";

export interface UnitPanelProps {
  units: Unit[];
  commanders?: Commander[];
  orders?: Order[];
  activeUnitId?: string | null;
  title?: string;
  onActiveUnitChange?: (unit: Unit) => void;
  onCommanderSelect?: (commander: Commander | undefined, unit: Unit) => void;
  onClearSelection?: () => void;
}

export interface MetricBarProps {
  label: string;
  value: number;
  icon?: React.ReactNode;
  inverse?: boolean;
  tone?: "good" | "warning" | "danger" | "neutral";
  detail?: string;
}

const categoryLabels: Record<Unit["category"], string> = {
  infantry: "Infantry division",
  guards: "Guards division",
  motorized: "Motorized division",
  panzer: "Panzer division",
  tank: "Tank corps",
  cavalry: "Cavalry division",
  artillery: "Artillery group",
  recon: "Reconnaissance group",
  hq: "Headquarters",
};

const postureLabels: Record<Order["posture"], string> = {
  avoid: "Avoid contact",
  cautious: "Cautious",
  balanced: "Balanced",
  aggressive: "Aggressive",
  breakthrough: "Breakthrough",
  hold: "Hold at all costs",
};

const clampPercent = (value: number) => Math.max(0, Math.min(100, value));

export function MetricBar({ label, value, icon, inverse = false, tone, detail }: MetricBarProps) {
  const normalized = clampPercent(value);
  const resolvedTone =
    tone ??
    (inverse
      ? normalized >= 70
        ? "danger"
        : normalized >= 40
          ? "warning"
          : "good"
      : normalized <= 25
        ? "danger"
        : normalized <= 55
          ? "warning"
          : "good");

  return (
    <div className={`metric-bar metric-bar--${resolvedTone}`} title={detail}>
      <div className="metric-bar__label">
        <span>{icon}{label}</span>
        <strong>{Math.round(value)}%</strong>
      </div>
      <div className="metric-bar__track" aria-hidden="true">
        <i style={{ "--metric-value": `${normalized}%` } as CSSProperties} />
      </div>
    </div>
  );
}

function ReadinessVerdict({ unit }: { unit: Unit }) {
  const blocked = unit.supply < 18 || unit.organization < 18 || unit.fatigue > 82;
  const strained = unit.supply < 45 || unit.organization < 45 || unit.fatigue > 55;
  return (
    <div className={`readiness-verdict ${blocked ? "is-critical" : strained ? "is-strained" : "is-ready"}`}>
      <i aria-hidden="true" />
      <span>
        <small>Operational state</small>
        <strong>{blocked ? "Unable to sustain action" : strained ? "Limited readiness" : "Ready for orders"}</strong>
      </span>
    </div>
  );
}

export function UnitPanel({
  units,
  commanders = [],
  orders = [],
  activeUnitId,
  title = "Selected formations",
  onActiveUnitChange,
  onCommanderSelect,
  onClearSelection,
}: UnitPanelProps) {
  const activeUnit = units.find((unit) => unit.id === activeUnitId) ?? units[0];
  const commander = activeUnit
    ? commanders.find((candidate) => candidate.id === activeUnit.commanderId)
    : undefined;
  const activeOrder = activeUnit
    ? orders.find((order) => order.unitIds.includes(activeUnit.id))
    : undefined;

  return (
    <aside className="unit-panel panel-surface" aria-label="Selected unit information">
      <header className="panel-header">
        <div>
          <span className="panel-kicker">Command roster</span>
          <h2>{title}</h2>
        </div>
        {units.length > 0 && (
          <button type="button" className="icon-button icon-button--quiet" onClick={onClearSelection} aria-label="Clear unit selection">
            <X size={17} aria-hidden="true" />
          </button>
        )}
      </header>

      {units.length === 0 || !activeUnit ? (
        <div className="panel-empty">
          <div className="panel-empty__reticle" aria-hidden="true"><i /></div>
          <strong>No formation selected</strong>
          <p>Select a friendly counter on the map to inspect its readiness and issue orders.</p>
          <kbd>Click counter</kbd>
        </div>
      ) : (
        <>
          {units.length > 1 && (
            <div className="unit-roster" role="list" aria-label={`${units.length} selected formations`}>
              {units.map((unit) => (
                <button
                  type="button"
                  key={unit.id}
                  className={unit.id === activeUnit.id ? "is-active" : ""}
                  onClick={() => onActiveUnitChange?.(unit)}
                  role="listitem"
                >
                  <span className={`unit-roster__insignia faction--${unit.faction}`}>{unit.shortName.slice(0, 3)}</span>
                  <span><strong>{unit.shortName}</strong><small>{categoryLabels[unit.category]}</small></span>
                  <i className="unit-roster__strength"><b style={{ width: `${clampPercent(unit.strength)}%` }} /></i>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}

          <div className="unit-dossier" data-tutorial-id="unit-readiness">
            <div className="unit-dossier__identity">
              <span className={`unit-dossier__counter faction--${activeUnit.faction}`} aria-hidden="true">
                <b>{activeUnit.shortName}</b>
                <small>{activeUnit.category.slice(0, 2).toUpperCase()}</small>
              </span>
              <div>
                <span className="panel-kicker">{categoryLabels[activeUnit.category]}</span>
                <h3>{activeUnit.name}</h3>
                <p>{activeUnit.experience}% experience · {activeUnit.entrenchment}% entrenched</p>
              </div>
            </div>

            <ReadinessVerdict unit={activeUnit} />

            <div className="metric-grid">
              <MetricBar label="Strength" value={activeUnit.strength} icon={<Shield size={13} aria-hidden="true" />} />
              <MetricBar label="Organization" value={activeUnit.organization} icon={<Activity size={13} aria-hidden="true" />} />
              <MetricBar label="Supply" value={activeUnit.supply} icon={<Gauge size={13} aria-hidden="true" />} />
              <MetricBar label="Fuel" value={activeUnit.fuel} icon={<Fuel size={13} aria-hidden="true" />} />
              <MetricBar label="Morale" value={activeUnit.morale} />
              <MetricBar label="Fatigue" value={activeUnit.fatigue} inverse />
            </div>

            <button
              type="button"
              className="commander-card"
              onClick={() => onCommanderSelect?.(commander, activeUnit)}
            >
              <span className="commander-card__seal"><UserRound size={19} aria-hidden="true" /></span>
              <span>
                <small>{commander?.rank ?? "No commander assigned"}</small>
                <strong>{commander?.name ?? "Assign commander"}</strong>
                {commander && <em>{commander.traits.slice(0, 2).join(" · ") || "General command"}</em>}
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>

            <div className="unit-order-summary">
              <span className="panel-kicker">Current order</span>
              {activeOrder ? (
                <div>
                  <i className={`order-token order-token--${activeOrder.type}`}>{activeOrder.type.slice(0, 1).toUpperCase()}</i>
                  <span>
                    <strong>{activeOrder.type.replace("-", " ")}</strong>
                    <small>{postureLabels[activeOrder.posture]} · delay {activeOrder.delay} tick{activeOrder.delay === 1 ? "" : "s"}</small>
                  </span>
                </div>
              ) : (
                <p>No operation assigned. Choose an order from the lower toolbar.</p>
              )}
            </div>

            {activeUnit.statusEffects.length > 0 && (
              <div className="status-chip-list" aria-label="Unit status effects">
                {activeUnit.statusEffects.map((effect) => <span key={effect}>{effect.replaceAll("-", " ")}</span>)}
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
}

