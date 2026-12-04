import type { StrategyBrief } from "./types";

const SLIDES_BASE = "https://slides.googleapis.com/v1/presentations";
const EMU_PT = 12700;

function pt(val: number): number {
  return Math.round(val * EMU_PT);
}

export interface InsightCardItem {
  title: string;
  body: string;
}

export interface SlideDefinition {
  title: string;
  subtitle: string;
  bullets: string[];
  footer?: string;
}

export interface SlidesBatchResult {
  presentationId: string;
  presentationUrl: string;
  title: string;
  slidesAdded: number;
}

function makeTextSlideRequests(
  slideId: string,
  slideIdx: number,
  def: SlideDefinition,
  insertionIndex?: number,
): Record<string, unknown>[] {
  const createSlideReq: Record<string, unknown> = {
    objectId: slideId,
    slideLayoutReference: { predefinedLayout: "BLANK" },
  };
  if (typeof insertionIndex === "number") {
    createSlideReq.insertionIndex = insertionIndex;
  }

  const titleBoxId = `${slideId}_title`;
  const subBoxId = `${slideId}_sub`;
  const bodyBoxId = `${slideId}_body`;
  const footerBoxId = `${slideId}_foot`;

  const bodyLines = def.bullets.length ? def.bullets : ["No additional records."];
  const bodyText = bodyLines.map((b) => `• ${b}`).join("\n");
  const titleText = def.title.trim() || `Slide ${slideIdx + 1}`;
  const subText = def.subtitle.trim() || "Biomarker Radar · Translational Intelligence";
  const footerText =
    def.footer?.trim() || "Biomarker Radar · Research-support brief (Open Targets, CT.gov, PubMed, openFDA) · Not clinical advice";

  return [
    { createSlide: createSlideReq },
    {
      updatePageProperties: {
        objectId: slideId,
        pageProperties: {
          pageBackgroundFill: {
            solidFill: {
              color: { rgbColor: { red: 0.025, green: 0.047, blue: 0.086 } },
            },
          },
        },
        fields: "pageBackgroundFill.solidFill.color",
      },
    },
    {
      createShape: {
        objectId: titleBoxId,
        shapeType: "TEXT_BOX",
        elementProperties: {
          pageObjectId: slideId,
          size: { width: { magnitude: pt(650), unit: "EMU" }, height: { magnitude: pt(48), unit: "EMU" } },
          transform: { scaleX: 1, scaleY: 1, translateX: pt(35), translateY: pt(24), unit: "EMU" },
        },
      },
    },
    { insertText: { objectId: titleBoxId, insertionIndex: 0, text: titleText } },
    {
      updateTextStyle: {
        objectId: titleBoxId,
        style: {
          bold: true,
          fontSize: { magnitude: 22, unit: "PT" },
          foregroundColor: { opaqueColor: { rgbColor: { red: 0.92, green: 0.96, blue: 0.99 } } },
        },
        fields: "bold,fontSize,foregroundColor",
      },
    },
    {
      createShape: {
        objectId: subBoxId,
        shapeType: "TEXT_BOX",
        elementProperties: {
          pageObjectId: slideId,
          size: { width: { magnitude: pt(650), unit: "EMU" }, height: { magnitude: pt(28), unit: "EMU" } },
          transform: { scaleX: 1, scaleY: 1, translateX: pt(35), translateY: pt(72), unit: "EMU" },
        },
      },
    },
    { insertText: { objectId: subBoxId, insertionIndex: 0, text: subText } },
    {
      updateTextStyle: {
        objectId: subBoxId,
        style: {
          fontSize: { magnitude: 12, unit: "PT" },
          foregroundColor: { opaqueColor: { rgbColor: { red: 0.12, green: 0.71, blue: 0.79 } } },
        },
        fields: "fontSize,foregroundColor",
      },
    },
    {
      createShape: {
        objectId: bodyBoxId,
        shapeType: "TEXT_BOX",
        elementProperties: {
          pageObjectId: slideId,
          size: { width: { magnitude: pt(650), unit: "EMU" }, height: { magnitude: pt(255), unit: "EMU" } },
          transform: { scaleX: 1, scaleY: 1, translateX: pt(35), translateY: pt(106), unit: "EMU" },
        },
      },
    },
    { insertText: { objectId: bodyBoxId, insertionIndex: 0, text: bodyText } },
    {
      updateTextStyle: {
        objectId: bodyBoxId,
        style: {
          fontSize: { magnitude: 12.5, unit: "PT" },
          foregroundColor: { opaqueColor: { rgbColor: { red: 0.84, green: 0.9, blue: 0.95 } } },
        },
        fields: "fontSize,foregroundColor",
      },
    },
    {
      createShape: {
        objectId: footerBoxId,
        shapeType: "TEXT_BOX",
        elementProperties: {
          pageObjectId: slideId,
          size: { width: { magnitude: pt(650), unit: "EMU" }, height: { magnitude: pt(22), unit: "EMU" } },
          transform: { scaleX: 1, scaleY: 1, translateX: pt(35), translateY: pt(372), unit: "EMU" },
        },
      },
    },
    { insertText: { objectId: footerBoxId, insertionIndex: 0, text: footerText } },
    {
      updateTextStyle: {
        objectId: footerBoxId,
        style: {
          fontSize: { magnitude: 9, unit: "PT" },
          foregroundColor: { opaqueColor: { rgbColor: { red: 0.56, green: 0.64, blue: 0.71 } } },
        },
        fields: "fontSize,foregroundColor",
      },
    },
  ];
}

export function buildStrategySlideDefinitions(brief: StrategyBrief): SlideDefinition[] {
  const deriskLine = brief.derisk
    ? `Phase 2/3 Biomarker Attrition Diff in ${brief.disease}: ${
        brief.derisk.derisk_lift_pp >= 0 ? "+" : ""
      }${brief.derisk.derisk_lift_pp.toFixed(1)} pp (${brief.derisk.stratified_term_pct}% biomarker-mentioned vs ${brief.derisk.unstratified_term_pct}% unstratified)`
    : `Disease attrition baseline (${brief.disease}): Sync Bio & CDx to inspect live Phase 2/3 rates`;

  const wsLine = brief.whitespace
    ? `Disease White Space (${brief.disease}): ${brief.whitespace.pubs} papers vs ${brief.whitespace.trials} trials (gap ${
        brief.whitespace.gap >= 0 ? "+" : ""
      }${brief.whitespace.gap.toFixed(2)}, candidate=${String(Boolean(brief.whitespace.candidate))})`
    : `Disease White Space: ${brief.disease}`;

  const countriesLine = brief.top_countries.length
    ? `Top Trial Geographies: ${brief.top_countries.map((c) => `${c.country} (${c.trials.toLocaleString()})`).join(", ")}`
    : "Top Trial Geographies: Multi-region portfolio";

  const targetLines = brief.targets.slice(0, 4).map(
    (t) =>
      `${t.gene_symbol} (${t.ensembl_id}) — OT Score ${t.ot_score.toFixed(2)}, Stage ${t.max_drug_stage}, Approved: ${t.approved_drugs}, Pipeline: ${t.clinical_drugs}`,
  );

  const evidenceLines = brief.evidence
    .slice(0, 4)
    .map((ev) => `${ev.ref} (${ev.year}): ${ev.title.slice(0, 125)}${ev.title.length > 125 ? "…" : ""}`);

  return [
    {
      title: `Biomarker Strategy Brief: ${brief.area_name}`,
      subtitle: `${brief.disease} · ${brief.phase} · ${brief.modality} · Quadrant: ${brief.label}`,
      bullets: [
        `Primary Context-of-Use (CoU): ${brief.primary_cou ?? "Predictive / Stratification"}`,
        `Qualification Stage: ${brief.qualification_stage ?? "Exploratory Discovery"} (Validity Index ${
          brief.validity_score ?? "—"
        }/100)`,
        `Specimen Matrix: ${brief.specimen ?? "Plasma / Tissue"} | Assay Platform: ${brief.assay ?? "CLIA / NGS"}`,
        `Radar Scores: Momentum ${brief.momentum.toFixed(0)}/100 · Maturity ${brief.maturity.toFixed(
          0,
        )}/100 · Potential ${brief.potential.toFixed(0)}/100`,
      ],
    },
    {
      title: `Regulatory, Clinical Attrition & White Space`,
      subtitle: `${brief.area_name} in ${brief.disease}`,
      bullets: [
        `FDA CDx Readiness: ${brief.cdx_tier} — ${brief.cdx_note}`,
        deriskLine,
        wsLine,
        countriesLine,
      ],
    },
    {
      title: `Open Targets Anchors & Trial Eligibility Clause`,
      subtitle: `Anchored genes & protocol-ready biomarker inclusion wording`,
      bullets: [
        ...(targetLines.length ? targetLines : [`Anchored Genes: ${brief.genes}`]),
        `Eligibility Snippet: ${brief.eligibility_snippet}`,
      ],
    },
    {
      title: `Supporting Literature & Clinical Evidence`,
      subtitle: `Indexed PubMed & ClinicalTrials.gov records for ${brief.area_name}`,
      bullets: evidenceLines.length
        ? evidenceLines
        : ["No area-specific abstract excerpts matched; run Sync Bio & CDx for updated anchors."],
    },
  ];
}

export function buildInsightsSlideDefinitions(items: InsightCardItem[]): SlideDefinition[] {
  const chunkSize = 4;
  const defs: SlideDefinition[] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    const pageNum = Math.floor(i / chunkSize) + 1;
    const totalPages = Math.max(1, Math.ceil(items.length / chunkSize));
    defs.push({
      title: `Biomarker Radar: Key Landscape Insights (${pageNum}/${totalPages})`,
      subtitle: `Executive Summary Across Tracked Clinical & Literature Biomarker Areas`,
      bullets: chunk.map((c) => `${c.title.replace(/^[^\w]+/, "")}: ${c.body}`),
    });
  }
  return defs.length
    ? defs
    : [
        {
          title: "Biomarker Radar: Key Landscape Insights",
          subtitle: "Executive Summary",
          bullets: ["Landscape scores and forecasts summarized from Biomarker Radar."],
        },
      ];
}

export function buildSlidesBatchRequests(
  defs: SlideDefinition[],
  prefix: string,
  insertionIndex?: number,
): Record<string, unknown>[] {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 24) || "radar";
  const requests: Record<string, unknown>[] = [];
  defs.forEach((def, idx) => {
    const slideId = `${safePrefix}_s${idx}_${Date.now().toString(36).slice(-4)}`;
    requests.push(
      ...makeTextSlideRequests(
        slideId,
        idx,
        def,
        typeof insertionIndex === "number" ? insertionIndex + idx : undefined,
      ),
    );
  });
  return requests;
}

async function createAndPopulatePresentation(
  accessToken: string,
  deckTitle: string,
  defs: SlideDefinition[],
  prefix: string,
): Promise<SlidesBatchResult> {
  const createRes = await fetch(SLIDES_BASE, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: deckTitle }),
  });

  if (createRes.status === 401 || createRes.status === 403) {
    throw new Error("Google Slides authorization expired or insufficient permissions. Please sign in again.");
  }
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Could not create Google Slides deck (${createRes.status}): ${errText.slice(0, 180)}`);
  }

  const created = (await createRes.json()) as {
    presentationId: string;
    slides?: Array<{ objectId: string }>;
  };

  const requests: Record<string, unknown>[] = buildSlidesBatchRequests(defs, prefix);
  // Remove default blank initial slide created by Presentations API so Slide 1 is our formatted brief
  const initialSlideId = created.slides?.[0]?.objectId;
  if (initialSlideId) {
    requests.push({ deleteObject: { objectId: initialSlideId } });
  }

  const batchRes = await fetch(`${SLIDES_BASE}/${encodeURIComponent(created.presentationId)}:batchUpdate`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ requests }),
  });

  if (!batchRes.ok) {
    const errText = await batchRes.text();
    throw new Error(`Created presentation but failed to populate slides (${batchRes.status}): ${errText.slice(0, 180)}`);
  }

  return {
    presentationId: created.presentationId,
    presentationUrl: `https://docs.google.com/presentation/d/${created.presentationId}/edit`,
    title: deckTitle,
    slidesAdded: defs.length,
  };
}

async function appendSlidesToExistingPresentation(
  accessToken: string,
  presentationId: string,
  deckTitle: string,
  defs: SlideDefinition[],
  prefix: string,
): Promise<SlidesBatchResult> {
  const getRes = await fetch(`${SLIDES_BASE}/${encodeURIComponent(presentationId)}?fields=slides.objectId,title`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (getRes.status === 401 || getRes.status === 403) {
    throw new Error("Google Slides authorization expired or insufficient permissions. Please sign in again.");
  }
  if (!getRes.ok) {
    const errText = await getRes.text();
    throw new Error(`Could not open target presentation (${getRes.status}): ${errText.slice(0, 180)}`);
  }
  const existing = (await getRes.json()) as { title?: string; slides?: Array<{ objectId: string }> };
  const insertAt = existing.slides?.length ?? 0;
  const requests = buildSlidesBatchRequests(defs, prefix, insertAt);

  const batchRes = await fetch(`${SLIDES_BASE}/${encodeURIComponent(presentationId)}:batchUpdate`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ requests }),
  });

  if (!batchRes.ok) {
    const errText = await batchRes.text();
    throw new Error(`Failed to append slides (${batchRes.status}): ${errText.slice(0, 180)}`);
  }

  return {
    presentationId,
    presentationUrl: `https://docs.google.com/presentation/d/${presentationId}/edit`,
    title: existing.title || deckTitle,
    slidesAdded: defs.length,
  };
}

export async function exportStrategyBriefToSlides(
  accessToken: string,
  brief: StrategyBrief,
  opts: { mode: "create"; deckTitle: string } | { mode: "append"; presentationId: string; deckTitle: string },
): Promise<SlidesBatchResult> {
  const defs = buildStrategySlideDefinitions(brief);
  const prefix = `brief_${brief.area_id}`;
  if (opts.mode === "create") {
    return createAndPopulatePresentation(accessToken, opts.deckTitle, defs, prefix);
  }
  return appendSlidesToExistingPresentation(accessToken, opts.presentationId, opts.deckTitle, defs, prefix);
}

export async function exportInsightsToSlides(
  accessToken: string,
  items: InsightCardItem[],
  opts: { mode: "create"; deckTitle: string } | { mode: "append"; presentationId: string; deckTitle: string },
): Promise<SlidesBatchResult> {
  const defs = buildInsightsSlideDefinitions(items);
  if (opts.mode === "create") {
    return createAndPopulatePresentation(accessToken, opts.deckTitle, defs, "insights");
  }
  return appendSlidesToExistingPresentation(accessToken, opts.presentationId, opts.deckTitle, defs, "insights");
}
