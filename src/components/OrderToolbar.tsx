import {
  ArrowRight,
  Binoculars,
  CornerUpLeft,
  Hammer,
  MoreHorizontal,
  LogOut,
  Plane,
  RotateCcw,
  Shield,
  Swords,
  TrainFront,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { OrderType } from "../game/types";

export interface OrderToolbarProps {
  activeOrderType?: OrderType | null;
  enabled?: boolean;
  availableOrderTypes?: OrderType[];
  disabledOrderTypes?: OrderType[];
  showAdvanced?: boolean;
  canUndo?: boolean;
  canDelete?: boolean;
  hint?: string;
  onSelectOrderType?: (type: OrderType) => void;
  onToggleAdvanced?: () => void;
  onUndo?: () => void;
  onDelete?: () => void;
  onCancel?: () => void;
}

interface OrderToolDefinition {
  type: OrderType;
  label: string;
  shortcut?: string;
  icon: LucideIcon;
  primary: boolean;
}

const tools: OrderToolDefinition[] = [
  { type: "move", label: "Move", shortcut: "M", icon: ArrowRight, primary: true },
  { type: "attack", label: "Attack", shortcut: "A", icon: Swords, primary: true },
  { type: "defend", label: "Defend", shortcut: "D", icon: Shield, primary: true },
  { type: "recon", label: "Recon", shortcut: "R", icon: Binoculars, primary: true },
  { type: "reserve", label: "Reserve", shortcut: "V", icon: RotateCcw, primary: true },
  { type: "withdraw", label: "Withdraw", shortcut: "W", icon: CornerUpLeft, primary: true },
  { type: "support", label: "Support", icon: Swords, primary: false },
  { type: "fortify", label: "Fortify", icon: Hammer, primary: false },
  { type: "redeploy", label: "Rail move", icon: TrainFront, primary: false },
  { type: "interdict", label: "Interdict", icon: Plane, primary: false },
  { type: "breakout", label: "Breakout", icon: LogOut, primary: false },
  { type: "feint", label: "Feint", icon: MoreHorizontal, primary: false },
];

export function OrderToolbar({
  activeOrderType,
  enabled = true,
  availableOrderTypes,
  disabledOrderTypes = [],
  showAdvanced = false,
  canUndo = false,
  canDelete = false,
  hint,
  onSelectOrderType,
  onToggleAdvanced,
  onUndo,
  onDelete,
  onCancel,
}: OrderToolbarProps) {
  const available = new Set(availableOrderTypes ?? tools.map((tool) => tool.type));
  const disabled = new Set(disabledOrderTypes);
  const visibleTools = tools.filter((tool) => tool.primary || showAdvanced);

  return (
    <section className="order-toolbar" aria-label="Operational orders" data-enabled={enabled}>
      <div className="order-toolbar__heading">
        <span className="panel-kicker">Planning tools</span>
        <strong>{activeOrderType ? `Drawing ${activeOrderType}` : "Choose an order"}</strong>
        <small>{hint ?? (activeOrderType ? "Drag through adjacent provinces, then release on the objective." : "Select a formation before drawing an operation.")}</small>
      </div>

      <div className="order-toolbar__tools" role="toolbar" aria-label="Choose order type">
        {visibleTools.map(({ type, label, shortcut, icon: Icon, primary }) => {
          const toolDisabled = !enabled || !available.has(type) || disabled.has(type);
          return (
            <button
              key={type}
              type="button"
              className={`order-tool order-tool--${type} ${activeOrderType === type ? "is-active" : ""} ${!primary ? "is-advanced" : ""}`}
              disabled={toolDisabled}
              aria-pressed={activeOrderType === type}
              onClick={() => onSelectOrderType?.(type)}
              title={`${label}${shortcut ? ` (${shortcut})` : ""}`}
              data-tutorial-id={`order-${type}`}
            >
              <span><Icon size={20} strokeWidth={1.8} aria-hidden="true" /></span>
              <b>{label}</b>
              {shortcut && <kbd>{shortcut}</kbd>}
            </button>
          );
        })}
        <button
          type="button"
          className={`order-tool order-tool--more ${showAdvanced ? "is-active" : ""}`}
          onClick={onToggleAdvanced}
          aria-expanded={showAdvanced}
          disabled={!enabled}
        >
          <span><MoreHorizontal size={20} aria-hidden="true" /></span>
          <b>{showAdvanced ? "Less" : "More"}</b>
        </button>
      </div>

      <div className="order-toolbar__edit-actions">
        <button type="button" className="icon-button" onClick={onUndo} disabled={!canUndo} aria-label="Undo last planning edit" title="Undo (Ctrl/Cmd+Z)">
          <Undo2 size={18} aria-hidden="true" />
        </button>
        <button type="button" className="icon-button" onClick={onDelete} disabled={!canDelete} aria-label="Delete selected order" title="Delete selected order">
          <Trash2 size={18} aria-hidden="true" />
        </button>
        <button type="button" className="icon-button" onClick={onCancel} disabled={!activeOrderType} aria-label="Cancel active order tool" title="Cancel (Escape)">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
