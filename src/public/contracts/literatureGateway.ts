import type {LiteratureGateway} from "./domainGateways";

export type {LiteratureGateway} from "./domainGateways";

/** The citation capability exposed to other plugins by the literature provider. */
export type LiteratureInteroperability = Pick<LiteratureGateway, "list" | "get" | "save" | "updateMetadataField">;

/** The catalog and PDF import capability exposed to other plugins by the literature provider (`source.catalog` v1). */
export type SourceCatalogCapability = Pick<
  LiteratureGateway,
  "list" | "get" | "save" | "updateMetadataField" | "importPdfs" | "getImportJob" | "attachPdf"
>;
