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
      "Um cidadão eleitor na galeria cobrando respostas e jogando perguntas quentes pro plenário.",
  },
  jornalista: {
    id: "jornalista",
    label: "Jornalista da TV Câmara",
    shortLabel: "Imprensa",
    badge: "TV CÂMARA",
    description:
      "Você aperta ao vivo as hipocrisias de todos os lados com microfone aberto em cadeia nacional.",
    context:
      "Um jornalista investigativo da TV Câmara ao vivo expondo contradições de todos os deputados.",
  },
  relator: {
    id: "relator",
    label: "Relator da Pauta",
    shortLabel: "Relator",
    badge: "RELATORIA",
    description:
      "Você tenta aprovar um projeto no meio do fogo cruzado entre emendas, obstruções e cortes pro Reels.",
    context:
      "O relator oficial tentando conduzir um projeto enquanto Vavá pede jabuti, Bento obstrui e Clarice grava corte.",
  },
  governo: {
    id: "governo",
    label: "Líder do Governo",
    shortLabel: "Governo",
    badge: "PLANALTO",
    description:
      "Você precisa fechar maioria com o Vavá sem ser triturado pela obstrução do Bento e pela guerra cultural da Clarice.",
    context:
      "O líder do governo tentando negociar maioria no plenário sob pressão total de todos os lados.",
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
      "Senhores deputados, qual é a posição real de vocês sobre a legalização do aborto no Brasil? Quero ouvir todo mundo sem fugir da pergunta!",
    category: "costumes_aborto",
  },
  {
    id: "escala_6x1",
    emoji: "⏰",
    shortTitle: "Fim da 6×1",
    title: "PEC do Fim da Escala 6×1",
    prompt:
      "Plenário, o povo quer saber: vocês vão aprovar o fim da escala 6×1 hoje ou vão travar tudo com emenda e burocracia?",
    category: "trabalho_6x1",
  },
  {
    id: "grandes_fortunas",
    emoji: "💰",
    shortTitle: "Taxar Fortunas",
    title: "Imposto sobre Grandes Fortunas & Teto de Gastos",
    prompt:
      "O orçamento estourou! A solução é taxar grandes fortunas, cortar privilégios ou imprimir moeda soberana?",
    category: "economia_impostos",
  },
  {
    id: "educacao",
    emoji: "📚",
    shortTitle: "Escola & Cotas",
    title: "Escola Sem Doutrinação vs Cotas de DCE",
    prompt:
      "A educação básica está em crise: vamos aprovar o projeto Escola Sem Doutrinação, criar bolsas vitalícias ou armar a merendeira?",
    category: "educacao_cultura",
  },
  {
    id: "jabuti_3h",
    emoji: "🌙",
    shortTitle: "Emenda PIX 3h",
    title: "Votação da Madrugada & Emenda PIX",
    prompt:
      "Descobriram um jabuti de R$ 40 milhões escondido na pauta das 3h da manhã! Quem colocou isso aí e quem vai votar a favor?",
    category: "corrupcao_emendas",
  },
  {
    id: "ia_redes",
    emoji: "🤖",
    shortTitle: "IA & Redes",
    title: "Regulação das Redes & IA no Serviço Público",
    prompt:
      "Vamos regular as redes sociais, trocar servidores por IA ou proibir algoritmos estrangeiros? Defendam suas propostas!",
    category: "geral",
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
      "Já registro em ata que a Liderança da Minoria está com 140 destaques prontos contra qualquer manobra neoliberal do Dr. Vavá nesta madrugada!",
  },
  {
    speakerId: "clarice",
    speakerName: "Dep. Clarice",
    party: "PFM/SC",
    moveType: "provocacao" as const,
    mood: "reels",
    content:
      "Ai, Prof. Bento, nem começou a sessão e já tá ensaiando palestra de DCE? Manda tua pergunta aí, visitante, que o Plenário hoje promete corte histórico!",
  },
];
