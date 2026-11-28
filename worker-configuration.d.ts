interface Env {
  ASSETS?: {
    fetch(request: Request): Promise<Response>;
  };
  OPENAI_API_KEY: string;
  OPENAI_TEXT_MODEL?: string;
  OPENAI_ORCHESTRATOR_MODEL?: string;
  OPENAI_TTS_MODEL?: string;
  OPENAI_TRANSCRIBE_MODEL?: string;
  ACCESS_CODE?: string;
}
