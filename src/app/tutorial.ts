export interface TutorialStep {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  target: "unit" | "readiness" | "move" | "attack" | "intel" | "recon" | "reserve" | "commit" | "replay" | "report";
  hint: string;
}

export const tutorialSteps: TutorialStep[] = [
  {
    id: "select-unit",
    eyebrow: "1 · FORMATIONS",
    title: "Select a field formation",
    body: "Choose a blue unit counter near Borisov. Counters represent operational formations, not individual vehicles.",
    target: "unit",
    hint: "Click the 7 Pz or 29 Mot counter."
  },
  {
    id: "read-readiness",
    eyebrow: "2 · READINESS",
    title: "Read the unit before ordering it",
    body: "Strength tells you what remains. Organization tells you whether it can still act coherently. Supply and fuel determine how far the plan can survive.",
    target: "readiness",
    hint: "Review the four readiness bars, then continue."
  },
  {
    id: "draw-move",
    eyebrow: "3 · MANEUVER",
    title: "Draw a movement route",
    body: "Choose Move, then drag across neighboring provinces. The route snaps to valid operational roads while keeping your drawn intent.",
    target: "move",
    hint: "Press M or choose MOVE, then drag east from the unit."
  },
  {
    id: "draw-attack",
    eyebrow: "4 · CONTACT",
    title: "Prepare an attack",
    body: "An attack accepts combat to reach its objective. Enemy strength is an estimate, so the arrow predicts risk—not a guaranteed result.",
    target: "attack",
    hint: "Press A or choose ATTACK and draw toward a suspected contact."
  },
  {
    id: "inspect-intel",
    eyebrow: "5 · UNCERTAINTY",
    title: "A marker is a belief",
    body: "Open the Intelligence tab and inspect a rust-red contact. Confidence, age, and source matter as much as the symbol itself.",
    target: "intel",
    hint: "Select a question-mark contact on the map."
  },
  {
    id: "order-recon",
    eyebrow: "6 · RECONNAISSANCE",
    title: "Spend time to reduce uncertainty",
    body: "Reconnaissance can identify a real formation—or erase a false report before it diverts your offensive.",
    target: "recon",
    hint: "Choose RECON and route a reconnaissance unit toward the contact."
  },
  {
    id: "place-reserve",
    eyebrow: "7 · DEPTH",
    title: "Keep something uncommitted",
    body: "A reserve waits for a breach or nearby enemy. It reacts one tick after the trigger and can still be late if fuel or roads fail.",
    target: "reserve",
    hint: "Choose RESERVE for a mobile formation."
  },
  {
    id: "commit",
    eyebrow: "8 · COMMITMENT",
    title: "Lock the operation",
    body: "Once committed, you cannot intervene. The opposing plan is already sealed and neither side sees the other’s arrows.",
    target: "commit",
    hint: "Open the commit audit, review warnings, and lock your orders."
  },
  {
    id: "watch-replay",
    eyebrow: "9 · EXECUTION",
    title: "Watch plans collide",
    body: "Use pause and step controls. Dashed arrows are intent; bright movement and battle markers show what actually happened.",
    target: "replay",
    hint: "Pause once, then advance one simulation tick."
  },
  {
    id: "read-report",
    eyebrow: "10 · AFTERMATH",
    title: "Ask why, not only who won",
    body: "The operational report explains known causes—terrain, timing, supply, command delay—without revealing what your side could not know.",
    target: "report",
    hint: "Open one major event and review its factors."
  }
];
