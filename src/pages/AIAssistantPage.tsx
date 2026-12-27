import React, { useEffect, useRef, useState } from 'react';
import { Bot, Check, Loader2, Mic, MicOff, Send, X } from 'lucide-react';
import type { ChatMessage } from '../types';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiRequest } from '../services/api';

const QUICK_PROMPTS = [
  'Which devices are currently ON?',
  'Turn off all bedroom lights',
  'Set Living Room AC temperature to 24 degrees',
  "Show today's electricity consumption",
  'Create a morning automation for Bedroom Ambient Light at 06:30',
  'Find appliances consuming unnecessary electricity',
];

export function AIAssistantPage() {
  const { geminiConfigured } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    apiRequest<ChatMessage[]>('/api/ai/history')
      .then((res) => setMessages(res))
      .catch(() => {
        // leave empty on initial load failure
      });
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const optimistic: ChatMessage = {
      id: `local_${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setInput('');
    setLoading(true);
    setVoiceError('');

    try {
      const reply = await apiRequest<ChatMessage>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: trimmed }),
      });
      setMessages((prev) => [...prev, reply]);
    } catch (err) {
      const errText = err instanceof ApiError ? err.message : 'Unable to reach AI Assistant.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: errText,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async (actionId: string, approved: boolean) => {
    try {
      const res = await apiRequest<{ status: string; message: ChatMessage }>('/api/ai/confirm', {
        method: 'POST',
        body: JSON.stringify({ actionId, approved }),
      });
      setMessages((prev) =>
        prev
          .map((m) =>
            m.pendingConfirmation?.actionId === actionId
              ? { ...m, pendingConfirmation: null }
              : m
          )
          .concat(res.message)
      );
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `cerr_${Date.now()}`,
          role: 'assistant',
          content: err instanceof ApiError ? err.message : 'Could not complete confirmation.',
          createdAt: new Date().toISOString(),
        },
      ]);
    }
  };

  const toggleVoiceInput = () => {
    setVoiceError('');
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceError('Speech recognition is not supported in this browser. Type your command instead.');
      return;
    }

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onstart: () => void;
      onend: () => void;
      onerror: () => void;
      onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      start: () => void;
    };
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => {
      setListening(false);
      setVoiceError('Voice capture stopped or microphone access was denied.');
    };
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || '';
      if (transcript) setInput(transcript);
    };
    recognition.start();
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[540px] glass-surface rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl accent-gradient text-white flex items-center justify-center shrink-0 ${
              loading ? 'animate-pulse' : ''
            }`}
          >
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display font-semibold text-base leading-tight">
              AI Home Assistant
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {geminiConfigured
                ? 'Structured tool calling with confirmation guardrails'
                : 'Waiting for server Gemini API key in Settings > Secrets'}
            </p>
          </div>
        </div>
      </div>

      {/* Suggestion prompts */}
      <div className="px-4 py-3 border-b border-slate-200/80 dark:border-white/[0.08] flex gap-2 overflow-x-auto">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => sendMessage(prompt)}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg bg-slate-200/70 dark:bg-white/[0.06] hover:bg-indigo-500/15 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto">
            <div className="w-12 h-12 rounded-2xl accent-gradient text-white flex items-center justify-center mb-4">
              <Bot className="w-6 h-6" />
            </div>
            <h2 className="font-display text-lg font-semibold">Ask about or control your home</h2>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              Every action runs through validated server functions. Device switches and new
              automation rules always ask for your confirmation first.
            </p>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'accent-gradient text-white'
                  : 'bg-slate-200/60 dark:bg-[#131C33] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-white/[0.08]'
              }`}
            >
              <p className="whitespace-pre-wrap">{msg.content}</p>

              {msg.toolCalls && msg.toolCalls.length > 0 && (
                <div className="mt-2.5 pt-2.5 border-t border-slate-300/60 dark:border-white/10 text-xs text-slate-600 dark:text-slate-400">
                  Validated functions:{' '}
                  {msg.toolCalls.map((t) => t.tool).join(' · ')}
                </div>
              )}

              {msg.pendingConfirmation && (
                <div className="mt-3 p-3.5 rounded-xl bg-amber-500/12 border border-amber-500/30 space-y-2.5">
                  <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
                    Confirm action: {msg.pendingConfirmation.summary}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleConfirm(msg.pendingConfirmation!.actionId, true)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1 hover:bg-emerald-500 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Confirm</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirm(msg.pendingConfirmation!.actionId, false)}
                      className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-white/10 text-slate-800 dark:text-slate-200 text-xs font-medium flex items-center gap-1 hover:opacity-90 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
            <span>Checking home status and validating actions...</span>
          </div>
        )}
      </div>

      {voiceError && (
        <div className="px-5 py-2 text-xs text-rose-600 dark:text-rose-400 border-t border-slate-200/70 dark:border-white/[0.06]">
          {voiceError}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="p-4 border-t border-slate-200/80 dark:border-white/[0.08] flex items-center gap-2"
      >
        <button
          type="button"
          onClick={toggleVoiceInput}
          aria-label={listening ? 'Stop voice input' : 'Start voice input'}
          className={`p-3 rounded-xl border transition-colors cursor-pointer ${
            listening
              ? 'bg-rose-600 text-white border-rose-500'
              : 'bg-white dark:bg-[#131C33] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10'
          }`}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          type="text"
          aria-label="Message AI Home Assistant"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type a command like “Which devices are currently ON?”"
          className="flex-1 px-4 py-2.5 rounded-xl bg-white dark:bg-[#131C33] border border-slate-200 dark:border-white/10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="px-4 py-2.5 rounded-xl accent-gradient text-white font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline text-sm">Send</span>
        </button>
      </form>
    </div>
  );
}
