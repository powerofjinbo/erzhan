import { useState } from "react";
import { ArrowRight, BookOpen, Bot, ChevronRight, Shield, Swords, Users } from "lucide-react";
import { smolenskScenario } from "../data/smolensk";
import type { Faction, GameMode } from "../game/types";

interface StartScreenProps {
  onStart: (mode: GameMode, faction: Faction, tutorial: boolean) => void;
  hasAutosave: boolean;
  onContinue: () => void;
}

const factionCopy: Record<Faction, { label: string; command: string; description: string }> = {
  axis: {
    label: "Axis",
    command: "2nd Panzer Group",
    description: "Concentrate mobile forces, rupture the corridor, and protect an increasingly fragile supply line."
  },
  soviet: {
    label: "Soviet",
    command: "Western Front",
    description: "Trade space for time, conceal your reserve, and counterattack the exposed points of the advance."
  }
};

export default function StartScreen({ onStart, hasAutosave, onContinue }: StartScreenProps) {
  const [mode, setMode] = useState<GameMode>("single");
  const [faction, setFaction] = useState<Faction>("axis");

  return (
    <main className="start-screen">
      <div className="start-screen__grain" aria-hidden="true" />
      <header className="start-masthead">
        <div className="wordmark">
          <span className="wordmark__mark" aria-hidden="true">E</span>
          <span>
            <strong>ERZHAN</strong>
            <small>OPERATIONAL COMMAND</small>
          </span>
        </div>
        <div className="start-masthead__meta">
          <span>PROTOTYPE 01</span>
          <span>JULY 1941</span>
          <span>SEED-LOCKED SIMULATION</span>
        </div>
      </header>

      <section className="start-hero">
        <div className="start-hero__copy">
          <p className="kicker"><span>THE EASTERN FRONT</span> · OPERATIONAL WAR GAME</p>
          <h1>Fog of<br /><em>Orders</em></h1>
          <p className="start-hero__lede">
            Issue the plan in silence. Commit without seeing the enemy’s intent. Then watch two operations collide across a map that never tells you everything.
          </p>
          <div className="start-hero__doctrine">
            <span><Swords /> Simultaneous orders</span>
            <span><Shield /> Incomplete intelligence</span>
            <span><Bot /> Deterministic resolution</span>
          </div>
        </div>

        <div className="start-map-motif" aria-hidden="true">
          <svg viewBox="0 0 620 520" role="presentation">
            <defs>
              <pattern id="start-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                <path d="M 28 0 L 0 0 0 28" fill="none" stroke="currentColor" strokeWidth="0.65" />
              </pattern>
              <marker id="start-arrow" markerWidth="12" markerHeight="12" refX="9" refY="4" orient="auto">
                <path d="M0,0 L10,4 L0,8 Z" fill="currentColor" />
              </marker>
            </defs>
            <path className="start-map-motif__land" d="M51 81 166 35l92 42 112-30 112 64 68 126-28 148-110 93-167-15-118-79-73-129Z" />
            <path className="start-map-motif__grid" d="M51 81 166 35l92 42 112-30 112 64 68 126-28 148-110 93-167-15-118-79-73-129Z" />
            <path className="start-map-motif__river" d="M172 48c-31 89 70 124 18 203-45 68 20 145 18 212" />
            <path className="start-map-motif__front" d="M248 73c-16 69 44 108 5 167-35 52 27 103-5 196" />
            <path className="start-map-motif__arrow start-map-motif__arrow--one" d="M126 189c92-22 148 13 225 97" markerEnd="url(#start-arrow)" />
            <path className="start-map-motif__arrow start-map-motif__arrow--two" d="M176 343c85 10 138-28 214-100" markerEnd="url(#start-arrow)" />
            <circle cx="354" cy="286" r="7" />
            <circle cx="390" cy="243" r="7" />
          </svg>
          <p>NO PLAN SURVIVES<br />FIRST CONTACT</p>
        </div>
      </section>

      <section className="scenario-console" aria-labelledby="scenario-title">
        <div className="scenario-console__heading">
          <div>
            <p className="kicker">PLAYABLE SCENARIO · 7 TURNS</p>
            <h2 id="scenario-title">{smolenskScenario.name}</h2>
            <p>{smolenskScenario.subtitle}</p>
          </div>
          <div className="scenario-console__stat"><strong>42</strong><span>PROVINCES</span></div>
          <div className="scenario-console__stat"><strong>24</strong><span>FORMATIONS</span></div>
          <div className="scenario-console__stat"><strong>5</strong><span>TICKS / TURN</span></div>
        </div>

        <div className="scenario-console__grid">
          <fieldset className="choice-group">
            <legend>01 · COMMAND MODE</legend>
            <button type="button" className={mode === "single" ? "choice-card is-selected" : "choice-card"} aria-pressed={mode === "single"} onClick={() => setMode("single")}>
              <Bot />
              <span><strong>Against AI</strong><small>The opponent plans from its own uncertain intelligence.</small></span>
              <span className="choice-card__indicator" />
            </button>
            <button type="button" className={mode === "local" ? "choice-card is-selected" : "choice-card"} aria-pressed={mode === "local"} onClick={() => {
              setMode("local");
              setFaction("axis");
            }}>
              <Users />
              <span><strong>Local hidden orders</strong><small>Pass-and-play with a sealed planning handoff.</small></span>
              <span className="choice-card__indicator" />
            </button>
          </fieldset>

          <fieldset className="choice-group">
            <legend>{mode === "local" ? "02 · PLANNING SEQUENCE" : "02 · FIELD COMMAND"}</legend>
            {mode === "local" ? (
              <div className="local-sequence-card" role="status">
                <Users aria-hidden="true" />
                <span>
                  <strong>Axis plans first</strong>
                  <small>Soviet planning opens after the sealed handoff. Both commanders play each turn.</small>
                </span>
              </div>
            ) : (["axis", "soviet"] as Faction[]).map((side) => (
              <button
                key={side}
                type="button"
                className={faction === side ? `choice-card choice-card--${side} is-selected` : `choice-card choice-card--${side}`}
                aria-pressed={faction === side}
                onClick={() => setFaction(side)}
              >
                <span className="faction-symbol" aria-hidden="true">{side === "axis" ? "Ⅱ" : "★"}</span>
                <span><strong>{factionCopy[side].command}</strong><small>{factionCopy[side].description}</small></span>
                <span className="choice-card__indicator" />
              </button>
            ))}
          </fieldset>

          <div className="start-actions">
            <div className="briefing-slip">
              <p>COMMANDER’S BRIEF</p>
              <blockquote>{smolenskScenario.briefing[faction]}</blockquote>
              <span>— STAVKA / OKH FIELD DISPATCH</span>
            </div>
            <button className="start-primary" onClick={() => onStart(mode, faction, false)}>
              <span><small>BEGIN SCENARIO</small>Take command</span><ArrowRight />
            </button>
            <button className="start-secondary" onClick={() => onStart(mode, faction, true)}>
              <BookOpen /><span><strong>Guided field exercise</strong><small>Learn on the live map · 10 steps</small></span><ChevronRight />
            </button>
            {hasAutosave && (
              <button className="continue-save" onClick={onContinue}>Continue autosave <ChevronRight /></button>
            )}
          </div>
        </div>
      </section>

      <footer className="start-footer">
        <span>ORIGINAL SVG &amp; CSS ARTWORK</span>
        <span>NO EXTREMIST SYMBOLS · HISTORICALLY SERIOUS PRESENTATION</span>
        <span>LOCAL SAVE · NO ACCOUNT REQUIRED</span>
      </footer>
    </main>
  );
}
