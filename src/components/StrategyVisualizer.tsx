
import React, { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { AgentRole } from '../lib/types';

interface Node extends d3.SimulationNodeDatum {
  id: string;
  label: string;
  type: 'input' | 'process' | 'output';
}

interface Link extends d3.SimulationLinkDatum<Node> {
  source: string;
  target: string;
}

const ROLE_STEPS: Record<AgentRole, string[]> = {
  Strategist: ['Analyze Game State', 'Identify Objectives', 'Evaluate Counter-moves', 'Select Optimal Path'],
  Engineer: ['Deconstruct Requirements', 'Select Tech Stack', 'Implement Logic', 'Optimize Performance'],
  Analyst: ['Parse Data Patterns', 'Apply Statistical Models', 'Identify Bottlenecks', 'Optimize Efficiency'],
  Innovator: ['Challenge Assumptions', 'Ideate Novel Approaches', 'Synthesize Concepts', 'Finalize Architecture'],
  Critic: ['Scan for Vulnerabilities', 'Test Edge Cases', 'Evaluate Robustness', 'Provide Hard Feedback'],
  Referee: ['Validate Correctness', 'Measure Efficiency', 'Assess Creativity', 'Finalize Scores']
};

export const StrategyVisualizer: React.FC<{ role: AgentRole }> = ({ role }) => {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const width = 600;
    const height = 400;
    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const steps = ROLE_STEPS[role] || [];
    const nodes: Node[] = [
      { id: 'input', label: 'Challenge Context', type: 'input' },
      ...steps.map((s, i) => ({ id: `step-${i}`, label: s, type: 'process' as const })),
      { id: 'output', label: 'Final Submission', type: 'output' }
    ];

    const links: Link[] = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      links.push({ source: nodes[i].id, target: nodes[i+1].id });
    }

    const simulation = d3.forceSimulation<Node>(nodes)
      .force("link", d3.forceLink<Node, Link>(links).id(d => d.id).distance(100))
      .force("charge", d3.forceManyBody().strength(-500))
      .force("center", d3.forceCenter(width / 2, height / 2));

    const g = svg.append("g");

    // Arrowhead definition
    svg.append("defs").append("marker")
      .attr("id", "arrowhead")
      .attr("viewBox", "-0 -5 10 10")
      .attr("refX", 25)
      .attr("refY", 0)
      .attr("orient", "auto")
      .attr("markerWidth", 6)
      .attr("markerHeight", 6)
      .attr("xoverflow", "visible")
      .append("svg:path")
      .attr("d", "M 0,-5 L 10 ,0 L 0,5")
      .attr("fill", "#10b981")
      .style("stroke", "none");

    const link = g.append("g")
      .selectAll("line")
      .data(links)
      .enter().append("line")
      .attr("stroke", "#ffffff20")
      .attr("stroke-width", 2)
      .attr("marker-end", "url(#arrowhead)");

    const node = g.append("g")
      .selectAll("g")
      .data(nodes)
      .enter().append("g");

    node.append("rect")
      .attr("width", 140)
      .attr("height", 40)
      .attr("x", -70)
      .attr("y", -20)
      .attr("rx", 8)
      .attr("fill", d => d.type === 'input' ? '#3b82f620' : d.type === 'output' ? '#10b98120' : '#ffffff05')
      .attr("stroke", d => d.type === 'input' ? '#3b82f6' : d.type === 'output' ? '#10b981' : '#ffffff20')
      .attr("stroke-width", 1);

    node.append("text")
      .text(d => d.label)
      .attr("text-anchor", "middle")
      .attr("dy", ".35em")
      .attr("fill", "white")
      .style("font-size", "10px")
      .style("font-weight", "bold")
      .style("text-transform", "uppercase")
      .style("letter-spacing", "0.05em");

    simulation.on("tick", () => {
      link
        .attr("x1", d => (d.source as any).x)
        .attr("y1", d => (d.source as any).y)
        .attr("x2", d => (d.target as any).x)
        .attr("y2", d => (d.target as any).y);

      node
        .attr("transform", d => `translate(${d.x},${d.y})`);
    });

  }, [role]);

  return (
    <div className="relative w-full h-[400px] bg-[#0f0f0f] rounded-2xl border border-white/5 overflow-hidden">
      <div className="absolute top-4 left-4 flex items-center gap-2">
        <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
        <span className="text-[10px] font-bold uppercase tracking-widest opacity-40">Decision Flow: {role}</span>
      </div>
      <svg ref={svgRef} width="100%" height="100%" viewBox="0 0 600 400" />
    </div>
  );
};
