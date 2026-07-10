import { useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  LockKeyhole,
  MapPin,
  Radio,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  Faction,
  GameEvent,
  Order,
  OrderValidation,
  Region,
  TurnReport,
} from "../game/types";

export interface GameModalProps {
  open: boolean;
  title: string;
  children: ReactNode;
  eyebrow?: string;
  description?: string;
  footer?: ReactNode;
  size?: "small" | "medium" | "large";
  tone?: "neutral" | "warning" | "critical" | "success";
  closeLabel?: string;
  closeOnBackdrop?: boolean;
  onClose?: () => void;
}

export function GameModal({
  open,
  title,
  children,
  eyebrow,
  description,
  footer,
  size = "medium",
  tone = "neutral",
  closeLabel = "Close dialog",
  closeOnBackdrop = true,
  onClose,
}: GameModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && onClose) onClose();
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(
        "button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])"
      )].filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable.at(-1)!;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && closeOnBackdrop) onClose?.();
      }}
    >
      <div
        ref={dialogRef}
        className={`game-modal game-modal--${size} game-modal--${tone}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-modal-title"
        aria-describedby={description ? "game-modal-description" : undefined}
        tabIndex={-1}
      >
        <header className="game-modal__header">
          <div>
            {eyebrow && <span className="panel-kicker">{eyebrow}</span>}
            <h2 id="game-modal-title">{title}</h2>
            {description && <p id="game-modal-description">{description}</p>}
          </div>
          {onClose && (
            <button type="button" className="icon-button icon-button--quiet" onClick={onClose} aria-label={closeLabel}>
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </header>
        <div className="game-modal__body">{children}</div>
        {footer && <footer className="game-modal__footer">{footer}</footer>}
      </div>
    </div>
  );
}

export interface CommitOperationModalProps {
  open: boolean;
  orders: Order[];
  validation: OrderValidation;
  onClose: () => void;
  onConfirm: () => void;
}

export function CommitOperationModal({
  open,
  orders,
  validation,
  onClose,
  onConfirm,
}: CommitOperationModalProps) {
  const counts = useMemo(() => {
    const result = new Map<Order["type"], number>();
    orders.forEach((order) => result.set(order.type, (result.get(order.type) ?? 0) + 1));
    return [...result.entries()];
  }, [orders]);
  const blocked = validation.impossible.length > 0;

  return (
    <GameModal
      open={open}
      title={blocked ? "Operation cannot be committed" : "Lock this operation?"}
      eyebrow="Final command review"
      description={blocked ? "Resolve physically impossible orders before continuing." : "Once locked, no order can be changed until the resolution is complete."}
      size="large"
      tone={blocked ? "critical" : validation.warnings.length > 0 ? "warning" : "success"}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="secondary-button" onClick={onClose}>Return to map</button>
          <button type="button" className="primary-button" onClick={onConfirm} disabled={blocked || orders.length === 0}>
            <LockKeyhole size={16} aria-hidden="true" /> Lock {orders.length} order{orders.length === 1 ? "" : "s"}
          </button>
        </>
      }
    >
      <div className="commit-review">
        <section className="commit-review__manifest">
          <span className="panel-kicker">Order manifest</span>
          <div>
            {counts.length > 0 ? counts.map(([type, count]) => (
              <span key={type}><i>{type.slice(0, 2).toUpperCase()}</i><b>{count}</b><small>{type.replace("-", " ")}</small></span>
            )) : <p>No orders have been issued.</p>}
          </div>
        </section>

        <section className="commit-review__audit">
          <div className="audit-summary">
            <span className={blocked ? "is-critical" : "is-clear"}>
              {blocked ? <AlertOctagon size={21} aria-hidden="true" /> : <ShieldCheck size={21} aria-hidden="true" />}
              <b>{validation.impossible.length}</b>
              <small>blockers</small>
            </span>
            <span className={validation.warnings.length > 0 ? "is-warning" : "is-clear"}>
              <AlertTriangle size={21} aria-hidden="true" />
              <b>{validation.warnings.length}</b>
              <small>warnings</small>
            </span>
            <span className="is-clear">
              <CheckCircle2 size={21} aria-hidden="true" />
              <b>{orders.length}</b>
              <small>orders</small>
            </span>
          </div>
          {validation.impossible.length > 0 && (
            <div className="audit-list audit-list--critical">
              <strong>Must be corrected</strong>
              <ul>{validation.impossible.map((issue) => <li key={issue}><AlertOctagon size={14} aria-hidden="true" />{issue}</li>)}</ul>
            </div>
          )}
          {validation.warnings.length > 0 && (
            <div className="audit-list audit-list--warning">
              <strong>Command concerns</strong>
              <ul>{validation.warnings.map((warning) => <li key={warning}><AlertTriangle size={14} aria-hidden="true" />{warning}</li>)}</ul>
              <p>Warnings do not prevent commitment. They describe operational risk, not guaranteed outcomes.</p>
            </div>
          )}
          {!blocked && validation.warnings.length === 0 && (
            <div className="audit-all-clear"><ShieldCheck size={28} aria-hidden="true" /><span><strong>Plan audit complete</strong><p>No known conflicts or immediate logistical concerns.</p></span></div>
          )}
        </section>
      </div>
    </GameModal>
  );
}

export interface HandoffModalProps {
  open: boolean;
  incomingFaction: Faction;
  outgoingFaction?: Faction;
  playerLabel?: string;
  actionLabel?: string;
  onReveal: () => void;
}

export function HandoffModal({
  open,
  incomingFaction,
  outgoingFaction,
  playerLabel,
  actionLabel,
  onReveal,
}: HandoffModalProps) {
  const handoffRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const button = handoffRef.current?.querySelector<HTMLElement>("button");
    button?.focus();
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      event.preventDefault();
      button?.focus();
    };
    document.addEventListener("keydown", trapFocus);
    return () => document.removeEventListener("keydown", trapFocus);
  }, [open]);
  if (!open) return null;
  return (
    <div className="handoff-screen" role="dialog" aria-modal="true" aria-labelledby="handoff-title">
      <div className="handoff-screen__noise" aria-hidden="true" />
      <div className="handoff-card" ref={handoffRef}>
        <span className="handoff-card__seal"><LockKeyhole size={34} aria-hidden="true" /></span>
        <span className="panel-kicker">Orders secured</span>
        <h2 id="handoff-title">Pass command to the {incomingFaction === "axis" ? "German" : "Soviet"} side</h2>
        <p>
          {outgoingFaction ? `${outgoingFaction === "axis" ? "German" : "Soviet"} orders are locked and hidden. ` : ""}
          The next player should take control before the map is revealed.
        </p>
        <div className="handoff-card__security">
          <ShieldCheck size={18} aria-hidden="true" />
          <span><strong>No opponent orders will be shown</strong><small>Map view and selection have been cleared.</small></span>
        </div>
        <button type="button" className="primary-button primary-button--large" onClick={onReveal} autoFocus>
          {actionLabel ?? `Begin ${playerLabel ?? (incomingFaction === "axis" ? "German" : "Soviet")} briefing`} <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export interface TurnReportModalProps {
  open: boolean;
  report: TurnReport | null;
  regions?: Region[];
  turn?: number;
  onClose?: () => void;
  onContinue: () => void;
  onEventSelect?: (event: GameEvent) => void;
}

export function TurnReportModal({
  open,
  report,
  regions = [],
  turn,
  onClose,
  onContinue,
  onEventSelect,
}: TurnReportModalProps) {
  const regionById = useMemo(() => new Map(regions.map((region) => [region.id, region])), [regions]);
  if (!report) return null;

  return (
    <GameModal
      open={open}
      title={report.headline}
      eyebrow={`Operational dispatch${turn ? ` · Turn ${turn}` : ""}`}
      description={report.summary}
      size="large"
      onClose={onClose}
      footer={
        <>
          {onClose && <button type="button" className="secondary-button" onClick={onClose}>Review map</button>}
          <button type="button" className="primary-button" onClick={onContinue}>Continue to next briefing <ArrowRight size={16} aria-hidden="true" /></button>
        </>
      }
    >
      <div className="turn-report">
        <div className="turn-report__metrics">
          <span><small>Friendly losses</small><strong>{report.friendlyLosses.toLocaleString()}</strong></span>
          <span><small>Enemy losses</small><strong>{report.estimatedEnemyLosses}</strong></span>
          <span className={report.scoreDelta >= 0 ? "is-positive" : "is-negative"}><small>Score change</small><strong>{report.scoreDelta >= 0 ? "+" : ""}{report.scoreDelta}</strong></span>
          <span><small>Ground changed</small><strong>{report.territoryGained.length + report.territoryLost.length}</strong></span>
        </div>

        <section className="turn-report__events">
          <header><FileText size={17} aria-hidden="true" /><span><strong>Major events</strong><small>Click an event to return to its map location.</small></span></header>
          {report.majorEvents.length > 0 ? report.majorEvents.map((event) => (
            <button type="button" key={event.id} className={`report-event report-event--${event.severity}`} onClick={() => onEventSelect?.(event)}>
              <i>{event.tick}</i>
              <span><strong>{event.title}</strong><small>{event.description}</small></span>
              {event.regionId && <em><MapPin size={12} aria-hidden="true" />{regionById.get(event.regionId)?.name ?? "Map"}</em>}
              <ChevronGlyph />
            </button>
          )) : <p className="report-empty">No major events were confirmed by your command network.</p>}
        </section>

        <div className="turn-report__columns">
          <ReportList title="Supply warnings" icon={<AlertTriangle size={16} aria-hidden="true" />} items={report.supplyWarnings} tone="warning" />
          <ReportList title="New intelligence" icon={<Radio size={16} aria-hidden="true" />} items={report.newIntel} />
          <ReportList title="Commander notes" icon={<ShieldCheck size={16} aria-hidden="true" />} items={report.commanderNotes} />
        </div>

        {(report.territoryGained.length > 0 || report.territoryLost.length > 0) && (
          <div className="territory-summary">
            <span><small>Gained</small><strong>{report.territoryGained.map((id) => regionById.get(id)?.name ?? id).join(", ") || "None"}</strong></span>
            <span><small>Lost</small><strong>{report.territoryLost.map((id) => regionById.get(id)?.name ?? id).join(", ") || "None"}</strong></span>
          </div>
        )}
      </div>
    </GameModal>
  );
}

function ReportList({
  title,
  icon,
  items,
  tone = "neutral",
}: {
  title: string;
  icon: ReactNode;
  items: string[];
  tone?: "neutral" | "warning";
}) {
  return (
    <section className={`report-list report-list--${tone}`}>
      <header>{icon}<strong>{title}</strong><b>{items.length}</b></header>
      {items.length > 0 ? <ul>{items.map((item) => <li key={item}>{item}</li>)}</ul> : <p>Nothing confirmed.</p>}
    </section>
  );
}

function ChevronGlyph() {
  return <span className="report-event__chevron" aria-hidden="true">›</span>;
}
