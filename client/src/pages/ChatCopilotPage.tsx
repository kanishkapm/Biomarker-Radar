import { useEffect, useRef, useState } from "react";
import { downloadText, stageBadgeClass } from "./CorePages";
import { SlidesExportModal } from "../components/SlidesExportModal";
import { exportStrategyBriefToSlides } from "../googleSlides";
import type { CellGemmaResult, ChatMessage, RadarConfig, StrategyBrief } from "../types";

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

const PERTURBATION_TYPES = [
  "Small-Molecule Sensitizer",
  "CRISPR Knockout / Activation",
  "Cytokine / Immune Modulation",
  "CAR-T / ADC Combination",
] as const;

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
  activeTab,
  onTabChange,
  workspaceToken = null,
  workspaceEmail = null,
  onGoogleSignIn,
}: {
  config: RadarConfig;
  names: Record<string, string>;
  lastArea: string;
  onSelectArea?: (areaId: string) => void;
  onNavigate?: (page: string) => void;
  activeTab?: "qa" | "copilot" | "cellgemma";
  onTabChange?: (tab: "qa" | "copilot" | "cellgemma") => void;
  workspaceToken?: string | null;
  workspaceEmail?: string | null;
  onGoogleSignIn?: () => Promise<string | null>;
}) {
  const areaIds = Object.keys(names);
  const [localTab, setLocalTab] = useState<"qa" | "copilot" | "cellgemma">(activeTab ?? "qa");
  const tab = activeTab ?? localTab;
  const setTab = (next: "qa" | "copilot" | "cellgemma") => {
    setLocalTab(next);
    onTabChange?.(next);
  };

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
  const [briefSlidesOpen, setBriefSlidesOpen] = useState(false);

  // CellGemma (Gemma 4 E4B) prototype state
  const [cgArea, setCgArea] = useState<string>(
    areaIds.includes(lastArea) ? lastArea : areaIds.includes("cgt_markers") ? "cgt_markers" : areaIds[0] ?? "ctdna_mrd",
  );
  const [cgDis, setCgDis] = useState<string>(config.DISEASES[0] ?? "Colorectal cancer");
  const [cgPerturb, setCgPerturb] = useState<(typeof PERTURBATION_TYPES)[number]>("Small-Molecule Sensitizer");
  const [cgCompound, setCgCompound] = useState<string>("");
  const [cgSentenceText, setCgSentenceText] = useState<string>("");
  const [cgLoading, setCgLoading] = useState<boolean>(false);
  const [cgResult, setCgResult] = useState<CellGemmaResult | null>(null);

  const activeCpArea = areaIds.includes(cpArea) ? cpArea : areaIds[0];
  const activeCgArea = areaIds.includes(cgArea) ? cgArea : areaIds[0];

  useEffect(() => {
    if (tab === "cellgemma" && areaIds.includes(lastArea)) {
      setCgArea(lastArea);
    } else if (tab === "copilot" && areaIds.includes(lastArea)) {
      setCpArea(lastArea);
    }
  }, [tab, lastArea]);

  useEffect(() => {
    const bio = config.AREA_BIO[activeCgArea];
    if (bio?.genes?.length) {
      setCgSentenceText(bio.genes.join(" "));
    }
  }, [activeCgArea, config.AREA_BIO]);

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

  const runCellGemma = async () => {
    if (cgLoading) return;
    setCgLoading(true);
    try {
      const tokens = cgSentenceText
        .split(/[\s,→]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/cellgemma-simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          areaId: activeCgArea,
          disease: cgDis,
          perturbationType: cgPerturb,
          candidateCompound: cgCompound || undefined,
          cellSentence: tokens.length ? tokens : undefined,
        }),
      });
      const data = await res.json();
      if (!data.error) setCgResult(data);
    } catch {
      // handled gracefully by existing state
    } finally {
      setCgLoading(false);
    }
  };

  useEffect(() => {
    if (tab === "cellgemma" && !cgResult && !cgLoading) {
      void runCellGemma();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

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
          ontologyTerms: Array.isArray(r.ontologyTerms) ? r.ontologyTerms : [],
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
      `**Disease:** ${cpDis} · **Phase:** ${cpPhase} · **Modality:** ${cpMod}  \n` +
      `**Primary Context-of-Use (CoU):** ${briefData.primary_cou ?? "Predictive / Stratification"} · **Qualification Stage:** ${briefData.qualification_stage ?? "Exploratory Discovery"}\n\n` +
      `- **Scores:** Momentum ${briefData.momentum}/100 · Maturity ${briefData.maturity}/100 · Potential ${briefData.potential}/100 · Validity Index ${briefData.validity_score ?? "—"}/100\n` +
      `- **Specimen Matrix:** ${briefData.specimen ?? "—"} · **Assay Platform:** ${briefData.assay ?? "—"}\n` +
      `- **Anchored Targets (Open Targets):** ${briefData.genes}\n` +
      `- **FDA CDx Status:** ${briefData.cdx_tier} — ${briefData.cdx_note}\n` +
      `- **Suggested Eligibility Clause:** \`${briefData.eligibility_snippet}\`\n\n` +
      `## Evidence\n` +
      briefData.evidence.map((ev) => `- ${ev.ref} (${ev.year}): ${ev.title}`).join("\n") +
      "\n"
    : "";

  return (
    <div>
      <h2>Ask the Radar, Strategy Copilot & CellGemma Lab</h2>

      <div className="st-tabs">
        <button className={`st-tab ${tab === "qa" ? "active" : ""}`} onClick={() => setTab("qa")}>
          💬 Grounded Q&A
        </button>
        <button className={`st-tab ${tab === "copilot" ? "active" : ""}`} onClick={() => setTab("copilot")}>
          🧭 Biomarker & Trial Strategy Copilot
        </button>
        <button className={`st-tab ${tab === "cellgemma" ? "active" : ""}`} onClick={() => setTab("cellgemma")}>
          🧬 CellGemma Lab (Gemma 4 E4B)
        </button>
      </div>

      {tab === "qa" && (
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
                      <>
                        {m.ontologyTerms && m.ontologyTerms.length > 0 && (
                          <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap", marginTop: "0.45rem" }}>
                            <span className="st-caption" style={{ margin: 0 }}>
                              Ontology resolved:
                            </span>
                            {m.ontologyTerms.map((term) => (
                              <span key={term} className="cou-badge">
                                {term}
                              </span>
                            ))}
                          </div>
                        )}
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
                      </>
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
      )}

      {tab === "copilot" && (
        <div>
          <div className="st-caption">
            Generates an industry-ready Translational Biomarker & Eligibility Brief combining Open Targets gene
            tractability, trial de-risking, FDA CDx readiness, and eligibility criteria for downstream clinical
            screening.
          </div>

          <div className="grid-2">
            <div className="st-field">
              <label>Biomarker area</label>
              <select
                className="st-select"
                value={activeCpArea}
                onChange={(e) => {
                  setCpArea(e.target.value);
                  onSelectArea?.(e.target.value);
                }}
              >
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
              <div className="grid-5">
                <div className="st-metric">
                  <div className="m-label">Area momentum</div>
                  <div className="m-value">{briefData.momentum.toFixed(0)}/100</div>
                </div>
                <div className="st-metric">
                  <div className="m-label">Innovation potential</div>
                  <div className="m-value">{briefData.potential.toFixed(0)}/100</div>
                </div>
                <div className="st-metric">
                  <div className="m-label">Validity Index</div>
                  <div className="m-value">
                    {briefData.validity_score !== null && briefData.validity_score !== undefined
                      ? `${briefData.validity_score}/100`
                      : "—"}
                  </div>
                </div>
                <div className="st-metric">
                  <div className="m-label">CDx readiness</div>
                  <div className="m-value" style={{ fontSize: "1.08rem" }}>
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
                <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
                  <strong>Context-of-Use (CoU):</strong>{" "}
                  <span className="cou-badge">{briefData.primary_cou ?? "Predictive / Stratification"}</span>
                  <strong>Qualification stage:</strong>{" "}
                  <span className={stageBadgeClass(briefData.qualification_stage ?? "Exploratory Discovery")}>
                    {briefData.qualification_stage ?? "Exploratory Discovery"}
                  </span>
                </div>
                <div>
                  <strong>Specimen matrix &amp; assay platform:</strong>{" "}
                  {briefData.specimen ?? "—"} · <code className="inline">{briefData.assay ?? "—"}</code>
                </div>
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

              <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
                <button
                  className="st-btn"
                  onClick={() =>
                    downloadText(`strategy_${activeCpArea}_${cpPhase.toLowerCase()}.md`, mdBrief, "text/markdown")
                  }
                >
                  Download Strategy Brief (Markdown)
                </button>
                <button type="button" className="st-btn primary" onClick={() => setBriefSlidesOpen(true)}>
                  Export Brief to Google Slides
                </button>
              </div>
              <SlidesExportModal
                open={briefSlidesOpen}
                onClose={() => setBriefSlidesOpen(false)}
                defaultDeckTitle={`Biomarker Strategy Brief: ${briefData.area_name} (${cpDis})`}
                slideSummaryLines={[
                  `Slide 1: Context-of-Use (${briefData.primary_cou ?? "Predictive"}), Validity Index (${briefData.validity_score ?? "—"}/100) & Radar Scores`,
                  `Slide 2: FDA CDx Readiness (${briefData.cdx_tier}), Phase 2/3 Attrition & White Space`,
                  `Slide 3: Open Targets Gene Anchors & Trial Eligibility Clause`,
                  `Slide 4: Indexed PubMed / ClinicalTrials.gov Evidence (${briefData.evidence.length} records)`,
                ]}
                accessToken={workspaceToken}
                userEmail={workspaceEmail}
                onSignIn={onGoogleSignIn ?? (async () => null)}
                onExecuteExport={(token, opts) => exportStrategyBriefToSlides(token, briefData, opts)}
              />
            </div>
          )}
        </div>
      )}

      {tab === "cellgemma" && (
        <div>
          <div className="st-caption">
            Prototype bridge to Google DeepMind&apos;s open-source <strong>CellGemma</strong> (built on{" "}
            <code className="inline">Gemma 4 E4B</code>, <code className="inline">google/cellgemma-e4b</code>). Converts
            Biomarker Radar&apos;s Open Targets anchor genes into whole-gene <em>Cell Sentences</em> for virtual
            perturbation &amp; antigen-sensitization design. Set <code className="inline">CELLGEMMA_ENDPOINT_URL</code>{" "}
            on the server to dispatch live single-GPU residual expression predictions.
          </div>

          <div className="grid-2">
            <div className="st-field">
              <label>Biomarker area</label>
              <select className="st-select" value={activeCgArea} onChange={(e) => setCgArea(e.target.value)}>
                {areaIds.map((id) => (
                  <option key={id} value={id}>
                    {names[id]}
                  </option>
                ))}
              </select>
            </div>
            <div className="st-field">
              <label>Target disease</label>
              <select className="st-select" value={cgDis} onChange={(e) => setCgDis(e.target.value)}>
                {config.DISEASES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div className="st-field">
              <label>Perturbation modality</label>
              <select
                className="st-select"
                value={cgPerturb}
                onChange={(e) => setCgPerturb(e.target.value as (typeof PERTURBATION_TYPES)[number])}
              >
                {PERTURBATION_TYPES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="st-field">
              <label>Candidate compound / edit (optional)</label>
              <input
                className="st-input"
                placeholder="Auto-picks top Open Targets drug if blank"
                value={cgCompound}
                onChange={(e) => setCgCompound(e.target.value)}
              />
            </div>
          </div>

          <div className="st-field">
            <label>Cell Sentence (ordered active human gene tokens)</label>
            <input
              className="st-input"
              placeholder="e.g. CD19 TNFRSF17 IL6 IFNG"
              value={cgSentenceText}
              onChange={(e) => setCgSentenceText(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap", marginBottom: "1rem" }}>
            <button type="button" className="st-btn primary" onClick={runCellGemma} disabled={cgLoading}>
              {cgLoading ? "Running CellGemma Prototype…" : "Run CellGemma Perturbation Prototype"}
            </button>
          </div>

          {cgResult && (
            <div>
              <div className="grid-4">
                <div className="st-metric">
                  <div className="m-label">HF decoder loaded</div>
                  <div className="m-value" style={{ fontSize: "1.02rem" }}>
                    {cgResult.decoder_dataset} ({cgResult.decoder_gene_count.toLocaleString()} genes)
                  </div>
                </div>
                <div className="st-metric">
                  <div className="m-label">Whole-gene tokens</div>
                  <div className="m-value">{cgResult.cell_sentence.length}</div>
                </div>
                <div className="st-metric">
                  <div className="m-label">CDx tier</div>
                  <div className="m-value" style={{ fontSize: "1.1rem" }}>
                    {cgResult.cdx_tier}
                  </div>
                </div>
                <div className="st-metric">
                  <div className="m-label">Disease attrition diff</div>
                  <div className="m-value">
                    {cgResult.derisk_lift_pp !== null
                      ? `${cgResult.derisk_lift_pp >= 0 ? "+" : ""}${cgResult.derisk_lift_pp.toFixed(1)} pp`
                      : "—"}
                  </div>
                </div>
              </div>

              <div className="st-card" style={{ marginBottom: "1rem" }}>
                {renderFormattedText(cgResult.analysis)}
              </div>

              {cgResult.mean_shift_genes.length > 0 && (
                <>
                  <h4>
                    Live CellGemma Mean-Shift Baseline (<code className="inline">decoders/{cgResult.decoder_dataset}/mean_delta_global.json</code>)
                  </h4>
                  <div className="table-wrap" style={{ marginBottom: "1rem" }}>
                    <table className="st-table">
                      <thead>
                        <tr>
                          <th>Gene token</th>
                          <th>Mean global delta</th>
                          <th>Baseline shift</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cgResult.mean_shift_genes.map((g) => (
                          <tr key={g.gene}>
                            <td>
                              <strong>{g.gene}</strong>
                            </td>
                            <td>
                              <code className="inline">
                                {g.mean_delta >= 0 ? "+" : ""}
                                {g.mean_delta.toFixed(5)}
                              </code>
                            </td>
                            <td>
                              {g.direction === "up" ? "↑ Upregulated" : g.direction === "down" ? "↓ Downregulated" : "• Near baseline"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <div>
                <strong>Official CellGemma (<code className="inline">google/cellgemma-e4b</code>) Prompt Payload</strong>
              </div>
              <div className="code-block">{cgResult.cellgemma_prompt}</div>

              {cgResult.anchor_targets.length > 0 && (
                <>
                  <h4>Open Targets Anchor Genes &amp; Drug Tractability</h4>
                  <div className="table-wrap">
                    <table className="st-table">
                      <thead>
                        <tr>
                          <th>Gene</th>
                          <th>Ensembl ID</th>
                          <th>OT Score</th>
                          <th>Pathway</th>
                          <th>Max Stage</th>
                          <th>Approved / Clinical Drugs</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cgResult.anchor_targets.map((t) => (
                          <tr key={t.ensembl_id}>
                            <td>
                              <strong>{t.gene_symbol}</strong>
                            </td>
                            <td>
                              <code className="inline">{t.ensembl_id}</code>
                            </td>
                            <td>{t.ot_score.toFixed(2)}</td>
                            <td>{t.top_pathway}</td>
                            <td>{t.max_drug_stage}</td>
                            <td>
                              {t.approved_drugs !== "None" ? t.approved_drugs : t.clinical_drugs}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <details className="st-expander" style={{ marginTop: "0.75rem" }}>
                <summary>Single-GPU Python Script (Hugging Face google/cellgemma-e4b)</summary>
                <div className="st-expander-body">
                  <div className="code-block" style={{ margin: 0 }}>
                    {cgResult.python_snippet}
                  </div>
                  <button
                    type="button"
                    className="st-btn sm"
                    style={{ alignSelf: "flex-start" }}
                    onClick={() =>
                      downloadText(`cellgemma_${activeCgArea}.py`, cgResult.python_snippet, "text/x-python")
                    }
                  >
                    Download Python Script (.py)
                  </button>
                </div>
              </details>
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
