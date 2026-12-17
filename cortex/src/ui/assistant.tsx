'use client';
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from './app-context';
import { Button, Card, Chip, SectionTitle, inputCls } from './kit';
import { answerLocally, assistantScopeLabel, type ChatTurn } from '../core/assistant';

function starterPrompts(role: string): string[] {
  if (role === 'AM') {
    return [
      'Give me a monthly summary of my clients',
      'What is my total monthly retainer revenue?',
      'Which of my clients performed best?',
      'Which of my clients should I pitch first?',
      'Any at-risk accounts or open complaints?',
    ];
  }
  return [
    'Give me a monthly executive summary of revenue and performance',
    'What was our total monthly retainer revenue this month?',
    'Which client performed best?',
    'Show revenue and bandwidth breakdown by AM',
    'Which clients are at risk or have open complaints?',
  ];
}

function renderLines(text: string) {
  return text.split('\n').map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={i} className={line.trim() === '' ? 'h-2' : 'leading-relaxed'}>
        {parts.map((p, k) =>
          p.startsWith('**') && p.endsWith('**') ? (
            <strong key={k} className="font-medium text-ink">
              {p.slice(2, -2)}
            </strong>
          ) : (
            <React.Fragment key={k}>{p}</React.Fragment>
          ),
        )}
      </p>
    );
  });
}

export function AssistantChat({ compact = false, initialPrompt }: { compact?: boolean; initialPrompt?: string }) {
  const { state, user, backend, now } = useApp();
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      role: 'assistant',
      text:
        user.role === 'AM'
          ? `Hi ${user.name.split(' ')[0]} — I’m your personal Cortex AI assistant. I can answer questions about your ${state.clients.length} assigned clients, retainers, tracker performance, MOMs, and upsell priorities.`
          : `Hi ${user.name.split(' ')[0]} — I’m Cortex AI (${user.role} view). Ask me about monthly retainer revenue, top-performing clients, AM workload, MOM discussions, tracker insights, or executive summaries across all ${state.clients.length} visible clients.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [modeNote, setModeNote] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const ranInitial = useRef(false);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || busy) return;
    const nextHistory: ChatTurn[] = [...messages, { role: 'user', text: trimmed }];
    setMessages(nextHistory);
    setInput('');
    setBusy(true);
    try {
      if (backend.ai?.askAssistant) {
        const res = await backend.ai.askAssistant({ question: trimmed, history: nextHistory.slice(-8) });
        setModeNote(res.mode === 'live' ? `Live AI · ${res.model}` : 'Live data · Demo AI mode');
        setMessages((m) => [...m, { role: 'assistant', text: res.answer }]);
      } else {
        const ans = answerLocally(state, user, trimmed, now);
        setModeNote('Live data · Local analytics');
        setMessages((m) => [...m, { role: 'assistant', text: ans }]);
      }
    } catch (e) {
      const fallback = answerLocally(state, user, trimmed, now);
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          text: `${fallback}\n\n_(Fallback used: ${e instanceof Error ? e.message : 'assistant endpoint unavailable'})_`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  useEffect(() => {
    if (initialPrompt && !ranInitial.current) {
      ranInitial.current = true;
      ask(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  const prompts = starterPrompts(user.role);

  return (
    <div className={`flex flex-col ${compact ? 'h-full' : 'min-h-[68vh]'}`}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <Chip tone="blue">{assistantScopeLabel(user)}</Chip>
        {modeNote && <Chip tone="grey">{modeNote}</Chip>}
      </div>

      <div className="flex flex-wrap gap-1.5 mb-3">
        {prompts.map((p) => (
          <button
            key={p}
            disabled={busy}
            onClick={() => ask(p)}
            className="text-xs px-2.5 py-1.5 rounded-full border border-line bg-surface hover:bg-hover text-ink text-left transition-colors disabled:opacity-50"
          >
            {p}
          </button>
        ))}
      </div>

      <Card className={`flex-1 overflow-y-auto p-4 space-y-3 ${compact ? 'max-h-[55vh]' : 'max-h-[56vh]'} bg-bg`}>
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13px] ${
                m.role === 'user' ? 'bg-blue text-white' : 'bg-surface border border-line text-ink'
              }`}
            >
              {m.role === 'user' ? m.text : renderLines(m.text)}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="rounded-2xl px-3.5 py-2.5 text-[13px] bg-surface border border-line text-ink2">
              Analyzing your workspace data…
            </div>
          </div>
        )}
        <div ref={endRef} />
      </Card>

      <form
        className="flex gap-2 mt-3"
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
      >
        <input
          className={`${inputCls} flex-1`}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            user.role === 'AM'
              ? 'Ask about your clients, retainers, MOMs, or performance…'
              : 'Ask about monthly revenue, best client, any AM, or client status…'
          }
          disabled={busy}
        />
        <Button kind="primary" type="submit" disabled={busy || !input.trim()}>
          {busy ? 'Thinking…' : 'Ask'}
        </Button>
      </form>
    </div>
  );
}

export function AssistantPage({ initialPrompt }: { initialPrompt?: string }) {
  const { user } = useApp();
  return (
    <div>
      <SectionTitle
        title="Cortex AI Assistant"
        sub={
          user.role === 'AM'
            ? 'Your personal assistant — answers questions strictly from your own assigned clients, MOMs, retainers, and tracker data.'
            : 'Executive & management assistant — answers questions across all AMs, monthly retainers, performance insights, MOMs, and upsell rankings.'
        }
      />
      <AssistantChat initialPrompt={initialPrompt} />
    </div>
  );
}
