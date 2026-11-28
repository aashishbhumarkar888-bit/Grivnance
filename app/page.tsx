'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  AudioLines,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Droplets,
  FileText,
  GraduationCap,
  HeartPulse,
  Info,
  Loader2,
  Mic,
  MicOff,
  Printer,
  ReceiptText,
  ScanLine,
  Send,
  ShieldCheck,
  Sprout,
  Store,
  Upload,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { CitizenShell } from '@/components/CitizenShell';
import { DpdpConsentModal } from '@/components/DpdpConsentModal';
import { PrintableReceiptModal } from '@/components/PrintableReceiptModal';
import { TriageSubmissionResult, useJanSetu } from '@/context/JanSetuContext';
import { LIFE_EVENTS } from '@/lib/seed-data';
import { createSpeechRecognizer, speakText, stopSpeaking } from '@/lib/speech';
import { LifeEventItem } from '@/lib/types';
import {
  readRawFileAsDataUrl,
  uploadRawEvidenceFile,
  validateRawImageFile,
} from '@/src/lib/mediaUpload';

function LifeEventIcon({ name }: { name: LifeEventItem['iconName'] }) {
  switch (name) {
    case 'school':
      return <GraduationCap className="w-6 h-6" aria-hidden="true" />;
    case 'agriculture':
      return <Sprout className="w-6 h-6" aria-hidden="true" />;
    case 'water_drop':
      return <Droplets className="w-6 h-6" aria-hidden="true" />;
    case 'health_and_safety':
      return <HeartPulse className="w-6 h-6" aria-hidden="true" />;
    case 'elderly':
      return <Users className="w-6 h-6" aria-hidden="true" />;
    case 'storefront':
      return <Store className="w-6 h-6" aria-hidden="true" />;
  }
}

export default function CitizenHomePage() {
  const {
    language,
    isOffline,
    dpdpConsentGranted,
    dpdpConsentTimestamp,
    grantDpdpConsent,
    lastPiiShield,
    setLastPiiShield,
    activeGrievance,
    schemes,
    registerTriageResult,
    queueOfflineGrievance,
  } = useJanSetu();

  const [intakeTab, setIntakeTab] = useState<'voice' | 'ocr'>('voice');
  const [listening, setListening] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<LifeEventItem | null>(null);
  const [promptInput, setPromptInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSubmittedMsg, setLastSubmittedMsg] = useState<string | null>(null);
  const [readingAudio, setReadingAudio] = useState(false);
  const [consentModalOpen, setConsentModalOpen] = useState(false);
  const [pendingSubmitText, setPendingSubmitText] = useState<string | null>(null);
  const [pendingOcrTrigger, setPendingOcrTrigger] = useState<boolean>(false);
  const [printReceiptOpen, setPrintReceiptOpen] = useState(false);

  const [ocrImageBase64, setOcrImageBase64] = useState<string | null>(null);
  const [ocrMimeType, setOcrMimeType] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/jpeg');
  const [ocrFilename, setOcrFilename] = useState<string>('');
  const [ocrIsSample, setOcrIsSample] = useState<boolean>(false);
  const [ocrResult, setOcrResult] = useState<{
    transcribedHi: string;
    transcribedEn: string;
    extractedWard: string;
    extractedCategory: string;
    extractedAttributes: string[];
  } | null>(null);

  const ocrFileInputRef = useRef<HTMLInputElement>(null);

  const recognizerRef = useRef<ReturnType<typeof createSpeechRecognizer>>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      recognizerRef.current?.stop();
      if (mediaRecorderRef.current?.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const stopVoiceCapture = () => {
    recognizerRef.current?.stop();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    setListening(false);
  };

  const startWebSpeechFallback = () => {
    const rec = createSpeechRecognizer(language);
    if (!rec) {
      setListening(false);
      return false;
    }

    recognizerRef.current = rec;
    setListening(true);
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setPromptInput(transcript);
      }
      setListening(false);
    };
    rec.onerror = () => {
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
    };
    try {
      rec.start();
      return true;
    } catch {
      setListening(false);
      return false;
    }
  };

  const handleToggleVoice = async () => {
    if (listening) {
      stopVoiceCapture();
      return;
    }

    setComposerOpen(true);
    setErrorMsg(null);

    // Start Web Speech immediately for live captioning, while also capturing audio for /api/voice/transcribe (BHASHINI -> Groq Whisper)
    const webSpeechStarted = startWebSpeechFallback();

    if (
      typeof window !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      navigator.mediaDevices?.getUserMedia
    ) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        audioChunksRef.current = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) audioChunksRef.current.push(e.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(audioChunksRef.current, {
            type: recorder.mimeType || 'audio/webm',
          });
          if (blob.size < 64) return;
          try {
            const buffer = await blob.arrayBuffer();
            const bytes = new Uint8Array(buffer);
            let binary = '';
            for (let i = 0; i < bytes.byteLength; i += 1) {
              binary += String.fromCharCode(bytes[i]);
            }
            const audioBase64 = btoa(binary);
            const res = await fetch('/api/voice/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                audioBase64,
                mimeType: blob.type || 'audio/webm',
                language,
              }),
            });
            if (res.ok) {
              const data = await res.json();
              if (data?.transcript && !data?.fallbackRequired) {
                setPromptInput(data.transcript);
              }
            }
          } catch {
            // Silently retain Web Speech API transcript if server ASR unavailable
          }
        };
        mediaRecorderRef.current = recorder;
        recorder.start();
        setListening(true);
      } catch {
        if (!webSpeechStarted) {
          setListening(false);
        }
      }
    }
  };

  const handleSelectLifeEvent = (item: LifeEventItem) => {
    setSelectedEvent(item);
    setComposerOpen(true);
    setErrorMsg(null);
    setPromptInput(language === 'hi' ? item.samplePromptHi : item.samplePromptEn);
  };

  const executeNeedSubmission = async (cleaned: string) => {
    setSubmitting(true);
    setErrorMsg(null);
    setLastSubmittedMsg(null);

    try {
      if (isOffline) {
        const queued = await queueOfflineGrievance(
          cleaned,
          selectedEvent?.titleEn ?? ''
        );
        setLastSubmittedMsg(
          language === 'hi'
            ? `ऑफ़लाइन कतार (${queued.ticketNumber}) में सहेजा गया। नेटवर्क जुड़ते ही सिंक होगा।`
            : `Saved offline in Dexie queue (${queued.ticketNumber}). Will auto-sync when online.`
        );
        setPromptInput('');
        setComposerOpen(false);
        setSelectedEvent(null);
        return;
      }

      const res = await fetch('/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: cleaned,
          language,
          lifeEvent: selectedEvent?.titleEn ?? '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to process request.');
      }

      registerTriageResult(cleaned, data as TriageSubmissionResult);
      setLastSubmittedMsg(
        language === 'hi'
          ? `सत्यापित रसीद ${data.receiptHash} और टिकट ${data.ticketNumber} तैयार है।`
          : `Verified Receipt ${data.receiptHash} and Ticket ${data.ticketNumber} created.`
      );
      setPromptInput('');
      setComposerOpen(false);
      setSelectedEvent(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to reach AI triage service. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitNeed = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = promptInput.trim();
    if (!cleaned) {
      setErrorMsg(
        language === 'hi'
          ? 'कृपया अपनी समस्या या योजना की आवश्यकता लिखें या बोलें।'
          : 'Please speak or type your need before submitting.'
      );
      return;
    }

    if (!dpdpConsentGranted) {
      setPendingSubmitText(cleaned);
      setConsentModalOpen(true);
      return;
    }

    await executeNeedSubmission(cleaned);
  };

  const handleAcceptConsent = async () => {
    await grantDpdpConsent();
    setConsentModalOpen(false);
    if (pendingOcrTrigger) {
      setPendingOcrTrigger(false);
      await executeOcrSubmission();
      return;
    }
    if (pendingSubmitText) {
      const text = pendingSubmitText;
      setPendingSubmitText(null);
      await executeNeedSubmission(text);
    }
  };

  const handleLoadSampleHindiLetter = async () => {
    setErrorMsg(null);
    setOcrResult(null);
    try {
      const res = await fetch('/images/sample-hindi-letter.jpg');
      const blob = await res.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to load sample letter.'));
        reader.readAsDataURL(blob);
      });
      setOcrImageBase64(dataUrl);
      setOcrMimeType('image/jpeg');
      setOcrFilename('sample_handwritten_hindi_grievance.jpg');
      setOcrIsSample(true);
    } catch {
      setErrorMsg('Unable to load sample handwritten grievance image.');
    }
  };

  const handleOcrFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateRawImageFile(file);
    if (!validation.valid) {
      setErrorMsg(validation.error || 'Selected image exceeds the 4 MB limit.');
      e.target.value = '';
      return;
    }

    setErrorMsg(null);
    setOcrResult(null);
    const [dataUrl] = await Promise.all([
      readRawFileAsDataUrl(file).catch(() => ''),
      uploadRawEvidenceFile(file, 'citizen-ocr'),
    ]);
    if (!dataUrl) {
      setErrorMsg('Could not read the selected image file.');
      return;
    }
    const normalizedMime =
      file.type === 'image/png'
        ? 'image/png'
        : file.type === 'image/webp'
        ? 'image/webp'
        : 'image/jpeg';
    setOcrImageBase64(dataUrl);
    setOcrMimeType(normalizedMime);
    setOcrFilename(file.name);
    setOcrIsSample(false);
  };

  const executeOcrSubmission = async () => {
    if (!ocrImageBase64) return;
    setSubmitting(true);
    setErrorMsg(null);
    setLastSubmittedMsg(null);

    try {
      if (isOffline) {
        const queued = await queueOfflineGrievance(
          `Scanned paper letter (${ocrFilename || 'Hindi Grievance'}): Ward 12 civic intake`,
          'Scanned Paper Grievance'
        );
        setLastSubmittedMsg(
          language === 'hi'
            ? `स्कैन आवेदन ऑफ़लाइन कतार (${queued.ticketNumber}) में सहेजा गया।`
            : `Scanned application queued offline (${queued.ticketNumber}). Will auto-sync when online.`
        );
        return;
      }

      const res = await fetch('/api/ocr-intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: ocrImageBase64,
          mimeType: ocrMimeType,
          language,
          filename: ocrFilename || 'paper_application.jpg',
          isSampleDemo: ocrIsSample,
          dpdpConsentTimestamp,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to transcribe paper document.');
      }

      if (data.ocr) {
        setOcrResult(data.ocr);
      }

      registerTriageResult(
        data.redactedPreview || data.ocr?.transcribedEn || 'Scanned paper grievance',
        data as TriageSubmissionResult
      );
      setLastPiiShield({
        redactedPreview: data.redactedPreview || '',
        piiDetected: Boolean(data.piiDetected),
        categories: Array.isArray(data.piiCategories) ? data.piiCategories : [],
        contextLabel: 'DPDPA Zero-PII Shield (Paper OCR Intake)',
      });
      setLastSubmittedMsg(
        language === 'hi'
          ? `पत्र OCR सत्यापित! रसीद ${data.receiptHash} और टिकट ${data.ticketNumber} तैयार है।`
          : `Paper letter OCR verified! Receipt ${data.receiptHash} & Ticket ${data.ticketNumber} issued.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to process paper OCR intake right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitOcr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ocrImageBase64) {
      setErrorMsg(
        language === 'hi'
          ? 'कृपया आवेदन पत्र की तस्वीर अपलोड करें या नमूना लोड करें।'
          : 'Please upload a paper application image or load the sample Hindi letter.'
      );
      return;
    }
    if (!dpdpConsentGranted) {
      setPendingOcrTrigger(true);
      setConsentModalOpen(true);
      return;
    }
    await executeOcrSubmission();
  };

  const handleAudioReadout = () => {
    if (readingAudio) {
      stopSpeaking();
      setReadingAudio(false);
      return;
    }

    const topSchemes = schemes.slice(0, 2);
    const speechText =
      language === 'hi'
        ? `सत्यापित रसीद ${activeGrievance.receiptHash}। ${activeGrievance.titleHi}। स्थिति: ${activeGrievance.status}। ${topSchemes.map((s) => `${s.statusBadgeHi}: ${s.reasonHi}`).join(' ')}`
        : `Verified Receipt ${activeGrievance.receiptHash}. Active grievance: ${activeGrievance.titleEn}. ${topSchemes.map((s) => `${s.statusBadgeEn}. ${s.reasonEn}`).join(' ')}`;

    setReadingAudio(true);
    const started = speakText(speechText, language, () => setReadingAudio(false));
    if (!started) {
      setReadingAudio(false);
    }
  };

  const displayedSchemes = schemes.slice(0, 2);

  return (
    <CitizenShell>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Voice Hero + Scan Paper OCR + 2x3 Life-Event Quick Cards */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          {/* Giant Voice / Paper OCR Hero Card */}
          <section aria-labelledby="voice-hero-heading">
            <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col items-center text-center gap-4">
              {/* 2-Tab Intake Mode Switcher */}
              <div
                role="tablist"
                aria-label="Citizen intake mode"
                className="w-full grid grid-cols-2 rounded-xl bg-light-surface-container-low border border-light-outline-variant p-1 gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={intakeTab === 'voice'}
                  onClick={() => {
                    setIntakeTab('voice');
                    setErrorMsg(null);
                  }}
                  className={`min-h-[40px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    intakeTab === 'voice'
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {language === 'hi' ? 'आवाज़ / टेक्स्ट' : 'Voice / Text Intake'}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={intakeTab === 'ocr'}
                  onClick={() => {
                    setIntakeTab('ocr');
                    setErrorMsg(null);
                  }}
                  className={`min-h-[40px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    intakeTab === 'ocr'
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <ScanLine className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {language === 'hi'
                      ? 'कागज़ी आवेदन / दस्तावेज़ स्कैन'
                      : 'Scan Paper Application / Document'}
                  </span>
                </button>
              </div>

              {intakeTab === 'voice' ? (
                <>
                  <div className="relative flex items-center justify-center my-1">
                    <span
                      className={`voice-pulse-ring absolute w-28 h-28 rounded-full ${
                        listening ? 'bg-saffron' : 'bg-light-primary'
                      }`}
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      onClick={handleToggleVoice}
                      aria-label="Speak your need in Hindi or English"
                      aria-pressed={listening}
                      className={`relative z-10 w-24 h-24 rounded-full inline-flex items-center justify-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-light-primary ${
                        listening
                          ? 'bg-saffron text-white'
                          : 'bg-light-primary text-light-on-primary hover:bg-light-on-primary-container'
                      }`}
                    >
                      {listening ? (
                        <MicOff className="w-10 h-10" aria-hidden="true" />
                      ) : (
                        <Mic className="w-10 h-10" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <div className="flex flex-col gap-1">
                    <h1
                      id="voice-hero-heading"
                      className="text-2xl font-bold text-light-on-surface text-balance"
                    >
                      {language === 'hi'
                        ? 'बोलकर बताएं / Speak Your Need'
                        : 'Bolkar Batayein / Speak Your Need'}
                    </h1>
                    <p className="text-base text-light-on-surface-variant text-pretty max-w-lg">
                      {language === 'hi'
                        ? '30 सेकंड में पात्र योजनाएं जानने या सत्यापित शिकायत दर्ज करने के लिए माइक टैप करें।'
                        : 'Tap the mic to find eligible schemes or file a verified grievance in under 30 seconds.'}
                    </p>
                  </div>

                  {/* Live Waveform Hint Strip */}
                  <button
                    type="button"
                    onClick={() => setComposerOpen(true)}
                    className="w-full rounded-xl bg-light-primary-container px-4 py-2.5 flex items-center justify-center gap-2 text-left hover:bg-light-surface-container transition-colors"
                  >
                    <AudioLines
                      className="w-5 h-5 text-light-primary shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-sm font-semibold text-light-on-primary-container text-pretty">
                      {listening
                        ? language === 'hi'
                          ? 'सुन रहा है… हिंदी या अंग्रेजी में स्पष्ट बोलें'
                          : 'Listening… Speak clearly in Hindi or English'
                        : language === 'hi'
                        ? 'बोलें: "बारिश से मेरी फसल खराब हो गई" या "वार्ड 12 में पानी का पाइप टूटा है"'
                        : 'Try: “My crop was damaged by rain” or “Broken water pipe in Ward 12”'}
                    </span>
                  </button>
                </>
              ) : (
                <form
                  onSubmit={handleSubmitOcr}
                  className="w-full flex flex-col gap-3.5 text-left"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h1
                        id="voice-hero-heading"
                        className="text-xl font-bold text-light-on-surface"
                      >
                        {language === 'hi'
                          ? 'हस्तलिखित / मुद्रित आवेदन पत्र OCR'
                          : 'Paper Grievance & Document OCR Pre-Check'}
                      </h1>
                      <p className="text-xs text-light-on-surface-variant">
                        {language === 'hi'
                          ? 'हिंदी/अंग्रेजी शिकायत पत्र स्कैन करें — AI टेक्स्ट पढ़ेगा और PII स्वतः मास्क करेगा'
                          : 'Upload or photograph a Hindi/English letter — Multimodal AI extracts ward & runs DPDPA PII masking'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleLoadSampleHindiLetter()}
                      className="px-3 py-1.5 rounded-lg bg-light-secondary-container border border-light-secondary/30 text-light-on-secondary-container text-xs font-semibold hover:opacity-90 transition-opacity"
                    >
                      {language === 'hi'
                        ? 'नमूना हस्तलिखित हिंदी शिकायत लोड करें'
                        : 'Load Sample Handwritten Hindi Grievance'}
                    </button>
                  </div>

                  <input
                    ref={ocrFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    className="sr-only"
                    onChange={(e) => void handleOcrFileSelect(e)}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
                    <button
                      type="button"
                      onClick={() => ocrFileInputRef.current?.click()}
                      className="sm:col-span-5 min-h-[140px] rounded-xl border-2 border-dashed border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col items-center justify-center text-center gap-1.5 hover:bg-light-primary-container/40 transition-colors"
                    >
                      {ocrImageBase64 ? (
                        <div className="relative w-full h-28 rounded-lg overflow-hidden border border-light-outline-variant">
                          <Image
                            src={ocrImageBase64}
                            alt={ocrFilename || 'Scanned paper application'}
                            fill
                            unoptimized
                            className="object-cover"
                          />
                        </div>
                      ) : (
                        <>
                          <Camera
                            className="w-7 h-7 text-light-primary"
                            aria-hidden="true"
                          />
                          <span className="text-xs font-semibold text-light-on-surface">
                            {language === 'hi'
                              ? 'फोटो खींचें या अपलोड करें'
                              : 'Capture or Upload Letter Photo'}
                          </span>
                          <span className="text-[11px] text-light-on-surface-variant">
                            JPG / PNG / WebP · Max 4 MB
                          </span>
                        </>
                      )}
                      {ocrFilename && (
                        <span className="font-mono text-[11px] text-light-primary truncate max-w-full">
                          {ocrFilename}
                        </span>
                      )}
                    </button>

                    <div className="sm:col-span-7 rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex flex-col justify-between gap-2.5">
                      {ocrResult ? (
                        <div className="flex flex-col gap-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-semibold text-light-tertiary inline-flex items-center gap-1">
                              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{ocrResult.extractedCategory}</span>
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-light-primary">
                              {ocrResult.extractedWard}
                            </span>
                          </div>
                          <p className="text-light-on-surface font-medium leading-relaxed">
                            {ocrResult.transcribedHi}
                          </p>
                          <p className="text-light-on-surface-variant leading-relaxed">
                            {ocrResult.transcribedEn}
                          </p>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {ocrResult.extractedAttributes.map((attr) => (
                              <span
                                key={attr}
                                className="px-2 py-0.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-[11px] font-semibold text-light-on-surface-variant"
                              >
                                {attr}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1.5 text-xs text-light-on-surface-variant my-auto">
                          <p className="font-semibold text-light-on-surface">
                            {language === 'hi'
                              ? 'कैसे काम करता है:'
                              : 'How Paper OCR + DPDPA Shield Works:'}
                          </p>
                          <p>
                            1. Multimodal AI reads handwritten Hindi/English text &amp;
                            extracts ward and department.
                          </p>
                          <p>
                            2. Aadhaar, phone, PAN &amp; bank numbers are automatically
                            redacted before triage &amp; SHA-256 receipt issuance.
                          </p>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                        <button
                          type="button"
                          onClick={() => ocrFileInputRef.current?.click()}
                          className="text-xs font-semibold text-light-primary hover:underline inline-flex items-center gap-1"
                        >
                          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {ocrImageBase64 ? 'Change Image' : 'Browse File'}
                          </span>
                        </button>
                        <button
                          type="submit"
                          disabled={submitting || !ocrImageBase64}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-light-primary text-light-on-primary text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-light-on-primary-container transition-colors disabled:opacity-50"
                        >
                          {submitting ? (
                            <>
                              <Loader2
                                className="w-4 h-4 animate-spin"
                                aria-hidden="true"
                              />
                              <span>Transcribing OCR...</span>
                            </>
                          ) : (
                            <>
                              <ScanLine className="w-4 h-4" aria-hidden="true" />
                              <span>
                                {language === 'hi'
                                  ? 'स्कैन करें और रसीद पाएं'
                                  : 'Transcribe & File Verified Receipt'}
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-lg bg-light-error-container text-light-on-error-container px-3 py-2 text-xs font-semibold"
                    >
                      {errorMsg}
                    </div>
                  )}
                </form>
              )}

              {/* Expandable Interactive Voice / Text Triage Composer */}
              {intakeTab === 'voice' && composerOpen && (
                <form
                  onSubmit={handleSubmitNeed}
                  className="w-full pt-3 mt-1 border-t border-light-surface-container-low flex flex-col gap-3 text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-light-primary">
                      {selectedEvent
                        ? `${language === 'hi' ? selectedEvent.titleHi : selectedEvent.titleEn} · ${selectedEvent.relatedScheme}`
                        : language === 'hi'
                        ? 'AI आवाज और शिकायत सहायक'
                        : 'AI Voice & Scheme Triage'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setComposerOpen(false);
                        setSelectedEvent(null);
                      }}
                      aria-label="Close voice composer"
                      className="p-1.5 rounded-lg text-light-on-surface-variant hover:bg-light-surface-container-low"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <textarea
                    rows={3}
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    placeholder={
                      language === 'hi'
                        ? 'अपनी समस्या या योजना का प्रश्न लिखें या बोलें...'
                        : 'Describe your civic issue or scheme need in Hindi or English...'
                    }
                    className="w-full rounded-xl border border-light-outline-variant bg-light-surface px-3.5 py-2.5 text-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      language === 'hi'
                        ? 'वार्ड 12 में स्ट्रीट लाइट बंद है'
                        : 'Broken streetlight near Ward 12 school',
                      language === 'hi'
                        ? 'बारिश से गेहूं की फसल खराब हो गई'
                        : 'My crop was damaged by unseasonal rain',
                      language === 'hi'
                        ? 'PM-SVANidhi ₹10,000 लोन जांचें'
                        : 'Check PM-SVANidhi ₹10,000 street vendor loan',
                    ].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => setPromptInput(sample)}
                        className="px-2.5 py-1 rounded-lg bg-light-surface-container-low border border-light-outline-variant text-xs font-semibold text-light-on-surface-variant hover:bg-light-primary-container hover:text-light-primary transition-colors"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-lg bg-light-error-container text-light-on-error-container px-3 py-2 text-xs font-semibold"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-light-tertiary">
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {language === 'hi'
                          ? 'DPDPA Zero-PII शील्ड सक्रिय'
                          : 'DPDPA Zero-PII Shield Active'}
                      </span>
                    </span>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-light-primary text-light-on-primary text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-on-primary-container transition-colors disabled:opacity-60"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>
                            {language === 'hi'
                              ? 'रसीद तैयार हो रही है...'
                              : 'Generating Receipt...'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" aria-hidden="true" />
                          <span>
                            {isOffline
                              ? language === 'hi'
                                ? 'ऑफ़लाइन कतार में सहेजें'
                                : 'Queue Offline (Dexie)'
                              : language === 'hi'
                              ? 'पात्रता जांचें और रसीद पाएं'
                              : 'Check Eligibility & File Receipt'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {lastSubmittedMsg && (
                <div
                  role="status"
                  className="w-full rounded-xl bg-light-tertiary-container text-light-on-tertiary-container px-4 py-2.5 text-sm font-semibold flex flex-wrap items-center justify-between gap-2 text-left"
                >
                  <span>{lastSubmittedMsg}</span>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPrintReceiptOpen(true)}
                      className="inline-flex items-center gap-1 underline font-semibold"
                    >
                      <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {language === 'hi'
                          ? 'रसीद प्रिंट करें'
                          : 'Download / Print Official Receipt'}
                      </span>
                    </button>
                    <Link
                      href="/grievance"
                      className="underline whitespace-nowrap shrink-0"
                    >
                      {language === 'hi' ? 'देखें' : 'Open'}
                    </Link>
                  </div>
                </div>
              )}

              {lastPiiShield && (
                <div className="w-full rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3.5 py-2.5 text-left flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-light-tertiary">
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      <span>{lastPiiShield.contextLabel}</span>
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-light-on-surface-variant">
                      {lastPiiShield.piiDetected
                        ? `Masked: ${lastPiiShield.categories.join(', ')}`
                        : '0 PII tokens detected before AI'}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-light-on-surface-variant truncate">
                    {lastPiiShield.redactedPreview}
                  </p>
                </div>
              )}
            </article>
          </section>

          {/* 2x3 Life-Event Quick Cards */}
          <section aria-labelledby="life-events-heading" className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2
                id="life-events-heading"
                className="text-xl font-bold text-light-on-surface"
              >
                {language === 'hi' ? 'जीवन घटना चुनें' : 'Tap a Life Event'}
              </h2>
              <span className="text-sm font-semibold text-light-on-surface-variant">
                {language === 'hi' ? '6 सेवाएं' : '6 Services'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-3 items-stretch">
              {LIFE_EVENTS.map((event) => {
                if (event.id === 'civic') {
                  return (
                    <Link
                      key={event.id}
                      href="/grievance"
                      className="h-full min-h-[112px] rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col items-start justify-between gap-2 text-left transition-colors duration-150 hover:bg-light-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
                    >
                      <span
                        className={`w-11 h-11 rounded-xl inline-flex items-center justify-center ${event.toneClass}`}
                      >
                        <LifeEventIcon name={event.iconName} />
                      </span>
                      <span className="text-base font-semibold text-light-on-surface leading-snug">
                        {language === 'hi' ? event.titleHi : event.titleEn}
                      </span>
                    </Link>
                  );
                }
                return (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => handleSelectLifeEvent(event)}
                    className="h-full min-h-[112px] rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-3.5 flex flex-col items-start justify-between gap-2 text-left transition-colors duration-150 hover:bg-light-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
                  >
                    <span
                      className={`w-11 h-11 rounded-xl inline-flex items-center justify-center ${event.toneClass}`}
                    >
                      <LifeEventIcon name={event.iconName} />
                    </span>
                    <span className="text-base font-semibold text-light-on-surface leading-snug">
                      {language === 'hi' ? event.titleHi : event.titleEn}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Column: Active Status & XAI Decision Card */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          <section aria-labelledby="xai-card-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="xai-card-heading"
                className="text-xl font-bold text-light-on-surface"
              >
                {language === 'hi' ? 'सक्रिय स्थिति' : 'Active Status'}
              </h2>
              <span className="font-mono text-xs font-medium text-light-tertiary tabular-nums whitespace-nowrap">
                SHA-256 • {activeGrievance.receiptHash}
              </span>
            </div>

            <article className="rounded-xl bg-light-surface-container-lowest border border-light-outline-variant p-4 md:p-5 flex flex-col gap-4">
              <header className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <div className="inline-flex items-center gap-1.5 text-light-tertiary">
                    <BadgeCheck className="w-4 h-4" aria-hidden="true" />
                    <span className="font-mono text-xs font-medium tabular-nums">
                      {language === 'hi'
                        ? `सत्यापित रसीद ${activeGrievance.receiptHash}`
                        : `Verified Receipt ${activeGrievance.receiptHash}`}
                    </span>
                  </div>
                  <h3 className="text-lg font-semibold text-light-on-surface">
                    {language === 'hi'
                      ? 'आपकी हालिया योजना और टिकट जांच'
                      : 'Your Recent Scheme & Ticket Check'}
                  </h3>
                </div>

                {/* Audio Read-Aloud Speaker Button */}
                <button
                  type="button"
                  onClick={handleAudioReadout}
                  aria-label="Read aloud active status and decision in Hindi or English"
                  aria-pressed={readingAudio}
                  className={`w-12 h-12 rounded-full inline-flex items-center justify-center shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary ${
                    readingAudio
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-primary-container text-light-primary hover:bg-light-surface-container'
                  }`}
                >
                  <Volume2 className="w-6 h-6" aria-hidden="true" />
                </button>
              </header>

              {/* Active Ticket Brief */}
              <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs text-light-primary tabular-nums">
                    {activeGrievance.ticketNumber} · {activeGrievance.status}
                  </p>
                  <p className="text-sm font-semibold text-light-on-surface truncate">
                    {language === 'hi'
                      ? activeGrievance.titleHi
                      : activeGrievance.titleEn}
                  </p>
                </div>
                <Link
                  href="/grievance"
                  className="text-xs font-semibold text-light-primary hover:underline whitespace-nowrap shrink-0"
                >
                  {language === 'hi' ? 'ट्रैक करें' : 'Track'}
                </Link>
              </div>

              {/* Scheme Eligibility Badges */}
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {displayedSchemes.map((scheme) => (
                    <span
                      key={scheme.id}
                      role="status"
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold ${
                        scheme.status === 'eligible'
                          ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                          : 'bg-light-warning-container text-light-on-warning-container'
                      }`}
                    >
                      {scheme.status === 'eligible' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {language === 'hi'
                          ? scheme.statusBadgeHi
                          : scheme.statusBadgeEn}
                      </span>
                    </span>
                  ))}
                </div>

                <p className="text-base text-light-on-surface-variant text-pretty">
                  {language === 'hi'
                    ? 'सरल भाषा में पात्रता कारण और वार्ड 12 शिकायत समयरेखा देखने के लिए नीचे टैप करें।'
                    : 'Tap below to see plain-language eligibility reasons and your active Ward 12 grievance timeline.'}
                </p>
              </div>

              {/* Primary CTA */}
              <footer className="flex flex-col gap-2">
                <Link
                  href="/grievance"
                  className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-light-primary text-light-on-primary text-base font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 hover:bg-light-on-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
                >
                  <ReceiptText className="w-5 h-5" aria-hidden="true" />
                  <span>
                    {language === 'hi'
                      ? 'क्यों? निर्णय रसीद देखें'
                      : 'Why? View Decision Receipt'}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setPrintReceiptOpen(true)}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-light-outline-variant bg-light-surface-container-low text-light-primary text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-primary-container transition-colors"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {language === 'hi'
                      ? 'आधिकारिक रसीद डाउनलोड / प्रिंट करें'
                      : 'Download / Print Official Receipt'}
                  </span>
                </button>
              </footer>
            </article>
          </section>
        </div>
      </div>

      <DpdpConsentModal
        open={consentModalOpen}
        language={language}
        onAccept={() => void handleAcceptConsent()}
        onCancel={() => {
          setConsentModalOpen(false);
          setPendingSubmitText(null);
          setPendingOcrTrigger(false);
        }}
      />

      <PrintableReceiptModal
        open={printReceiptOpen}
        onClose={() => setPrintReceiptOpen(false)}
        grievance={activeGrievance}
        schemes={schemes}
        language={language}
        dpdpConsentTimestamp={dpdpConsentTimestamp}
      />
    </CitizenShell>
  );
}
