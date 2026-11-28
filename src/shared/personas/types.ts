export type SeatRole = "presidencia" | "oposicao" | "costumes" | "bancada";

export type TtsVoiceName =
  | "ash"
  | "cedar"
  | "echo"
  | "verse"
  | "coral"
  | "marin"
  | "sage"
  | "ballad"
  | "onyx"
  | "nova"
  | "shimmer"
  | "alloy"
  | "fable";

export interface DeputyMoodConfig {
  path: string;
  label: string;
  pattern?: RegExp;
}

export interface DeputyTheme {
  accentHex: string;
  glowRgba: string;
  badgeBg: string;
  badgeText: string;
  surfaceTint: string;
}

export interface DeputyPeerProfile {
  shortBio: string;
  achillesHeels: string[];
  ideologySummary: string;
}

export interface DeputyPersona {
  id: string;
  displayName: string;
  shortName: string;
  party: string;
  cabinetLabel: string;
  seatRole: SeatRole;
  enabledByDefault: boolean;
  isGuest?: boolean;
  cabinetUrl?: string;
  theme: DeputyTheme;
  avatars: {
    defaultMood: string;
    speakingMood: string;
    crisisMood: string;
    /** Optional initials avatar for guest deputies without local portrait JPGs */
    initials?: string;
    moods: Record<string, DeputyMoodConfig>;
  };
  voice: {
    ttsVoice: TtsVoiceName;
    ttsInstructions: string;
  };
  peerProfile: DeputyPeerProfile;
  knownRivalries: Record<string, string>;
  coreMind: string;
  plenaryStances: Record<string, string>;
  signatureMoves: string[];
  tropeSeeds: string[];
  /** Rotating pool of distinct comedic angles so this deputy never recycles the same punchline */
  comedyAngles?: string[];
  /** Reaction chips shown when this deputy is listening to another speaker */
  listeningReactions: {
    provoked: string;
    smug: string;
    scheming: string;
  };
}

export interface CustomGuestDeputyInput {
  id?: string;
  name: string;
  party: string;
  roleLabel: string;
  ideology: string;
  achillesHeel: string;
  accentHex?: string;
  ttsVoice?: TtsVoiceName;
}
