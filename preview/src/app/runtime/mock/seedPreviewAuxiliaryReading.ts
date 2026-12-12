import type { AiEvidenceItem } from "@research-assistant/core/ai";
import type { StructuredResource } from "@research-assistant/core/structured-resources";
import { decodePaperPortrait, type PaperPortraitCandidateV1 } from "../../../../../src/domain/ai";
import type { LiteratureItem } from "../../../../../src/domain/literature/literature";
import type { ReferenceRecord } from "../../../../../src/domain/synthesis/index";
import { decodeReferenceRecords } from "../../../../../src/services/referenceRecordDecoders";
import { previewLiteratureFixtures } from "./previewLiteratureFixtures";
import { visionByLogicEvidence, visionByLogicReadingFields } from "./visionByLogicFixture";
import visionData from "./visionByLogicFixtureData.json";

const STRUCTURED_SEED_MARKER = "preview-auxiliary-structured-v1";
const REFERENCE_SEED_MARKER = "preview-auxiliary-references-v1";
const REFERENCE_STORAGE_KEY = "research-assistant.reference-records.v1";
const SEED_TIMESTAMP = "2026-10-09T00:00:00.000Z";

interface SeededPaperBundle {
  readonly paper: LiteratureItem;
  readonly portrait: PaperPortraitCandidateV1;
  readonly readingFields: readonly {
    readonly field: string;
    readonly status: "filled" | "partial" | "not_found";
    readonly statements: readonly {
      readonly id: string;
      readonly text: string;
      readonly epistemicRole: "source_paraphrase";
      readonly evidenceItemIds: readonly string[];
      readonly evidenceQuotes: readonly { readonly evidenceItemId: string; readonly quote: string }[];
    }[];
  }[];
  readonly sources: readonly AiEvidenceItem[];
}

function makeEvidence(
  paper: LiteratureItem,
  entries: readonly { readonly citationKey: string; readonly pageIndex: number; readonly quoteExact: string }[],
): readonly AiEvidenceItem[] {
  const attachment = paper.attachments[0]!;
  return entries.map((entry, ordinal) => ({
    id: `preview-ev:${paper.id}:${entry.citationKey}`,
    ordinal,
    citationKey: entry.citationKey,
    anchorId: `mock-preview:${attachment.id}:${entry.citationKey}`,
    ownerId: paper.id,
    ownerTitle: paper.title,
    attachmentId: attachment.id,
    contentSha256: attachment.contentSha256,
    pageIndex: entry.pageIndex,
    quoteExact: entry.quoteExact,
    quotePrefix: "",
    quoteSuffix: "",
    contextText: entry.quoteExact,
    relationKind: "direct_quote" as const,
    currentAnchorStatus: "page_level" as const,
    validationStatus: "valid" as const,
    createdAt: SEED_TIMESTAMP,
  }));
}

function buildVisionByLogicBundle(paper: LiteratureItem): SeededPaperBundle {
  const attachment = paper.attachments[0]!;
  const portrait = decodePaperPortrait(visionData.portrait, {
    allowedEvidenceItemIds: new Set(visionData.evidence.map(item => item.citationKey)),
  });
  const sources: readonly AiEvidenceItem[] = visionByLogicEvidence(paper, attachment).map((item, ordinal) => ({
    ...item,
    id: `preview-ev:${paper.id}:${item.citationKey}`,
    ordinal,
    ownerId: paper.id,
    quotePrefix: visionData.evidence[ordinal]!.quotePrefix,
    quoteSuffix: visionData.evidence[ordinal]!.quoteSuffix,
    currentAnchorStatus: "page_level" as const,
    validationStatus: "valid" as const,
    createdAt: SEED_TIMESTAMP,
  }));
  const readingFields = visionByLogicReadingFields(portrait.template.map(field => field.id)).map(field => ({
    field: field.field,
    status: field.status,
    statements: field.statements.map(statement => ({
      id: statement.id,
      text: statement.text,
      epistemicRole: "source_paraphrase" as const,
      evidenceItemIds: [...statement.evidenceItemIds],
      evidenceQuotes: (statement.evidenceQuotes ?? []).map(quote => ({ ...quote })),
    })),
  }));
  return { paper, portrait, readingFields, sources };
}

function buildCognitiveMapsBundle(paper: LiteratureItem): SeededPaperBundle {
  const e1 = "Here we demonstrate that predictive coding provides a natural and versatile neural network algorithm for constructing spatial maps using sensory data.";
  const e2 = "We introduce a framework in which an agent navigates a virtual environment while engaging in visual predictive coding using a self-attention-equipped convolutional neural network.";
  const e3 = "The predictive coding network generates a vectorized encoding of the environment that supports vector navigation, where individual latent space units delineate localized, overlapping neighbourhoods in the environment.";
  const sources = makeEvidence(paper, [
    { citationKey: "E1", pageIndex: 0, quoteExact: e1 },
    { citationKey: "E2", pageIndex: 0, quoteExact: e2 },
    { citationKey: "E3", pageIndex: 0, quoteExact: e3 },
  ]);
  const template = [
    { id: "question", title: "研究问题", question: "论文试图回答的核心空间建图问题是什么？", claimIds: [] },
    { id: "method", title: "方法设计", question: "采用何种神经网络与预测编码机制构建认知地图？", claimIds: ["engineering_evaluation"] },
    { id: "findings", title: "关键发现", question: "模型学习到的内部表征具备哪些空间与导航性质？", claimIds: ["computational_benchmark"] },
    { id: "limitations", title: "适用边界", question: "当前实验设定与跨模态推广的边界是什么？", claimIds: [] },
  ] as const;
  const portrait = decodePaperPortrait({
    kind: "paper_portrait_v1",
    schemaVersion: 1,
    coverage: "预览默认样例：依据论文摘要整理，保留原文摘录依据；非实时 AI 生成。",
    claims: [
      {
        id: "original_research",
        dimension: "genre",
        label: "原创研究",
        description: "提出新的研究问题、方法或发现，并提供论证或研究材料。",
        certainty: "supported",
        evidence: [{ evidenceItemId: "E1", quote: e1 }],
      },
      {
        id: "engineering_evaluation",
        dimension: "mode",
        label: "工程构造与评测",
        description: "设计、构建并评价人工系统或方法；仅使用现成软件不足。",
        certainty: "supported",
        evidence: [{ evidenceItemId: "E2", quote: e2 }],
      },
      {
        id: "computational_benchmark",
        dimension: "paradigm",
        label: "计算模型构建与基准评测",
        description: "构建计算模型并使用明确数据集、指标与评测流程验证性能或可行性。",
        certainty: "supported",
        evidence: [{ evidenceItemId: "E3", quote: e3 }],
      },
    ],
    template: template.map(field => ({ ...field, claimIds: [...field.claimIds] })),
  }, { allowedEvidenceItemIds: new Set(["E1", "E2", "E3"]) });
  const readingFields = [
    {
      field: "question",
      status: "filled" as const,
      statements: [{
        id: "cogmap_question",
        text: "在缺乏显式坐标或距离测量的条件下，智能体能否仅凭感官输入自动构建环境的空间认知地图？",
        epistemicRole: "source_paraphrase" as const,
        evidenceItemIds: ["E1"],
        evidenceQuotes: [{ evidenceItemId: "E1", quote: e1 }],
      }],
    },
    {
      field: "method",
      status: "filled" as const,
      statements: [{
        id: "cogmap_method",
        text: "构建结合自注意力机制的卷积神经网络，让智能体在虚拟环境中执行下一帧视觉预测编码任务。",
        epistemicRole: "source_paraphrase" as const,
        evidenceItemIds: ["E2"],
        evidenceQuotes: [{ evidenceItemId: "E2", quote: e2 }],
      }],
    },
    {
      field: "findings",
      status: "filled" as const,
      statements: [{
        id: "cogmap_findings",
        text: "网络自发形成定量反映空间距离的向量化编码并支持向量导航，单个潜空间单元对应局部且重叠的环境邻域。",
        epistemicRole: "source_paraphrase" as const,
        evidenceItemIds: ["E3"],
        evidenceQuotes: [{ evidenceItemId: "E3", quote: e3 }],
      }],
    },
    {
      field: "limitations",
      status: "partial" as const,
      statements: [{
        id: "cogmap_limitations",
        text: "当前主要在虚拟视觉导航环境中验证，向听觉、触觉与语言等模态的推广仍有待进一步实证检验。",
        epistemicRole: "source_paraphrase" as const,
        evidenceItemIds: ["E1", "E2"],
        evidenceQuotes: [{ evidenceItemId: "E1", quote: e1 }],
      }],
    },
  ];
  return { paper, portrait, readingFields, sources };
}

function buildInteroceptiveAiBundle(paper: LiteratureItem): SeededPaperBundle {
  const e1 = "Here we focus on interoception—the process of monitoring and regulating internal bodily states to maintain internal homeostasis—which underwrites an organism’s survival.";
  const e2 = "Developing interoceptive AI requires abstracting internal states from their biological instantiation into functional and mathematical representations that are applicable to artificial systems.";
  const e3 = "Importantly, internal states can also function as universally available and intrinsically valuable contexts, serving as stable reference signals that modulate learning and behaviour under changing external environments.";
  const sources = makeEvidence(paper, [
    { citationKey: "E1", pageIndex: 0, quoteExact: e1 },
    { citationKey: "E2", pageIndex: 0, quoteExact: e2 },
    { citationKey: "E3", pageIndex: 0, quoteExact: e3 },
  ]);
  const template = [
    { id: "question", title: "核心命题", question: "文章如何界定内感受在自主适应智能体中的作用？", claimIds: [] },
    { id: "framework", title: "理论框架", question: "构建内感受 AI 需要哪些抽象与数学形式化步骤？", claimIds: ["conceptual_framework"] },
    { id: "mechanisms", title: "关键机制", question: "内部状态如何作为上下文调制学习与行为？", claimIds: ["conceptual_framework"] },
    { id: "outlook", title: "后续方向", question: "该视角融合了哪些跨学科理论并指向何种发展？", claimIds: [] },
  ] as const;
  const portrait = decodePaperPortrait({
    kind: "paper_portrait_v1",
    schemaVersion: 1,
    coverage: "预览默认样例：依据论文摘要整理，保留原文摘录依据；非实时 AI 生成。",
    claims: [
      {
        id: "perspective",
        dimension: "genre",
        label: "观点与视角",
        description: "提出概念框架、研究议程或跨学科综合观点。",
        certainty: "supported",
        evidence: [{ evidenceItemId: "E1", quote: e1 }],
      },
      {
        id: "conceptual_framework",
        dimension: "mode",
        label: "概念与理论建构",
        description: "建立抽象概念关系与理论框架以指导后续建模。",
        certainty: "supported",
        evidence: [{ evidenceItemId: "E2", quote: e2 }],
      },
      {
        id: "interdisciplinary_synthesis",
        dimension: "paradigm",
        label: "跨学科综合分析",
        description: "整合控制论、神经科学与强化学习视角提出统一解释。",
        certainty: "supported",
        evidence: [{ evidenceItemId: "E3", quote: e3 }],
      },
    ],
    template: template.map(field => ({ ...field, claimIds: [...field.claimIds] })),
  }, { allowedEvidenceItemIds: new Set(["E1", "E2", "E3"]) });
  const readingFields = [
    {
      field: "question",
      status: "filled" as const,
      statements: [{
        id: "intero_question",
        text: "通过引入监测与调节内部稳态的“内感受”机制，提升人工智能体在动态环境中的自主性与适应能力。",
        epistemicRole: "source_paraphrase" as const,
        evidenceItemIds: ["E1"],
        evidenceQuotes: [{ evidenceItemId: "E1", quote: e1 }],
      }],
    },
    {
      field: "framework",
      status: "filled" as const,
      statements: [{
        id: "intero_framework",
        text: "将内部状态从生物载体抽象为功能与数学表征，显式分解内外环境状态变量并形式化内部状态动力学。",
        epistemicRole: "source_paraphrase" as const,
        evidenceItemIds: ["E2"],
        evidenceQuotes: [{ evidenceItemId: "E2", quote: e2 }],
      }],
    },
    {
      field: "mechanisms",
      status: "filled" as const,
      statements: [{
        id: "intero_mechanisms",
        text: "内部状态可作为普遍可用且具有内在价值的上下文参考信号，在外部环境变化时持续调制学习与行为策略。",
        epistemicRole: "source_paraphrase" as const,
        evidenceItemIds: ["E3"],
        evidenceQuotes: [{ evidenceItemId: "E3", quote: e3 }],
      }],
    },
    {
      field: "outlook",
      status: "partial" as const,
      statements: [{
        id: "intero_outlook",
        text: "进一步融合神经调质等生物机制与控制论、强化学习及神经科学成果，支撑上下文依赖的自适应智能体。",
        epistemicRole: "source_paraphrase" as const,
        evidenceItemIds: ["E2", "E3"],
        evidenceQuotes: [{ evidenceItemId: "E3", quote: e3 }],
      }],
    },
  ];
  return { paper, portrait, readingFields, sources };
}

function buildSeededBundles(): readonly SeededPaperBundle[] {
  const bundles: SeededPaperBundle[] = [];
  for (const fixture of previewLiteratureFixtures) {
    const fileName = fixture.item.attachments[0]?.displayName;
    if (fileName === "vision-by-logic.pdf") bundles.push(buildVisionByLogicBundle(fixture.item));
    else if (fileName === "cognitive-maps.pdf") bundles.push(buildCognitiveMapsBundle(fixture.item));
    else if (fileName === "interoceptive-ai.pdf") bundles.push(buildInteroceptiveAiBundle(fixture.item));
  }
  return bundles;
}

/** Seed default portrait, reading template, structured reading, and evidence for preview sample papers once. */
export function seedPreviewStructuredResources(
  storage: Storage,
  state: {
    resources: StructuredResource[];
    versions: Record<string, StructuredResource>;
    sources?: Record<string, readonly AiEvidenceItem[]>;
    imported: string[];
  },
  put: (resource: StructuredResource) => void,
): void {
  if (storage.getItem(STRUCTURED_SEED_MARKER) === "1") return;
  for (const bundle of buildSeededBundles()) {
    const ownerId = bundle.paper.id;
    const findKind = (kind: StructuredResource["kind"]): StructuredResource | undefined =>
      state.resources.find(value => value.ownerId === ownerId && value.kind === kind);

    const existingTemplate = findKind("readingTemplate");
    const templateId = existingTemplate?.id ?? `preview-template-${ownerId}`;
    const templateContent = {
      kind: "reading_template_v1",
      schemaVersion: 1,
      name: "本文阅读模板",
      fields: bundle.portrait.template.map(({ claimIds: _, ...field }) => field),
    };
    const templateResource: StructuredResource = existingTemplate && existingTemplate.revision > 0
      ? existingTemplate
      : {
          id: templateId,
          kind: "readingTemplate",
          ownerId,
          sourceUri: `source://library/${ownerId}/${templateId}`,
          title: "本文阅读模板",
          revision: 1,
          content: templateContent,
          reviewBaseline: templateContent,
          pendingFieldIds: [],
          reviewedFieldIds: [],
        };
    if (!existingTemplate || existingTemplate.revision === 0) put(templateResource);

    const existingPortrait = findKind("portrait");
    const portraitId = existingPortrait?.id ?? `preview-portrait-${ownerId}`;
    if (!existingPortrait || existingPortrait.revision === 0) {
      put({
        id: portraitId,
        kind: "portrait",
        ownerId,
        sourceUri: `source://library/${ownerId}/${portraitId}`,
        title: "文献画像",
        revision: 1,
        content: bundle.portrait,
        reviewBaseline: bundle.portrait,
        pendingFieldIds: [],
        reviewedFieldIds: [],
      });
    }

    const existingReading = findKind("structuredReading");
    const readingId = existingReading?.id ?? `preview-reading-${ownerId}`;
    if (!existingReading || existingReading.revision === 0) {
      const readingContent = {
        kind: "paper_overview_unit_v1",
        schemaVersion: 1,
        profileId: "paper_template_v1",
        paperTemplate: {
          templateResourceId: templateResource.id,
          templateResourceRevision: templateResource.revision,
          fields: bundle.portrait.template,
        },
        fields: bundle.readingFields,
      };
      put({
        id: readingId,
        kind: "structuredReading",
        ownerId,
        sourceUri: `source://library/${ownerId}/${readingId}`,
        title: "结构化阅读记录",
        revision: 1,
        content: readingContent,
        reviewBaseline: readingContent,
        pendingFieldIds: [],
        reviewedFieldIds: [],
        templateRef: { resourceId: templateResource.id, revision: templateResource.revision },
      });
    }

    state.sources ??= {};
    state.sources[portraitId] ??= structuredClone(bundle.sources);
    state.sources[readingId] ??= structuredClone(bundle.sources);
    if (!state.imported.includes(ownerId)) state.imported.push(ownerId);
  }
  storage.setItem(STRUCTURED_SEED_MARKER, "1");
}

function buildSeededReferences(): readonly ReferenceRecord[] {
  const visionId = "10000000-0000-4000-8000-000000000004";
  const cogMapId = "10000000-0000-4000-8000-000000000006";
  const interoId = "10000000-0000-4000-8000-000000000008";
  return [
    {
      id: "preview-ref-vision-1",
      citingPaperId: visionId,
      sourceAnchorId: "preview-ref-anchor:vision:1",
      rawText: "Wang, P. (2013). Non-Axiomatic Logic: A Model of Intelligent Reasoning. World Scientific. https://doi.org/10.1142/8665",
      fields: [
        { name: "title", value: "Non-Axiomatic Logic: A Model of Intelligent Reasoning", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "authors", value: "Pei Wang", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "year", value: "2013", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "doi", value: "10.1142/8665", sourceKind: "external_metadata", confirmedByUser: true },
      ],
      parseState: "parsed",
      identityState: "verified_external",
      semanticState: "reviewed",
      usageKind: "uses_method",
      usageSummary: "采用非公理逻辑（NAL）的真值表示与修正规则作为视觉概念推理与证据累积的核心形式框架。",
      usageAnchorId: "preview-ref-usage:vision:1",
      provenanceKind: "human_original",
      revision: 1,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "preview-ref-vision-2",
      citingPaperId: visionId,
      sourceAnchorId: "preview-ref-anchor:vision:2",
      rawText: "Wang, P., & Hammer, P. (2018). Assumptions of Decision-Making Models in AGI. In Artificial General Intelligence (AGI 2018), LNAI 10999, pp. 197–207.",
      fields: [
        { name: "title", value: "Assumptions of Decision-Making Models in AGI", sourceKind: "reference_text", confirmedByUser: true },
        { name: "authors", value: "Pei Wang; Patrick Hammer", sourceKind: "reference_text", confirmedByUser: true },
        { name: "year", value: "2018", sourceKind: "reference_text", confirmedByUser: true },
      ],
      parseState: "parsed",
      identityState: "verified_external",
      semanticState: "reviewed",
      usageKind: "background",
      usageSummary: "提出通用人工智能感知应满足主观、主动与统一原则，用以反思当前 CCN 被动扫描的局限。",
      usageAnchorId: "preview-ref-usage:vision:2",
      provenanceKind: "human_original",
      revision: 1,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "preview-ref-vision-3",
      citingPaperId: visionId,
      sourceAnchorId: "preview-ref-anchor:vision:3",
      rawText: "LeCun, Y., Bottou, L., Bengio, Y., & Haffner, P. (1998). Gradient-based learning applied to document recognition. Proceedings of the IEEE, 86(11), 2278–2324.",
      fields: [
        { name: "title", value: "Gradient-based learning applied to document recognition", sourceKind: "reference_text", confirmedByUser: false },
        { name: "authors", value: "Yann LeCun; Léon Bottou; Yoshua Bengio; Patrick Haffner", sourceKind: "reference_text", confirmedByUser: false },
        { name: "year", value: "1998", sourceKind: "reference_text", confirmedByUser: false },
        { name: "doi", value: "10.1109/5.726791", sourceKind: "reference_text", confirmedByUser: false },
      ],
      parseState: "parsed",
      identityState: "unverified",
      semanticState: "unreviewed",
      usageSummary: "",
      provenanceKind: "human_original",
      revision: 1,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "preview-ref-cogmap-1",
      citingPaperId: cogMapId,
      sourceAnchorId: "preview-ref-anchor:cogmap:1",
      rawText: "Tolman, E. C. (1948). Cognitive maps in rats and men. Psychological Review, 55(4), 189–208. https://doi.org/10.1037/h0061626",
      fields: [
        { name: "title", value: "Cognitive maps in rats and men", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "authors", value: "Edward C. Tolman", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "year", value: "1948", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "doi", value: "10.1037/h0061626", sourceKind: "external_metadata", confirmedByUser: true },
      ],
      parseState: "parsed",
      identityState: "verified_external",
      semanticState: "reviewed",
      usageKind: "background",
      usageSummary: "奠定认知地图理论基础，说明生物体可在内部组织环境空间关系以支持灵活导航。",
      usageAnchorId: "preview-ref-usage:cogmap:1",
      provenanceKind: "human_original",
      revision: 1,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "preview-ref-cogmap-2",
      citingPaperId: cogMapId,
      sourceAnchorId: "preview-ref-anchor:cogmap:2",
      rawText: "Rao, R. P. N., & Ballard, D. H. (1999). Predictive coding in the visual cortex: a functional interpretation of some extra-classical receptive-field effects. Nature Neuroscience, 2(1), 79–87.",
      fields: [
        { name: "title", value: "Predictive coding in the visual cortex: a functional interpretation of some extra-classical receptive-field effects", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "authors", value: "Rajesh P. N. Rao; Dana H. Ballard", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "year", value: "1999", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "doi", value: "10.1038/4580", sourceKind: "external_metadata", confirmedByUser: true },
      ],
      parseState: "parsed",
      identityState: "verified_external",
      semanticState: "reviewed",
      usageKind: "uses_method",
      usageSummary: "借鉴视觉皮层预测编码思想，以下一帧视觉预测驱动空间表征的自发涌现。",
      usageAnchorId: "preview-ref-usage:cogmap:2",
      provenanceKind: "human_original",
      revision: 1,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "preview-ref-intero-1",
      citingPaperId: interoId,
      sourceAnchorId: "preview-ref-anchor:intero:1",
      rawText: "Craig, A. D. (2002). How do you feel? Interoception: the sense of the physiological condition of the body. Nature Reviews Neuroscience, 3(8), 655–666.",
      fields: [
        { name: "title", value: "How do you feel? Interoception: the sense of the physiological condition of the body", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "authors", value: "A. D. Craig", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "year", value: "2002", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "doi", value: "10.1038/nrn894", sourceKind: "external_metadata", confirmedByUser: true },
      ],
      parseState: "parsed",
      identityState: "verified_external",
      semanticState: "reviewed",
      usageKind: "background",
      usageSummary: "界定内感受为对机体内在生理状态的感知与稳态调节，是全文概念抽象的神经科学起点。",
      usageAnchorId: "preview-ref-usage:intero:1",
      provenanceKind: "human_original",
      revision: 1,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
    {
      id: "preview-ref-intero-2",
      citingPaperId: interoId,
      sourceAnchorId: "preview-ref-anchor:intero:2",
      rawText: "Friston, K. (2010). The free-energy principle: a unified brain theory? Nature Reviews Neuroscience, 11(2), 127–138.",
      fields: [
        { name: "title", value: "The free-energy principle: a unified brain theory?", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "authors", value: "Karl Friston", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "year", value: "2010", sourceKind: "external_metadata", confirmedByUser: true },
        { name: "doi", value: "10.1038/nrn2787", sourceKind: "external_metadata", confirmedByUser: true },
      ],
      parseState: "parsed",
      identityState: "verified_external",
      semanticState: "reviewed",
      usageKind: "extends",
      usageSummary: "将自由能原理与主动推断视角拓展至内感受状态变量的形式化与自适应控制。",
      usageAnchorId: "preview-ref-usage:intero:2",
      provenanceKind: "human_original",
      revision: 1,
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP,
    },
  ];
}

/** Seed default reference records for preview sample papers once, preserving user edits. */
export function seedPreviewReferenceRecords(storage: Storage): void {
  if (storage.getItem(REFERENCE_SEED_MARKER) === "1") return;
  const raw = storage.getItem(REFERENCE_STORAGE_KEY);
  let existing: readonly ReferenceRecord[] = [];
  if (raw !== null) {
    try {
      existing = decodeReferenceRecords(JSON.parse(raw)) ?? [];
    } catch {
      existing = [];
    }
  }
  const existingIds = new Set(existing.map(record => record.id));
  const additions = buildSeededReferences().filter(record => !existingIds.has(record.id));
  const merged = [...existing, ...additions];
  if (decodeReferenceRecords(merged) === undefined) {
    throw new Error("预览默认参考文献数据校验失败");
  }
  storage.setItem(REFERENCE_STORAGE_KEY, JSON.stringify(merged));
  storage.setItem(REFERENCE_SEED_MARKER, "1");
}
