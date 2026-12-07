import type {LiteratureGateway} from "./domainGateways";

export type {LiteratureGateway} from "./domainGateways";

/** The citation capability exposed to other plugins by the literature provider. */
export type LiteratureInteroperability = Pick<LiteratureGateway, "list" | "get" | "save" | "updateMetadataField">;
