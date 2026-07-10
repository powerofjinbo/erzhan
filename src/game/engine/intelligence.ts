import type { Faction, GameState, IntelContact, IntelState, Unit, UnitCategory } from "../types";
import { clamp, clone } from "./deterministic";

export function intelStateForConfidence(confidence: number): IntelState {
  if (confidence >= 90) return "observed";
  if (confidence >= 72) return "identified";
  if (confidence >= 55) return "confirmed";
  if (confidence >= 30) return "unconfirmed";
  return "possible";
}

export function decayIntel(contacts: IntelContact[], turns = 1): IntelContact[] {
  return clone(contacts)
    .map((contact) => {
      const decay = (contact.isFalseContact ? 17 : 11) * Math.max(1, turns);
      contact.confidence = clamp(contact.confidence - decay);
      contact.estimatedStrengthMin = clamp(contact.estimatedStrengthMin - 4 * turns);
      contact.estimatedStrengthMax = clamp(contact.estimatedStrengthMax + 5 * turns);
      if (contact.confidence < 58) contact.estimatedType = undefined;
      contact.state = intelStateForConfidence(contact.confidence);
      return contact;
    })
    .filter((contact) => contact.confidence > 5)
    .sort((left, right) => left.contactId.localeCompare(right.contactId));
}

export function updateContact(
  state: GameState,
  viewer: Faction,
  target: Unit,
  regionId: string,
  source: IntelContact["source"],
  confidence: number,
  direction?: string
): void {
  const contacts = state.intel[viewer];
  const contactId = `${viewer}-${target.id}-contact`;
  let contact = contacts.find((candidate) => candidate.suspectedUnitId === target.id || candidate.contactId === contactId);
  if (!contact) {
    contact = {
      contactId,
      suspectedUnitId: target.id,
      regionId,
      lastObservedTurn: state.turn,
      confidence,
      estimatedStrengthMin: clamp(target.strength - 18),
      estimatedStrengthMax: clamp(target.strength + 14),
      source,
      isFalseContact: false,
      state: intelStateForConfidence(confidence)
    };
    contacts.push(contact);
  }
  contact.regionId = regionId;
  contact.lastObservedTurn = state.turn;
  contact.confidence = Math.max(contact.confidence, clamp(confidence));
  contact.estimatedStrengthMin = clamp(target.strength - Math.max(4, Math.round((100 - contact.confidence) / 4)));
  contact.estimatedStrengthMax = clamp(target.strength + Math.max(4, Math.round((100 - contact.confidence) / 3)));
  contact.estimatedType = contact.confidence >= 58 ? target.category : undefined;
  if (direction) contact.estimatedDirection = direction;
  contact.source = source;
  contact.isFalseContact = false;
  contact.state = intelStateForConfidence(contact.confidence);
  contacts.sort((left, right) => left.contactId.localeCompare(right.contactId));
}

export function clearFalseContacts(state: GameState, viewer: Faction, regionId: string): IntelContact[] {
  const removed = state.intel[viewer].filter((contact) => contact.regionId === regionId && contact.isFalseContact);
  if (removed.length > 0) {
    const removedIds = new Set(removed.map((contact) => contact.contactId));
    state.intel[viewer] = state.intel[viewer].filter((contact) => !removedIds.has(contact.contactId));
  }
  return removed;
}

export function addFalseContact(
  state: GameState,
  viewer: Faction,
  regionId: string,
  estimatedType: UnitCategory | undefined,
  confidence: number,
  idSuffix: string
): IntelContact {
  const contact: IntelContact = {
    contactId: `${viewer}-false-${regionId}-${idSuffix}`,
    regionId,
    lastObservedTurn: state.turn,
    confidence: clamp(confidence),
    estimatedStrengthMin: 35,
    estimatedStrengthMax: 75,
    estimatedType,
    source: "radio",
    isFalseContact: true,
    state: intelStateForConfidence(confidence)
  };
  state.intel[viewer].push(contact);
  state.intel[viewer].sort((left, right) => left.contactId.localeCompare(right.contactId));
  return contact;
}

export function decayUnobservedIntel(state: GameState): void {
  for (const faction of ["axis", "soviet"] as const) {
    const fresh = state.intel[faction].filter((contact) => contact.lastObservedTurn >= state.turn);
    const stale = state.intel[faction].filter((contact) => contact.lastObservedTurn < state.turn);
    state.intel[faction] = [...fresh, ...decayIntel(stale, 1)].sort((a, b) => a.contactId.localeCompare(b.contactId));
  }
}
