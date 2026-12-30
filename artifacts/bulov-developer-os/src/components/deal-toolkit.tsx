import { useState } from 'react';
import { Copy, Download, FileArchive, FileText, Sparkles } from 'lucide-react';
import { useGenerateDeveloperOsAi, type DeveloperOsClientDeal, type DeveloperOsProject } from '@workspace/api-client-react';

type PacketItem = { name: string; content: string };
const rub = (n: number) => new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(n);
const redact = (value: string) => value
  .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email удалён]')
  .replace(/(?:\+?\d[\d\s().-]{8,}\d)/g, '[телефон удалён]')
  .replace(/\b(password|пароль|token|токен|secret|секрет|api[_ -]?key)\s*[:=]\s*\S+/gi, '$1: [удалено]');
function makePacket(deal: DeveloperOsClientDeal, project?: DeveloperOsProject): PacketItem[] {
  const client = deal.companyName || deal.clientName || '[ЗАКАЗЧИК: заполнить]';
  const title = project?.name || '[НАЗВАНИЕ ПРОЕКТА: заполнить]';
  const scope = project?.description || deal.notes || '[ОПИСАНИЕ РЕЗУЛЬТАТА: заполнить]';
  const placeholders = 'Неизвестные юридические реквизиты оставлены плейсхолдерами: [заполнить перед подписанием].';
  return [
    { name: 'Черновик договора НПД', content: `# Черновик договора оказания услуг (НПД)\n\n> Черновой шаблон, не юридическая консультация. Проверьте условия с профильным специалистом.\n\nДата: [ДАТА]\n\nИсполнитель: [ФИО, ИНН, адрес, платёжные реквизиты — заполнить]\nЗаказчик: ${client}\nИНН заказчика: ${deal.companyInn || '[ИНН заказчика — заполнить]'}\nАдрес и реквизиты: [заполнить]\n\n## Результат\nПроект: ${title}\nОбъём: ${scope}\nСтек: ${project?.stack.join(', ') || '[стек / среда передачи]'}\n\nСтоимость: ${deal.totalAmount ? rub(deal.totalAmount) : '[согласовать]'}\nАванс: ${rub(deal.prepayment30)} · финальный платёж: ${rub(deal.finalPayment70)}\nСроки, порядок приёмки и способ передачи: [согласовать и заполнить]\n\n${placeholders}\n\nПодписи: Исполнитель ____________________  Заказчик ____________________` },
    { name: 'Акт приёмки', content: `# Акт приёмки результата работ\n\nДата: [ДАТА]\n\nИсполнитель: [ФИО и реквизиты — заполнить]\nЗаказчик: ${client} · ИНН: ${deal.companyInn || '[заполнить]'}\n\nПередан результат по проекту «${title}»: ${scope}\nСтоимость по договору: ${deal.totalAmount ? rub(deal.totalAmount) : '[заполнить]'}\n\nЗамечания: [нет / перечислить]\nДата передачи: [заполнить]\n\nСтороны: ____________________ / ____________________` },
    { name: 'README передачи проекта', content: `# Передача проекта: ${title}\n\nЗаказчик: ${client}\nСтатус: ${deal.stage}\n\n## Состав передачи\n- Результат: ${scope}\n- Стек: ${project?.stack.join(', ') || '[заполнить]'}\n- Ссылка проекта: ${project?.liveUrl || '[добавить URL]'}\n- Репозиторий: ${project?.githubUrl || '[добавить URL / передать доступ отдельно]'}\n- Админ-панель: ${project?.adminUrl || '[указать при наличии]'}\n\n## Доступы и эксплуатация\nСекреты и пароли передаются отдельно через согласованный защищённый канал. Не добавляйте их в этот README.\n\n## Приёмка\nОткрытые вопросы и ограничения: [заполнить]\nПоддержка оплачена до: ${project?.supportPaidUntil ? new Date(project.supportPaidUntil).toLocaleDateString('ru-RU') : '[уточнить]'}\n\n${placeholders}` },
  ];
}
export function DealToolkit({ deal, project }: { deal: DeveloperOsClientDeal; project?: DeveloperOsProject }) {
  const ai = useGenerateDeveloperOsAi();
  const [result, setResult] = useState<{ mode: string; provider: string; content: string } | null>(null);
  const [error, setError] = useState('');
  const packet = makePacket(deal, project);
  const copy = async (value: string) => { try { await navigator.clipboard.writeText(value); } catch { setError('Не удалось скопировать. Проверьте разрешение буфера обмена.'); } };
  const download = (name: string, content: string) => {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${name.toLowerCase().replaceAll(/[^a-zа-я0-9]+/gi, '-')}.md`; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const generate = (action: 'assistant' | 'brief' | 'sales_reply') => {
    setError('');
    const safeContext = redact([`Задача: ${action}`, `Тариф: ${deal.tariff}`, `Предмет: ${project?.name || 'веб-разработка'}`, `Описание без персональных контактов: ${project?.description || deal.notes || 'запрос клиента, детали уточняются'}`, `Стек: ${project?.stack.join(', ') || 'не указан'}`, `Демо-сайт: ${project?.liveUrl || 'не указан'}`, `Бюджет: ${deal.totalAmount || 'не согласован'}`].join('\n')).slice(0, 8000);
    ai.mutate({ data: { action, context: safeContext } }, { onSuccess: response => setResult(response), onError: e => setError(e instanceof Error ? e.message : 'Не удалось получить результат ИИ.') });
  };
  return <div className="mt-3 grid gap-3 xl:grid-cols-[1fr_290px]">
    <section className="rounded-lg border border-border bg-muted/20 p-3">
      <div className="mb-2 flex items-center gap-2"><FileArchive size={14} className="text-primary"/><h4 className="text-[10px] font-bold">Пакет документов</h4></div>
      <p className="mb-3 text-[9px] leading-relaxed text-muted-foreground">Черновики из данных сделки и проекта. Не являются юридической консультацией; проверьте и заполните все плейсхолдеры.</p>
      <div className="space-y-2">{packet.map(item=><div key={item.name} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-2"><span className="text-[10px] font-medium">{item.name}</span><div className="flex gap-1"><button className="btn btn-quiet !px-2 !py-1 text-[9px]" onClick={()=>copy(item.content)} aria-label={`Копировать ${item.name}`}><Copy size={11}/>Копировать</button><button className="btn btn-quiet !px-2 !py-1 text-[9px]" onClick={()=>download(item.name,item.content)} aria-label={`Скачать ${item.name}`}><Download size={11}/>Скачать</button></div></div>)}</div>
      <div className="mt-2 flex justify-end gap-1"><button className="btn btn-quiet !px-2 !py-1 text-[9px]" onClick={()=>copy(packet.map(p=>`# ${p.name}\n\n${p.content}`).join('\n\n---\n\n'))}><Copy size={11}/>Копировать комплект</button><button className="btn btn-quiet !px-2 !py-1 text-[9px]" onClick={()=>download('komplekt-dokumentov',packet.map(p=>`# ${p.name}\n\n${p.content}`).join('\n\n---\n\n'))}><Download size={11}/>Скачать комплект</button></div>
    </section>
    <aside className="rounded-lg border border-primary/20 bg-accent/40 p-3">
      <div className="mb-2 flex items-center gap-2"><Sparkles size={14} className="text-primary"/><h4 className="text-[10px] font-bold">AI-помощник</h4></div>
      <div className="grid gap-1.5"><button className="btn btn-quiet justify-start !px-2 !py-1.5 text-[9px]" disabled={ai.isPending} onClick={()=>generate('brief')}><FileText size={11}/>Составить краткое ТЗ по заявке</button><button className="btn btn-quiet justify-start !px-2 !py-1.5 text-[9px]" disabled={ai.isPending} onClick={()=>generate('sales_reply')}><Sparkles size={11}/>Написать продающий отклик</button></div>
      <p className="mt-2 text-[9px] leading-relaxed text-muted-foreground">Если настроен ключ OpenAI/DeepSeek, контекст отправляется выбранному провайдеру; иначе API вернёт промпт для ручного использования. В контекст не включаются телефон, email и закрытые данные.</p>
      {ai.isPending&&<div className="skeleton mt-3 h-16"/>}
      {result&&<div className="mt-3 rounded-md border border-border bg-card p-2"><div className="mb-1 flex items-center justify-between"><span className="text-[9px] font-semibold">{result.mode==='generated'?'Сгенерированный текст':'Промпт для ручного использования'} · {result.provider}</span><button className="rounded p-1 hover:bg-muted" onClick={()=>copy(result.content)} aria-label="Копировать ответ ИИ"><Copy size={12}/></button></div><pre className="max-h-44 overflow-auto whitespace-pre-wrap text-[9px] leading-relaxed">{result.content}</pre></div>}
      {error&&<p role="alert" className="mt-2 text-[9px] text-destructive">{error}</p>}
    </aside>
  </div>;
}
