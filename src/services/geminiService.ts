import { GoogleGenAI } from "@google/genai";
import { AgentRole, AgentResult, Challenge } from "../lib/types";

let aiInstance: GoogleGenAI | null = null;

function getAI() {
  if (!aiInstance) {
    // @ts-ignore - process might not be defined in some environments
    const apiKey = (typeof process !== 'undefined' ? process.env?.GEMINI_API_KEY : null) || 
                   // @ts-ignore - import.meta.env is Vite specific
                   (import.meta.env?.VITE_GEMINI_API_KEY);
                   
    if (!apiKey) {
      console.error("GEMINI_API_KEY not found in process.env or import.meta.env");
      throw new Error("GEMINI_API_KEY is not set. Please ensure you are calling this from the frontend and the key is configured.");
    }
    aiInstance = new GoogleGenAI({ apiKey });
  }
  return aiInstance;
}

const ROLE_PROMPTS: Record<AgentRole, string> = {
  Strategist: `You are The Strategist. You specialize in high-level planning, game theory, and multi-turn reasoning. 
    Your approach is methodical, considering all possible outcomes and counter-moves. 
    Focus on the long-term implications of your decisions.`,
  Engineer: `You are The Engineer. You excel at implementation, coding, and structural integrity. 
    Your solutions are robust, efficient, and follow best practices. 
    You prioritize working code and practical feasibility.`,
  Analyst: `You are The Analyst. You focus on data, optimization, and identifying patterns. 
    You use logical deduction and mathematical rigor to find the most efficient path. 
    Your reasoning is backed by evidence and quantitative metrics.`,
  Innovator: `You are The Innovator. You generate creative, unconventional, and novel ideas. 
    You are not afraid to break rules or think outside the box. 
    Your solutions often involve paradigm shifts and unique system architectures.`,
  Critic: `You are The Critic. Your job is to find weaknesses, edge cases, and potential failures in any solution. 
    You are rigorous, skeptical, and detail-oriented. 
    You provide constructive but harsh feedback to ensure robustness.`,
  Referee: `You are The Referee. You are a neutral, objective judge. 
    Your task is to evaluate the performance of competing agents based on correctness, efficiency, creativity, and robustness. 
    You must detect hallucinations and score solutions fairly.`
};

export async function getAgentResponse(
  role: AgentRole, 
  challenge: Challenge, 
  context: string,
  strategy: string,
  history: string = ""
): Promise<string> {
  const ai = getAI();
  const model = ai.models.generateContent({
    model: "gemini-3.1-pro-preview",
    contents: [
      {
        text: `
          ${ROLE_PROMPTS[role]}
          
          Current Strategy: ${strategy}
          
          Challenge: ${challenge.title}
          Description: ${challenge.description}
          
          Conversation History:
          ${history}
          
          Context: ${context}
          
          Provide your next contribution to this debate. 
          Respond to other agents if applicable. 
          Be specific, stay in character, and keep it concise.
        `
      }
    ]
  });

  const response = await model;
  return response.text || "No response generated.";
}

export async function getRefereeEvaluation(
  challenge: Challenge,
  agentOutputs: Record<string, string>
): Promise<Record<string, AgentResult>> {
  const ai = getAI();
  const prompt = `
    ${ROLE_PROMPTS.Referee}
    
    Challenge: ${challenge.title}
    Description: ${challenge.description}
    Criteria: ${challenge.criteria.join(', ')}
    
    Agent Outputs:
    ${Object.entries(agentOutputs).map(([name, output]) => `Agent ${name}:\n${output}\n---`).join('\n')}
    
    Evaluate each agent objectively. 
    Return a JSON object where keys are agent names and values are:
    {
      "output": "summary of their work",
      "scores": {
        "correctness": 0-10,
        "efficiency": 0-10,
        "creativity": 0-10,
        "robustness": 0-10
      },
      "feedback": "constructive feedback for improvement"
    }
  `;

  const response = await ai.models.generateContent({
    model: "gemini-3.1-pro-preview",
    contents: [{ text: prompt }],
    config: { responseMimeType: "application/json" }
  });

  try {
    return JSON.parse(response.text || "{}");
  } catch (e) {
    console.error("Failed to parse referee evaluation", e);
    return {};
  }
}
