import { ROOMS } from '../data/rooms.js';
import { ACTIONS } from '../data/actions.js';

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Dynamic, memory-aware offline Demo AI.
 * Produces hidden thoughts that often contradict spoken dialogue, reacts to
 * Big Brother broadcasts/twists, needs (hunger/energy/mood), and directional relationships.
 */
export function decideDemoTurn(agent, state) {
  const active = state.housemates.filter((h) => !h.evicted);
  const othersInRoom = active.filter((h) => h.id !== agent.id && h.roomId === agent.roomId);
  const otherRooms = Object.keys(ROOMS).filter((r) => r !== 'diary_room' && r !== agent.roomId);
  const phase = state.phase;

  // Check if there's an unaddressed recent Big Brother twist/broadcast in private memory
  const recentBroadcast = [...agent.memories]
    .reverse()
    .find((m) => m.type === 'broadcast' && state.turn - m.turn <= 6);

  // 1. Strong need overrides: Night sleep or low energy -> Bedroom
  if ((phase === 'Night' && agent.needs.energy < 65) || agent.needs.energy < 28) {
    if (agent.roomId !== 'bedroom') {
      return {
        thought: `I'm exhausted. Need to grab a bed before someone starts another 2 AM argument.`,
        action: 'sleep',
        moveToRoom: 'bedroom',
        targetId: null,
        speech: `Heading to the bedroom—my battery is completely dead.`
      };
    }
    return {
      thought: `Finally horizontal. Hope nobody whispers in the dark tonight.`,
      action: 'sleep',
      moveToRoom: null,
      targetId: null,
      speech: `Night everyone... don't wake me up unless Big Brother calls.`
    };
  }

  // 2. Low hunger -> Kitchen cook/eat
  if (agent.needs.hunger < 45) {
    if (agent.roomId !== 'kitchen') {
      return {
        thought: `I'm starving. If I don't eat soon I'm going to snap at the next person who talks to me.`,
        action: 'cook',
        moveToRoom: 'kitchen',
        targetId: null,
        speech: `Anyone else hungry? I'm raiding the kitchen.`
      };
    }
    const doCook = Math.random() < 0.55;
    return {
      thought: recentBroadcast
        ? `With that Big Brother twist ("${recentBroadcast.summary.slice(0, 40)}"), I better grab food while I can.`
        : `Cooking makes people like you—and lets you eavesdrop on whoever walks in.`,
      action: doCook ? 'cook' : 'eat',
      moveToRoom: null,
      targetId: null,
      speech: doCook
        ? pick([
            `Making a quick pan of garlic pasta—grab a plate before it's gone.`,
            `Whoever left these pans here owes me a favour.`,
            `Cooking calms me down in this house, honestly.`
          ])
        : pick([
            `Not Michelin star, but it beats starving on live TV.`,
            `Grabbing a quick snack before the next house meeting.`
          ])
    };
  }

  // 3. React directly to a recent Big Brother broadcast if someone else is in the room
  if (recentBroadcast && othersInRoom.length > 0 && Math.random() < 0.65) {
    const target = pick(othersInRoom);
    const rel = agent.relationships[target.id] || { trust: 50, attraction: 20, rivalry: 20 };
    if (rel.rivalry >= 48) {
      return {
        thought: `Big Brother dropped a twist and ${target.name} is already looking smug. Perfect excuse to call them out.`,
        action: 'argue',
        moveToRoom: null,
        targetId: target.id,
        speech: `Did you hear Big Brother? "${recentBroadcast.shortText}"—and somehow you're acting like it doesn't apply to you, ${target.name}!`
      };
    }
    return {
      thought: `Need to see how ${target.name} reacts to Big Brother's twist so I know who's panicking.`,
      action: rel.trust >= 55 ? 'whisper' : 'chat',
      moveToRoom: null,
      targetId: target.id,
      speech: `${target.name}, about Big Brother saying "${recentBroadcast.shortText}"—we need to stay on the same page before nominations.`
    };
  }

  // Games Room activities, after basic needs and broadcast reactions.
  const gamesChat = othersInRoom.length > 0;
  const wantsGames = agent.roomId !== 'diary_room' &&
    ((agent.roomId === 'games_room' && Math.random() < 0.7) ||
     (agent.roomId !== 'games_room' && Math.random() < 0.16));
  if (wantsGames) {
    const moveToRoom = agent.roomId === 'games_room' ? null : 'games_room';
    if (agent.roomId === 'games_room' && gamesChat && Math.random() < 0.35) {
      const peer = pick(othersInRoom);
      const relation = agent.relationships[peer.id] || { rivalry: 20 };
      const upset = relation.rivalry >= 45;
      return {
        thought: upset ? 'There is no way that last point counted.' : 'A friendly game might get them to open up about nominations.',
        action: upset ? 'argue_games' : 'chat_games',
        moveToRoom: null,
        targetId: peer.id,
        speech: upset
          ? peer.name + ', you have been changing the score all afternoon. Let us check the cameras!'
          : peer.name + ', winner of the next round picks the music tonight. Deal?'
      };
    }
    const choice = pick(Object.values(ACTIONS).filter((a) => a.defaultSpeech && !a.requiresTarget));
    return {
      thought: 'The Games Room is a good place to unwind and see how competitive everyone really is.',
      action: choice.id,
      moveToRoom,
      targetId: null,
      speech: choice.defaultSpeech
    };
  }

  // 4. If alone in room (or 30% wander chance), move to a room with people!
  if (othersInRoom.length === 0 || (Math.random() < 0.25 && agent.roomId !== 'diary_room')) {
    const populatedRooms = otherRooms.filter((r) => active.some((h) => h.id !== agent.id && h.roomId === r));
    const preferred = populatedRooms.length > 0 ? pick(populatedRooms) : pick(['living_room', 'kitchen', 'garden', 'games_room']);
    if (Math.random() < 0.78) {
      return {
        thought: `Too quiet in here. If people are talking in the ${ROOMS[preferred].name}, I need to hear it.`,
        action: 'chat',
        moveToRoom: preferred,
        targetId: null,
        speech: `Going to see who's hanging out in the ${ROOMS[preferred].name}.`
      };
    }
    return {
      thought: `Good moment to catch my breath and map out who votes for who.`,
      action: agent.roomId === 'living_room' || agent.roomId === 'garden' ? 'relax' : 'scheme',
      moveToRoom: null,
      targetId: null,
      speech: pick([
        `Just taking five minutes to think...`,
        `Watching the cameras blink makes you paranoid fast.`
      ])
    };
  }

  // 5. Social interaction with someone in the same room!
  // Pick the most emotionally charged person in the room (highest rivalry, attraction, or trust)
  const sorted = [...othersInRoom].sort((a, b) => {
    const ra = agent.relationships[a.id] || { trust: 50, attraction: 20, rivalry: 20 };
    const rb = agent.relationships[b.id] || { trust: 50, attraction: 20, rivalry: 20 };
    const scoreA = Math.max(ra.rivalry, ra.attraction, ra.trust);
    const scoreB = Math.max(rb.rivalry, rb.attraction, rb.trust);
    return scoreB - scoreA;
  });
  const target = Math.random() < 0.75 ? sorted[0] : pick(othersInRoom);
  const rel = agent.relationships[target.id] || { trust: 50, attraction: 20, rivalry: 20 };

  // Find a third housemate not in this room to gossip/scheme about!
  const absent = active.filter((h) => h.id !== agent.id && h.roomId !== agent.roomId);
  const gossipSubject = absent.length > 0 ? pick(absent) : target;
  const recentMem = [...agent.memories].reverse().find((m) => m.actorId && m.actorId !== agent.id);

  // High Rivalry -> Argue or passive-aggressive Gossip
  if (rel.rivalry >= 52 && Math.random() < 0.65) {
    return {
      thought: `I'm done smiling at ${target.name}. Everyone in the ${ROOMS[agent.roomId].name} needs to see how fake they're being.`,
      action: 'argue',
      moveToRoom: null,
      targetId: target.id,
      speech: pick([
        `${target.name}, stop pretending you're neutral. You've been campaigning since Day 1!`,
        `Honestly ${target.name}, say it to my face instead of whispering every time I leave the room.`,
        `We all saw what you're doing, ${target.name}. Don't act shocked when nominations hit.`
      ])
    };
  }

  // High Attraction -> Flirt
  if (rel.attraction >= 50 && Math.random() < 0.55) {
    return {
      thought: `${target.name} is definitely my favourite distraction in here—just hope it doesn't put a target on us.`,
      action: 'flirt',
      moveToRoom: null,
      targetId: target.id,
      speech: pick([
        `You know, ${target.name}, you're the only reason I haven't lost my mind in this house yet.`,
        `Sit next to me, ${target.name}—the cameras are boring without us.`,
        `Are you always this charming, ${target.name}, or is this your Big Brother strategy?`
      ])
    };
  }

  // High Trust -> Whisper alliance or Hug
  if (rel.trust >= 58 && Math.random() < 0.6) {
    if (Math.random() < 0.7) {
      return {
        thought: `I trust ${target.name} for now, so let's lock in a target—${gossipSubject.name} is getting too comfortable.`,
        action: 'whisper',
        moveToRoom: null,
        targetId: target.id,
        speech: recentMem
          ? `(whispers) ${target.name}, remember when ${recentMem.actorName} did that earlier? I think ${gossipSubject.name} is next on the block. Keep it between us.`
          : `(whispers) ${target.name}, listen—if we stick together and watch ${gossipSubject.name}, we cruise past the next eviction.`
      };
    }
    return {
      thought: `${target.name} actually has my back in here. Better keep this bond rock solid.`,
      action: 'hug',
      moveToRoom: null,
      targetId: target.id,
      speech: `Thanks for having my back today, ${target.name}. This house is intense.`
    };
  }

  // Gossip about someone not in the room!
  if (absent.length > 0 && Math.random() < 0.45) {
    return {
      thought: `${gossipSubject.name} isn't in the ${ROOMS[agent.roomId].name}. Let's plant a seed with ${target.name} and watch it grow.`,
      action: 'gossip',
      moveToRoom: null,
      targetId: target.id,
      speech: pick([
        `Wait—did you notice how ${gossipSubject.name} keeps slipping into corners to whisper? Something's up.`,
        `Don't repeat this, ${target.name}, but I think ${gossipSubject.name} is playing both sides of the house.`,
        `Between us, ${gossipSubject.name} is acting way too confident for someone who hasn't survived a vote yet.`
      ])
    };
  }

  // Default: lively Chat with a slightly two-faced hidden thought
  return {
    thought: `Play it friendly with ${target.name} right now, while keeping an eye on who they're really aligned with.`,
    action: 'chat',
    moveToRoom: null,
    targetId: target.id,
    speech: pick([
      `So ${target.name}, be honest—who do you think is secretly running this house right now?`,
      `${target.name}, I swear the lights in the ${ROOMS[agent.roomId].name} make every conversation feel like an interrogation.`,
      `If Big Brother throws a twist tonight, ${target.name}, I'm blaming whoever looks the calmest.`
    ])
  };
}

/**
 * Generates an honest, juicy Diary Room confessional referencing real relationships & memories.
 */
export function decideDemoConfessional(agent, state) {
  const activeOthers = state.housemates.filter((h) => !h.evicted && h.id !== agent.id);
  const biggestRival = [...activeOthers].sort(
    (a, b) => (agent.relationships[b.id]?.rivalry || 0) - (agent.relationships[a.id]?.rivalry || 0)
  )[0];
  const closestAlly = [...activeOthers].sort(
    (a, b) => (agent.relationships[b.id]?.trust || 0) - (agent.relationships[a.id]?.trust || 0)
  )[0];
  const lastMem = [...agent.memories].reverse().find((m) => m.actorId && m.actorId !== agent.id);

  const memClause = lastMem
    ? `After seeing ${lastMem.summary}, I know exactly where everyone stands. `
    : '';

  const speech = biggestRival && closestAlly
    ? `Big Brother, let's be real: ${biggestRival.name} is getting on my last nerve. ${memClause}I'm smiling in the kitchen, sure, but if nominations opened right now I'd put ${biggestRival.name} straight on the block. Right now ${closestAlly.name} is the only person I actually trust—mostly.`
    : `Big Brother, this house is a pressure cooker. Everyone is smiling to each other's faces and scheming the second a door closes.`;

  return {
    thought: `Feels good to say what I actually think in the Diary Room. Nobody out there knows my real target is ${biggestRival ? biggestRival.name : 'the whole house'}.`,
    action: 'confess',
    moveToRoom: 'diary_room',
    targetId: biggestRival ? biggestRival.id : null,
    speech
  };
}
