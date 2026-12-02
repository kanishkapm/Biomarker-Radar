import { useEffect, useState } from "react";
import { downloadText } from "./CorePages";
import type { ChatMessage, RadarConfig, StrategyBrief } from "../types";

const SUGGESTIONS = [
  { lbl: "Emerging areas?", fullQ: "Which areas are emerging?" },
  { lbl: "Closest to clinic?", fullQ: "Which area is closest to the clinic?" },
  { lbl: "Biggest gaps?", fullQ: "Where are the biggest research gaps?" },
  { lbl: "What's new?", fullQ: "What is new since the last update?" },
];

function renderFormattedText(text: string) {
  return text.split("\n").map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <div key={i} style={{ minHeight: line.trim() === "" ? "0.6rem" : undefined }}>
        {parts.map((p, j) =>
          p.startsWith("**") && p.endsWith("**") ? (
            <strong key={j}>{p.slice(2, -2)}</strong>
          ) : (
            <span key={j}>{p}</span>
          ),
        )}
      </div>
    );
  });
}

export function AskTheRadarPage({
  config,
  names,
  lastArea,
  apiKey,
}: {
  config: RadarConfig;
  names: Record<string, string>;
  lastArea: string;
  apiKey: string;
}) {
  const areaIds = Object.keys(names);
  const [tab, setTab] = useState<"qa" | "copilot">("qa");

  // Q&A state
  const [scope, setScope] = useState<string>(areaIds.includes(lastArea) ? lastArea : "All areas");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  // Copilot state
  const [cpArea, setCpArea] = useState<string>(areaIds[0] ?? "ctdna_mrd");
  const [cpDis, setCpDis] = useState<string>(config.DISEASES[0] ?? "Colorectal cancer");
  const [cpPhase, setCpPhase] = useState<string>("PHASE2");
  const [cpMod, setCpMod] = useState<string>("Targeted / Small Molecule");
  const [briefData, setBriefData] = useState<StrategyBrief | null>(null);

  const activeCpArea = areaIds.includes(cpArea) ? cpArea : areaIds[0];

  useEffect(() => {
    if (tab !== "copilot") return;
    const qs = new URLSearchParams({
      areaId: activeCpArea,
      disease: cpDis,
      phase: cpPhase,
      modality: cpMod,
    });
    fetch(`/api/strategy-brief?${qs.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (!d.error) setBriefData(d);
      })
      .catch(() => {});
  }, [tab, activeCpArea, cpDis, cpPhase, cpMod]);

  const sendQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: "user", content: trimmed }]);
    setInput("");
    setLoading(true);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          areaId: scope === "All areas" ? null : scope,
          apiKey: apiKey || null,
          history,
        }),
      });
      const r = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: r.answer || r.error || "Unable to answer.",
          mode: r.mode,
          sources: r.sources || [],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Request failed. Please try again.", mode: "error", sources: [] },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const mdBrief = briefData
    ? `# Translational Biomarker Strategy Brief\n` +
      `**Area:** ${briefData.area_name} (${briefData.label})  \n` +
      `**Disease:** ${cpDis} · **Phase:** ${cpPhase} · **Modality:** ${cpMod}\n\n` +
      `- **Scores:** Momentum ${briefData.momentum}/100 · Maturity ${briefData.maturity}/100 · Potential ${briefData.potential}/100\n` +
      `- **Anchored Targets (Open Targets):** ${briefData.genes}\n` +
      `- **FDA CDx Status:** ${briefData.cdx_tier} — ${briefData.cdx_note}\n` +
      `- **Suggested Eligibility Clause:** \`${briefData.eligibility_snippet}\`\n\n` +
      `## Evidence\n` +
      briefData.evidence.map((ev) => `- ${ev.ref} (${ev.year}): ${ev.title}`).join("\n") +
      "\n"
    : "";

  return (
    <div>
      <h2>Ask the Radar & Strategy Copilot</h2>

      <div className="st-tabs">
        <button className={`st-tab ${tab === "qa" ? "active" : ""}`} onClick={() => setTab("qa")}>
          💬 Grounded Q&A
        </button>
        <button className={`st-tab ${tab === "copilot" ? "active" : ""}`} onClick={() => setTab("copilot")}>
          🧭 Biomarker & Trial Strategy Copilot
        </button>
      </div>

      {tab === "qa" ? (
        <div>
          <div className="st-caption">
            Grounded answers: retrieval over recent PubMed abstracts and trial records, combined with the model's own
            scores. Every claim is tied to a numbered source.
          </div>

          <div className="st-field" style={{ maxWidth: 420 }}>
            <label>Focus on</label>
            <select className="st-select" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="All areas">All areas</option>
              {areaIds.map((id) => (
                <option key={id} value={id}>
                  {names[id]}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", gap: "0.55rem", flexWrap: "wrap", marginBottom: "1rem" }}>
            {SUGGESTIONS.map((s) => (
              <button key={s.lbl} className="st-btn sm" onClick={() => sendQuestion(s.fullQ)}>
                {s.lbl}
              </button>
            ))}
            <button className="st-btn sm" onClick={() => setMessages([])}>
              Clear chat
            </button>
          </div>

          <div>
            {messages.map((m, idx) => (
              <div className={`chat-msg ${m.role}`} key={idx}>
                <div className="chat-avatar">{m.role === "user" ? "👤" : "🎯"}</div>
                <div className="chat-body">
                  {renderFormattedText(m.content)}
                  {m.mode && (
                    <div className="st-caption" style={{ marginTop: "0.45rem" }}>
                      Mode: {m.mode}
                      {!["claude", "grok", "update log"].some((p) => m.mode!.startsWith(p)) &&
                        " · add a Grok or Claude API key in the sidebar for written answers"}
                    </div>
                  )}
                  {m.sources && m.sources.length > 0 && (
                    <details className="st-expander" style={{ marginTop: "0.5rem" }}>
                      <summary>Sources ({m.sources.length})</summary>
                      <div className="st-expander-body">
                        {m.sources.map((s) => (
                          <div key={s.n} style={{ fontSize: "0.84rem", color: "#C9D6E2" }}>
                            [{s.n}] <strong>{s.ref}</strong> ({s.year}) — {s.title}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              </div>
            ))}
            {loading && <div className="st-caption">Retrieving evidence…</div>}
          </div>

          <form
            className="chat-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(input);
            }}
          >
            <input
              className="st-input"
              placeholder="Ask about any biomarker area, e.g. 'How strong is the evidence for ctDNA?'"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button className="st-btn primary" type="submit" disabled={loading}>
              Ask
            </button>
          </form>
        </div>
      ) : (
        <div>
          <div className="st-caption">
            Generates an industry-ready Translational Biomarker & Eligibility Brief combining Open Targets gene
            tractability, trial de-risking, FDA CDx readiness, and eligibility criteria for downstream clinical
            screening.
          </div>

          <div className="grid-2">
            <div className="st-field">
              <label>Biomarker area</label>
              <select className="st-select" value={activeCpArea} onChange={(e) => setCpArea(e.target.value)}>
                {areaIds.map((id) => (
                  <option key={id} value={id}>
                    {names[id]}
                  </option>
                ))}
              </select>
            </div>
            <div className="st-field">
              <label>Target disease</label>
              <select className="st-select" value={cpDis} onChange={(e) => setCpDis(e.target.value)}>
                {config.DISEASES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="st-field">
              <label>Planned trial phase</label>
              <select className="st-select" value={cpPhase} onChange={(e) => setCpPhase(e.target.value)}>
                <option value="PHASE1">PHASE1</option>
                <option value="PHASE2">PHASE2</option>
                <option value="PHASE3">PHASE3</option>
              </select>
            </div>
            <div className="st-field">
              <label>Drug modality</label>
              <select className="st-select" value={cpMod} onChange={(e) => setCpMod(e.target.value)}>
                <option value="Targeted / Small Molecule">Targeted / Small Molecule</option>
                <option value="Monoclonal Antibody / ADC">Monoclonal Antibody / ADC</option>
                <option value="Cell & Gene Therapy">Cell & Gene Therapy</option>
                <option value="siRNA / Oligonucleotide">siRNA / Oligonucleotide</option>
              </select>
            </div>
          </div>

          {briefData && (
            <div>
              <div className="grid-4">
                <div className="st-metric">
                  <div className="m-label">Area momentum</div>
                  <div className="m-value">{briefData.momentum.toFixed(0)}/100</div>
                </div>
                <div className="st-metric">
                  <div className="m-label">Innovation potential</div>
                  <div className="m-value">{briefData.potential.toFixed(0)}/100</div>
                </div>
                <div className="st-metric">
                  <div className="m-label">CDx readiness</div>
                  <div className="m-value" style={{ fontSize: "1.15rem" }}>
                    {briefData.cdx_tier}
                  </div>
                </div>
                <div className="st-metric">
                  <div className="m-label">Attrition diff (P2/3)</div>
                  <div className="m-value">
                    {briefData.derisk
                      ? `${briefData.derisk.derisk_lift_pp >= 0 ? "+" : ""}${briefData.derisk.derisk_lift_pp.toFixed(1)} pp`
                      : "Sync Bio & CDx"}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem", marginBottom: "0.8rem" }}>
                <div>
                  <strong>Anchored Open Targets genes:</strong> {briefData.genes}
                </div>
                <div>
                  <strong>Named biomarkers:</strong>{" "}
                  {briefData.entities.map((e, i) => (
                    <span key={e}>
                      {i > 0 ? ", " : ""}
                      <code className="inline">{e}</code>
                    </span>
                  ))}
                </div>
                <div>
                  <strong>Regulatory / CDx note:</strong> {briefData.cdx_note}
                </div>
                {briefData.whitespace && (
                  <div>
                    <strong>
                      Disease White Space (<code className="inline">{cpDis}</code>):
                    </strong>{" "}
                    {briefData.whitespace.pubs} papers vs. {briefData.whitespace.trials} trials (gap{" "}
                    <code className="inline">
                      {briefData.whitespace.gap >= 0 ? "+" : ""}
                      {briefData.whitespace.gap.toFixed(2)}
                    </code>
                    , candidate={String(Boolean(briefData.whitespace.candidate))})
                  </div>
                )}
              </div>

              <div>
                <strong>Ready-to-use Trial Eligibility Biomarker Snippet</strong>{" "}
                <em>(feeds automated patient eligibility screening)</em>:
              </div>
              <div className="code-block">{briefData.eligibility_snippet}</div>

              {briefData.top_countries.length > 0 && (
                <div style={{ marginBottom: "0.8rem" }}>
                  <strong>Top recruiting geographies:</strong>{" "}
                  {briefData.top_countries.map((x) => `${x.country} (${x.trials.toLocaleString()})`).join(", ")}
                </div>
              )}

              <details className="st-expander" style={{ marginBottom: "1rem" }}>
                <summary>Supporting PubMed / ClinicalTrials.gov evidence ({briefData.evidence.length})</summary>
                <div className="st-expander-body">
                  {briefData.evidence.map((ev) => (
                    <div key={ev.ref} style={{ fontSize: "0.86rem", color: "#C9D6E2" }}>
                      • <strong>{ev.ref}</strong> ({ev.year}) — {ev.title}
                    </div>
                  ))}
                </div>
              </details>

              <button
                className="st-btn"
                onClick={() =>
                  downloadText(`strategy_${activeCpArea}_${cpPhase.toLowerCase()}.md`, mdBrief, "text/markdown")
                }
              >
                Download Strategy Brief (Markdown)
              </button>
            </div>
          )}
        </div>
      )}

      <div className="st-caption" style={{ marginTop: "1rem" }}>
        Research-support only. Check the cited records before relying on any statement.
      </div>
    </div>
  );
}
