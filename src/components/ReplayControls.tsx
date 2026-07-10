import {
  ChevronsRight,
  Eye,
  ListFilter,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from "lucide-react";
import type { GameEvent } from "../game/types";

export type ReplaySpeed = 0.5 | 1 | 2 | 4;

export interface ReplayControlsProps {
  isPlaying: boolean;
  tick: number;
  maxTick: number;
  speed: ReplaySpeed;
  currentEvent?: GameEvent | null;
  visibleEventCount?: number;
  followAction?: boolean;
  showPlanGhosts?: boolean;
  onPlayPause?: () => void;
  onStepBackward?: () => void;
  onStepForward?: () => void;
  onSeek?: (tick: number) => void;
  onSpeedChange?: (speed: ReplaySpeed) => void;
  onFollowActionChange?: (follow: boolean) => void;
  onShowPlanGhostsChange?: (show: boolean) => void;
  onOpenEventLog?: () => void;
  onFinish?: () => void;
}

const speeds: ReplaySpeed[] = [0.5, 1, 2, 4];

export function ReplayControls({
  isPlaying,
  tick,
  maxTick,
  speed,
  currentEvent,
  visibleEventCount = 0,
  followAction = true,
  showPlanGhosts = true,
  onPlayPause,
  onStepBackward,
  onStepForward,
  onSeek,
  onSpeedChange,
  onFollowActionChange,
  onShowPlanGhostsChange,
  onOpenEventLog,
  onFinish,
}: ReplayControlsProps) {
  const safeMaxTick = Math.max(1, maxTick);
  const progress = Math.max(0, Math.min(100, (tick / safeMaxTick) * 100));

  return (
    <section className="replay-controls" aria-label="Resolution playback controls">
      <div className="replay-controls__transport">
        <button type="button" className="icon-button" onClick={onStepBackward} disabled={tick <= 0} aria-label="Previous resolution tick">
          <SkipBack size={18} aria-hidden="true" />
        </button>
        <button type="button" className="replay-controls__play" onClick={onPlayPause} aria-label={isPlaying ? "Pause resolution" : "Play resolution"} data-tutorial-id="replay-play">
          {isPlaying ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
        </button>
        <button type="button" className="icon-button" onClick={onStepForward} disabled={tick >= maxTick} aria-label="Next resolution tick">
          <SkipForward size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="replay-controls__timeline">
        <div className="replay-controls__status">
          <span className="panel-kicker">Resolution tick {tick} of {maxTick}</span>
          <strong>{currentEvent?.title ?? (tick === 0 ? "Orders locked — ready to resolve" : "Operations in progress")}</strong>
          <small>{currentEvent?.description ?? `${visibleEventCount} visible events in this resolution`}</small>
        </div>
        <div className="timeline-slider">
          <input
            type="range"
            min="0"
            max={maxTick}
            step="1"
            value={tick}
            onChange={(event) => onSeek?.(Number(event.target.value))}
            aria-label="Resolution timeline"
            style={{ "--timeline-progress": `${progress}%` } as React.CSSProperties}
          />
          <div className="timeline-slider__ticks" aria-hidden="true">
            {Array.from({ length: maxTick + 1 }, (_, index) => <i key={index} className={index <= tick ? "is-past" : ""} />)}
          </div>
        </div>
      </div>

      <div className="replay-controls__options">
        <div className="speed-control" aria-label="Playback speed">
          <ChevronsRight size={15} aria-hidden="true" />
          {speeds.map((candidate) => (
            <button
              key={candidate}
              type="button"
              className={speed === candidate ? "is-active" : ""}
              onClick={() => onSpeedChange?.(candidate)}
              aria-pressed={speed === candidate}
            >
              {candidate}×
            </button>
          ))}
        </div>
        <label className="replay-toggle">
          <input type="checkbox" checked={followAction} onChange={(event) => onFollowActionChange?.(event.target.checked)} />
          <span><Eye size={15} aria-hidden="true" /> Follow action</span>
        </label>
        <label className="replay-toggle">
          <input type="checkbox" checked={showPlanGhosts} onChange={(event) => onShowPlanGhostsChange?.(event.target.checked)} />
          <span>Show original plan</span>
        </label>
        <button type="button" className="secondary-button replay-controls__log" onClick={onOpenEventLog}>
          <ListFilter size={15} aria-hidden="true" /> Event log <b>{visibleEventCount}</b>
        </button>
        {tick >= maxTick && (
          <button type="button" className="primary-button replay-controls__report" onClick={onFinish}>
            Open report
          </button>
        )}
      </div>
    </section>
  );
}
