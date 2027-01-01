import { INITIAL_HOUSEMATES } from '../data/housemates.js';
import { ROOMS } from '../data/rooms.js';
import { resolveAction } from '../data/actions.js';
import { decideDemoTurn, decideDemoConfessional } from './DemoAI.js';
import { decideOpenRouterTurn } from './OpenRouterAI.js';

export const PHASES = ['Morning', 'Afternoon', 'Evening', 'Night'];
const TURNS_PER_PHASE = 6;

function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, v));
}

export class Simulation {
  constructor(settings) {
    this.settings = settings;
    this.listeners = new Set();
    this.reset();
  }

  reset() {
    this.day = 1;
    this.phaseIndex = 0;
    this.turn = 0;
    this.phaseTurnCount = 0;
    this.actorCursor = 0;
    this.busy = false;
    this.feed = [];
    this.housemates = INITIAL_HOUSEMATES.map((h) => ({
      ...JSON.parse(JSON.stringify(h)),
      roomId: h.startRoom,
      spotId: null,
      evicted: false,
      currentAction: 'idle',
      currentThought: `First day in the Big Brother house. Time to read everyone in the ${ROOMS[h.startRoom].name}.`,
      lastSpeech: '',
      memories: [
        {
          id: `init-${h.id}`,
          day: 1,
          phase: 'Morning',
          turn: 0,
          type: 'welcome',
          roomId: h.startRoom,
          actorId: null,
          actorName: 'Big Brother',
          shortText: 'Welcome to the Big Brother House.',
          summary: 'Big Brother welcomed all 6 housemates. Nominations loom at the end of the cycle.'
        }
      ]
    }));

    this.pushFeed({
      category: 'broadcast',
      roomId: 'hallway',
      speakerName: 'BIG BROTHER',
      accentColor: '#ef4444',
      actionLabel: 'LIVE ON AIR',
      text: 'Welcome to Day 1 in the Big Brother House! Six housemates, seven rooms, and cameras rolling 24/7.'
    });
  }

  get phase() {
    return PHASES[this.phaseIndex];
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(event, payload) {
    for (const fn of this.listeners) {
      fn(event, payload);
    }
  }

  getHousemate(id) {
    return this.housemates.find((h) => h.id === id) || null;
  }

  getActiveHousemates() {
    return this.housemates.filter((h) => !h.evicted);
  }

  pushFeed(entry) {
    const item = {
      id: `feed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      day: this.day,
      phase: this.phase,
      turn: this.turn,
      timeLabel: `D${this.day} · ${this.phase.slice(0, 3).toUpperCase()}`,
      ...entry
    };
    this.feed.unshift(item);
    if (this.feed.length > 120) this.feed.pop();
    this.emit('feed', item);
    return item;
  }

  /**
   * Adds a private memory ONLY to the specified recipients (room-scoped or private).
   */
  recordMemory(recipientIds, memory) {
    const entry = {
      id: `mem-${this.turn}-${Math.random().toString(36).slice(2, 6)}`,
      day: this.day,
      phase: this.phase,
      turn: this.turn,
      ...memory
    };
    for (const id of recipientIds) {
      const hm = this.getHousemate(id);
      if (hm && !hm.evicted) {
        hm.memories.push(entry);
        if (hm.memories.length > 35) hm.memories.shift();
      }
    }
  }

  nextPhase() {
    this.phaseTurnCount = 0;
    this.phaseIndex += 1;
    if (this.phaseIndex >= PHASES.length) {
      this.phaseIndex = 0;
      this.day += 1;
    }

    // Gentle passive need drift on phase transition
    for (const h of this.getActiveHousemates()) {
      h.needs.energy = clamp(h.needs.energy - (this.phase === 'Night' ? 10 : 6));
      h.needs.hunger = clamp(h.needs.hunger - 9);
    }

    this.pushFeed({
      category: 'broadcast',
      roomId: 'hallway',
      speakerName: 'BIG BROTHER',
      accentColor: '#38bdf8',
      actionLabel: `DAY ${this.day} · ${this.phase.toUpperCase()}`,
      text: this.phase === 'Night'
        ? 'Night falls over the House. Night-vision cameras are now active.'
        : `It is now Day ${this.day}, ${this.phase} in the Big Brother House.`
    });
    this.emit('phaseChange', { day: this.day, phase: this.phase });
    this.emit('stateChange', this);
  }

  broadcastTwist(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const activeIds = this.getActiveHousemates().map((h) => h.id);
    this.recordMemory(activeIds, {
      type: 'broadcast',
      roomId: 'all',
      actorId: null,
      actorName: 'Big Brother',
      shortText: clean.slice(0, 70),
      summary: `Big Brother announced to the house: "${clean}"`
    });
    // Slight mood shakeup from drama
    for (const h of this.getActiveHousemates()) {
      h.needs.mood = clamp(h.needs.mood - 3);
    }
    this.pushFeed({
      category: 'broadcast',
      roomId: 'hallway',
      speakerName: 'BIG BROTHER BROADCAST',
      accentColor: '#ef4444',
      actionLabel: 'HOUSE TWIST',
      text: clean
    });
    this.emit('banner', { title: 'BIG BROTHER BROADCAST', subtitle: clean, tone: 'twist' });
    this.emit('stateChange', this);
  }

  async stepTurn() {
    if (this.busy) return;
    const active = this.getActiveHousemates();
    if (active.length === 0) return;

    this.busy = true;
    this.emit('busy', true);

    try {
      this.turn += 1;
      this.phaseTurnCount += 1;

      const agent = active[this.actorCursor % active.length];
      this.actorCursor += 1;

      // Return from Diary Room automatically if they were left inside
      if (agent.roomId === 'diary_room') {
        agent.roomId = 'hallway';
      }

      const decision = await this.getAgentDecision(agent, false);
      const actionDef = resolveAction(decision.action);

      // Handle movement to a new room if requested (never walk into Diary Room unless confessional)
      let targetRoomId = agent.roomId;
      if (decision.moveToRoom && ROOMS[decision.moveToRoom] && decision.moveToRoom !== 'diary_room') {
        targetRoomId = decision.moveToRoom;
      }

      // If action requires specific rooms and agent isn't there, keep them or nudge
      if (Array.isArray(actionDef.validRooms) && !actionDef.validRooms.includes(targetRoomId)) {
        if (actionDef.id === 'sleep') targetRoomId = 'bedroom';
        else if (actionDef.id === 'cook') targetRoomId = 'kitchen';
        else if (actionDef.validRooms.length === 1 && actionDef.validRooms[0] === 'games_room') targetRoomId = 'games_room';
      }

      if (!decision.speech && actionDef.defaultSpeech) decision.speech = actionDef.defaultSpeech;
      const fromRoomId = agent.roomId;
      agent.roomId = targetRoomId;
      agent.currentAction = actionDef.animation;
      agent.currentThought = decision.thought;
      agent.lastSpeech = decision.speech;

      // Resolve target (must be active & in same room after move)
      let target = decision.targetId ? this.getHousemate(decision.targetId) : null;
      if (!target || target.evicted || target.id === agent.id || target.roomId !== agent.roomId) {
        const roomPeers = active.filter((h) => h.id !== agent.id && h.roomId === agent.roomId);
        target = roomPeers.length > 0 ? roomPeers[0] : null;
      }

      // Apply needs delta
      agent.needs.energy = clamp(agent.needs.energy + (actionDef.needsDelta?.energy || 0));
      agent.needs.hunger = clamp(agent.needs.hunger + (actionDef.needsDelta?.hunger || 0));
      agent.needs.mood = clamp(agent.needs.mood + (actionDef.needsDelta?.mood || 0));

      // Apply directional relationship delta
      if (target && actionDef.relationshipDelta) {
        const d = actionDef.relationshipDelta;
        const relA = agent.relationships[target.id];
        const relB = target.relationships[agent.id];
        if (relA) {
          relA.trust = clamp(relA.trust + (d.trust || 0));
          relA.attraction = clamp(relA.attraction + (d.attraction || 0));
          relA.rivalry = clamp(relA.rivalry + (d.rivalry || 0));
        }
        if (relB) {
          relB.trust = clamp(relB.trust + Math.round((d.trust || 0) * 0.8));
          relB.attraction = clamp(relB.attraction + Math.round((d.attraction || 0) * 0.7));
          relB.rivalry = clamp(relB.rivalry + Math.round((d.rivalry || 0) * 0.9));
        }
      }

      // Private per-agent memory distribution:
      // - 'private' (whisper/scheme): ONLY actor + target record it!
      // - 'room': ONLY housemates currently in agent.roomId record it!
      const witnesses = actionDef.visibility === 'private'
        ? [agent.id, ...(target ? [target.id] : [])]
        : active.filter((h) => h.roomId === agent.roomId).map((h) => h.id);

      const roomName = ROOMS[agent.roomId].name;
      const targetTag = target ? ` with ${target.name}` : '';
      const summary = `${agent.name} (${actionDef.label}${targetTag} in ${roomName}): "${decision.speech}"`;

      this.recordMemory(witnesses, {
        type: actionDef.visibility === 'private' ? 'whisper' : 'room',
        roomId: agent.roomId,
        actorId: agent.id,
        actorName: agent.name,
        targetId: target ? target.id : null,
        summary
      });

      const category = actionDef.id === 'whisper' || actionDef.id === 'scheme'
        ? 'whisper'
        : actionDef.id === 'argue' || actionDef.id === 'argue_games'
        ? 'drama'
        : 'dialogue';

      this.pushFeed({
        category,
        roomId: agent.roomId,
        speakerId: agent.id,
        speakerName: agent.name,
        targetName: target ? target.name : null,
        accentColor: agent.accentColor,
        actionLabel: actionDef.isFallback ? `${actionDef.label} [Fallback]` : actionDef.label,
        text: decision.speech,
        thought: decision.thought
      });

      this.emit('agentAction', {
        agent,
        target,
        fromRoomId,
        toRoomId: agent.roomId,
        actionDef,
        speech: decision.speech
      });

      if (this.phaseTurnCount >= TURNS_PER_PHASE) {
        this.nextPhase();
      } else {
        this.emit('stateChange', this);
      }
    } finally {
      this.busy = false;
      this.emit('busy', false);
    }
  }

  async triggerConfessional(housemateId = null) {
    if (this.busy) return;
    const active = this.getActiveHousemates();
    if (active.length === 0) return;

    this.busy = true;
    this.emit('busy', true);

    try {
      this.turn += 1;
      const agent = (housemateId && this.getHousemate(housemateId) && !this.getHousemate(housemateId).evicted)
        ? this.getHousemate(housemateId)
        : active[Math.floor(Math.random() * active.length)];

      const fromRoomId = agent.roomId;
      agent.roomId = 'diary_room';
      const decision = await this.getAgentDecision(agent, true);
      const actionDef = resolveAction('confess');

      agent.currentAction = 'sit';
      agent.currentThought = decision.thought;
      agent.lastSpeech = decision.speech;
      agent.needs.mood = clamp(agent.needs.mood + 8);

      // Strictly private: ONLY the confessing housemate records this memory!
      this.recordMemory([agent.id], {
        type: 'confessional',
        roomId: 'diary_room',
        actorId: agent.id,
        actorName: agent.name,
        summary: `Diary Room Confessional: "${decision.speech}"`
      });

      this.pushFeed({
        category: 'confessional',
        roomId: 'diary_room',
        speakerId: agent.id,
        speakerName: `${agent.name} · DIARY ROOM`,
        accentColor: '#e05368',
        actionLabel: 'CONFESSIONAL',
        text: decision.speech,
        thought: decision.thought
      });

      this.emit('agentAction', {
        agent,
        target: null,
        fromRoomId,
        toRoomId: 'diary_room',
        actionDef,
        speech: decision.speech,
        spotId: 'diary_chair'
      });

      this.emit('banner', {
        title: `DIARY ROOM · ${agent.name.toUpperCase()}`,
        subtitle: decision.speech.slice(0, 110) + (decision.speech.length > 110 ? '...' : ''),
        tone: 'confessional'
      });
      this.emit('stateChange', this);
    } finally {
      this.busy = false;
      this.emit('busy', false);
    }
  }

  /**
   * Runs a full Nominations & Eviction Ceremony based on directional trust/rivalry + memories.
   */
  triggerEviction() {
    const active = this.getActiveHousemates();
    if (active.length <= 2) {
      this.emit('toast', 'Only 2 housemates remain—Finale reached! Reset to start a new season.');
      return null;
    }

    // Each housemate nominates their top 2 threats (high rivalry - low trust)
    const voteCounts = {};
    const reasons = [];
    for (const voter of active) {
      const candidates = active
        .filter((h) => h.id !== voter.id)
        .map((c) => {
          const r = voter.relationships[c.id] || { trust: 50, rivalry: 20 };
          const score = r.rivalry * 1.25 - r.trust * 0.9 + (Math.random() * 8);
          return { candidate: c, score };
        })
        .sort((a, b) => b.score - a.score);

      const picks = candidates.slice(0, Math.min(2, candidates.length));
      for (const p of picks) {
        voteCounts[p.candidate.id] = (voteCounts[p.candidate.id] || 0) + 1;
      }
      reasons.push(`${voter.name} nominated ${picks.map((p) => p.candidate.name).join(' & ')}`);
    }

    // Sort nominees by votes
    const ranked = active
      .map((h) => ({ housemate: h, votes: voteCounts[h.id] || 0 }))
      .sort((a, b) => b.votes - a.votes);

    const evicted = ranked[0].housemate;
    const evictedVotes = ranked[0].votes;
    evicted.evicted = true;
    evicted.currentAction = 'idle';

    const tallyText = ranked
      .filter((r) => r.votes > 0)
      .map((r) => `${r.housemate.name} (${r.votes})`)
      .join(', ');

    // Remaining housemates record the eviction in their memory
    const remainingIds = this.getActiveHousemates().map((h) => h.id);
    this.recordMemory(remainingIds, {
      type: 'eviction',
      roomId: 'living_room',
      actorId: null,
      actorName: 'Big Brother',
      summary: `${evicted.name} was EVICTED with ${evictedVotes} nomination votes! Tally: ${tallyText}.`
    });

    this.pushFeed({
      category: 'eviction',
      roomId: 'living_room',
      speakerName: 'EVICTION CEREMONY',
      accentColor: '#f59e0b',
      actionLabel: `${evicted.name.toUpperCase()} EVICTED`,
      text: `By house vote (${tallyText}), ${evicted.name} has been evicted from the Big Brother House! (${reasons.slice(0, 3).join('; ')}...)`
    });

    this.emit('eviction', { evicted, ranked });
    this.emit('banner', {
      title: `EVICTED · ${evicted.name.toUpperCase()}`,
      subtitle: `Voted out with ${evictedVotes} nominations. ${remainingIds.length} housemates remain.`,
      tone: 'eviction'
    });
    this.emit('stateChange', this);
    return evicted;
  }

  async getAgentDecision(agent, isConfessional) {
    if (this.settings.mode === 'openrouter' && this.settings.apiKey) {
      try {
        return await decideOpenRouterTurn(agent, this, this.settings, isConfessional);
      } catch (err) {
        this.emit('toast', `OpenRouter fallback (${err.message}) — using Demo AI for this turn.`);
        return isConfessional ? decideDemoConfessional(agent, this) : decideDemoTurn(agent, this);
      }
    }
    return isConfessional ? decideDemoConfessional(agent, this) : decideDemoTurn(agent, this);
  }
}
