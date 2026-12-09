/** Ids under which an application may select this plugin's ports, for example
 * a preview's mocks. The host stores them without interpreting them. */
export const LITERATURE_HOST_PORTS = {
  items: "literature.items",
  collections: "literature.collections",
  nal: "literature.nal",
  nalQueries: "literature.nal-queries",
  knowledge: "literature.knowledge",
  evidence: "literature.evidence",
  evidenceMatrix: "literature.evidence-matrix",
  derivedViews: "literature.derived-views",
  referenceRecords: "literature.reference-records",
  researchExport: "literature.research-export",
  aiCandidates: "literature.ai-candidates",
  /** Read by other plugins through the capability of the same name. */
  citations: "source.citations",
} as const;
