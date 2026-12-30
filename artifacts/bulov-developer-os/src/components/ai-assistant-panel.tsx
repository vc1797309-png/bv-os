import { useEffect, useState } from 'react';
import { Copy, Send, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useGenerateDeveloperOsAi } from '@workspace/api-client-react';

type AiResult = {
  mode: 'generated' | 'prompt';
  provider: 'openai' | 'deepseek' | 'none';
  content: string;
};

const redact = (value: string) => value
  .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email удалён]')
  .replace(/(?:\+?\d[\d\s().-]{8,}\d)/g, '[телефон удалён]')
  .replace(/\b(password|пароль|token|токен|secret|секрет|api[_ -]?key)\s*[:=]\s*\S+/gi, '$1: [удалено]');

export function AiAssistantPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const generate = useGenerateDeveloperOsAi();
  const [context, setContext] = useState('');
  const [result, setResult] = useState<AiResult | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open, onClose]);

  if (!open) return null;

  const submit = () => {
    const safeContext = redact(context.trim()).slice(0, 8000);
    if (!safeContext) return;
    setError('');
    setCopied(false);
    generate.mutate(
      { data: { action: 'assistant', context: safeContext } },
      {
        onSuccess: (response) => setResult(response),
        onError: (cause) => setError(cause instanceof Error ? cause.message : 'Не удалось получить ответ. Повторите попытку.'),
      },
    );
  };

  const copyResult = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.content);
      setCopied(true);
    } catch {
      setError('Не удалось скопировать текст. Проверьте разрешение буфера обмена.');
    }
  };

  return (
    <>
      <button className="fixed inset-0 z-40 cursor-default bg-slate-950/35" onClick={onClose} aria-label="Закрыть AI-панель" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-assistant-title"
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[460px] flex-col border-l border-border bg-background shadow-2xl"
        data-testid="ai-assistant-panel"
      >
        <header className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-accent p-2 text-primary"><Sparkles size={17} /></div>
            <div>
              <h2 id="ai-assistant-title" className="text-sm font-bold">AI-помощник BV OS</h2>
              <p className="mt-0.5 text-[10px] text-muted-foreground">Рабочие вопросы и идеи по проектам</p>
            </div>
          </div>
          <button className="btn btn-quiet !p-2" onClick={onClose} aria-label="Закрыть AI-панель"><X size={16} /></button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="rounded-lg border border-primary/20 bg-accent/40 p-3 text-[10px] leading-relaxed text-muted-foreground">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-foreground"><ShieldCheck size={12} /> Приватность контекста</div>
            Если в Replit Secrets настроен ключ OpenAI или DeepSeek, текст запроса отправляется выбранному провайдеру. Без ключа API подготовит промпт для ручного использования. Не вставляйте пароли, токены и закрытые клиентские данные.
          </div>

          <label className="block text-xs font-semibold" htmlFor="ai-assistant-context">Ваш вопрос или контекст</label>
          <textarea
            id="ai-assistant-context"
            className="field min-h-40 w-full resize-y text-xs leading-relaxed"
            maxLength={8000}
            value={context}
            onChange={(event) => setContext(event.target.value)}
            placeholder="Например: помоги разбить интеграцию сайта с CRM на этапы, обозначить риски и критерии готовности."
            data-testid="input-ai-assistant-context"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="mono text-[9px] text-muted-foreground">{context.length}/8000</span>
            <button
              className="btn btn-primary"
              onClick={submit}
              disabled={!context.trim() || generate.isPending}
              data-testid="button-ai-assistant-submit"
            >
              <Send size={13} />{generate.isPending ? 'Готовлю ответ…' : 'Отправить'}
            </button>
          </div>

          {generate.isPending && <div className="skeleton h-32" aria-label="Генерируется ответ" />}
          {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">{error}</p>}
          {result && (
            <section className="rounded-lg border border-border bg-card p-4" aria-live="polite">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold">{result.mode === 'generated' ? 'Ответ помощника' : 'Промпт для ручного использования'}</h3>
                  <p className="mt-1 text-[9px] uppercase tracking-wider text-muted-foreground">Провайдер: {result.provider}</p>
                </div>
                <button className="btn btn-quiet !px-2 !py-1.5 text-[10px]" onClick={copyResult}>
                  <Copy size={12} />{copied ? 'Скопировано' : 'Копировать'}
                </button>
              </div>
              <pre className="max-h-[45vh] overflow-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed">{result.content}</pre>
            </section>
          )}
        </div>
      </aside>
    </>
  );
}
