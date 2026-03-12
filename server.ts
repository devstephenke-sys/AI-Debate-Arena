
import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import path from "path";
import { createServer as createViteServer } from "vite";
import { engine } from "./src/lib/tournament";
import db from "./src/lib/db";
import { Challenge } from "./src/lib/types";
import { v4 as uuidv4 } from "uuid";

async function startServer() {
  const app = express();
  const server = createServer(app);
  const wss = new WebSocketServer({ server });
  const PORT = 3000;

  app.use(express.json());

  // Initialize agents
  await engine.initializeAgents();

  // API Routes
  app.get("/api/agents", (req, res) => {
    const agents = db.prepare("SELECT * FROM agents").all();
    res.json(agents);
  });

  app.get("/api/tournaments", (req, res) => {
    const tournaments = db.prepare("SELECT * FROM tournaments ORDER BY created_at DESC").all();
    res.json(tournaments);
  });

  app.get("/api/leaderboard", (req, res) => {
    const leaderboard = db.prepare("SELECT name, role, score, wins, losses FROM agents ORDER BY score DESC").all();
    res.json(leaderboard);
  });

  app.post("/api/tournaments/start", async (req, res) => {
    const { name, challengeType } = req.body;
    const tournamentId = await engine.createTournament(name);
    
    const challenge: Challenge = {
      id: uuidv4(),
      type: challengeType || 'Algorithm',
      title: `Debate: ${challengeType || 'Algorithm'} Design`,
      description: `Discuss the best approach to solve ${challengeType || 'Algorithm'} problems.`,
      criteria: ['Insightfulness', 'Collaboration', 'Clarity']
    };

    const compId = await engine.startCompetition(tournamentId, challenge);
    res.json({ tournamentId, compId });
  });

  app.post("/api/tournaments/stop", async (req, res) => {
    const { compId } = req.body;
    await engine.stopCompetition(compId);
    res.json({ status: "stopping" });
  });

  app.post("/api/competitions/log", (req, res) => {
    const { compId, agentId, message, type } = req.body;
    const logEntry = { timestamp: Date.now(), agentId, message, type };
    
    // Broadcast via WS
    const wsMessage = JSON.stringify({ type: "log", compId, log: logEntry });
    clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) client.send(wsMessage);
    });
    
    res.json({ status: "ok" });
  });

  app.post("/api/competitions/complete", (req, res) => {
    const { compId, tournamentId, challengeId, winnerId, logs, results } = req.body;
    
    // Save to DB
    db.prepare('INSERT INTO competitions (id, tournament_id, challenge_id, status, winner_id, data) VALUES (?, ?, ?, ?, ?, ?)')
      .run(compId, tournamentId, challengeId, 'completed', winnerId, JSON.stringify({
        logs,
        results
      }));

    // Update agent stats
    if (winnerId) {
      db.prepare('UPDATE agents SET wins = wins + 1, score = score + 10 WHERE id = ?').run(winnerId);
      
      // Update scores for all participants based on results
      Object.entries(results).forEach(([name, res]: [string, any]) => {
        const totalScore = Object.values(res.scores).reduce((a: any, b: any) => a + b, 0);
        db.prepare('UPDATE agents SET score = score + ? WHERE name = ?').run(totalScore, name);
      });
    }

    // Broadcast via WS
    const wsMessage = JSON.stringify({ type: "complete", comp: { id: compId, results, winnerId } });
    clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) client.send(wsMessage);
    });

    res.json({ status: "ok" });
  });

  // WebSocket handling
  const clients = new Set<WebSocket>();

  wss.on("connection", (ws) => {
    clients.add(ws);
    ws.on("close", () => clients.delete(ws));
  });

  engine.onLog = (compId, log) => {
    const message = JSON.stringify({ type: "log", compId, log });
    clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) client.send(message);
    });
  };

  engine.onCompetitionComplete = (comp) => {
    const message = JSON.stringify({ type: "complete", comp });
    clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) client.send(message);
    });
  };

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
