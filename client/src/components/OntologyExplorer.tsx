import { useState } from "react";
import type { OntologyRegistryPayload } from "../types";

interface OlsLookupResult {
  query: string;
  local: {
    matchedAreas: string[];
    matchedDiseases: string[];
    matchedGenes: string[];
    matchedSpecimenClasses: string[];
    resolvedLabels: string[];
  };
  ols_hits: Array<{
    obo_id: string;
    label: string;
    ontology_name: string;
    iri: string;
    description: string;
  }>;
  ols_source: "live-ebi-ols4" | "local-registry-only";
}

const SAMPLE_TERMS = ["NSCLC", "MONDO:0004975", "HGNC:6407", "liquid biofluid", "p-tau217"];

export function OntologyExplorer({
  ontology,
  names,
  onFilterGraphArea,
  onOpenCopilot,
}: {
  ontology?: OntologyRegistryPayload;
  names: Record<string, string>;
  onFilterGraphArea?: (areaId: string) => void;
  onOpenCopilot?: (areaId: string) => void;
}) {
  const [tab, setTab] = useState<"diseases" | "genes" | "specimens" | "best">("diseases");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [lookup, setLookup] = useState<OlsLookupResult | null>(null);

  if (!ontology) return null;

  const runLookup = async (term: string) => {
    const q = term.trim();
    if (!q || busy) return;
    setQuery(q);
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/ontology/lookup?q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = (await res.json()) as OlsLookupResult;
      setLookup(payload);
    } catch (e: any) {
      setErr(e?.message || "Ontology lookup failed.");
    } finally {
      setBusy(false);
    }
  };

  const downloadJsonLd = async () => {
    try {
      const res = await fetch("/api/ontology/jsonld");
      const doc = await res.json();
      const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/ld+json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "biomarker_radar_ontology.jsonld";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setErr("Unable to download JSON-LD ontology.");
    }
  };

  return (
    <section style={{ marginTop: "1.6rem" }} aria-label="Biomedical Ontology Registry and EBI OLS4 Normalizer">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
        <div>
          <h3 style={{ marginTop: 0 }}>Biomedical Ontology Registry &amp; Term Normalizer (MONDO · EFO · HGNC · UBERON · OBI · BEST)</h3>
          <div className="st-caption" style={{ marginTop: "-0.35rem" }}>
            Standardizes free-text diseases, genes, biofluids, and assays into canonical ontology CURIEs with parent-child{" "}
            <code className="inline">is_a</code> hierarchies and live EMBL-EBI OLS4 lookup.
          </div>
        </div>
        <button type="button" className="st-btn sm" onClick={downloadJsonLd}>
          Download W3C JSON-LD
        </button>
      </div>

      <div className="st-card" style={{ padding: "0.95rem 1.05rem", marginBottom: "1rem" }}>
        <div style={{ display: "flex", gap: "0.55rem", flexWrap: "wrap", alignItems: "center" }}>
          <input
            className="st-input"
            style={{ flex: 1, minWidth: 260 }}
            aria-label="Resolve biomedical ontology term"
            placeholder="Type any disease, synonym, gene, or CURIE (e.g., NSCLC, MONDO:0004975, HGNC:6407)…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void runLookup(query);
            }}
          />
          <button type="button" className="st-btn sm primary" disabled={busy || !query.trim()} onClick={() => void runLookup(query)}>
            {busy ? "Resolving…" : "Resolve term"}
          </button>
        </div>

        <div className="chip-list" style={{ marginTop: "0.55rem" }}>
          {SAMPLE_TERMS.map((sample) => (
            <button key={sample} type="button" className="chip-btn" disabled={busy} onClick={() => void runLookup(sample)}>
              Try: {sample}
            </button>
          ))}
        </div>

        {err && (
          <div className="st-callout warning" style={{ marginTop: "0.65rem", marginBottom: 0 }}>
            {err}
          </div>
        )}

        {lookup && (
          <div style={{ marginTop: "0.85rem", display: "flex", flexDirection: "column", gap: "0.65rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
              <span className="cou-badge">
                Source: {lookup.ols_source === "live-ebi-ols4" ? "Local Ontology + Live EMBL-EBI OLS4" : "Canonical Local Ontology"}
              </span>
              {lookup.local.resolvedLabels.map((lbl) => (
                <span key={lbl} className="tag" style={{ background: "rgba(31, 181, 201, 0.16)", color: "#9EEAF4" }}>
                  {lbl}
                </span>
              ))}
            </div>

            {lookup.local.matchedAreas.filter((aid) => Boolean(names[aid])).length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
                <span className="st-caption" style={{ margin: 0 }}>
                  Mapped Biomarker Radar areas:
                </span>
                {lookup.local.matchedAreas
                  .filter((aid) => Boolean(names[aid]))
                  .map((aid) => (
                    <button
                      key={aid}
                      type="button"
                      className="chip-btn selected"
                      onClick={() => onFilterGraphArea?.(aid)}
                      title="Filter Knowledge Graph & tables to this area"
                    >
                      {names[aid]}
                    </button>
                  ))}
                {onOpenCopilot && (
                  <button
                    type="button"
                    className="st-btn sm"
                    onClick={() =>
                      onOpenCopilot(lookup.local.matchedAreas.find((aid) => Boolean(names[aid])) ?? lookup.local.matchedAreas[0])
                    }
                  >
                    Build Brief →
                  </button>
                )}
              </div>
            )}

            {lookup.ols_hits.length > 0 && (
              <div className="table-wrap" style={{ marginBottom: 0 }}>
                <table className="st-table">
                  <thead>
                    <tr>
                      <th>CURIE</th>
                      <th>Ontology</th>
                      <th>Canonical label</th>
                      <th>Definition</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lookup.ols_hits.map((h, i) => (
                      <tr key={`${h.obo_id}-${i}`}>
                        <td>
                          {h.iri ? (
                            <a href={h.iri} target="_blank" rel="noreferrer" style={{ color: "#9EEAF4", fontWeight: 600 }}>
                              {h.obo_id || "IRI ↗"}
                            </a>
                          ) : (
                            <code className="inline">{h.obo_id}</code>
                          )}
                        </td>
                        <td>{h.ontology_name}</td>
                        <td>
                          <strong>{h.label}</strong>
                        </td>
                        <td>{h.description ? `${h.description.slice(0, 150)}${h.description.length > 150 ? "…" : ""}` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="st-tabs" style={{ marginBottom: "0.75rem" }}>
        <button type="button" className={`st-tab ${tab === "diseases" ? "active" : ""}`} onClick={() => setTab("diseases")}>
          Diseases (MONDO / EFO / MeSH)
        </button>
        <button type="button" className={`st-tab ${tab === "genes" ? "active" : ""}`} onClick={() => setTab("genes")}>
          Genes (HGNC / UniProt / GO)
        </button>
        <button type="button" className={`st-tab ${tab === "specimens" ? "active" : ""}`} onClick={() => setTab("specimens")}>
          Specimens &amp; Assays (UBERON / OBI / NCIT)
        </button>
        <button type="button" className={`st-tab ${tab === "best" ? "active" : ""}`} onClick={() => setTab("best")}>
          FDA-NIH BEST Context-of-Use
        </button>
      </div>

      {tab === "diseases" && (
        <div className="table-wrap">
          <table className="st-table">
            <thead>
              <tr>
                <th>Disease</th>
                <th>MONDO ID</th>
                <th>Cross-refs (EFO / MeSH / NCIT)</th>
                <th>Parent class (is_a)</th>
                <th>Recognized synonyms</th>
              </tr>
            </thead>
            <tbody>
              {ontology.diseases.map((d) => (
                <tr key={d.id}>
                  <td>
                    <strong>{d.label}</strong>
                  </td>
                  <td>
                    <a href={d.uri} target="_blank" rel="noreferrer" style={{ color: "#9EEAF4", fontWeight: 600 }}>
                      {d.id}
                    </a>
                  </td>
                  <td>{d.crossRefs.join(", ")}</td>
                  <td>
                    <span className="cou-badge">{d.parentClass}</span>
                  </td>
                  <td>{d.synonyms.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "genes" && (
        <div className="table-wrap">
          <table className="st-table">
            <thead>
              <tr>
                <th>Gene</th>
                <th>HGNC ID</th>
                <th>Ensembl ID</th>
                <th>UniProtKB</th>
                <th>Gene Ontology (GO) process</th>
              </tr>
            </thead>
            <tbody>
              {ontology.genes.map((g) => (
                <tr key={g.hgnc_id}>
                  <td>
                    <strong>{g.symbol}</strong>
                  </td>
                  <td>
                    <code className="inline">{g.hgnc_id}</code>
                  </td>
                  <td>
                    <code className="inline">{g.ensembl_id}</code>
                  </td>
                  <td>
                    <code className="inline">{g.uniprot_id}</code>
                  </td>
                  <td>
                    <code className="inline">{g.go_id}</code> · {g.go_process}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "specimens" && (
        <div className="table-wrap">
          <table className="st-table">
            <thead>
              <tr>
                <th>Biomarker area</th>
                <th>NCIT / EFO</th>
                <th>Parent domain</th>
                <th>Specimen matrix (UBERON / NCIT)</th>
                <th>Assay platform (OBI)</th>
              </tr>
            </thead>
            <tbody>
              {ontology.areas.map((a) => (
                <tr key={a.area_id}>
                  <td>
                    <strong>{a.name}</strong>
                  </td>
                  <td>
                    <code className="inline">{a.ncit_id}</code> · <code className="inline">{a.efo_id}</code>
                  </td>
                  <td>{a.parent_domain}</td>
                  <td>
                    <span className="cou-badge">{a.specimen_class}</span> <code className="inline">{a.specimen_id}</code> ({a.specimen})
                  </td>
                  <td>
                    <code className="inline">{a.assay_id}</code> ({a.assay})
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "best" && (
        <div className="table-wrap">
          <table className="st-table">
            <thead>
              <tr>
                <th>Context-of-Use (CoU)</th>
                <th>FDA-NIH BEST Category</th>
                <th>Canonical Definition</th>
              </tr>
            </thead>
            <tbody>
              {ontology.cou.map((c) => (
                <tr key={c.name}>
                  <td>
                    <strong>{c.name}</strong>
                  </td>
                  <td>
                    <a href={c.uri} target="_blank" rel="noreferrer" style={{ color: "#9EEAF4", fontWeight: 600 }}>
                      {c.best_id}
                    </a>
                  </td>
                  <td>{c.definition}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
