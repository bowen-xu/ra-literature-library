import {
  dictionaryEditDistance,
  isDictionaryQuery,
  normalizeDictionaryQuery,
  type DictionaryEntry,
  type DictionaryGateway,
  type DictionaryResult,
  type WordExplanation,
  type WordExplanationGateway,
  type WordExplanationRequest,
  type WordFollowUpReply,
  type WordFollowUpRequest,
} from "@research-assistant/core/dictionary";

const MOCK_PROVIDER_ID = "preview-mock";
const MOCK_MODEL_ID = "preview-reader-v1";

interface CuratedEntry {
  readonly word: string;
  readonly phonetic: string;
  readonly translation: string;
  readonly definition: string;
  readonly exchange: string;
  readonly shortGloss: string;
  readonly domainNote: string;
}

const CURATED_ENTRIES: readonly CuratedEntry[] = [
  {
    word: "consciousness",
    phonetic: "ˈkɒnʃəsnəs",
    translation: "n. 意识；觉察；知觉状态",
    definition: "n. The state of being aware of and responsive to one's internal states and surroundings.\nExample: Theories of consciousness debate how subjective awareness arises from neural computation.",
    exchange: "",
    shortGloss: "意识；主观觉察",
    domainNote: "在认知科学与人工智能文献中，通常指主体对自身状态或外部环境的主观体验与高阶觉察。",
  },
  {
    word: "inference",
    phonetic: "ˈɪnfərəns",
    translation: "n. 推理；推断；贝叶斯推断",
    definition: "n. A conclusion or posterior estimate reached on the basis of evidence and reasoning.\nExample: Predictive processing frames perception as probabilistic inference over hidden causes.",
    exchange: "s:inferences",
    shortGloss: "推理；推断",
    domainNote: "在计算神经科学与机器学习语境下，常指依据观测证据反推潜在原因或隐藏状态的概率推断过程。",
  },
  {
    word: "logic",
    phonetic: "ˈlɒdʒɪk",
    translation: "n. 逻辑；逻辑学；推理规则",
    definition: "n. Formal principles of valid reasoning and structured relational inference.\nExample: Vision by logic combines perceptual representations with symbolic logical rules.",
    exchange: "s:logics",
    shortGloss: "逻辑；形式推理",
    domainNote: "在符号与神经符号视觉研究中，常指可组合、可验证的关系约束与形式推理规则。",
  },
  {
    word: "perception",
    phonetic: "pəˈsepʃn",
    translation: "n. 感知；知觉；洞察力",
    definition: "n. The organization, identification, and interpretation of sensory information.\nExample: Active perception integrates top-down priors with bottom-up sensory signals.",
    exchange: "s:perceptions",
    shortGloss: "感知；知觉",
    domainNote: "指系统对视觉或其他感官输入进行组织、解释并形成内部表征的过程。",
  },
  {
    word: "recognition",
    phonetic: "ˌrekəɡˈnɪʃn",
    translation: "n. 识别；辨认；认知",
    definition: "n. Identification of an object, pattern, or concept from prior encounters or learned representations.\nExample: Object recognition benefits from relational structure when scenes are occluded.",
    exchange: "",
    shortGloss: "识别；辨认",
    domainNote: "在计算机视觉语境下通常指将输入图像或特征归类为已知物体、类别或结构模式。",
  },
  {
    word: "predictive",
    phonetic: "prɪˈdɪktɪv",
    translation: "adj. 预测性的；预言的；前瞻性的",
    definition: "adj. Relating to or having the power to forecast future states or sensory inputs.\nExample: Predictive coding minimizes the error between expected and observed sensory signals.",
    exchange: "0:predict",
    shortGloss: "预测性的",
    domainNote: "常见于 predictive processing / predictive coding，强调大脑或模型持续生成自上而下的预期并与误差比对。",
  },
  {
    word: "interoception",
    phonetic: "ˌɪntərəʊˈsepʃn",
    translation: "n. 内感受；体内状态感知",
    definition: "n. The perception and integration of internal bodily signals such as heartbeat, respiration, and homeostasis.\nExample: Interoception provides a physiological grounding for affect and adaptive decision-making.",
    exchange: "",
    shortGloss: "内感受（体内状态感知）",
    domainNote: "神经科学与具身智能核心术语，指有机体对心率、代谢、稳态偏差等内部生理信号的感知与调控。",
  },
  {
    word: "interoceptive",
    phonetic: "ˌɪntərəʊˈseptɪv",
    translation: "adj. 内感受的；体内信号感知的",
    definition: "adj. Pertaining to sensory signals originating from inside the body.\nExample: Interoceptive AI models internal resource constraints alongside external task goals.",
    exchange: "0:interoception",
    shortGloss: "内感受的",
    domainNote: "修饰与体内稳态及内部生理信号相关的感知、预测或控制机制。",
  },
  {
    word: "visual",
    phonetic: "ˈvɪʒuəl",
    translation: "adj. 视觉的；可视的\nn. 视觉资料；图像",
    definition: "adj. Relating to seeing or sight; processed from optical or image inputs.\nExample: Visual reasoning requires binding local features into coherent relational concepts.",
    exchange: "s:visuals",
    shortGloss: "视觉的",
    domainNote: "指与图像输入、视觉皮层加工或空间外观特征直接相关的表征与任务。",
  },
  {
    word: "vision",
    phonetic: "ˈvɪʒn",
    translation: "n. 视觉；视力；计算机视觉",
    definition: "n. The faculty or computational process of interpreting visual scenes from images.\nExample: Vision systems increasingly pair neural perception with structured reasoning.",
    exchange: "s:visions",
    shortGloss: "视觉；计算机视觉",
    domainNote: "既可指生物视觉能力，也常指计算机视觉领域中从图像理解场景与结构的任务。",
  },
  {
    word: "concept",
    phonetic: "ˈkɒnsept",
    translation: "n. 概念；观念；抽象范畴",
    definition: "n. An abstract mental or computational unit capturing shared properties and relations.\nExample: Structured concepts enable systematic generalization across novel visual scenes.",
    exchange: "s:concepts",
    shortGloss: "概念；抽象范畴",
    domainNote: "在认知与表征学习中指跨样本复用、具备组合语义的抽象单元。",
  },
  {
    word: "network",
    phonetic: "ˈnetwɜːk",
    translation: "n. 网络；神经网络；关系网",
    definition: "n. An interconnected system of nodes, units, or parameterized layers.\nExample: Deep neural networks extract hierarchical features directly from raw sensory inputs.",
    exchange: "s:networks/p:networked/d:networked/i:networking",
    shortGloss: "网络；神经网络",
    domainNote: "在本文中多指神经网络架构或由节点与关系构成的图/语义网络。",
  },
  {
    word: "model",
    phonetic: "ˈmɒdl",
    translation: "n. 模型；范式\nv. 建模；模拟",
    definition: "n. A mathematical, computational, or conceptual representation of a system or process.\nExample: Generative models capture how latent variables produce observable data.",
    exchange: "s:models/p:modeled/d:modeled/i:modeling",
    shortGloss: "模型；建模",
    domainNote: "指对认知过程、环境动态或数据分布进行形式化描述与计算拟合的系统。",
  },
  {
    word: "evidence",
    phonetic: "ˈevɪdəns",
    translation: "n. 证据；依据；实证支持",
    definition: "n. Empirical observations or quantitative findings that support or refute a hypothesis.\nExample: Behavioral and neural evidence converges on a shared map-like relational code.",
    exchange: "p:evidenced/d:evidenced/i:evidencing",
    shortGloss: "证据；实证依据",
    domainNote: "在论文论证中指实验数据、神经记录或对照结果对某一假设的支持力度。",
  },
  {
    word: "cognitive",
    phonetic: "ˈkɒɡnətɪv",
    translation: "adj. 认知的；认识过程的",
    definition: "adj. Relating to mental processes of perception, memory, reasoning, and decision-making.\nExample: Cognitive maps organize both spatial locations and abstract conceptual relations.",
    exchange: "",
    shortGloss: "认知的",
    domainNote: "修饰涉及信息加工、记忆组织、推理规划等心智或智能体内部机制的概念。",
  },
  {
    word: "map",
    phonetic: "mæp",
    translation: "n. 地图；映射；认知图谱\nv. 映射；绘制图谱",
    definition: "n. A structured representation preserving spatial or relational geometry between states.\nExample: Hippocampal circuits encode a cognitive map supporting flexible navigation.",
    exchange: "s:maps/p:mapped/d:mapped/i:mapping",
    shortGloss: "图谱；映射",
    domainNote: "在认知地图研究中不仅指物理空间地图，也泛指保留拓扑与关系结构的抽象状态空间表征。",
  },
  {
    word: "representation",
    phonetic: "ˌreprɪzenˈteɪʃn",
    translation: "n. 表征；表示；内部编码",
    definition: "n. An internal encoding that stands for external objects, states, or abstract relations.\nExample: Factorized representations separate structural relations from sensory specifics.",
    exchange: "s:representations/0:represent",
    shortGloss: "表征；内部编码",
    domainNote: "人工智能与神经科学核心概念，指系统在向量、图或符号空间中对外部世界结构的编码方式。",
  },
  {
    word: "reasoning",
    phonetic: "ˈriːzənɪŋ",
    translation: "n. 推理；论证；理性思考",
    definition: "n. The process of deriving new conclusions or plans from premises and structured knowledge.\nExample: Compositional reasoning allows agents to solve tasks never seen during training.",
    exchange: "0:reason",
    shortGloss: "推理；逻辑推演",
    domainNote: "强调基于规则、关系或内部世界模型进行多步推演，而非单纯的表面模式匹配。",
  },
  {
    word: "semantic",
    phonetic: "sɪˈmæntɪk",
    translation: "adj. 语义的；含义相关的",
    definition: "adj. Relating to meaning in language, symbols, or structured conceptual spaces.\nExample: Semantic relations link entities beyond their low-level perceptual similarity.",
    exchange: "",
    shortGloss: "语义的",
    domainNote: "指关注概念含义、指称关系或高层解释，区别于纯句法或低层像素特征。",
  },
  {
    word: "spatial",
    phonetic: "ˈspeɪʃl",
    translation: "adj. 空间的；空间关系的",
    definition: "adj. Relating to position, geometry, distance, and layout in space.\nExample: Spatial navigation relies on grid and place cells to track self-location.",
    exchange: "",
    shortGloss: "空间的",
    domainNote: "用于描述位置、几何布局或二维/三维拓扑结构相关的计算与表征。",
  },
  {
    word: "navigation",
    phonetic: "ˌnævɪˈɡeɪʃn",
    translation: "n. 导航；路径规划；空间穿行",
    definition: "n. The process of planning and following trajectories through physical or abstract state spaces.\nExample: Goal-directed navigation exploits shortcuts inferred from a cognitive map.",
    exchange: "0:navigate",
    shortGloss: "导航；路径规划",
    domainNote: "既指物理环境中的寻路，也常被推广为在抽象概念或状态空间中寻找捷径与目标路径。",
  },
  {
    word: "memory",
    phonetic: "ˈmeməri",
    translation: "n. 记忆；存储；情景记忆",
    definition: "n. The encoding, retention, and retrieval of past experiences or learned structure.\nExample: Episodic memory binds events to their spatial and temporal context.",
    exchange: "s:memories",
    shortGloss: "记忆；存储机制",
    domainNote: "在神经与计算模型中常区分工作记忆、情景记忆与语义记忆，用于支持跨时间步推理。",
  },
  {
    word: "attention",
    phonetic: "əˈtenʃn",
    translation: "n. 注意力；注意机制；关注",
    definition: "n. Selective allocation of cognitive or computational resources to salient inputs.\nExample: Attention weights dynamically route information across relevant tokens or regions.",
    exchange: "",
    shortGloss: "注意力；注意机制",
    domainNote: "既可指认知心理学中的选择性注意，也常指深度模型中动态加权聚合上下文信息的机制。",
  },
  {
    word: "learning",
    phonetic: "ˈlɜːnɪŋ",
    translation: "n. 学习；机器学习；习得过程",
    definition: "n. The acquisition or updating of knowledge, parameters, or policies from experience.\nExample: Self-supervised learning discovers structure without explicit external labels.",
    exchange: "0:learn",
    shortGloss: "学习；参数习得",
    domainNote: "指系统依据观测数据、反馈信号或交互经验更新内部表征与行为策略的过程。",
  },
  {
    word: "neural",
    phonetic: "ˈnjʊərəl",
    translation: "adj. 神经的；神经网络的",
    definition: "adj. Relating to biological neurons or artificial neural network models.\nExample: Neural representations can be aligned with symbolic constraints during training.",
    exchange: "",
    shortGloss: "神经的；神经网络的",
    domainNote: "在跨学科论文中可指生物神经环路，也可指连续参数化的深度神经网络模块。",
  },
  {
    word: "computation",
    phonetic: "ˌkɒmpjuˈteɪʃn",
    translation: "n. 计算；信息处理过程",
    definition: "n. Systematic transformation of representations according to well-defined rules or algorithms.\nExample: Cortical circuits implement probabilistic computation over structured variables.",
    exchange: "s:computations/0:compute",
    shortGloss: "计算；信息加工",
    domainNote: "强调用可形式化的信息处理操作来刻画大脑或智能系统的内部机制。",
  },
  {
    word: "algorithm",
    phonetic: "ˈælɡərɪðəm",
    translation: "n. 算法；计算流程",
    definition: "n. A finite sequence of explicit instructions for solving a computational problem.\nExample: Message-passing algorithms perform approximate inference on factor graphs.",
    exchange: "s:algorithms",
    shortGloss: "算法",
    domainNote: "指将理论目标转化为可执行步骤的具体求解或更新过程。",
  },
  {
    word: "hypothesis",
    phonetic: "haɪˈpɒθəsɪs",
    translation: "n. 假设；假说；待检验命题",
    definition: "n. A testable scientific proposition explaining an observed phenomenon.\nExample: The cognitive map hypothesis predicts generalization to novel relational trajectories.",
    exchange: "s:hypotheses",
    shortGloss: "假设；科学假说",
    domainNote: "指论文提出或检验的核心理论主张，通常需要实验或消融分析提供实证支持。",
  },
  {
    word: "framework",
    phonetic: "ˈfreɪmwɜːk",
    translation: "n. 框架；理论体系；架构方案",
    definition: "n. An overarching conceptual or software structure organizing components and principles.\nExample: The proposed framework unifies perception, memory, and logical inference.",
    exchange: "s:frameworks",
    shortGloss: "框架；体系结构",
    domainNote: "用于统称作者提出的整体理论视角、方法范式或模块化系统设计。",
  },
  {
    word: "architecture",
    phonetic: "ˈɑːkɪtektʃə(r)",
    translation: "n. 架构；网络结构；系统设计",
    definition: "n. The structural organization of modules, layers, and information pathways in a system.\nExample: Modular architectures separate relational structure from sensory encoding.",
    exchange: "s:architectures",
    shortGloss: "架构；结构设计",
    domainNote: "常指神经网络或智能体各功能模块之间的组织方式与信息流拓扑。",
  },
  {
    word: "mechanism",
    phonetic: "ˈmekənɪzəm",
    translation: "n. 机制；机理；运作方式",
    definition: "n. A causal process or interacting set of components that produces a behavior or effect.\nExample: Homeostatic mechanisms regulate internal variables within viable bounds.",
    exchange: "s:mechanisms",
    shortGloss: "机制；内在机理",
    domainNote: "强调现象背后可解释的因果过程或具体实现部件。",
  },
  {
    word: "bayesian",
    phonetic: "ˈbeɪziən",
    translation: "adj. 贝叶斯的；基于先验概率更新的",
    definition: "adj. Relating to statistical inference that updates prior beliefs with new likelihood evidence.\nExample: Bayesian inference balances prior expectations against noisy sensory measurements.",
    exchange: "",
    shortGloss: "贝叶斯的",
    domainNote: "指遵循贝叶斯定理、结合先验分布与观测似然进行不确定性推断的方法。",
  },
  {
    word: "symbolic",
    phonetic: "sɪmˈbɒlɪk",
    translation: "adj. 符号的；离散符号表征的",
    definition: "adj. Using discrete symbols and explicit rules to represent objects and relations.\nExample: Neuro-symbolic systems pair continuous perception with discrete symbolic logic.",
    exchange: "",
    shortGloss: "符号的；符号化的",
    domainNote: "与亚符号/连续向量表征相对，强调离散符号、显式变量绑定和可解释逻辑规则。",
  },
  {
    word: "abstract",
    phonetic: "ˈæbstrækt",
    translation: "adj. 抽象的；概念性的\nn. 摘要",
    definition: "adj. Detached from concrete sensory particulars to capture general structure.\nn. A concise summary of a research article.",
    exchange: "s:abstracts",
    shortGloss: "抽象的；摘要",
    domainNote: "作形容词时指抽离具体感官细节、保留高层关系不变性；作名词时指论文摘要。",
  },
  {
    word: "generalization",
    phonetic: "ˌdʒenrəlaɪˈzeɪʃn",
    translation: "n. 泛化；推广能力；概括",
    definition: "n. The ability to apply learned knowledge or rules to unseen examples or novel domains.\nExample: Structural representations support zero-shot generalization to new layouts.",
    exchange: "s:generalizations/0:generalize",
    shortGloss: "泛化能力",
    domainNote: "衡量模型或智能体在超出训练分布的新场景、新组合下维持有效表现的关键指标。",
  },
  {
    word: "embodied",
    phonetic: "ɪmˈbɒdid",
    translation: "adj. 具身的；依托身体交互的",
    definition: "adj. Grounded in a physical or simulated body interacting continuously with an environment.\nExample: Embodied agents couple sensory-motor loops with internal homeostatic regulation.",
    exchange: "0:embody",
    shortGloss: "具身的",
    domainNote: "强调智能并非脱离身体的纯符号运算，而是根植于感知-行动闭环与自身生理/物理约束。",
  },
  {
    word: "homeostasis",
    phonetic: "ˌhəʊmiəʊˈsteɪsɪs",
    translation: "n. 体内稳态；自稳态调节",
    definition: "n. The maintenance of stable internal physiological conditions despite external fluctuations.\nExample: Homeostasis provides intrinsic drives for adaptive behavior in interoceptive AI.",
    exchange: "",
    shortGloss: "稳态；体内平衡",
    domainNote: "生物学与具身智能核心概念，指系统将关键内部变量维持在可存活区间内的动态平衡过程。",
  },
  {
    word: "uncertainty",
    phonetic: "ʌnˈsɜːtnti",
    translation: "n. 不确定性；置信度缺失",
    definition: "n. Lack of complete certainty regarding hidden states, observations, or model parameters.\nExample: Calibrated uncertainty guides exploration and precision-weighted inference.",
    exchange: "s:uncertainties",
    shortGloss: "不确定性",
    domainNote: "在概率建模与认知推断中常区分为偶然不确定性与认知不确定性，用于调节信息权重。",
  },
  {
    word: "hierarchy",
    phonetic: "ˈhaɪərɑːki",
    translation: "n. 层级结构；层次体系",
    definition: "n. A multi-level organization in which higher levels abstract over lower-level elements.\nExample: Visual cortex processes scenes across a hierarchy from edges to objects.",
    exchange: "s:hierarchies",
    shortGloss: "层级结构",
    domainNote: "指从低层局部信号逐级抽象到高层语义或全局规划的多层组织形式。",
  },
  {
    word: "structure",
    phonetic: "ˈstrʌktʃə(r)",
    translation: "n. 结构；构造；关系组织",
    definition: "n. The arrangement and relations among constituent parts of a system or problem.\nExample: Exploiting relational structure reduces sample complexity in visual reasoning.",
    exchange: "s:structures/p:structured/d:structured/i:structuring",
    shortGloss: "结构；关系组织",
    domainNote: "强调对象之间的稳定组织规律与拓扑关系，是实现组合泛化的重要基础。",
  },
  {
    word: "context",
    phonetic: "ˈkɒntekst",
    translation: "n. 上下文；语境；背景条件",
    definition: "n. Surrounding information or situational conditions that disambiguate meaning or behavior.\nExample: Context modulates how identical sensory cues are interpreted by the agent.",
    exchange: "s:contexts",
    shortGloss: "上下文；语境",
    domainNote: "指影响当前词义、视觉解释或决策策略的周边信息与任务背景。",
  },
  {
    word: "theory",
    phonetic: "ˈθɪəri",
    translation: "n. 理论；学说；原理",
    definition: "n. A coherent system of principles explaining a broad class of empirical phenomena.\nExample: Information theory quantifies uncertainty reduction during sensory inference.",
    exchange: "s:theories",
    shortGloss: "理论；学说",
    domainNote: "指具有系统解释力和可推演预测能力的科学原理框架。",
  },
  {
    word: "experiment",
    phonetic: "ɪkˈsperɪmənt",
    translation: "n. 实验；试验\nv. 进行实验",
    definition: "n. A controlled empirical procedure conducted to test a hypothesis or evaluate a method.\nExample: Controlled experiments isolate the contribution of logical constraints.",
    exchange: "s:experiments/p:experimented/d:experimented/i:experimenting",
    shortGloss: "实验；对照试验",
    domainNote: "指为验证研究假设或评估模型性能而设计的可重复实证测试。",
  },
  {
    word: "benchmark",
    phonetic: "ˈbentʃmɑːk",
    translation: "n. 基准测试；评估标准",
    definition: "n. A standardized task suite or dataset used to compare system performance.\nExample: The model achieves strong generalization on compositional reasoning benchmarks.",
    exchange: "s:benchmarks",
    shortGloss: "基准测试；评测集",
    domainNote: "指学术界用于横向比较不同算法与模型能力的标准任务集或指标体系。",
  },
  {
    word: "prediction",
    phonetic: "prɪˈdɪkʃn",
    translation: "n. 预测；预言；预测值",
    definition: "n. A forecast of upcoming observations, outcomes, or latent state transitions.\nExample: Prediction errors drive synaptic plasticity and model refinement.",
    exchange: "s:predictions/0:predict",
    shortGloss: "预测；预期输出",
    domainNote: "在预测加工与机器学习中指模型对未知观测或未来状态生成的预期估计。",
  },
  {
    word: "agent",
    phonetic: "ˈeɪdʒənt",
    translation: "n. 智能体；主体；行动者",
    definition: "n. An autonomous entity that perceives an environment and acts to achieve goals.\nExample: Embodied agents balance external rewards with internal homeostatic needs.",
    exchange: "s:agents",
    shortGloss: "智能体；行动主体",
    domainNote: "指能够感知环境状态、维护内部目标并自主选择动作的计算或生物实体。",
  },
  {
    word: "hippocampus",
    phonetic: "ˌhɪpəˈkæmpəs",
    translation: "n. 海马体（大脑记忆与空间导航结构）",
    definition: "n. A medial temporal lobe brain structure central to episodic memory and cognitive maps.\nExample: The hippocampus encodes relational structures that generalize across environments.",
    exchange: "s:hippocampi",
    shortGloss: "海马体",
    domainNote: "神经科学关键脑区，广泛认为与空间定位、情景记忆及抽象认知地图编码密切相关。",
  },
  {
    word: "emotion",
    phonetic: "ɪˈməʊʃn",
    translation: "n. 情绪；情感状态",
    definition: "n. An affective state integrating interoceptive signals, appraisal, and action readiness.\nExample: Interoceptive theories view emotion as inference over bodily and contextual states.",
    exchange: "s:emotions",
    shortGloss: "情绪；情感",
    domainNote: "在认知与内感受研究中常被视为大脑整合体内生理变化与外部情境后的状态评估。",
  },
];

const LEXICON = new Map<string, CuratedEntry>(
  CURATED_ENTRIES.map(entry => [entry.word.toLowerCase(), entry]),
);

const FORM_TO_LEMMA = new Map<string, string>();
for (const entry of CURATED_ENTRIES) {
  for (const part of entry.exchange.split("/")) {
    const colon = part.indexOf(":");
    if (colon <= 0) continue;
    const code = part.slice(0, colon);
    const form = part.slice(colon + 1).toLowerCase();
    if (!form) continue;
    if (code === "0") {
      if (!LEXICON.has(form)) continue;
    } else if (!LEXICON.has(form) && !FORM_TO_LEMMA.has(form)) {
      FORM_TO_LEMMA.set(form, entry.word.toLowerCase());
    }
  }
}

function toDictionaryEntry(entry: CuratedEntry): DictionaryEntry {
  return {
    word: entry.word,
    phonetic: entry.phonetic,
    translation: entry.translation,
    definition: entry.definition,
    exchange: entry.exchange,
  };
}

function resolveCuratedEntry(query: string): CuratedEntry | undefined {
  const direct = LEXICON.get(query);
  if (direct) return direct;
  const mapped = FORM_TO_LEMMA.get(query);
  if (mapped) return LEXICON.get(mapped);

  const candidates: string[] = [];
  if (query.endsWith("ies") && query.length > 4) candidates.push(`${query.slice(0, -3)}y`);
  if (query.endsWith("es") && query.length > 3) candidates.push(query.slice(0, -2));
  if (query.endsWith("s") && query.length > 2) candidates.push(query.slice(0, -1));
  if (query.endsWith("ied") && query.length > 4) candidates.push(`${query.slice(0, -3)}y`);
  if (query.endsWith("ed") && query.length > 3) {
    candidates.push(query.slice(0, -2), query.slice(0, -1));
  }
  if (query.endsWith("ing") && query.length > 4) {
    const stem = query.slice(0, -3);
    candidates.push(stem, `${stem}e`);
    if (stem.length > 2 && stem.at(-1) === stem.at(-2)) candidates.push(stem.slice(0, -1));
  }
  if (query.endsWith("ly") && query.length > 4) candidates.push(query.slice(0, -2));
  if (query.endsWith("al") && query.length > 4) candidates.push(query.slice(0, -2));

  for (const candidate of candidates) {
    const hit = LEXICON.get(candidate);
    if (hit) return hit;
  }
  return undefined;
}

function buildSuggestions(
  query: string,
  matchedWords: ReadonlySet<string>,
  maximum: number,
): NonNullable<DictionaryResult["suggestions"]> {
  if (!/^[a-z]{3,32}$/.test(query)) return [];
  const limit = query.length >= 7 ? 2 : 1;
  const ranked: { word: string; distance: number }[] = [];
  for (const entry of CURATED_ENTRIES) {
    const candidate = entry.word.toLowerCase();
    if (candidate === query || matchedWords.has(candidate)) continue;
    const distance = dictionaryEditDistance(query, candidate, limit);
    if (distance <= limit) ranked.push({ word: entry.word, distance });
  }
  ranked.sort((a, b) => a.distance - b.distance || a.word.localeCompare(b.word, "en"));
  return ranked.slice(0, maximum).map(item => ({ word: item.word, kind: "spelling" as const }));
}

function buildFallbackEntry(query: string): DictionaryEntry {
  const isPhrase = query.includes(" ");
  return {
    word: query,
    phonetic: isPhrase ? "" : query,
    translation: isPhrase
      ? `phr. “${query}”（预览离线词典示例短语释义）`
      : `n./v. “${query}”（预览离线词典示例释义，可点击右上角 AI 语境释义查看上下文解读）`,
    definition: isPhrase
      ? `Academic phrase "${query}" encountered in the current reading passage (preview mock lexicon).`
      : `Academic term "${query}" encountered in the current reading passage (preview mock lexicon).`,
    exchange: "",
  };
}

function compactSnippet(text: string, limit: number): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= limit) return cleaned;
  return `${cleaned.slice(0, limit - 1)}…`;
}

/**
 * Preview-only offline dictionary gateway backed by a curated academic lexicon
 * plus deterministic fallback glosses so lookups never fail in preview mode.
 */
export function createMockDictionaryGateway(): DictionaryGateway<AbortSignal> {
  return {
    async lookup(text: string, signal?: AbortSignal): Promise<DictionaryResult> {
      signal?.throwIfAborted();
      const query = normalizeDictionaryQuery(text);
      if (!isDictionaryQuery(query)) throw new Error("请选择一个英文单词或短语。");

      const curated = resolveCuratedEntry(query);
      const entries: DictionaryEntry[] = curated
        ? [toDictionaryEntry(curated)]
        : [buildFallbackEntry(query)];

      const matchedWords = new Set(entries.map(entry => normalizeDictionaryQuery(entry.word)));
      const suggestions = buildSuggestions(query, matchedWords, curated ? 3 : 4);
      signal?.throwIfAborted();
      return { query, entries, suggestions };
    },
  };
}

/**
 * Preview-only contextual word explanation gateway so AI word explanation and
 * follow-up questions work seamlessly without a desktop LLM runtime.
 */
export function createMockWordExplanationGateway(): WordExplanationGateway<AbortSignal> {
  return {
    async explain(request: WordExplanationRequest, signal?: AbortSignal): Promise<WordExplanation> {
      signal?.throwIfAborted();
      const query = normalizeDictionaryQuery(request.word);
      const curated = resolveCuratedEntry(query);
      const before = compactSnippet(request.before, 60);
      const after = compactSnippet(request.after, 60);
      const contextClause = before || after
        ? `结合所在语境（“${[before, request.word, after].filter(Boolean).join(" ")}”），`
        : "结合当前文献语境，";

      const translation = curated ? curated.shortGloss : `${request.word}（学术语境释义）`;
      const explanation = curated
        ? `${contextClause}“${request.word}”在此处意为「${curated.shortGloss}」。${curated.domainNote}`
        : `${contextClause}“${request.word}”用于表达当前论点中的关键概念或限定条件，建议结合前后句的因果与论证结构理解其具体指称（预览模拟释义）。`;

      signal?.throwIfAborted();
      return {
        translation,
        explanation,
        providerId: MOCK_PROVIDER_ID,
        modelId: MOCK_MODEL_ID,
      };
    },

    async followUp(request: WordFollowUpRequest, signal?: AbortSignal): Promise<WordFollowUpReply> {
      signal?.throwIfAborted();
      const lastQuestion = [...request.messages].reverse().find(message => message.role === "user")?.text.trim() ?? "";
      const query = normalizeDictionaryQuery(request.context.word);
      const curated = resolveCuratedEntry(query);
      const questionPrefix = lastQuestion ? `针对你的追问“${compactSnippet(lastQuestion, 48)}”：` : "";
      const detail = curated
        ? `在当前段落中，“${request.context.word}”的核心含义是「${curated.shortGloss}」。${curated.domainNote} 这与前述释义（${request.explanation.translation}）保持一致。`
        : `在当前段落中，“${request.context.word}”承接了上下文的论证逻辑，可理解为「${request.explanation.translation}」。`;

      signal?.throwIfAborted();
      return {
        text: `${questionPrefix}${detail}`,
        providerId: MOCK_PROVIDER_ID,
        modelId: MOCK_MODEL_ID,
      };
    },
  };
}
