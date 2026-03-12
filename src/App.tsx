
import React, { useState, useEffect, useRef } from 'react';
import { 
  Trophy, 
  Users, 
  Zap, 
  Activity, 
  ChevronRight, 
  Terminal, 
  Brain, 
  Code, 
  BarChart3, 
  Lightbulb, 
  Search,
  Play,
  History,
  ShieldAlert
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Agent, Tournament, Competition, CompetitionLog, Challenge } from './lib/types';
import { getAgentResponse, getRefereeEvaluation } from './services/geminiService';

import { StrategyVisualizer } from './components/StrategyVisualizer';

const ROLE_ICONS = {
  Strategist: Brain,
  Engineer: Code,
  Analyst: BarChart3,
  Innovator: Lightbulb,
  Critic: Search,
  Referee: ShieldAlert
};

export default function App() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [activeComp, setActiveComp] = useState<Competition | null>(null);
  const [logs, setLogs] = useState<CompetitionLog[]>([]);
  const [view, setView] = useState<'dashboard' | 'agents' | 'history'>('dashboard');
  const [isStarting, setIsStarting] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  
  const activeCompRef = useRef<Competition | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchData();
    connectWS();
    return () => ws.current?.close();
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const fetchData = async () => {
    const [agentsRes, tournamentsRes] = await Promise.all([
      fetch('/api/agents'),
      fetch('/api/tournaments')
    ]);
    setAgents(await agentsRes.json());
    setTournaments(await tournamentsRes.json());
  };

  const connectWS = () => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws.current = new WebSocket(`${protocol}//${window.location.host}`);
    
    ws.current.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'log') {
        setLogs(prev => [...prev, data.log]);
      } else if (data.type === 'complete') {
        setActiveComp(data.comp);
        activeCompRef.current = data.comp;
        fetchData();
        setIsStarting(false);
      }
    };
  };

  const startDebate = async (type: string) => {
    setIsStarting(true);
    setLogs([]);
    setActiveComp(null);
    activeCompRef.current = null;
    
    try {
      const res = await fetch('/api/tournaments/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `Debate ${new Date().toLocaleTimeString()}`, challengeType: type })
      });
      const data = await res.json();
      
      const challenge: Challenge = {
        id: 'Algorithm',
        type: 'Algorithm',
        title: `Debate: ${type} Design`,
        description: `Discuss the best approach to solve ${type} problems.`,
        criteria: ['Insightfulness', 'Collaboration', 'Clarity']
      };

      const newComp: Competition = {
        id: data.compId,
        tournamentId: data.tournamentId,
        challengeId: challenge.id,
        agentIds: agents.map(a => a.id),
        status: 'active',
        logs: [],
        results: {},
        stopRequested: false
      };
      
      setActiveComp(newComp);
      activeCompRef.current = newComp;
      runDebateLoop(newComp, challenge);
    } catch (e) {
      console.error(e);
      setIsStarting(false);
    }
  };

  const runDebateLoop = async (comp: Competition, challenge: Challenge) => {
    let turnCount = 0;
    const maxTurns = 50;

    const logToBackend = async (agentId: string, message: string, type: CompetitionLog['type']) => {
      await fetch('/api/competitions/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ compId: comp.id, agentId, message, type })
      });
    };

    while (activeCompRef.current?.status === 'active' && turnCount < maxTurns) {
      for (const agent of agents) {
        if (activeCompRef.current?.status === 'stopping') break;

        await logToBackend(agent.id, `${agent.name} is formulating a point...`, 'thought');
        
        const history = activeCompRef.current?.logs
          .filter(l => l.type === 'action')
          .slice(-10)
          .map(l => `${agents.find(a => a.id === l.agentId)?.name || 'Unknown'}: ${l.message}`)
          .join('\n') || "";

        try {
          const output = await getAgentResponse(agent.role, challenge, "", agent.strategy, history);
          await logToBackend(agent.id, output, 'action');
          
          if (activeCompRef.current) {
            activeCompRef.current.logs.push({ timestamp: Date.now(), agentId: agent.id, message: output, type: 'action' });
          }
        } catch (e) {
          console.error("Agent failed to respond", e);
          await logToBackend(agent.id, "I'm having trouble connecting to my thoughts right now.", 'action');
        }

        turnCount++;
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }

    // Final evaluation
    await logToBackend('Referee', `Debate concluded. Summarizing...`, 'referee');
    
    const agentOutputs: Record<string, string> = {};
    agents.forEach(a => {
      const lastAction = [...(activeCompRef.current?.logs || [])].reverse().find(l => l.agentId === a.id && l.type === 'action');
      agentOutputs[a.name] = lastAction?.message || "No contribution.";
    });

    try {
      const evaluations = await getRefereeEvaluation(challenge, agentOutputs);
      
      let bestScore = -1;
      let winnerId = '';
      for (const agent of agents) {
        const result = evaluations[agent.name];
        if (result) {
          const totalScore = Object.values(result.scores).reduce((a: any, b: any) => a + b, 0);
          if (totalScore > bestScore) {
            bestScore = totalScore;
            winnerId = agent.id;
          }
        }
      }

      await fetch('/api/competitions/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          compId: comp.id,
          tournamentId: comp.tournamentId,
          challengeId: challenge.id,
          winnerId,
          logs: activeCompRef.current?.logs || [],
          results: evaluations
        })
      });
    } catch (e) {
      console.error("Referee failed", e);
    }
  };

  const stopDebate = async () => {
    if (!activeComp) return;
    const stoppingComp = { ...activeComp, status: 'stopping' as const };
    setActiveComp(stoppingComp);
    activeCompRef.current = stoppingComp;
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans selection:bg-emerald-500/30">
      {/* Sidebar */}
      <nav className="fixed left-0 top-0 h-full w-20 bg-[#111] border-r border-white/5 flex flex-col items-center py-8 gap-8 z-50">
        <div className="w-12 h-12 bg-emerald-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20">
          <Zap className="text-black fill-black" size={24} />
        </div>
        
        <div className="flex flex-col gap-4 mt-8">
          <NavButton active={view === 'dashboard'} onClick={() => setView('dashboard')} icon={Activity} label="Arena" />
          <NavButton active={view === 'agents'} onClick={() => setView('agents')} icon={Users} label="Agents" />
          <NavButton active={view === 'history'} onClick={() => setView('history')} icon={History} label="History" />
        </div>
      </nav>

      {/* Main Content */}
      <main className="pl-20 min-h-screen">
        <header className="h-20 border-b border-white/5 flex items-center justify-between px-12 bg-[#0a0a0a]/80 backdrop-blur-md sticky top-0 z-40">
          <div className="flex items-center gap-4">
            <h1 className="text-xl font-bold tracking-tight">AI ARENA</h1>
            <div className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 rounded text-[10px] font-bold text-emerald-500 uppercase tracking-widest">
              Live Environment
            </div>
          </div>
          
          <div className="flex items-center gap-4">
            {!activeComp || activeComp.status === 'completed' ? (
              <button 
                onClick={() => startDebate('Algorithm')}
                disabled={isStarting}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold rounded-lg flex items-center gap-2 transition-all active:scale-95"
              >
                <Play size={16} fill="black" />
                {isStarting ? 'INITIALIZING...' : 'START DEBATE'}
              </button>
            ) : (
              <button 
                onClick={stopDebate}
                disabled={activeComp.status === 'stopping'}
                className="px-4 py-2 bg-red-500 hover:bg-red-400 disabled:opacity-50 text-white font-bold rounded-lg flex items-center gap-2 transition-all active:scale-95"
              >
                <ShieldAlert size={16} />
                {activeComp.status === 'stopping' ? 'STOPPING...' : 'STOP DEBATE'}
              </button>
            )}
          </div>
        </header>

        <div className="p-12 max-w-7xl mx-auto">
          {view === 'dashboard' && (
            <div className="grid grid-cols-12 gap-8">
              {/* Live Feed */}
              <div className="col-span-8 space-y-8">
                <section className="bg-[#111] border border-white/5 rounded-2xl overflow-hidden flex flex-col h-[600px]">
                  <div className="p-4 border-b border-white/5 flex items-center justify-between bg-[#151515]">
                    <div className="flex items-center gap-2">
                      <Terminal size={18} className="text-emerald-500" />
                      <span className="text-sm font-bold uppercase tracking-wider opacity-60">Intelligence Debate Log</span>
                    </div>
                    {activeComp && activeComp.status !== 'completed' && (
                      <div className="flex items-center gap-2 text-emerald-500 animate-pulse">
                        <div className="w-2 h-2 bg-emerald-500 rounded-full" />
                        <span className="text-[10px] font-bold uppercase">
                          {activeComp.status === 'stopping' ? 'Concluding...' : 'Live Debate...'}
                        </span>
                      </div>
                    )}
                  </div>
                  
                  <div className="flex-1 overflow-y-auto p-6 space-y-4 font-mono text-sm custom-scrollbar">
                    {logs.length === 0 && !isStarting && (
                      <div className="h-full flex flex-col items-center justify-center opacity-20 text-center">
                        <Zap size={48} className="mb-4" />
                        <p>No active debate. Start a session to begin.</p>
                      </div>
                    )}
                    {logs.map((log, i) => (
                      <motion.div 
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        key={i} 
                        className={`flex gap-4 ${log.type === 'referee' ? 'text-emerald-400 bg-emerald-500/5 p-2 rounded' : ''}`}
                      >
                        <span className="opacity-30 shrink-0">[{new Date(log.timestamp).toLocaleTimeString()}]</span>
                        <span className={`font-bold shrink-0 w-24 ${log.type === 'thought' ? 'text-blue-400' : log.type === 'action' ? 'text-orange-400' : 'text-emerald-500'}`}>
                          {log.agentId.split(' ')[1] || log.agentId}:
                        </span>
                        <span className="opacity-80">{log.message}</span>
                      </motion.div>
                    ))}
                    <div ref={logEndRef} />
                  </div>
                </section>

                {/* Results Section */}
                <AnimatePresence>
                  {activeComp && (
                    <motion.section 
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="space-y-4"
                    >
                      <h2 className="text-lg font-bold flex items-center gap-2">
                        <Trophy className="text-yellow-500" size={20} />
                        Tournament Results
                      </h2>
                      <div className="grid grid-cols-2 gap-4">
                        {Object.entries(activeComp.results).map(([name, res]) => {
                          const result = res as any;
                          return (
                          <div key={name} className={`p-6 rounded-2xl border ${activeComp.winnerId === agents.find(a => a.name === name)?.id ? 'bg-emerald-500/5 border-emerald-500/20' : 'bg-[#111] border-white/5'}`}>
                            <div className="flex items-center justify-between mb-4">
                              <h3 className="font-bold">{name}</h3>
                              {activeComp.winnerId === agents.find(a => a.name === name)?.id && (
                                <span className="px-2 py-0.5 bg-yellow-500/20 text-yellow-500 text-[10px] font-bold rounded uppercase">Most Insightful</span>
                              )}
                            </div>
                            <div className="grid grid-cols-4 gap-2 mb-4">
                              {result.scores && Object.entries(result.scores).map(([k, v]: [string, any]) => (
                                <div key={k} className="text-center">
                                  <div className="text-[10px] uppercase opacity-40 mb-1">{k[0]}</div>
                                  <div className="text-sm font-bold">{v}</div>
                                </div>
                              ))}
                            </div>
                            <p className="text-xs opacity-60 italic">"{result.feedback}"</p>
                          </div>
                        )})}
                      </div>
                    </motion.section>
                  )}
                </AnimatePresence>
              </div>

              {/* Leaderboard */}
              <div className="col-span-4 space-y-8">
                <section className="bg-[#111] border border-white/5 rounded-2xl p-6">
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="font-bold flex items-center gap-2">
                      <Trophy size={18} className="text-yellow-500" />
                      Leaderboard
                    </h2>
                  </div>
                  <div className="space-y-4">
                    {agents.sort((a, b) => b.score - a.score).map((agent, i) => (
                      <div key={agent.id} className="flex items-center justify-between p-3 bg-white/5 rounded-xl border border-white/5">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-[#1a1a1a] rounded-lg flex items-center justify-center font-bold text-xs">
                            {i + 1}
                          </div>
                          <div>
                            <div className="text-sm font-bold">{agent.name}</div>
                            <div className="text-[10px] uppercase opacity-40">{agent.role}</div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-bold text-emerald-500">{agent.score}</div>
                          <div className="text-[10px] opacity-40">{agent.wins}W / {agent.losses}L</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="bg-[#111] border border-white/5 rounded-2xl p-6">
                  <h2 className="font-bold mb-4 flex items-center gap-2">
                    <History size={18} className="text-blue-500" />
                    Recent Tournaments
                  </h2>
                  <div className="space-y-3">
                    {tournaments.slice(0, 5).map(t => (
                      <div key={t.id} className="p-3 bg-white/5 rounded-xl border border-white/5 flex items-center justify-between group cursor-pointer hover:bg-white/10 transition-colors">
                        <div className="text-xs font-medium opacity-80">{t.name}</div>
                        <ChevronRight size={14} className="opacity-20 group-hover:opacity-100 transition-opacity" />
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          )}

          {view === 'agents' && (
            <div className="space-y-12">
              <div className="grid grid-cols-3 gap-8">
                {agents.map(agent => {
                  const Icon = ROLE_ICONS[agent.role] || Brain;
                  const isSelected = selectedAgent === agent.id;
                  return (
                    <motion.div 
                      layoutId={agent.id}
                      key={agent.id} 
                      onClick={() => setSelectedAgent(isSelected ? null : agent.id)}
                      className={`bg-[#111] border rounded-2xl p-8 space-y-6 cursor-pointer transition-all ${isSelected ? 'border-emerald-500 ring-1 ring-emerald-500/20' : 'border-white/5 hover:border-white/20'}`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="p-4 bg-emerald-500/10 rounded-2xl">
                          <Icon className="text-emerald-500" size={32} />
                        </div>
                        <div className="text-right">
                          <div className="text-2xl font-bold">{agent.score}</div>
                          <div className="text-xs uppercase opacity-40 tracking-widest">Points</div>
                        </div>
                      </div>
                      
                      <div>
                        <h3 className="text-xl font-bold mb-1">{agent.name}</h3>
                        <p className="text-xs text-emerald-500 font-bold uppercase tracking-widest">{agent.role}</p>
                      </div>

                      <div className="space-y-2">
                        <div className="text-[10px] uppercase font-bold opacity-40 tracking-widest">Current Strategy</div>
                        <p className="text-sm opacity-70 leading-relaxed italic line-clamp-3">
                          "{agent.strategy}"
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-4 pt-4 border-t border-white/5">
                        <div className="bg-white/5 p-3 rounded-xl text-center">
                          <div className="text-lg font-bold">{agent.wins}</div>
                          <div className="text-[10px] uppercase opacity-40">Wins</div>
                        </div>
                        <div className="bg-white/5 p-3 rounded-xl text-center">
                          <div className="text-lg font-bold">{agent.losses}</div>
                          <div className="text-[10px] uppercase opacity-40">Losses</div>
                        </div>
                      </div>

                      <div className="pt-2">
                        <button className="w-full py-2 bg-white/5 hover:bg-white/10 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-colors">
                          {isSelected ? 'Hide Logic Flow' : 'View Logic Flow'}
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </div>

              <AnimatePresence>
                {selectedAgent && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="bg-[#111] border border-emerald-500/20 rounded-2xl p-8">
                      <div className="flex items-center justify-between mb-8">
                        <div>
                          <h2 className="text-2xl font-bold">Strategy Visualization</h2>
                          <p className="text-sm opacity-40 uppercase tracking-widest">Decision-making architecture for {agents.find(a => a.id === selectedAgent)?.name}</p>
                        </div>
                        <button 
                          onClick={() => setSelectedAgent(null)}
                          className="p-2 hover:bg-white/5 rounded-full transition-colors"
                        >
                          <Zap size={20} className="text-emerald-500" />
                        </button>
                      </div>
                      <StrategyVisualizer role={agents.find(a => a.id === selectedAgent)?.role || 'Strategist'} />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </main>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.1);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.2);
        }
      `}</style>
    </div>
  );
}

function NavButton({ active, onClick, icon: Icon, label }: { active: boolean, onClick: () => void, icon: any, label: string }) {
  return (
    <button 
      onClick={onClick}
      className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all group relative ${active ? 'bg-emerald-500/10 text-emerald-500' : 'text-white/40 hover:text-white hover:bg-white/5'}`}
    >
      <Icon size={20} />
      <div className="absolute left-16 px-2 py-1 bg-[#222] text-[10px] font-bold uppercase tracking-widest rounded opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity border border-white/10 whitespace-nowrap">
        {label}
      </div>
      {active && <motion.div layoutId="nav-active" className="absolute -left-4 w-1 h-6 bg-emerald-500 rounded-full" />}
    </button>
  );
}
