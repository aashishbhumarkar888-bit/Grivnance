'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Markdown from 'react-markdown';
import {
  Bot,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAdminAccess } from '@/context/AdminAccessContext';
import { useJanSetu } from '@/context/JanSetuContext';

interface ChatSource {
  kind: 'web' | 'maps';
  title: string;
  uri: string;
  snippet?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  groundingMode?: 'standard' | 'search' | 'maps';
  modelUsed?: string;
  piiRedacted?: boolean;
  piiCategories?: string[];
  sources?: ChatSource[];
}

type GroundingMode = 'standard' | 'search' | 'maps';
type ChatModelChoice = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export function JanSetuChatDrawer() {
  const pathname = usePathname();
  const { adminUnlocked } = useAdminAccess();
  const { language } = useJanSetu();

  const defaultPersona =
    adminUnlocked && pathname?.startsWith('/officer') ? 'officer' : 'citizen';

  const [open, setOpen] = useState(false);
  const [personaOverride, setPersonaOverride] = useState<
    'citizen' | 'officer' | null
  >(null);
  const persona = adminUnlocked
    ? personaOverride ?? defaultPersona
    : 'citizen';
  const [groundingMode, setGroundingMode] = useState<GroundingMode>('standard');
  const [modelChoice, setModelChoice] =
    useState<ChatModelChoice>('gemini-4-hydrogen');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [userCoords, setUserCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);

  const threadEndRef = useRef<HTMLDivElement>(null);
  const msgCounterRef = useRef<number>(0);

  useEffect(() => {
    if (open) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const requestBrowserLocationIfNeeded = () => {
    if (
      userCoords ||
      typeof window === 'undefined' ||
      !navigator.geolocation
    ) {
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
      },
      () => {
        // Ignore refusal; server falls back cleanly to Bhopal Ward 12 coords
      },
      { timeout: 3000 }
    );
  };

  const handleSelectGrounding = (mode: GroundingMode) => {
    setGroundingMode(mode);
    if (mode === 'maps') {
      requestBrowserLocationIfNeeded();
      setModelChoice('gemini-4-hydrogen');
    } else if (mode === 'search') {
      setModelChoice('gemini-4-hydrogen');
    }
  };

  const sendMessageText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    setErrorMsg(null);
    msgCounterRef.current += 1;
    const userMsg: ChatMessage = {
      id: `usr-${msgCounterRef.current}`,
      role: 'user',
      text: trimmed,
    };

    const priorHistory = messages.map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: priorHistory,
          persona,
          groundingMode,
          model: modelChoice,
          language,
          ...(groundingMode === 'maps' && userCoords
            ? { userLatLng: userCoords }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Gemini chat request failed.');
      }

      msgCounterRef.current += 1;
      const botMsg: ChatMessage = {
        id: `bot-${msgCounterRef.current}`,
        role: 'model',
        text: data.reply,
        groundingMode: data.groundingMode,
        modelUsed: data.modelUsed,
        piiRedacted: Boolean(data.piiDetected),
        piiCategories: Array.isArray(data.piiCategories)
          ? data.piiCategories
          : [],
        sources: Array.isArray(data.groundingSources)
          ? data.groundingSources
          : [],
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to reach JanSetu AI Copilot.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessageText(input);
  };

  const quickPrompts =
    groundingMode === 'maps'
      ? [
          'Nearest Bhopal Municipal Corporation ward office or Jan Seva Kendra near Arera Colony',
          'PM-JAY Ayushman Bharat empaneled hospitals in Bhopal',
        ]
      : groundingMode === 'search'
      ? [
          'Latest PM-SVANidhi ₹10,000 working capital tranche eligibility rules 2026',
          'Madhya Pradesh Ladli Behna Yojana official portal & installment status updates',
        ]
      : persona === 'officer'
      ? [
          'What triggers automatic EL-0 to EL-3 CPGRAMS escalation?',
          'How does EXIF Haversine verification block hollow closures?',
        ]
      : [
          'Am I eligible for PM-SVANidhi and what documents do I need?',
          'How does Dual-Key Citizen Closure protect my Ward 12 complaint?',
        ];

  return (
    <>
      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open JanSetu Multi-Turn AI Copilot"
        className="print:hidden fixed bottom-20 md:bottom-6 right-4 md:right-6 z-40 min-h-[48px] px-4 py-2.5 rounded-full bg-light-primary text-light-on-primary shadow-lg hover:bg-light-on-primary-container inline-flex items-center gap-2 text-sm font-semibold transition-colors"
      >
        <MessageSquare className="w-4 h-4" aria-hidden="true" />
        <span>
          {language === 'hi' ? 'JanSetu AI चैट' : 'JanSetu AI Chat'}
        </span>
      </button>

      {/* Slide-Over Multi-Turn Chat Drawer */}
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="jansetu-chat-title"
          className="print:hidden fixed inset-0 z-50 bg-black/45 flex justify-end"
        >
          <div className="w-full max-w-lg h-full bg-light-surface-container-lowest border-l border-light-outline-variant flex flex-col shadow-2xl">
            {/* Drawer Header */}
            <header className="px-4 py-3 border-b border-light-outline-variant bg-light-primary text-light-on-primary flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-light-on-primary text-light-primary inline-flex items-center justify-center shrink-0">
                  <Bot className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2
                    id="jansetu-chat-title"
                    className="text-sm font-bold leading-tight truncate"
                  >
                    JanSetu AI Multi-Turn Copilot
                  </h2>
                  <p className="text-[11px] text-light-inverse-primary truncate">
                    DPDPA Zero-PII Shield • Gemini Search &amp; Maps Grounded
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setMessages([]);
                    setErrorMsg(null);
                  }}
                  aria-label="Reset conversation"
                  title="Reset chat history"
                  className="p-1.5 rounded-lg text-light-on-primary/85 hover:bg-light-on-primary/15"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close AI Copilot drawer"
                  className="p-1.5 rounded-lg text-light-on-primary/85 hover:bg-light-on-primary/15"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </header>

            {/* Controls Strip: Persona + Grounding Mode + Model */}
            <div className="px-4 py-2.5 bg-light-surface-container-low border-b border-light-outline-variant flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {adminUnlocked ? (
                  <div
                    role="group"
                    aria-label="Assistant persona"
                    className="inline-flex rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setPersonaOverride('citizen')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        persona === 'citizen'
                          ? 'bg-light-primary text-light-on-primary'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      Citizen Sahayak
                    </button>
                    <button
                      type="button"
                      onClick={() => setPersonaOverride('officer')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        persona === 'officer'
                          ? 'bg-light-primary text-light-on-primary'
                          : 'text-light-on-surface-variant'
                      }`}
                    >
                      Officer Copilot
                    </button>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-xs font-semibold text-light-primary">
                    Citizen Sahayak
                  </span>
                )}

                <select
                  aria-label="Gemini model tier"
                  value={modelChoice}
                  disabled={groundingMode !== 'standard'}
                  onChange={(e) =>
                    setModelChoice(e.target.value as ChatModelChoice)
                  }
                  className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 text-[11px] font-semibold text-light-on-surface disabled:opacity-60"
                >
                  <option value="gemini-4-hydrogen">
                    gemini-4-hydrogen (Full)
                  </option>
                  <option value="gemini-3.1-flash-lite">
                    gemini-3.1-flash-lite (Fast)
                  </option>
                </select>
              </div>

              {/* Grounding Toggle */}
              <div
                role="group"
                aria-label="Grounding tool mode"
                className="grid grid-cols-3 gap-1 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-0.5"
              >
                <button
                  type="button"
                  onClick={() => handleSelectGrounding('standard')}
                  className={`px-2 py-1.5 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                    groundingMode === 'standard'
                      ? 'bg-light-primary-container text-light-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Civic Rules</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectGrounding('search')}
                  className={`px-2 py-1.5 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                    groundingMode === 'search'
                      ? 'bg-light-primary-container text-light-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Google Search</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectGrounding('maps')}
                  className={`px-2 py-1.5 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                    groundingMode === 'maps'
                      ? 'bg-light-primary-container text-light-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Google Maps</span>
                </button>
              </div>
            </div>

            {/* Scrollable Message Thread */}
            <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3">
              {messages.length === 0 ? (
                <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-4 flex flex-col gap-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-light-primary">
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    <span>
                      Multi-Turn Civic Assistant ({groundingMode.toUpperCase()})
                    </span>
                  </div>
                  <p className="text-xs text-light-on-surface-variant leading-relaxed">
                    Ask follow-up questions in English or Hindi. Aadhaar, phone, PAN, and bank numbers are automatically scrubbed before Gemini sees your prompt.
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {quickPrompts.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void sendMessageText(q)}
                        className="text-left px-3 py-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant text-xs font-semibold text-light-on-surface hover:bg-light-primary-container transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-1.5 max-w-[90%] ${
                      msg.role === 'user' ? 'self-end items-end' : 'self-start items-start'
                    }`}
                  >
                    <div
                      className={`rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-light-primary text-light-on-primary'
                          : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface'
                      }`}
                    >
                      {msg.role === 'user' ? (
                        <p className="whitespace-pre-wrap">{msg.text}</p>
                      ) : (
                        <div className="markdown-body prose prose-sm max-w-none text-light-on-surface">
                          <Markdown>{msg.text}</Markdown>
                        </div>
                      )}
                    </div>

                    {msg.role === 'model' && msg.piiRedacted && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-light-tertiary">
                        <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                        <span>
                          PII masked before Gemini ({msg.piiCategories?.join(', ')})
                        </span>
                      </span>
                    )}

                    {/* Grounded Web & Maps Citations */}
                    {msg.role === 'model' &&
                      msg.sources &&
                      msg.sources.length > 0 && (
                        <div className="w-full rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-2.5 flex flex-col gap-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-light-on-surface-variant">
                            {msg.groundingMode === 'maps'
                              ? 'Verified Google Maps Sources'
                              : 'Verified Google Search Sources'}
                          </span>
                          <div className="flex flex-col gap-1">
                            {msg.sources.map((src, idx) => (
                              <a
                                key={`${src.uri}-${idx}`}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-start gap-1.5 text-xs font-semibold text-light-primary hover:underline"
                              >
                                {src.kind === 'maps' ? (
                                  <MapPin
                                    className="w-3.5 h-3.5 shrink-0 mt-0.5"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <ExternalLink
                                    className="w-3.5 h-3.5 shrink-0 mt-0.5"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="flex-1">
                                  {src.title}
                                  {src.snippet && (
                                    <span className="block text-[11px] font-normal text-light-on-surface-variant mt-0.5">
                                      “{src.snippet}”
                                    </span>
                                  )}
                                </span>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                  </div>
                ))
              )}

              {sending && (
                <div className="self-start inline-flex items-center gap-2 rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3.5 py-2.5 text-xs font-semibold text-light-on-surface-variant">
                  <Loader2 className="w-4 h-4 animate-spin text-light-primary" aria-hidden="true" />
                  <span>
                    Thinking ({groundingMode === 'maps'
                      ? 'Google Maps Grounding'
                      : groundingMode === 'search'
                      ? 'Google Search Grounding'
                      : modelChoice})...
                  </span>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl bg-light-error-container text-light-on-error-container border border-light-error/30 px-3.5 py-2.5 text-xs font-semibold"
                >
                  {errorMsg}
                </div>
              )}
              <div ref={threadEndRef} />
            </div>

            {/* Composer Form */}
            <form
              onSubmit={handleSubmit}
              className="p-3 border-t border-light-outline-variant bg-light-surface-container-lowest flex items-center gap-2"
            >
              <label htmlFor="jansetu-chat-input" className="sr-only">
                Ask JanSetu AI Copilot
              </label>
              <input
                id="jansetu-chat-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  groundingMode === 'maps'
                    ? 'Find municipal ward office, Jal Board, or PM-JAY hospital...'
                    : groundingMode === 'search'
                    ? 'Search live govt circulars & scheme guidelines...'
                    : 'Ask follow-up question in Hindi or English...'
                }
                className="flex-1 min-h-[42px] rounded-xl border border-light-outline-variant bg-light-surface px-3 text-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-1 focus:ring-light-primary"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="min-h-[42px] min-w-[42px] px-3.5 rounded-xl bg-light-primary text-light-on-primary inline-flex items-center justify-center hover:bg-light-on-primary-container transition-colors disabled:opacity-50"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
