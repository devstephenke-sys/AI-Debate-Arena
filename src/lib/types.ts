
export type AgentRole = 'Strategist' | 'Engineer' | 'Analyst' | 'Innovator' | 'Critic' | 'Referee';

export interface Agent {
  id: string;
  role: AgentRole;
  name: string;
  strategy: string;
  score: number;
  wins: number;
  losses: number;
}

export interface Challenge {
  id: string;
  type: 'Algorithm' | 'Code' | 'Problem Solving' | 'Strategy' | 'Innovation';
  title: string;
  description: string;
  criteria: string[];
}

export interface Competition {
  id: string;
  tournamentId: string;
  challengeId: string;
  agentIds: string[];
  status: 'pending' | 'active' | 'completed' | 'stopping';
  winnerId?: string;
  logs: CompetitionLog[];
  results: Record<string, AgentResult>;
  stopRequested?: boolean;
}

export interface AgentResult {
  output: string;
  scores: {
    correctness: number;
    efficiency: number;
    creativity: number;
    robustness: number;
  };
  feedback: string;
}

export interface CompetitionLog {
  timestamp: number;
  agentId: string;
  message: string;
  type: 'thought' | 'action' | 'result' | 'referee';
}

export interface Tournament {
  id: string;
  name: string;
  status: 'active' | 'completed';
  currentRound: number;
  leaderboard: Record<string, number>;
}
