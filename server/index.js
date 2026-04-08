// server/index.js
import "dotenv/config";
import express from "express";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { createAgentRouter } from "./agents/router.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

// Parse JSON request bodies
app.use(express.json());

// Serve static files from the project root (index.html, css/, js/, assets/)
app.use(express.static(join(__dirname, "..")));

// Mount the managed agents API
app.use("/api/agents", createAgentRouter());

app.listen(PORT, () => {
  console.log(`W.O.P.R. server online at http://localhost:${PORT}`);
  if (!process.env.ANTHROPIC_API_KEY) {
    console.warn(
      "WARNING: ANTHROPIC_API_KEY is not set. Agent features will not work.\n" +
        "Copy .env.example to .env and add your API key."
    );
  }
});
