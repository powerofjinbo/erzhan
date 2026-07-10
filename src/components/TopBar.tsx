import {
  AlertTriangle,
  CloudRain,
  CloudSun,
  Menu,
  Save,
  Settings,
  Snowflake,
  Wind,
} from "lucide-react";
import type { Faction, Phase, Weather, WeatherByZone } from "../game/types";

export interface TopBarProps {
  scenarioName?: string;
  phase: Phase;
  turn: number;
  maximumTurns?: number;
  date: string;
  faction: Faction;
  weather: WeatherByZone | Weather;
  orderCount?: number;
  warningCount?: number;
  impossibleCount?: number;
  supplyWarningCount?: number;
  seed?: number;
  canCommit?: boolean;
  onCommit?: () => void;
  onSave?: () => void;
  onSettings?: () => void;
  onMenu?: () => void;
}

const phaseSteps: Array<{ phase: Phase; label: string }> = [
  { phase: "briefing", label: "Brief" },
  { phase: "planning", label: "Plan" },
  { phase: "handoff", label: "Lock" },
  { phase: "resolution", label: "Resolve" },
  { phase: "aftermath", label: "Report" },
  { phase: "complete", label: "Result" },
];

const phaseIndex = (phase: Phase) => phaseSteps.findIndex((step) => step.phase === phase);

const formatWeather = (weather: Weather) => weather.replace("-", " ");

function WeatherIcon({ weather }: { weather: Weather }) {
  if (weather === "rain" || weather === "mud") return <CloudRain size={18} aria-hidden="true" />;
  if (weather === "snow" || weather === "frozen") return <Snowflake size={18} aria-hidden="true" />;
  if (weather === "blizzard") return <Wind size={18} aria-hidden="true" />;
  return weather === "clear" ? <CloudSun size={18} aria-hidden="true" /> : <CloudRain size={18} aria-hidden="true" />;
}

export function TopBar({
  scenarioName = "The Smolensk Corridor",
  phase,
  turn,
  maximumTurns,
  date,
  faction,
  weather,
  orderCount = 0,
  warningCount = 0,
  impossibleCount = 0,
  supplyWarningCount = 0,
  seed,
  canCommit = phase === "planning",
  onCommit,
  onSave,
  onSettings,
  onMenu,
}: TopBarProps) {
  const centralWeather = typeof weather === "string" ? weather : weather.central;
  const activePhaseIndex = phaseIndex(phase);

  return (
    <header className="top-bar">
      <div className="top-bar__identity">
        <button type="button" className="icon-button icon-button--quiet" onClick={onMenu} aria-label="Open command menu">
          <Menu size={19} aria-hidden="true" />
        </button>
        <div>
          <span className="top-bar__kicker">Eastern Front · {faction === "axis" ? "German command" : "Soviet command"}</span>
          <strong className="top-bar__scenario">{scenarioName}</strong>
        </div>
      </div>

      <div className="top-bar__turn" aria-label={`Turn ${turn}${maximumTurns ? ` of ${maximumTurns}` : ""}, ${date}`}>
        <span>Turn</span>
        <strong>{turn}{maximumTurns ? <small>/{maximumTurns}</small> : null}</strong>
        <time>{date}</time>
        {seed !== undefined && <em title="Deterministic simulation seed">Seed {seed}</em>}
      </div>

      <nav className="phase-ribbon" aria-label="Turn phases">
        {phaseSteps.map((step, index) => (
          <div
            key={step.phase}
            className={`phase-ribbon__step ${index === activePhaseIndex ? "is-current" : ""} ${index < activePhaseIndex ? "is-complete" : ""}`}
            aria-current={index === activePhaseIndex ? "step" : undefined}
          >
            <i aria-hidden="true">{index + 1}</i>
            <span>{step.label}</span>
          </div>
        ))}
      </nav>

      <div className="top-bar__conditions">
        <div className="weather-chip" title="Central sector weather">
          <WeatherIcon weather={centralWeather} />
          <span>
            <small>Central</small>
            <strong>{formatWeather(centralWeather)}</strong>
          </span>
        </div>
        {supplyWarningCount > 0 && (
          <div className="top-bar__alert" title={`${supplyWarningCount} supply warnings`}>
            <AlertTriangle size={17} aria-hidden="true" />
            <span>{supplyWarningCount}</span>
          </div>
        )}
      </div>

      <div className="top-bar__actions">
        <button type="button" className="icon-button icon-button--quiet" onClick={onSave} aria-label="Save game">
          <Save size={18} aria-hidden="true" />
        </button>
        <button type="button" className="icon-button icon-button--quiet" onClick={onSettings} aria-label="Open settings">
          <Settings size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`commit-button ${impossibleCount > 0 ? "has-errors" : warningCount > 0 ? "has-warnings" : ""}`}
          onClick={onCommit}
          disabled={!canCommit}
          data-tutorial-id="commit-operation"
        >
          <span>Commit operation</span>
          <small>
            {orderCount} {orderCount === 1 ? "order" : "orders"}
            {impossibleCount > 0
              ? ` · ${impossibleCount} blocked`
              : warningCount > 0
                ? ` · ${warningCount} warning${warningCount === 1 ? "" : "s"}`
                : " · ready"}
          </small>
        </button>
      </div>
    </header>
  );
}
