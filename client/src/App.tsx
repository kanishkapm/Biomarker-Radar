import { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import { computeThemeScores, computeTherapeuticScores, rescoreAreas } from "./scoring";
import { initWorkspaceAuth, signInWithGoogleWorkspace } from "./googleWorkspace";
import { KeyInsightsPage, OverviewPage, PipelinePage, RankingsPage, TargetsBioPage } from "./pages/CorePages";
import {
  AreaExplorerPage,
  CompareAreasPage,
  GlobalActivityPage,
  TherapeuticAreasPage,
  WhiteSpacePage,
} from "./pages/AnalyticsPages";
import { AskTheRadarPage } from "./pages/ChatCopilotPage";
import type { RadarConfig, RadarData } from "./types";
import {
  WORKFLOW_PHASES,
  WORKFLOW_STEPS,
  getNextWorkflowStep,
  getPrevWorkflowStep,
  getWorkflowStep,
} from "./workflow";

const NAV: Array<[string, string]> = WORKFLOW_STEPS.map((s) => [s.key, s.shortLabel]);

export function App() {
  const [data, setData] = useState<RadarData | null>(null);
  const [config, setConfig] = useState<RadarConfig | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [page, setPage] = useState("Overview");
  const [includeAll, setIncludeAll] = useState(false);

  const [mw, setMw] = useState<Record<string, number>>({});
  const [xw, setXw] = useState<Record<string, number>>({});
  const [pw, setPw] = useState<Record<string, number>>({});
  const [watched, setWatched] = useState<string[]>(["neuro_blood", "prs"]);
  const [lastArea, setLastArea] = useState("ctdna_mrd");
  const [chatTab, setChatTab] = useState<"qa" | "copilot" | "cellgemma">("qa");
  const [guideOpen, setGuideOpen] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"refresh" | "bio" | null>(null);
  const [wsUser, setWsUser] = useState<User | null>(null);
  const [wsToken, setWsToken] = useState<string | null>(null);

  useEffect(() => {
    const unsub = initWorkspaceAuth(
      (user, token) => {
        setWsUser(user);
        setWsToken(token);
      },
      () => {
        setWsUser(null);
        setWsToken(null);
      },
    );
    return unsub;
  }, []);

  const handleGoogleSignIn = async (): Promise<string | null> => {
    const { user, accessToken } = await signInWithGoogleWorkspace();
    setWsUser(user);
    setWsToken(accessToken);
    return accessToken;
  };

  useEffect(() => {
    fetch("/api/data")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((payload: { data: RadarData; config: RadarConfig }) => {
        setData(payload.data);
        setConfig(payload.config);
        setMw({ ...payload.config.MOMENTUM_W });
        setXw({ ...payload.config.MATURITY_W });
        setPw({ ...payload.config.POTENTIAL_W });
      })
      .catch((e) => setError(e?.message || "Failed to load Biomarker Radar data."));
  }, []);

  const computed = useMemo(() => {
    if (!data || !config) return null;
    const secondary = new Set(config.SECONDARY);
    const baseFiltered = includeAll ? data.scores : data.scores.filter((s) => !secondary.has(s.area_id));
    const scored = rescoreAreas(baseFiltered, mw, xw, pw);
    const keep = new Set(scored.map((s) => s.area_id));
    const names: Record<string, string> = {};
    for (const s of scored) names[s.area_id] = s.name;

    const defaultW =
      Object.entries(config.MOMENTUM_W).every(([k, v]) => Math.abs((mw[k] ?? v) - v) < 1e-6) &&
      Object.entries(config.MATURITY_W).every(([k, v]) => Math.abs((xw[k] ?? v) - v) < 1e-6) &&
      Object.entries(config.POTENTIAL_W).every(([k, v]) => Math.abs((pw[k] ?? v) - v) < 1e-6);

    const filterArea = <T extends { area_id: string }>(arr: T[]) => arr.filter((r) => keep.has(r.area_id));

    const filteredData: RadarData = {
      ...data,
      counts: filterArea(data.counts),
      forecast: filterArea(data.forecast),
      whitespace_scores: filterArea(data.whitespace_scores),
      countries: filterArea(data.countries),
      countries_prev: filterArea(data.countries_prev),
      docs: filterArea(data.docs),
      pipeline: filterArea(data.pipeline),
      ta_grid: filterArea(data.ta_grid),
      updates: filterArea(data.updates),
      ytd: filterArea(data.ytd),
      backtest: filterArea(data.backtest),
      bio_targets: filterArea(data.bio_targets),
      preprints: filterArea(data.preprints),
      pipeline_terminated: filterArea(data.pipeline_terminated),
      cdx_readiness: filterArea(data.cdx_readiness),
      doc_roles: filterArea(data.doc_roles),
      validity_scores: filterArea(data.validity_scores ?? []),
    };

    const cdxMap: Record<string, string> = {};
    for (const c of filteredData.cdx_readiness) cdxMap[c.area_id] = c.cdx_tier;

    const tas = computeTherapeuticScores(scored, filteredData.ta_grid);
    const themes = computeThemeScores(scored, config.THEMES);

    return { scored, names, defaultW, filteredData, cdxMap, tas, themes };
  }, [data, config, includeAll, mw, xw, pw]);

  const handleRefresh = async () => {
    if (busyAction) return;
    setBusyAction("refresh");
    setSyncMsg("Pulling latest ClinicalTrials.gov counts…");
    try {
      const res = await fetch("/api/refresh", { method: "POST" });
      const payload = await res.json();
      if (payload.data) setData(payload.data);
      setSyncMsg("Full update finished.");
    } catch {
      setSyncMsg("Refresh request failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncBio = async () => {
    if (busyAction) return;
    setBusyAction("bio");
    setSyncMsg("Syncing Open Targets, Europe PMC, openFDA & CT.gov de-risking…");
    try {
      const res = await fetch("/api/sync-bio", { method: "POST" });
      const payload = await res.json();
      if (payload.data) setData(payload.data);
      setSyncMsg(`Bio/CDx sync complete (${payload.live_targets ?? 0} live Open Targets records).`);
    } catch {
      setSyncMsg("Bio/CDx sync failed.");
    } finally {
      setBusyAction(null);
    }
  };

  if (error) {
    return (
      <div className="main-area">
        <div className="block-container">
          <div className="st-callout warning">Unable to load Biomarker Radar: {error}</div>
        </div>
      </div>
    );
  }

  if (!data || !config || !computed) {
    return (
      <div className="main-area">
        <div className="block-container">
          <div className="st-caption">Loading Biomarker Radar…</div>
        </div>
      </div>
    );
  }

  const { scored, names, defaultW, filteredData, cdxMap, tas, themes } = computed;
  const lastUpdated = data.meta.last_refresh || data.meta.collected_at || "?";
  const latestUpdateTs = filteredData.updates.length
    ? filteredData.updates.reduce((m, u) => (u.ts > m ? u.ts : m), "")
    : "";
  const watchHits = latestUpdateTs
    ? filteredData.updates.filter((u) => u.ts === latestUpdateTs && watched.includes(u.area_id))
    : [];
  const currentStep = getWorkflowStep(page);
  const prevStep = getPrevWorkflowStep(page);
  const nextStep = getNextWorkflowStep(page);

  return (
    <div className="app-shell">
      <button
        type="button"
        className="sidebar-toggle"
        onClick={() => setSidebarOpen((v) => !v)}
        aria-label="Toggle settings sidebar"
      >
        {sidebarOpen ? "✕ Close" : "⚙ Settings"}
      </button>

      <aside className={`sidebar ${sidebarOpen ? "" : "collapsed"}`}>
        <h2>🎯 Biomarker Radar</h2>
        <h3>⚙️ Settings</h3>

        <label className="st-checkbox">
          <input type="checkbox" checked={includeAll} onChange={(e) => setIncludeAll(e.target.checked)} />
          <span>Include 2 overlapping areas (17 instead of 15)</span>
        </label>

        <details className="st-expander">
          <summary>Scoring weights (live)</summary>
          <div className="st-expander-body">
            {Object.entries(mw).map(([k, v]) => (
              <div className="slider-row" key={`m-${k}`}>
                <div className="slider-head">
                  <span>{k.replace(/_/g, " ")}</span>
                  <span>{Math.round(v * 100)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(v * 100)}
                  onChange={(e) => setMw({ ...mw, [k]: Number(e.target.value) / 100 })}
                />
              </div>
            ))}
            {Object.entries(xw).map(([k, v]) => (
              <div className="slider-row" key={`x-${k}`}>
                <div className="slider-head">
                  <span>{k.replace(/_/g, " ")}</span>
                  <span>{Math.round(v * 100)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(v * 100)}
                  onChange={(e) => setXw({ ...xw, [k]: Number(e.target.value) / 100 })}
                />
              </div>
            ))}
            {Object.entries(pw).map(([k, v]) => (
              <div className="slider-row" key={`p-${k}`}>
                <div className="slider-head">
                  <span>potential: {k.replace(/_/g, " ")}</span>
                  <span>{Math.round(v * 100)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(v * 100)}
                  onChange={(e) => setPw({ ...pw, [k]: Number(e.target.value) / 100 })}
                />
              </div>
            ))}
            <div className="st-caption">
              Scores are recomputed instantly. Stability figures apply to default weights only.
            </div>
          </div>
        </details>

        <div className="sidebar-divider" />

        <div className="st-caption">
          📚 Literature last updated <strong>{lastUpdated}</strong> · auto-refresh every 24 h
        </div>

        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button className="st-btn sm stretch" onClick={handleRefresh} disabled={busyAction !== null}>
            Refresh data
          </button>
          <button className="st-btn sm stretch" onClick={handleSyncBio} disabled={busyAction !== null}>
            Sync Bio & CDx
          </button>
        </div>

        {syncMsg && <div className="st-callout info">{syncMsg}</div>}

        <details className="st-expander">
          <summary>📌 Watchlist alerts</summary>
          <div className="st-expander-body">
            <div className="st-caption">Follow biomarker areas:</div>
            <div className="chip-list">
              {Object.keys(names).map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`chip-btn ${watched.includes(id) ? "selected" : ""}`}
                  onClick={() =>
                    setWatched((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
                  }
                >
                  {config.SHORT[id] ?? id}
                </button>
              ))}
            </div>
            {latestUpdateTs && watched.length > 0 && (
              <>
                <div className="st-caption">
                  Latest sync ({latestUpdateTs}): <strong>{watchHits.length}</strong> new records in watched areas.
                </div>
                {watchHits.slice(0, 4).map((hit) => (
                  <div key={hit.ref} style={{ fontSize: "0.8rem", color: "#C9D6E2" }}>
                    • <code className="inline">{names[hit.area_id] ?? hit.area_id}</code>: {hit.ref}
                  </div>
                ))}
              </>
            )}
          </div>
        </details>
      </aside>

      <main className="main-area">
        <div className="block-container">
          <header className="topbar">
            <div className="brand">
              <span className="mark">⬡</span>
              <div>
                BIOMARKER RADAR
                <small>Open-data biomarker intelligence</small>
              </div>
            </div>
            <button className="st-btn primary" onClick={() => setPage("Ask the Radar")}>
              Ask the Radar
            </button>
          </header>

          <nav className="nav-radio" aria-label="Primary navigation">
            {NAV.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`nav-btn ${page === key ? "active" : ""}`}
                onClick={() => setPage(key)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="navline" />

          <div className="workflow-bar" role="region" aria-label="Guided workflow">
            <div className="workflow-meta">
              <span className="workflow-step-tag">
                Step {currentStep.step} of {WORKFLOW_STEPS.length} · {currentStep.phase}
              </span>
              <span className="workflow-summary">{currentStep.summary}</span>
            </div>
            <div className="workflow-actions">
              <button
                type="button"
                className="st-btn sm"
                onClick={() => setGuideOpen((v) => !v)}
                aria-expanded={guideOpen}
              >
                {guideOpen ? "Hide guide" : "Workflow guide ?"}
              </button>
              {prevStep && (
                <button type="button" className="st-btn sm" onClick={() => setPage(prevStep.key)}>
                  ← {prevStep.shortLabel}
                </button>
              )}
              {nextStep && (
                <button type="button" className="st-btn sm primary" onClick={() => setPage(nextStep.key)}>
                  Next: {nextStep.shortLabel} →
                </button>
              )}
            </div>
          </div>

          {guideOpen && (
            <div className="workflow-drawer" role="region" aria-label="Full 4-phase workflow guide">
              <div className="workflow-drawer-head">
                <div>
                  <strong>Guided Biomarker Discovery Workflow (Home → Chat)</strong>
                  <div className="st-caption" style={{ margin: "0.2rem 0 0" }}>
                    Follow steps 1 to 11 in order, or jump straight to the view you need.
                  </div>
                </div>
                <button type="button" className="st-btn sm" onClick={() => setGuideOpen(false)}>
                  ✕ Close guide
                </button>
              </div>
              <div className="workflow-phase-grid">
                {WORKFLOW_PHASES.map((ph) => {
                  const steps = WORKFLOW_STEPS.filter((s) => s.phase === ph.phase);
                  return (
                    <div className="workflow-phase-col" key={ph.phase}>
                      <div className="workflow-phase-title">{ph.phase}</div>
                      <div className="workflow-phase-sub">{ph.subtitle}</div>
                      {steps.map((s) => (
                        <button
                          key={s.key}
                          type="button"
                          className={`workflow-step-btn ${page === s.key ? "current" : ""}`}
                          onClick={() => {
                            setPage(s.key);
                            setGuideOpen(false);
                          }}
                        >
                          <div className="ws-title">
                            {s.step}. {s.title}
                          </div>
                          <div className="ws-desc">{s.whenToUse}</div>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {page === "Overview" && (
            <OverviewPage
              scores={scored}
              data={filteredData}
              config={config}
              names={names}
              tas={tas}
              themes={themes}
              onNavigate={setPage}
              onOpenCellGemma={(areaId) => {
                if (areaId) setLastArea(areaId);
                setChatTab("cellgemma");
                setPage("Ask the Radar");
              }}
            />
          )}
          {page === "Key insights" && (
            <KeyInsightsPage
              scores={scored}
              data={filteredData}
              config={config}
              names={names}
              tas={tas}
              themes={themes}
              workspaceToken={wsToken}
              workspaceEmail={wsUser?.email ?? null}
              onGoogleSignIn={handleGoogleSignIn}
            />
          )}
          {page === "Rankings" && (
            <RankingsPage scores={scored} cdxMap={cdxMap} defaultWeights={defaultW} colMap={config.COL} />
          )}
          {page === "Pipeline" && (
            <PipelinePage scores={scored} data={filteredData} config={config} names={names} colMap={config.COL} />
          )}
          {page === "Targets & Bio" && (
            <TargetsBioPage
              bioTargets={filteredData.bio_targets}
              cdxList={filteredData.cdx_readiness}
              cdxMap={cdxMap}
              preprints={filteredData.preprints}
              docRoles={filteredData.doc_roles}
              docs={filteredData.docs}
              validityScores={filteredData.validity_scores ?? []}
              ontology={config.ONTOLOGY}
              names={names}
              shortNames={config.SHORT}
              onSelectArea={setLastArea}
              onNavigate={setPage}
              onOpenCellGemma={(areaId) => {
                if (areaId) setLastArea(areaId);
                setChatTab("cellgemma");
                setPage("Ask the Radar");
              }}
              onOpenCopilot={(areaId) => {
                setLastArea(areaId);
                setChatTab("copilot");
                setPage("Ask the Radar");
              }}
            />
          )}
          {page === "Therapeutic areas" && (
            <TherapeuticAreasPage data={filteredData} config={config} names={names} tas={tas} />
          )}
          {page === "Area explorer" && (
            <AreaExplorerPage
              scores={scored}
              data={filteredData}
              config={config}
              names={names}
              cdxMap={cdxMap}
              selectedArea={lastArea}
              onSelectArea={setLastArea}
            />
          )}
          {page === "Compare areas" && <CompareAreasPage scores={scored} names={names} />}
          {page === "Global activity" && <GlobalActivityPage data={filteredData} config={config} names={names} />}
          {page === "White space" && (
            <WhiteSpacePage data={filteredData} config={config} names={names} cdxMap={cdxMap} />
          )}
          {page === "Ask the Radar" && (
            <AskTheRadarPage
              config={config}
              names={names}
              lastArea={lastArea}
              onSelectArea={setLastArea}
              onNavigate={setPage}
              activeTab={chatTab}
              onTabChange={setChatTab}
              workspaceToken={wsToken}
              workspaceEmail={wsUser?.email ?? null}
              onGoogleSignIn={handleGoogleSignIn}
            />
          )}

          <div className="foot">
            Biomarker Radar · research-support prototype built on public ClinicalTrials.gov and PubMed data · not
            clinical advice
          </div>
        </div>
      </main>
    </div>
  );
}

export default App;
