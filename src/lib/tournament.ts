
import { v4 as uuidv4 } from 'uuid';
import db from './db';
import { Agent, Challenge, Competition, AgentResult, CompetitionLog } from './types';

export class TournamentEngine {
  private activeCompetitions: Map<string, Competition> = new Map();

  async createTournament(name: string) {
    const id = uuidv4();
    db.prepare('INSERT INTO tournaments (id, name) VALUES (?, ?)').run(id, name);
    return id;
  }

  async initializeAgents() {
    const roles: any[] = ['Strategist', 'Engineer', 'Analyst', 'Innovator', 'Critic'];
    const existing = db.prepare('SELECT * FROM agents').all();
    
    if (existing.length === 0) {
      for (const role of roles) {
        db.prepare('INSERT INTO agents (id, role, name, strategy) VALUES (?, ?, ?, ?)')
          .run(uuidv4(), role, `Agent ${role}`, `Initial ${role} strategy focused on core principles.`);
      }
    }
  }

  async startCompetition(tournamentId: string, challenge: Challenge) {
    const agents = db.prepare('SELECT * FROM agents').all() as Agent[];
    const compId = uuidv4();
    
    const competition: Competition = {
      id: compId,
      tournamentId,
      challengeId: challenge.id,
      agentIds: agents.map(a => a.id),
      status: 'active',
      logs: [],
      results: {},
      stopRequested: false
    };

    this.activeCompetitions.set(compId, competition);
    // Logic moved to frontend to comply with Gemini API guidelines
    
    return compId;
  }

  async stopCompetition(compId: string) {
    // Frontend will handle stopping the loop
    const message = JSON.stringify({ type: "stop_requested", compId });
    // We'll need a way to notify the specific client, but for now we can broadcast
    // or just let the frontend check its own state.
  }

  private log(compId: string, agentId: string, message: string, type: CompetitionLog['type']) {
    const comp = this.activeCompetitions.get(compId);
    if (comp) {
      const logEntry = { timestamp: Date.now(), agentId, message, type };
      comp.logs.push(logEntry);
      if (this.onLog) this.onLog(compId, logEntry);
    }
  }

  public onLog?: (compId: string, log: CompetitionLog) => void;
  public onCompetitionComplete?: (comp: Competition) => void;
}

export const engine = new TournamentEngine();
