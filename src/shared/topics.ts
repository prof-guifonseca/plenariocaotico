export type VisitorRoleId = "cidadao" | "jornalista" | "relator" | "governo";

export interface VisitorRoleConfig {
  id: VisitorRoleId;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
  context: string;
}

export const VISITOR_ROLES: Record<VisitorRoleId, VisitorRoleConfig> = {
  cidadao: {
    id: "cidadao",
    label: "Cidadão na Galeria",
    shortLabel: "Galeria",
    badge: "GALERIA",
    description:
      "Você manda perguntas e provocações direto da galeria do plenário para incendiar a bancada.",
    context:
      "Um cidadão eleitor na galeria jogando perguntas quentes e provocando o quarteto ao vivo.",
  },
  jornalista: {
    id: "jornalista",
    label: "Jornalista da TV Câmara",
    shortLabel: "Imprensa",
    badge: "TV CÂMARA",
    description:
      "Você aperta ao vivo as hipocrisias de todos os lados com microfone aberto em cadeia nacional.",
    context:
      "Um jornalista investigativo da TV Câmara expondo os podres e contradições de todos os deputados.",
  },
  relator: {
    id: "relator",
    label: "Relator da Pauta",
    shortLabel: "Relator",
    badge: "RELATORIA",
    description:
      "Você tenta aprovar um projeto no meio do fogo cruzado entre emendas, obstruções, megafone e ring light.",
    context:
      "O relator oficial tentando sobreviver enquanto Vavá enfia jabuti, Bento obstrui, Clarice grava corte e Cabo Jeremias apita blitz.",
  },
  governo: {
    id: "governo",
    label: "Líder do Governo",
    shortLabel: "Governo",
    badge: "PLANALTO",
    description:
      "Você precisa fechar maioria com o Vavá sem ser triturado pelo Bento, pela Clarice e pelo Cabo Jeremias.",
    context:
      "O líder do governo tentando negociar maioria no meio do hospício parlamentar.",
  },
};

export const VISITOR_ROLE_LIST: VisitorRoleConfig[] = [
  VISITOR_ROLES.cidadao,
  VISITOR_ROLES.jornalista,
  VISITOR_ROLES.relator,
  VISITOR_ROLES.governo,
];

export interface HotTopicPreset {
  id: string;
  emoji: string;
  shortTitle: string;
  title: string;
  prompt: string;
  category: string;
}

export const HOT_TOPICS: HotTopicPreset[] = [
  {
    id: "aborto",
    emoji: "⚖️",
    shortTitle: "Aborto",
    title: "Debate sobre a Legalização do Aborto",
    prompt:
      "Senhores deputados, qual é a posição real de vocês sobre a legalização do aborto no Brasil? Quero ouvir o quarteto sem fugir da pergunta!",
    category: "costumes_aborto",
  },
  {
    id: "escala_6x1",
    emoji: "⏰",
    shortTitle: "Fim da 6×1",
    title: "PEC do Fim da Escala 6×1",
    prompt:
      "Plenário, o trabalhador quer saber: vocês vão aprovar o fim da escala 6×1 hoje ou vão mandar o povo pagar flexão enquanto fazem emenda?",
    category: "trabalho_6x1",
  },
  {
    id: "pao_queijo_churrasco",
    emoji: "🧀",
    shortTitle: "Taxa no Churrasco",
    title: "Imposto sobre Pão de Queijo & Cerveja do Churrasco",
    prompt:
      "Vazou que querem taxar o pão de queijo e a cerveja do churrasco pra pagar a reforma do plenário! Quem assinou esse absurdo?!",
    category: "economia_impostos",
  },
  {
    id: "educacao",
    emoji: "📚",
    shortTitle: "Escola & Quartel",
    title: "Escola Sem Doutrinação vs Colégio Tático vs Cotas de DCE",
    prompt:
      "A educação está em crise: vamos militarizar a escola, trocar Sociologia por Etiqueta Doméstica, abolir provas ou armar a merendeira?",
    category: "educacao_cultura",
  },
  {
    id: "jabuti_3h",
    emoji: "🌙",
    shortTitle: "Escândalo 3h",
    title: "Jabuti das 3h, Hilux de R$ 92 mil, Matcha e 3 Babás",
    prompt:
      "A imprensa vazou a fatura de todo mundo: R$ 92 mil de gasolina na Hilux, executiva pra Paris, 3 babás em SC e rodeio de R$ 4 milhões! Se expliquem agora!",
    category: "corrupcao_emendas",
  },
  {
    id: "grandes_fortunas",
    emoji: "💰",
    shortTitle: "Taxar Fortunas",
    title: "Imposto sobre Grandes Fortunas & Impressão de Moeda",
    prompt:
      "O orçamento estourou! A solução é taxar grandes fortunas, imprimir moeda soberana ou fechar a Câmara e vender caneca tática?",
    category: "economia_impostos",
  },
];

export const INITIAL_OPENING_TURNS = [
  {
    speakerId: "vava",
    speakerName: "Dr. Vavá",
    party: "PMD/DF",
    moveType: "pela_ordem" as const,
    mood: "acordo",
    content:
      "Declaro aberta a Sessão Extraordinária! Joga tua pauta aí da galeria que hoje tem quórum, microfone quente e espaço pra fazer uma composição bonita.",
  },
  {
    speakerId: "bento",
    speakerName: "Prof. Bento",
    party: "PSA/RJ",
    moveType: "aparte" as const,
    mood: "palestra",
    content:
      "Registro em ata que meus 7 votos estão em obstrução total contra qualquer manobra neoliberal do Dr. Vavá e qualquer delírio de colete do Cabo Jeremias!",
  },
  {
    speakerId: "clarice",
    speakerName: "Dep. Clarice",
    party: "PFM/SC",
    moveType: "provocacao" as const,
    mood: "reels",
    content:
      "Ai, Bento, nem começou a sessão e já tá ensaiando palestra de DCE? Manda tua pergunta aí, visitante — e Cabo, por favor, não entra na frente do meu ring light!",
  },
  {
    speakerId: "jeremias",
    speakerName: "Cabo Jeremias",
    party: "PBP/GO",
    moveType: "discurso" as const,
    mood: "tatico",
    content:
      "GLÓRIA! Selva, Plenário! Cabo Jeremias em prontidão de colete tático e Bíblia camuflada contra qualquer complô da URSAL nesta madrugada — pode mandar o alvo!",
  },
];
