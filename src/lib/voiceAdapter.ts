export interface VoiceTranscriptionResult {
  transcript: string;
  provider: 'bhashini-dhruva' | 'groq-whisper' | 'web-speech-api';
  language: 'en' | 'hi';
  fallbackRequired?: boolean;
}

interface BhashiniPipelineCache {
  callbackUrl: string;
  authHeaderName: string;
  authHeaderValue: string;
  serviceId: string;
  expiresAt: number;
}

const PIPELINE_CACHE = new Map<string, BhashiniPipelineCache>();
const CACHE_TTL_MS = 30 * 60 * 1000;

async function getBhashiniPipelineConfig(
  sourceLanguage: 'en' | 'hi'
): Promise<BhashiniPipelineCache | null> {
  const userId = process.env.BHASHINI_USER_ID;
  const ulcaApiKey = process.env.BHASHINI_ULCA_API_KEY;
  if (!userId || !ulcaApiKey) {
    return null;
  }

  const cached = PIPELINE_CACHE.get(sourceLanguage);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  const res = await fetch(
    'https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/getModelsPipeline',
    {
      method: 'POST',
      headers: {
        userID: userId,
        ulcaApiKey: ulcaApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        pipelineTasks: [
          {
            taskType: 'asr',
            config: {
              language: { sourceLanguage },
            },
          },
        ],
        pipelineRequestConfig: {
          pipelineId: '64392f96daac500b55c543cd',
        },
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`BHASHINI config lookup failed (${res.status})`);
  }

  const json = await res.json();
  const callbackUrl =
    json?.pipelineInferenceAPIEndPoint?.callbackUrl ||
    'https://dhruva-api.bhashini.gov.in/services/inference/pipeline';
  const inferenceApiKey = json?.pipelineInferenceAPIEndPoint?.inferenceApiKey;
  const authHeaderName = inferenceApiKey?.name || 'Authorization';
  const authHeaderValue = inferenceApiKey?.value || '';
  const serviceId =
    json?.pipelineResponseConfig?.[0]?.config?.[0]?.serviceId ||
    (sourceLanguage === 'hi'
      ? 'ai4bharat/conformer-hi-gpu--t4'
      : 'ai4bharat/whisper-medium-en--gpu--t4');

  if (!authHeaderValue) {
    throw new Error('BHASHINI inferenceApiKey missing from pipeline config.');
  }

  const entry: BhashiniPipelineCache = {
    callbackUrl,
    authHeaderName,
    authHeaderValue,
    serviceId,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  PIPELINE_CACHE.set(sourceLanguage, entry);
  return entry;
}

async function transcribeViaBhashini(
  audioBase64: string,
  language: 'en' | 'hi'
): Promise<VoiceTranscriptionResult | null> {
  const config = await getBhashiniPipelineConfig(language);
  if (!config) return null;

  // Call 2: Compute call to dhruva-api.bhashini.gov.in with raw Authorization header (no Bearer prefix)
  const computeRes = await fetch(config.callbackUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [config.authHeaderName]: config.authHeaderValue,
    },
    body: JSON.stringify({
      pipelineTasks: [
        {
          taskType: 'asr',
          config: {
            language: { sourceLanguage: language },
            serviceId: config.serviceId,
            audioFormat: 'webm',
            samplingRate: 16000,
          },
        },
      ],
      inputData: {
        audio: [{ audioContent: audioBase64 }],
      },
    }),
  });

  if (!computeRes.ok) {
    throw new Error(`BHASHINI Dhruva inference failed (${computeRes.status})`);
  }

  const computeJson = await computeRes.json();
  const transcript =
    computeJson?.pipelineResponse?.[0]?.output?.[0]?.source?.trim() ?? '';

  if (!transcript) {
    throw new Error('BHASHINI returned an empty transcript.');
  }

  return {
    transcript,
    provider: 'bhashini-dhruva',
    language,
  };
}

async function transcribeViaGroqWhisper(
  audioBase64: string,
  mimeType: string,
  language: 'en' | 'hi'
): Promise<VoiceTranscriptionResult | null> {
  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey) return null;

  const buffer = Buffer.from(audioBase64, 'base64');
  const formData = new FormData();
  const blob = new Blob([buffer], { type: mimeType || 'audio/webm' });
  formData.append('file', blob, 'citizen_voice.webm');
  formData.append('model', 'whisper-large-v3-turbo');
  formData.append('language', language);

  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${groqKey}`,
    },
    body: formData,
  });

  if (!res.ok) {
    throw new Error(`Groq Whisper failed (${res.status})`);
  }

  const json = await res.json();
  const transcript = typeof json?.text === 'string' ? json.text.trim() : '';
  if (!transcript) {
    throw new Error('Groq Whisper returned an empty transcript.');
  }

  return {
    transcript,
    provider: 'groq-whisper',
    language,
  };
}

export async function transcribeWithVoiceAdapter(params: {
  audioBase64: string;
  mimeType?: string;
  language: 'en' | 'hi';
}): Promise<VoiceTranscriptionResult> {
  const { audioBase64, mimeType = 'audio/webm', language } = params;

  try {
    const bhashini = await transcribeViaBhashini(audioBase64, language);
    if (bhashini) return bhashini;
  } catch {
    // Fall through to Groq Whisper
  }

  try {
    const groq = await transcribeViaGroqWhisper(audioBase64, mimeType, language);
    if (groq) return groq;
  } catch {
    // Fall through to Web Speech API
  }

  return {
    transcript: '',
    provider: 'web-speech-api',
    language,
    fallbackRequired: true,
  };
}
