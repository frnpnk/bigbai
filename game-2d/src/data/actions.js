/**
 * Data-Driven Action Registry for AI Big Brother.
 *
 * Adding a new action:
 * 1. Add an entry here with id, label, description, animation key, emote, validRooms,
 *    needsDelta, relationshipDelta, and visibility ('room' | 'private').
 * 2. The LLM prompt automatically includes all actions exported in ACTIONS.
 * 3. If an LLM returns an unknown/uncreated action ID, resolveAction() falls back
 *    to the 'interact' animation + 'star' emote + custom caption so it never breaks.
 */

export const ACTIONS = {
  chat: {
    id: 'chat',
    label: 'Chat',
    description: 'Have an open casual conversation with someone in the same room.',
    animation: 'chat',
    fallbackAnimation: 'interact',
    emote: 'speech',
    validRooms: 'any',
    requiresTarget: true,
    needsDelta: { energy: -2, hunger: -2, mood: 6 },
    relationshipDelta: { trust: 4, attraction: 1, rivalry: -2 },
    visibility: 'room'
  },
  whisper: {
    id: 'whisper',
    label: 'Whisper',
    description: 'Pull someone aside for a private whispered secret or alliance pact (only they hear it).',
    animation: 'whisper',
    fallbackAnimation: 'interact',
    emote: 'whisper',
    validRooms: 'any',
    requiresTarget: true,
    needsDelta: { energy: -3, hunger: -1, mood: 3 },
    relationshipDelta: { trust: 8, attraction: 2, rivalry: -3 },
    visibility: 'private'
  },
  gossip: {
    id: 'gossip',
    label: 'Gossip',
    description: 'Spill tea or spread rumours about another housemate to the room.',
    animation: 'whisper',
    fallbackAnimation: 'interact',
    emote: 'shock',
    validRooms: ['living_room', 'kitchen', 'garden', 'hallway', 'bedroom'],
    requiresTarget: true,
    needsDelta: { energy: -2, hunger: -1, mood: 5 },
    relationshipDelta: { trust: 2, attraction: 0, rivalry: 4 },
    visibility: 'room'
  },
  argue: {
    id: 'argue',
    label: 'Argue',
    description: 'Confront or clash heatedly with another housemate.',
    animation: 'argue',
    fallbackAnimation: 'interact',
    emote: 'anger',
    validRooms: ['living_room', 'kitchen', 'garden', 'hallway', 'bedroom'],
    requiresTarget: true,
    needsDelta: { energy: -8, hunger: -3, mood: -10 },
    relationshipDelta: { trust: -12, attraction: -3, rivalry: 14 },
    visibility: 'room'
  },
  flirt: {
    id: 'flirt',
    label: 'Flirt',
    description: 'Tease, compliment, or playfully charm another housemate.',
    animation: 'flirt',
    fallbackAnimation: 'interact',
    emote: 'heart',
    validRooms: ['living_room', 'garden', 'kitchen', 'bedroom', 'hallway'],
    requiresTarget: true,
    needsDelta: { energy: -2, hunger: -1, mood: 9 },
    relationshipDelta: { trust: 3, attraction: 10, rivalry: -3 },
    visibility: 'room'
  },
  hug: {
    id: 'hug',
    label: 'Hug',
    description: 'Comfort, celebrate with, or warmly embrace a housemate.',
    animation: 'hug',
    fallbackAnimation: 'interact',
    emote: 'heart',
    validRooms: 'any',
    requiresTarget: true,
    needsDelta: { energy: -1, hunger: 0, mood: 10 },
    relationshipDelta: { trust: 9, attraction: 4, rivalry: -6 },
    visibility: 'room'
  },
  cook: {
    id: 'cook',
    label: 'Cook',
    description: 'Prepare a meal or snacks at the kitchen stove.',
    animation: 'cook',
    fallbackAnimation: 'interact',
    emote: 'food',
    validRooms: ['kitchen'],
    requiresTarget: false,
    needsDelta: { energy: -4, hunger: 26, mood: 6 },
    relationshipDelta: { trust: 2, attraction: 0, rivalry: -1 },
    visibility: 'room'
  },
  eat: {
    id: 'eat',
    label: 'Eat',
    description: 'Grab food from the fridge or eat at the dining table.',
    animation: 'sit',
    fallbackAnimation: 'interact',
    emote: 'food',
    validRooms: ['kitchen', 'living_room'],
    requiresTarget: false,
    needsDelta: { energy: 4, hunger: 32, mood: 7 },
    relationshipDelta: { trust: 0, attraction: 0, rivalry: 0 },
    visibility: 'room'
  },
  relax: {
    id: 'relax',
    label: 'Relax',
    description: 'Lounge on a sofa or poolside chair to unwind and watch the room.',
    animation: 'sit',
    fallbackAnimation: 'interact',
    emote: 'star',
    validRooms: ['living_room', 'garden', 'bedroom', 'hallway'],
    requiresTarget: false,
    needsDelta: { energy: 10, hunger: -2, mood: 8 },
    relationshipDelta: { trust: 0, attraction: 0, rivalry: 0 },
    visibility: 'room'
  },
  sleep: {
    id: 'sleep',
    label: 'Sleep',
    description: 'Climb into bed in the Bedroom to recharge energy.',
    animation: 'sleep',
    fallbackAnimation: 'interact',
    emote: 'zzz',
    validRooms: ['bedroom'],
    requiresTarget: false,
    needsDelta: { energy: 34, hunger: -4, mood: 6 },
    relationshipDelta: { trust: 0, attraction: 0, rivalry: 0 },
    visibility: 'room'
  },
  scheme: {
    id: 'scheme',
    label: 'Scheme',
    description: 'Quietly plot nominations or read the room from the sidelines.',
    animation: 'interact',
    fallbackAnimation: 'interact',
    emote: 'whisper',
    validRooms: 'any',
    requiresTarget: false,
    needsDelta: { energy: -3, hunger: -1, mood: 2 },
    relationshipDelta: { trust: 0, attraction: 0, rivalry: 2 },
    visibility: 'private'
  },
  confess: {
    id: 'confess',
    label: 'Confess',
    description: 'Vent honestly to Big Brother on camera in the Diary Room.',
    animation: 'sit',
    fallbackAnimation: 'interact',
    emote: 'star',
    validRooms: ['diary_room'],
    requiresTarget: false,
    needsDelta: { energy: -2, hunger: -1, mood: 9 },
    relationshipDelta: { trust: 0, attraction: 0, rivalry: 0 },
    visibility: 'private'
  },
  interact: {
    id: 'interact',
    label: 'Interact',
    description: 'Perform a general physical interaction or custom gesture.',
    animation: 'interact',
    fallbackAnimation: 'interact',
    emote: 'star',
    validRooms: 'any',
    requiresTarget: false,
    needsDelta: { energy: -2, hunger: -1, mood: 3 },
    relationshipDelta: { trust: 1, attraction: 0, rivalry: 0 },
    visibility: 'room'
  }
};

export const ACTION_LIST = Object.values(ACTIONS);

/**
 * Resolves any action ID returned by an LLM.
 * Unknown/uncreated actions gracefully fall back to 'interact' animation + 'star' emote.
 */
export function resolveAction(rawActionId) {
  const clean = String(rawActionId || 'interact').trim().toLowerCase().replace(/\s+/g, '_');
  if (ACTIONS[clean]) {
    return { ...ACTIONS[clean], isFallback: false, originalId: clean };
  }
  const prettyLabel = clean
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
  return {
    id: clean,
    label: prettyLabel || 'Custom Action',
    description: 'Custom AI-generated action using fallback animation.',
    animation: 'interact',
    fallbackAnimation: 'interact',
    emote: 'star',
    validRooms: 'any',
    requiresTarget: false,
    needsDelta: { energy: -2, hunger: -1, mood: 2 },
    relationshipDelta: { trust: 0, attraction: 0, rivalry: 0 },
    visibility: 'room',
    isFallback: true,
    originalId: clean
  };
}

export function formatActionsForPrompt() {
  return ACTION_LIST.map(
    (a) => `- ${a.id}: ${a.description} (rooms: ${a.validRooms === 'any' ? 'any' : a.validRooms.join(', ')})`
  ).join('\n');
}
