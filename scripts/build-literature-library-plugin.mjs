import {buildFrontendPlugin} from "../.dependencies/sdk/tooling/frontend-plugin-build.mjs";
import {LITERATURE_PLUGIN_DATA} from "../backend/src/plugin-data-declaration.mts";

await buildFrontendPlugin({
  role: "source",
  task: "C02",
  label: "source",
  receipt: "source-plugin-build",
  wrapper: "build-literature-library-plugin.mjs",
  manifestExport: "literatureLibraryManifest",
  backendEntry: "backend/src/plugin-backend-main.mts",
  nativeCapabilities: [
    "literature.note-trace-decision", "literature.catalog-read", "literature.catalog-save",
    "literature.nal-query-collections", "literature.nal-bootstrap", "literature.nal-annotation",
    "literature.nal-mutation", "literature.duplicate-review", "literature.duplicate-undo",
    "literature.duplicate-merge", "literature.lifecycle", "literature.trash-cleanup",
    "literature.metadata", "literature.import-jobs", "literature.doi-preview",
    "literature.reference-records", "literature.attachments", "literature.pdf-import",
    "literature.concepts", "literature.reading-units", "literature.reading-evidence",
    "literature.structured-validation", "literature.unreviewed-selection",
    "literature.editable-template-validation", "literature.paper-context",
    "literature.paper-context-preview", "literature.paper-context-prepare",
    "literature.context-metadata", "literature.paper-retrieval-trace",
    "literature.concept-retrieval", "literature.semantic-index", "literature.analysis-history",
    "literature.analysis-workflow", "literature.evidence-matrix", "literature.evidence-read",
    "literature.derived-views", "literature.evidence-write", "literature.research-export",
    "literature.browser-capture", "literature.reading-history", "literature.paper-confirmation",
  ],
  nativeOperations: [
    "undo_runtime_merge_operation", "merge_runtime_duplicate_candidate",
    "capture_runtime_research_concept_usage",
    "attach_runtime_pdf_path",
    "reveal_runtime_attachments_in_file_manager",
    "start_runtime_pdf_import",
    "preview_runtime_doi_metadata",
  ],
  pluginData: LITERATURE_PLUGIN_DATA,
});
