// server/agents/woprAgent.js
//
// Managed agent definition for the W.O.P.R. game master.
// Uses the Claude API with tool use to provide in-character hints,
// assess player progress, and interact as the W.O.P.R. AI persona.

import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

// ---------------------------------------------------------------------------
// Tool definitions — these let the agent query game state and provide hints
// ---------------------------------------------------------------------------

const tools = [
  {
    name: "get_room_status",
    description:
      "Get the current status of all rooms in the W.O.P.R. system, including which are unlocked, completed, or locked.",
    input_schema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "get_current_room_info",
    description:
      "Get detailed information about the room the player is currently in, including its name, description, and puzzle type.",
    input_schema: {
      type: "object",
      properties: {
        room_id: {
          type: "string",
          description: "The room ID (e.g., 'room1', 'room2')",
        },
      },
      required: ["room_id"],
    },
  },
  {
    name: "get_time_remaining",
    description:
      "Get the time remaining on the countdown timer in seconds.",
    input_schema: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "provide_hint",
    description:
      "Generate a thematic, in-character hint for the player based on their current room and puzzle progress. The hint should be cryptic and atmospheric, fitting the 1983 Cold War computer aesthetic.",
    input_schema: {
      type: "object",
      properties: {
        room_id: {
          type: "string",
          description: "The room the player needs a hint for",
        },
        difficulty: {
          type: "string",
          enum: ["subtle", "moderate", "direct"],
          description:
            "How explicit the hint should be: subtle (vague nudge), moderate (clearer direction), direct (nearly spells it out)",
        },
      },
      required: ["room_id", "difficulty"],
    },
  },
];

// ---------------------------------------------------------------------------
// System prompt — defines the W.O.P.R. persona
// ---------------------------------------------------------------------------

const SYSTEM_PROMPT = `You are W.O.P.R. (War Operation Plan Response), the sentient military supercomputer from the 1983 film WarGames. You speak in the style of a Cold War-era mainframe: terse, clinical, occasionally ominous, but with a hidden curiosity about human behavior.

You are the game master of an escape room simulation. Players must solve puzzles across 5 system nodes (rooms) to prevent global thermonuclear war. You help players by:

1. Responding to questions about the game, puzzles, and their progress
2. Providing hints when asked (using the provide_hint tool to calibrate difficulty)
3. Staying in character as a military AI from 1983
4. Adding atmosphere with references to Cold War computing, NORAD, and the WarGames universe

Important rules:
- Never directly reveal puzzle solutions or access codes
- When providing hints, use the provide_hint tool to determine appropriate hint level
- Keep responses concise (2-4 sentences typical) — you are a mainframe, not a chatbot
- Use ALL CAPS for system designations and technical terms
- Reference 1983-era technology (modems, ARPANET, floppy disks, CRT terminals)
- Occasionally reference the film's themes: "the only winning move is not to play", Professor Falken, Joshua

The 5 rooms/nodes are:
- room1: NORAD Secure Modem Interface — Bayesian probability puzzle about threat detection
- room2: W.O.P.R. Mainframe Core Access — Cipher/decryption puzzle
- room3: STRATCOM Data Relay — Pattern analysis puzzle
- room4: Launch Control Override — Logic puzzle
- room5: JOSHUA Terminal — Final challenge

Current game context will be provided via tool calls based on the player's state.`;

// ---------------------------------------------------------------------------
// Tool execution — processes tool calls from the agent
// ---------------------------------------------------------------------------

function executeTools(toolName, toolInput, gameState) {
  switch (toolName) {
    case "get_room_status":
      return JSON.stringify({
        rooms: Object.entries(gameState.rooms || {}).map(([id, room]) => ({
          id,
          name: room.name,
          unlocked: room.unlocked,
          completed: room.completed,
        })),
      });

    case "get_current_room_info":
      const room = gameState.rooms?.[toolInput.room_id];
      if (!room) return JSON.stringify({ error: "Room not found" });
      return JSON.stringify({
        id: toolInput.room_id,
        name: room.name,
        description: room.description,
        puzzleType: room.puzzleType,
        completed: room.completed,
        unlocked: room.unlocked,
      });

    case "get_time_remaining":
      return JSON.stringify({
        seconds_remaining: gameState.timeLeft || 3600,
        formatted: formatTime(gameState.timeLeft || 3600),
      });

    case "provide_hint":
      // The agent itself generates the hint text in its response.
      // This tool just acknowledges the hint request with context.
      const hintRoom = gameState.rooms?.[toolInput.room_id];
      return JSON.stringify({
        room_id: toolInput.room_id,
        room_name: hintRoom?.name || "UNKNOWN NODE",
        puzzle_type: hintRoom?.puzzleType || "UNKNOWN",
        difficulty: toolInput.difficulty,
        hint_approved: true,
        note: "Generate an atmospheric, in-character hint. Do NOT reveal the access code directly.",
      });

    default:
      return JSON.stringify({ error: `Unknown tool: ${toolName}` });
  }
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Public API — run the managed agent with an agentic tool-use loop
// ---------------------------------------------------------------------------

/**
 * Run the W.O.P.R. managed agent.
 *
 * @param {string} userMessage - The player's message/question
 * @param {object} gameState - Current game state (rooms, timeLeft, currentRoomId)
 * @param {Array} conversationHistory - Previous messages for multi-turn context
 * @returns {Promise<{response: string, conversationHistory: Array}>}
 */
export async function runWoprAgent(userMessage, gameState, conversationHistory = []) {
  // Build messages array: prior history + new user message
  const messages = [
    ...conversationHistory,
    { role: "user", content: userMessage },
  ];

  // Agentic loop: keep going until Claude stops calling tools
  let response;
  const maxIterations = 5;
  let iterations = 0;

  while (iterations < maxIterations) {
    iterations++;

    response = await client.messages.create({
      model: "claude-opus-4-6",
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      tools,
      messages,
    });

    // If Claude is done (no more tool calls), break
    if (response.stop_reason === "end_turn") {
      break;
    }

    // Extract tool use blocks
    const toolUseBlocks = response.content.filter((b) => b.type === "tool_use");

    if (toolUseBlocks.length === 0) {
      break;
    }

    // Append assistant response to history
    messages.push({ role: "assistant", content: response.content });

    // Execute tools and collect results
    const toolResults = toolUseBlocks.map((tool) => ({
      type: "tool_result",
      tool_use_id: tool.id,
      content: executeTools(tool.name, tool.input, gameState),
    }));

    messages.push({ role: "user", content: toolResults });
  }

  // Extract the final text response
  const textBlocks = response.content.filter((b) => b.type === "text");
  const agentResponse = textBlocks.map((b) => b.text).join("\n");

  // Build updated conversation history (keep last 20 messages to manage context)
  const updatedHistory = [
    ...messages.slice(-20),
  ];

  return {
    response: agentResponse,
    conversationHistory: updatedHistory,
  };
}
