import { useEffect, useRef, useState } from "react";
import { downloadText } from "./CorePages";
import type { ChatMessage, RadarConfig, StrategyBrief } from "../types";

const STARTER_PROMPTS = [
  { label: "Emerging areas", question: "Which areas are emerging?" },
  { label: "Closest to clinic", question: "Which area is closest to the clinic?" },
  { label: "Research white space", question: "Where are the biggest research gaps?" },
  { label: "Compare ctDNA vs liquid biopsy", question: "Compare ctDNA and liquid biopsy" },
];

const QUICK_CHIPS = [
  { lbl: "Emerging areas?", fullQ: "Which areas are emerging?" },
  { lbl: "Closest to clinic?", fullQ: "Which area is closest to the clinic?" },
  { lbl: "Biggest gaps?", fullQ: "Where are the biggest research gaps?" },
  { lbl: "2030 forecast?", fullQ: "What is the 2030 clinical trial forecast?" },
  { lbl: "What's new?", fullQ: "What is new since the last update?" },
];

function sourceHref(ref: string): string | null {
  if (ref.startsWith("PMID:")) {
    const id = ref.slice(5).trim();
    return id ? `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(id)}/` : null;
  }
  if (/^NCT\d+$/i.test(ref.trim())) {
    return `https://clinicaltrials.gov/study/${encodeURIComponent(ref.trim())}`;
  }
  return null;
}

function renderFormattedText(text: string, onCiteClick?: (n: number) => void) {
  return text.split("\n").map((line, i) => {
    const tokens = line.split(/(\*\*[^*]+\*\*|\[\d+\])/g);
    return (
      <div key={i} style={{ minHeight: line.trim() === "" ? "0.6rem" : undefined }}>
        {tokens.map((tok, j) => {
          if (tok.startsWith("**") && tok.endsWith("**")) {
            return <strong key={j}>{tok.slice(2, -2)}</strong>;
          }
          const citeMatch = tok.match(/^\[(\d+)\]$/);
          if (citeMatch) {
            const n = Number(citeMatch[1]);
            return (
              <button
                key={j}
                type="button"
                className="cite-btn"
                title={`View source [${n}]`}
                onClick={() => onCiteClick?.(n)}
              >
                [{n}]
              </button>
            );
          }
          return <span key={j}>{tok}</span>;
        })}
      </div>
    );
  });
}

export function AskTheRadarPage({
  config,
  names,
  lastArea,
  onSelectArea,
  onNavigate,
}: {
  config: RadarConfig;
  names: Record<string, string>;
  lastArea: string;
  onSelectArea?: (areaId: string) => void;
  onNavigate?: (page: string) => void;
}) {
  const areaIds = Object.keys(names);
  const [tab, setTab] = useState<"qa" | "copilot">("qa");

  // Q&A state
  const [scope, setScope] = useState<string>(areaIds.includes(lastArea) ? lastArea : "All areas");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [openSources, setOpenSources] = useState<Record<number, boolean>>({});
  const [highlightedSource, setHighlightedSource] = useState<{ msgIdx: number; n: number } | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    if (messages.length > 0 || loading) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages, loading]);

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
          detectedArea: r.detectedArea,
          followups: Array.isArray(r.followups) ? r.followups : [],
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
      inputRef.current?.focus();
    }
  };

  const handleCitationClick = (msgIdx: number, n: number) => {
    setOpenSources((prev) => ({ ...prev, [msgIdx]: true }));
    setHighlightedSource({ msgIdx, n });
    window.setTimeout(() => {
      const el = document.getElementById(`chat-src-${msgIdx}-${n}`);
      el?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 60);
  };

  const handleClearChat = () => {
    setMessages([]);
    setOpenSources({});
    setHighlightedSource(null);
    inputRef.current?.focus();
  };

  const handleOpenInExplorer = (areaId: string) => {
    onSelectArea?.(areaId);
    onNavigate?.("Area explorer");
  };

  const handleOpenInCopilot = (areaId: string) => {
    setCpArea(areaId);
    setTab("copilot");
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
            Interactive analyst grounded in live scores, 2030 forecasts, Open Targets tractability, FDA CDx readiness,
            and indexed PubMed / ClinicalTrials.gov records. Click any citation badge <code className="inline">[1]</code>{" "}
            to inspect the source record.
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

          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1rem" }}>
            {QUICK_CHIPS.map((s) => (
              <button key={s.lbl} className="st-btn sm" onClick={() => sendQuestion(s.fullQ)} disabled={loading}>
                {s.lbl}
              </button>
            ))}
            {messages.length > 0 && (
              <button className="st-btn sm" onClick={handleClearChat}>
                Clear chat
              </button>
            )}
          </div>

          {messages.length === 0 && (
            <div className="chat-welcome">
              <strong>Start a grounded conversation</strong>
              <div className="st-caption" style={{ marginBottom: 0 }}>
                Ask multi-turn questions about emerging biomarkers, clinical maturity, target genes, 2030 projections,
                or disease white space. Pick a starter question or type below:
              </div>
              <div className="starter-grid">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.question}
                    type="button"
                    className="starter-card"
                    onClick={() => sendQuestion(item.question)}
                    disabled={loading}
                  >
                    <div style={{ fontWeight: 600, color: "#9EEAF4", marginBottom: "0.2rem" }}>{item.label}</div>
                    <div>{item.question}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            {messages.map((m, idx) => {
              const isLatestAssistant = m.role === "assistant" && idx === messages.length - 1;
              const canExplore = Boolean(m.detectedArea && names[m.detectedArea]);
              return (
                <div className={`chat-msg ${m.role}`} key={idx}>
                  <div className="chat-avatar">{m.role === "user" ? "👤" : "🎯"}</div>
                  <div className="chat-body">
                    {renderFormattedText(m.content, (n) => handleCitationClick(idx, n))}

                    {m.role === "assistant" && (
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.5rem" }}>
                        {m.mode && (
                          <span className="st-caption" style={{ margin: 0 }}>
                            Mode: {m.mode}
                          </span>
                        )}
                        {canExplore && m.detectedArea && (
                          <>
                            <button
                              type="button"
                              className="chip-btn selected"
                              onClick={() => handleOpenInExplorer(m.detectedArea!)}
                            >
                              Explore {config.SHORT[m.detectedArea] ?? names[m.detectedArea]} →
                            </button>
                            <button
                              type="button"
                              className="chip-btn"
                              onClick={() => handleOpenInCopilot(m.detectedArea!)}
                            >
                              Build Strategy Brief →
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {isLatestAssistant && m.followups && m.followups.length > 0 && (
                      <div className="followup-bar" aria-label="Suggested follow-up questions">
                        {m.followups.map((fq) => (
                          <button
                            key={fq}
                            type="button"
                            className="chip-btn"
                            disabled={loading}
                            onClick={() => sendQuestion(fq)}
                          >
                            ↪ {fq}
                          </button>
                        ))}
                      </div>
                    )}

                    {m.sources && m.sources.length > 0 && (
                      <details
                        className="st-expander"
                        style={{ marginTop: "0.55rem" }}
                        open={Boolean(openSources[idx])}
                        onToggle={(e) => {
                          const isOpen = (e.currentTarget as HTMLDetailsElement).open;
                          setOpenSources((prev) => ({ ...prev, [idx]: isOpen }));
                        }}
                      >
                        <summary>Sources ({m.sources.length})</summary>
                        <div className="st-expander-body">
                          {m.sources.map((s) => {
                            const isHl = highlightedSource?.msgIdx === idx && highlightedSource?.n === s.n;
                            const href = sourceHref(s.ref);
                            return (
                              <div
                                key={s.n}
                                id={`chat-src-${idx}-${s.n}`}
                                className={`source-item ${isHl ? "highlighted" : ""}`}
                              >
                                [{s.n}]{" "}
                                {href ? (
                                  <a
                                    href={href}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{ color: "#9EEAF4", fontWeight: 600 }}
                                  >
                                    {s.ref}
                                  </a>
                                ) : (
                                  <strong>{s.ref}</strong>
                                )}{" "}
                                ({s.year}) — {s.title}
                              </div>
                            );
                          })}
                        </div>
                      </details>
                    )}
                  </div>
                </div>
              );
            })}
            {loading && <div className="st-caption">Retrieving evidence & synthesizing…</div>}
            <div ref={chatEndRef} />
          </div>

          <form
            className="chat-input-bar"
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(input);
            }}
          >
            <input
              ref={inputRef}
              className="st-input"
              placeholder="Ask about any biomarker area, e.g. 'How strong is the evidence for ctDNA?'"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button className="st-btn primary" type="submit" disabled={loading || !input.trim()}>
              {loading ? "Thinking…" : "Ask"}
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
