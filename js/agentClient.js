// js/agentClient.js
//
// Client-side interface for communicating with the W.O.P.R. managed agent.
// Sends player messages + game state to the server, receives agent responses.

const AgentClient = (function () {
  const API_URL = "/api/agents/wopr";
  let sessionId = null;

  /**
   * Send a message to the W.O.P.R. agent and get a response.
   *
   * @param {string} message - The player's message or question
   * @param {object} gameState - Current game state snapshot
   * @returns {Promise<string>} The agent's response text
   */
  async function sendMessage(message, gameState) {
    const body = {
      message,
      gameState,
      sessionId,
    };

    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || "Agent communication failure");
    }

    // Persist session ID for conversation continuity
    if (data.sessionId) {
      sessionId = data.sessionId;
    }

    return data.response;
  }

  /**
   * Check if the agent system is available.
   *
   * @returns {Promise<{status: string, apiKeyConfigured: boolean}>}
   */
  async function checkStatus() {
    const res = await fetch("/api/agents/status");
    return res.json();
  }

  /**
   * Reset the conversation (clear session).
   */
  function resetSession() {
    sessionId = null;
  }

  return {
    sendMessage,
    checkStatus,
    resetSession,
  };
})();
