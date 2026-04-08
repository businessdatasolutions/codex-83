// server/agents/router.js
//
// Express router for the managed agents API.
// Exposes endpoints for client-side code to interact with Claude-powered agents.

import { Router } from "express";
import { runWoprAgent } from "./woprAgent.js";

// In-memory session store for conversation history.
// In production, swap this for Redis or a database.
const sessions = new Map();

const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes

function getOrCreateSession(sessionId) {
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, {
      conversationHistory: [],
      createdAt: Date.now(),
    });
  }
  return sessions.get(sessionId);
}

// Prune expired sessions periodically
setInterval(() => {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now - session.createdAt > SESSION_TTL_MS) {
      sessions.delete(id);
    }
  }
}, 60_000);

export function createAgentRouter() {
  const router = Router();

  /**
   * POST /api/agents/wopr
   *
   * Body:
   *   message    (string)  — the player's message
   *   gameState  (object)  — current game state snapshot
   *   sessionId  (string)  — client session ID for conversation continuity
   *
   * Response:
   *   response   (string)  — the agent's reply
   *   sessionId  (string)  — session ID to pass back on next request
   */
  router.post("/wopr", async (req, res) => {
    const { message, gameState, sessionId } = req.body;

    if (!message || typeof message !== "string") {
      return res.status(400).json({ error: "message is required and must be a string" });
    }

    if (!process.env.ANTHROPIC_API_KEY) {
      return res.status(503).json({
        error: "ANTHROPIC_API_KEY not configured. Agent features unavailable.",
      });
    }

    // Use provided sessionId or generate one
    const sid = sessionId || crypto.randomUUID();
    const session = getOrCreateSession(sid);

    try {
      const result = await runWoprAgent(
        message,
        gameState || {},
        session.conversationHistory
      );

      // Update session with new conversation history
      session.conversationHistory = result.conversationHistory;

      res.json({
        response: result.response,
        sessionId: sid,
      });
    } catch (err) {
      console.error("[Agent Error]", err.message);

      // Return a themed error message
      const status = err.status || 500;
      res.status(status).json({
        error:
          status === 429
            ? "W.O.P.R. SUBSYSTEM OVERLOADED. RETRY TRANSMISSION."
            : "W.O.P.R. COMMUNICATION LINK FAILURE. SYSTEM ERROR.",
        details: process.env.NODE_ENV === "development" ? err.message : undefined,
      });
    }
  });

  /**
   * GET /api/agents/status
   *
   * Health check — confirms the agent system is operational
   * and whether an API key is configured.
   */
  router.get("/status", (_req, res) => {
    res.json({
      status: "online",
      agent: "W.O.P.R.",
      apiKeyConfigured: !!process.env.ANTHROPIC_API_KEY,
      activeSessions: sessions.size,
    });
  });

  return router;
}
