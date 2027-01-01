import { ROOMS } from '../data/rooms.js';
import { formatActionsForPrompt } from '../data/actions.js';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

/**
 * Calls OpenRouter directly from the browser using the user's API key & model ID.
 * Returns a structured decision { thought, action, targetId, moveToRoom, speech }.
 */
export async function decideOpenRouterTurn(agent, state, settings, isConfessional = false) {
  const apiKey = (settings.apiKey || '').trim();
  const model = (settings.model || 'thedrummer/cydonia-24b-v4.1').trim();
  if (!apiKey) {
    throw new Error('OpenRouter API key is missing.');
  }

  const active = state.housemates.filter((h) => !h.evicted);
  const inRoom = active.filter((h) => h.id !== agent.id && h.roomId === agent.roomId);
  const otherRoomsList = Object.values(ROOMS)
    .filter((r) => isConfessional ? r.id === 'diary_room' : r.id !== 'diary_room')
    .map((r) => {
      const who = active.filter((h) => h.roomId === r.id).map((h) => h.name).join(', ') || 'empty';
      return `- ${r.id} (${r.name}): [${who}]${r.description ? ' — ' + r.description : ''}`;
    })
    .join('\n');

  const relSummary = active
    .filter((h) => h.id !== agent.id)
    .map((h) => {
      const r = agent.relationships[h.id] || { trust: 50, attraction: 20, rivalry: 20 };
      return `- ${h.id} (${h.name}): trust=${Math.round(r.trust)}, attraction=${Math.round(r.attraction)}, rivalry=${Math.round(r.rivalry)}`;
    })
    .join('\n');

  const memoriesText = agent.memories.slice(-8).map((m) => `- [Day ${m.day} ${m.phase}] ${m.summary}`).join('\n') || '- No major events yet.';

  const systemPrompt = `You are roleplaying ${agent.name} (${agent.age}, ${agent.archetype}) on a reality TV show called AI Big Brother.
Personality: ${agent.bio}
Flaw: ${agent.flaw}
Hidden agenda: ${agent.hiddenAgenda}

Rules:
- Stay realistic, human, dramatic, and non-robotic. Your hidden "thought" can contradict your spoken "speech".
- You ONLY know what is in your Private Memories and who is currently in your room.
- Return ONLY valid JSON with these exact keys:
  {
    "thought": "short private inner monologue (1 sentence)",
    "action": "one action id from the allowed list",
    "targetId": "housemate id in your room or null",
    "moveToRoom": "room id to walk to, or null to stay",
    "speech": "what you say out loud (1-2 punchy sentences)"
  }
- No markdown fences, no extra commentary.`;

  const userPrompt = isConfessional
    ? `Day ${state.day}, ${state.phase}. You have just entered the private Diary Room chair to give a candid confessional to Big Brother.
Your Needs: energy=${Math.round(agent.needs.energy)}, hunger=${Math.round(agent.needs.hunger)}, mood=${Math.round(agent.needs.mood)}
Your Relationships:
${relSummary}
Your Private Memories:
${memoriesText}

Set "action": "confess", "moveToRoom": "diary_room", and give a brutally honest 1-2 sentence Diary Room confessional referencing specific housemates or recent events.`
    : `Day ${state.day}, ${state.phase}. Current room: ${agent.roomId} (${ROOMS[agent.roomId].name}).
People in your room right now: ${inRoom.length ? inRoom.map((h) => `${h.id} (${h.name})`).join(', ') : 'nobody (you are alone)'}.
All Rooms:
${otherRoomsList}
Your Needs (0-100): energy=${Math.round(agent.needs.energy)}, hunger=${Math.round(agent.needs.hunger)}, mood=${Math.round(agent.needs.mood)}
Your Relationships:
${relSummary}
Your Private Memories (only things you witnessed or Big Brother announced):
${memoriesText}

Allowed Actions:
${formatActionsForPrompt()}

Decide your next move now as JSON.`;

  const response = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'HTTP-Referer': window.location.origin || 'http://localhost:5173',
      'X-Title': 'AI Big Brother Prototype'
    },
    body: JSON.stringify({
      model,
      temperature: 0.9,
      max_tokens: 260,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`OpenRouter HTTP ${response.status}: ${errText.slice(0, 140)}`);
  }

  const data = await response.json();
  const rawContent = data?.choices?.[0]?.message?.content || '';
  const parsed = extractJsonObject(rawContent);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Could not parse JSON from OpenRouter response.');
  }

  return {
    thought: String(parsed.thought || 'Thinking through my next move...').slice(0, 260),
    action: String(parsed.action || 'interact'),
    targetId: parsed.targetId ? String(parsed.targetId).toLowerCase() : null,
    moveToRoom: parsed.moveToRoom && ROOMS[parsed.moveToRoom] ? parsed.moveToRoom : null,
    speech: String(parsed.speech || '...').slice(0, 320)
  };
}

function extractJsonObject(text) {
  if (!text) return null;
  const cleaned = text.replace(/```json/gi, '').replace(/```/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}
