import { useEffect, useState } from "react";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { listRecentPresentations, type DrivePresentationItem } from "../googleWorkspace";
import type { SlidesBatchResult } from "../googleSlides";

export interface SlidesExportModalProps {
  open: boolean;
  onClose: () => void;
  defaultDeckTitle: string;
  slideSummaryLines: string[];
  accessToken: string | null;
  userEmail?: string | null;
  onSignIn: () => Promise<string | null>;
  onExecuteExport: (
    token: string,
    opts: { mode: "create"; deckTitle: string } | { mode: "append"; presentationId: string; deckTitle: string },
  ) => Promise<SlidesBatchResult>;
}

export function SlidesExportModal({
  open,
  onClose,
  defaultDeckTitle,
  slideSummaryLines,
  accessToken,
  userEmail,
  onSignIn,
  onExecuteExport,
}: SlidesExportModalProps) {
  const [mode, setMode] = useState<"create" | "append">("create");
  const [deckTitle, setDeckTitle] = useState(defaultDeckTitle);
  const [decks, setDecks] = useState<DrivePresentationItem[]>([]);
  const [selectedDeckId, setSelectedDeckId] = useState("");
  const [loadingDecks, setLoadingDecks] = useState(false);
  const [step, setStep] = useState<"configure" | "confirm" | "done">("configure");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<SlidesBatchResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setDeckTitle(defaultDeckTitle);
    setStep("configure");
    setErr(null);
    setResult(null);
    setMode("create");
  }, [open, defaultDeckTitle]);

  useEffect(() => {
    if (!open || !accessToken || mode !== "append") return;
    let active = true;
    setLoadingDecks(true);
    setErr(null);
    listRecentPresentations(accessToken)
      .then((list) => {
        if (!active) return;
        setDecks(list);
        if (list.length && !selectedDeckId) setSelectedDeckId(list[0].id);
      })
      .catch((e) => {
        if (active) setErr(e?.message || "Could not load your Google Slides presentations.");
      })
      .finally(() => {
        if (active) setLoadingDecks(false);
      });
    return () => {
      active = false;
    };
  }, [open, accessToken, mode, selectedDeckId]);

  if (!open) return null;

  const selectedDeck = decks.find((d) => d.id === selectedDeckId);

  const handleSignInClick = async () => {
    setErr(null);
    setBusy(true);
    try {
      await onSignIn();
    } catch (e: any) {
      setErr(e?.message || "Google sign-in was cancelled or failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmExport = async () => {
    if (!accessToken) {
      setErr("Please sign in with Google first.");
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      const payload =
        mode === "create"
          ? ({ mode: "create", deckTitle: deckTitle.trim() || defaultDeckTitle } as const)
          : ({
              mode: "append",
              presentationId: selectedDeckId,
              deckTitle: selectedDeck?.name || defaultDeckTitle,
            } as const);
      const out = await onExecuteExport(accessToken, payload);
      setResult(out);
      setStep("done");
    } catch (e: any) {
      setErr(e?.message || "Google Slides export failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="slides-modal-title">
      <div className="modal-panel">
        <div className="modal-head">
          <h3 id="slides-modal-title" style={{ margin: 0 }}>
            Export to Google Slides
          </h3>
          <button type="button" className="chip-btn" onClick={onClose} aria-label="Close Google Slides dialog">
            ✕
          </button>
        </div>

        {!accessToken ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem", marginTop: "0.75rem" }}>
            <div className="st-callout info" style={{ margin: 0 }}>
              Connect your Google account to create a new Google Slides deck or append slides into an existing
              presentation with your permission.
            </div>
            <div>
              <GoogleSignInButton
                onClick={handleSignInClick}
                disabled={busy}
                label={busy ? "Connecting…" : "Sign in with Google"}
              />
            </div>
          </div>
        ) : step === "configure" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem", marginTop: "0.75rem" }}>
            <div className="st-caption" style={{ margin: 0 }}>
              Signed in as <strong>{userEmail || "Google account"}</strong>
            </div>

            <div className="chip-list">
              <button
                type="button"
                className={`chip-btn ${mode === "create" ? "selected" : ""}`}
                onClick={() => setMode("create")}
              >
                Create new presentation
              </button>
              <button
                type="button"
                className={`chip-btn ${mode === "append" ? "selected" : ""}`}
                onClick={() => setMode("append")}
              >
                Append to existing presentation
              </button>
            </div>

            {mode === "create" ? (
              <div className="st-field" style={{ marginBottom: 0 }}>
                <label htmlFor="slides-deck-title">Presentation title</label>
                <input
                  id="slides-deck-title"
                  className="st-input"
                  value={deckTitle}
                  onChange={(e) => setDeckTitle(e.target.value)}
                />
              </div>
            ) : (
              <div className="st-field" style={{ marginBottom: 0 }}>
                <label htmlFor="slides-target-select">Target Google Slides deck</label>
                {loadingDecks ? (
                  <div className="st-caption">Loading recent presentations from Google Drive…</div>
                ) : decks.length > 0 ? (
                  <select
                    id="slides-target-select"
                    className="st-select"
                    value={selectedDeckId}
                    onChange={(e) => setSelectedDeckId(e.target.value)}
                  >
                    {decks.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="st-callout warning" style={{ margin: 0 }}>
                    No existing Google Slides presentations found in Drive, or switch to &ldquo;Create new
                    presentation&rdquo;.
                  </div>
                )}
              </div>
            )}

            <div className="st-card" style={{ padding: "0.8rem 0.95rem" }}>
              <div style={{ fontSize: "0.84rem", fontWeight: 600, marginBottom: "0.35rem" }}>
                Slides to be written ({slideSummaryLines.length})
              </div>
              <ul className="bullets" style={{ margin: 0, fontSize: "0.83rem" }}>
                {slideSummaryLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.6rem" }}>
              <button type="button" className="st-btn sm" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="st-btn sm primary"
                disabled={mode === "append" && !selectedDeckId}
                onClick={() => setStep("confirm")}
              >
                Review &amp; Confirm →
              </button>
            </div>
          </div>
        ) : step === "confirm" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem", marginTop: "0.75rem" }}>
            <div className="st-callout warning" style={{ margin: 0 }}>
              <strong>Confirm Google Slides action:</strong>{" "}
              {mode === "create" ? (
                <>
                  Create a new presentation titled <strong>&ldquo;{deckTitle.trim() || defaultDeckTitle}&rdquo;</strong>{" "}
                  and write {slideSummaryLines.length} slide(s) to your Google Drive.
                </>
              ) : (
                <>
                  Modify existing presentation{" "}
                  <strong>&ldquo;{selectedDeck?.name || selectedDeckId}&rdquo;</strong> by appending{" "}
                  {slideSummaryLines.length} new slide(s). Existing slides will remain intact.
                </>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.6rem" }}>
              <button type="button" className="st-btn sm" onClick={() => setStep("configure")} disabled={busy}>
                ← Back
              </button>
              <button type="button" className="st-btn sm" onClick={onClose} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="st-btn sm primary" onClick={handleConfirmExport} disabled={busy}>
                {busy
                  ? "Writing to Google Slides…"
                  : mode === "create"
                    ? "Confirm & Create Deck"
                    : "Confirm & Append Slides"}
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem", marginTop: "0.75rem" }}>
            <div className="st-callout success" style={{ margin: 0 }}>
              <strong>Export complete!</strong> Added {result?.slidesAdded} slide(s) to{" "}
              <strong>{result?.title}</strong>.
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
              {result?.presentationUrl && (
                <a
                  href={result.presentationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="st-btn sm primary"
                  style={{ textDecoration: "none" }}
                >
                  Open in Google Slides ↗
                </a>
              )}
              <button type="button" className="st-btn sm" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        )}

        {err && (
          <div className="st-callout warning" style={{ marginTop: "0.75rem", marginBottom: 0 }}>
            {err}
          </div>
        )}
      </div>
    </div>
  );
}
