import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  getListDeveloperOsProjectTasksQueryKey,
  getListDeveloperOsProjectsQueryKey,
  getListDeveloperOsDealsQueryKey,
  useListDeveloperOsProjectTasks,
  useCreateDeveloperOsProjectTask,
  useUpdateDeveloperOsProjectTask,
  useDeleteDeveloperOsProjectTask,
  useSearchDeveloperOsCredentials,
  useListDeveloperOsProjects,
  useListDeveloperOsDocs,
  useListDeveloperOsChannels,
  useListDeveloperOsDeals,
} from '@workspace/api-client-react';
import type { DeveloperOsProject, DeveloperOsClientDeal, DeveloperOsCredentialSearchResult } from '@workspace/api-client-react';
import { CalendarDays, Check, Copy, KeyRound, Plus, Search, ShieldAlert, Trash2, X } from 'lucide-react';

const rub = (amount: number) => new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(amount);
const today = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Omsk', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  return `${parts.find(part=>part.type==='year')?.value}-${parts.find(part=>part.type==='month')?.value}-${parts.find(part=>part.type==='day')?.value}`;
};

export function ProjectTasks({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const tasks = useListDeveloperOsProjectTasks();
  const create = useCreateDeveloperOsProjectTask();
  const update = useUpdateDeveloperOsProjectTask();
  const remove = useDeleteDeveloperOsProjectTask();
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const rows = (tasks.data ?? []).filter(task => task.projectId === projectId);
  const done = rows.filter(task => task.isDone).length;
  const currentDay = today();
  const soonThrough = new Date(`${currentDay}T12:00:00Z`);
  soonThrough.setUTCDate(soonThrough.getUTCDate() + 2);
  const soonThroughText = soonThrough.toISOString().slice(0, 10);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getListDeveloperOsProjectTasksQueryKey() });
    qc.invalidateQueries({ queryKey: getListDeveloperOsProjectsQueryKey() });
  };
  const addTask = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || create.isPending) return;
    create.mutate({ projectId, data: { title: title.trim(), ...(dueDate ? { dueDate } : {}) } }, {
      onSuccess: () => { setTitle(''); setDueDate(''); refresh(); },
    });
  };
  return <section className="mt-4 border-t border-border pt-3" aria-label="Задачи проекта">
    <div className="mb-2 flex items-center justify-between text-[10px]">
      <span className="font-semibold">Задачи проекта</span>
      <span className="mono text-muted-foreground" data-testid={`text-task-progress-${projectId}`}>{done}/{rows.length} · {rows.length ? Math.round(done / rows.length * 100) : 0}%</span>
    </div>
    <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${rows.length ? done / rows.length * 100 : 0}%` }}/></div>
    {tasks.isLoading ? <div className="skeleton h-9"/> : tasks.isError ? <div className="flex items-center justify-between text-[10px] text-destructive"><span>Не удалось загрузить задачи</span><button className="underline" onClick={() => tasks.refetch()}>Повторить</button></div> : <div className="mb-2 space-y-1.5">
      {rows.map(task => {
        const taskDay = task.dueDate?.slice(0, 10);
        const overdue = !!taskDay && taskDay < currentDay && !task.isDone;
        const soon = !!taskDay && taskDay >= currentDay && taskDay <= soonThroughText && !task.isDone;
        return <div key={task.id} className="group flex items-center gap-2 rounded-lg bg-muted/40 px-2 py-1.5" data-testid={`row-task-${task.id}`}>
          <button type="button" className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${task.isDone ? 'border-primary bg-primary text-white' : 'border-border bg-card'}`} aria-label={task.isDone ? 'Отметить задачу невыполненной' : 'Отметить задачу выполненной'} data-testid={`button-task-toggle-${task.id}`} onClick={() => update.mutate({ taskId: task.id, data: { isDone: !task.isDone } }, { onSuccess: refresh })}>{task.isDone && <Check size={11}/>}</button>
          <span className={`min-w-0 flex-1 truncate text-[10px] ${task.isDone ? 'text-muted-foreground line-through' : ''}`}>{task.title}</span>
          {task.dueDate && <time className={`mono shrink-0 text-[9px] ${overdue ? 'font-semibold text-destructive' : soon ? 'font-semibold text-amber-600' : 'text-muted-foreground'}`} title={overdue ? 'Просрочено' : soon ? 'Скоро срок' : 'Срок'}>{new Date(`${task.dueDate.slice(0,10)}T12:00:00`).toLocaleDateString('ru-RU',{day:'2-digit',month:'short'})}{overdue ? ' · просрочено' : soon ? ' · скоро' : ''}</time>}
          <button type="button" className="rounded p-1 text-muted-foreground opacity-70 hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100" aria-label="Удалить задачу" data-testid={`button-task-delete-${task.id}`} onClick={() => { if (window.confirm(`Удалить задачу «${task.title}»?`)) remove.mutate({ taskId: task.id }, { onSuccess: refresh }); }}><Trash2 size={12}/></button>
        </div>;
      })}
      {!rows.length && <p className="py-1 text-[10px] text-muted-foreground">Сроки и следующие шаги появятся здесь.</p>}
    </div>}
    {(create.isError || update.isError || remove.isError) && <p role="alert" className="mb-2 text-[10px] text-destructive">Не удалось сохранить изменение задачи. Повторите попытку.</p>}
    <form onSubmit={addTask} className="grid grid-cols-[1fr_auto] gap-1.5">
      <input className="field h-8 min-w-0 px-2 text-[10px]" aria-label="Название задачи" placeholder="Добавить следующий шаг…" value={title} onChange={event => setTitle(event.target.value)} maxLength={240} data-testid={`input-task-title-${projectId}`}/>
      <div className="flex gap-1">
        <label className="sr-only" htmlFor={`task-date-${projectId}`}>Срок задачи</label>
        <input id={`task-date-${projectId}`} className="field h-8 w-[42px] p-1 text-[10px] focus:w-[130px]" type="date" aria-label="Срок задачи" value={dueDate} onChange={event => setDueDate(event.target.value)} data-testid={`input-task-date-${projectId}`}/>
        <button type="submit" disabled={!title.trim() || create.isPending} className="btn btn-quiet !h-8 !w-8 !p-0" aria-label="Добавить задачу" data-testid={`button-task-add-${projectId}`}><Plus size={14}/></button>
      </div>
    </form>
  </section>;
}

export function ProjectOffer({ project, onClose }: { project: DeveloperOsProject; onClose: () => void }) {
  const [employees, setEmployees] = useState(7);
  const [ownPrice, setOwnPrice] = useState(42800);
  const [copied, setCopied] = useState(false);
  const annualCloud = employees * 1200 * 12;
  const savings = annualCloud - ownPrice;
  const savingsLine = savings >= 0
    ? `экономия относительно облака — ${rub(savings)}`
    : `затраты на собственную CRM выше на ${rub(Math.abs(savings))}`;
  const message = `Здравствуйте! Показываю проект «${project.name}» — демо: ${project.liveUrl || '[ссылка на демо]'}.\n\nСобственная CRM остаётся в вашей собственности: разовая оплата без ежемесячной подписки за каждого сотрудника, полный доступ к данным и возможность развивать систему под свои процессы.\n\nПри ${employees} сотрудниках облачный сервис обойдётся примерно в ${rub(annualCloud)} за год. Собственная CRM — ${rub(ownPrice)} за первый год; ${savingsLine}.`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(message); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { setCopied(false); }
  };
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="offer-title" className="w-full max-w-xl rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6">
      <div className="flex items-start justify-between"><div><div className="mono text-[10px] uppercase tracking-widest text-primary">Коммерческое предложение</div><h2 id="offer-title" className="mt-1 text-xl font-bold">{project.name}</h2></div><button className="btn btn-quiet !p-2" onClick={onClose} aria-label="Закрыть предложение"><X size={15}/></button></div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <label className="text-xs font-semibold">Сотрудники<input className="field mt-1.5 h-10" type="number" min="1" value={employees} onChange={event => setEmployees(Math.max(1, Number(event.target.value)||1))} data-testid="input-offer-employees"/></label>
        <label className="text-xs font-semibold">CRM на первый год, ₽<input className="field mt-1.5 h-10" type="number" min="0" value={ownPrice} onChange={event => setOwnPrice(Math.max(0, Number(event.target.value)||0))} data-testid="input-offer-own-price"/></label>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
         {[['Облако / год',annualCloud],['Своя CRM',ownPrice],[savings >= 0 ? 'Экономия' : 'Переплата',Math.abs(savings)]].map(([label,value]) => <div className="rounded-xl border border-border bg-muted/40 p-3" key={label}><div className="text-[10px] text-muted-foreground">{label}</div><div className="numeric mt-1 text-sm font-semibold">{rub(Number(value))}</div></div>)}
      </div>
      <label className="mt-4 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Текст для WhatsApp / Telegram<textarea className="field mt-1.5 min-h-36 resize-y text-xs leading-relaxed" value={message} readOnly aria-label="Готовый текст предложения" data-testid="text-offer-message"/></label>
      <button className="btn btn-primary mt-4 w-full" onClick={copy} data-testid="button-offer-copy"><Copy size={14}/>{copied ? 'Скопировано' : 'Скопировать текст'}</button>
    </section>
  </div>;
}

export function CrmSavings({ deal, onAppend }: { deal: DeveloperOsClientDeal; onAppend: (text: string) => void }) {
  const [employees, setEmployees] = useState(7);
  const [monthly, setMonthly] = useState(1200);
  const [ownCost, setOwnCost] = useState(42800);
  const annual = employees * monthly * 12;
  const savings = annual - ownCost;
  const comparison = savings >= 0 ? `расчётная экономия — ${rub(savings)}` : `затраты на собственную CRM выше на ${rub(Math.abs(savings))}`;
  const line = `\n\nРасчёт стоимости владения CRM: ${employees} сотрудников × ${rub(monthly)} в месяц = ${rub(annual)} за год в облаке. Стоимость собственной CRM в первый год — ${rub(ownCost)}; ${comparison}.`;
  return <div className="mt-3 rounded-lg border border-blue-200/70 bg-blue-50/50 p-2.5 dark:border-blue-900 dark:bg-blue-950/30">
    <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold text-blue-900 dark:text-blue-200"><CalendarDays size={12}/>Сравнение стоимости CRM</div>
    <div className="grid grid-cols-3 gap-1.5">
      <label className="text-[9px] text-muted-foreground">Сотрудники<input aria-label="Число сотрудников" className="field mt-1 h-7 px-1.5 text-[10px]" type="number" min="1" value={employees} onChange={e=>setEmployees(Math.max(1,Number(e.target.value)||1))} data-testid={`input-savings-employees-${deal.id}`}/></label>
      <label className="text-[9px] text-muted-foreground">₽ / сотрудник / мес<input aria-label="Стоимость одного сотрудника в месяц" className="field mt-1 h-7 px-1.5 text-[10px]" type="number" min="0" value={monthly} onChange={e=>setMonthly(Math.max(0,Number(e.target.value)||0))} data-testid={`input-savings-monthly-${deal.id}`}/></label>
      <label className="text-[9px] text-muted-foreground">Своя CRM, ₽ / год<input aria-label="Стоимость своей CRM за первый год" className="field mt-1 h-7 px-1.5 text-[10px]" type="number" min="0" value={ownCost} onChange={e=>setOwnCost(Math.max(0,Number(e.target.value)||0))} data-testid={`input-savings-own-${deal.id}`}/></label>
    </div>
     <div className="mt-2 flex flex-wrap justify-between gap-1 text-[9px]"><span>Облако / год <b className="numeric">{rub(annual)}</b></span><span>Своя CRM <b className="numeric">{rub(ownCost)}</b></span><span className={savings >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700'}>{savings >= 0 ? 'Экономия' : 'Переплата'} <b className="numeric">{rub(Math.abs(savings))}</b></span></div>
    <button className="btn btn-quiet mt-2 w-full !py-1.5 text-[9px]" onClick={()=>onAppend(line)} data-testid={`button-savings-contract-${deal.id}`}>Добавить расчёт в договор</button>
  </div>;
}

type SearchEntry = { title: string; detail: string; path: string; icon: string };
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [, setLocation] = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState('');
  const [credentials, setCredentials] = useState<DeveloperOsCredentialSearchResult[]>([]);
  const [credentialSearched, setCredentialSearched] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const projects = useListDeveloperOsProjects();
  const docs = useListDeveloperOsDocs();
  const channels = useListDeveloperOsChannels();
  const deals = useListDeveloperOsDeals();
  const searchSecrets = useSearchDeveloperOsCredentials({ mutation: { gcTime: 0 } });
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); onOpenChange(!open); }
      if (event.key === 'Escape' && open) onOpenChange(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onOpenChange]);
  useEffect(() => {
    if (open) { previousFocus.current = document.activeElement as HTMLElement; setQuery(''); setCredentials([]); setCredentialSearched(false); searchSecrets.reset(); window.setTimeout(()=>inputRef.current?.focus(), 0); }
    else { setCredentials([]); setCredentialSearched(false); searchSecrets.reset(); previousFocus.current?.focus?.(); }
  }, [open]);
  useEffect(() => { setSelectedIndex(0); }, [query]);
  const entries = useMemo<SearchEntry[]>(() => {
    const needle = query.trim().toLocaleLowerCase('ru');
    if (!needle) return [];
    const all: SearchEntry[] = [
      ...(projects.data ?? []).filter(p=>`${p.name} ${p.niche}`.toLocaleLowerCase('ru').includes(needle)).map(p=>({title:p.name,detail:p.niche||'Проект',path:'/projects',icon:'Проект'})),
      ...(docs.data ?? []).filter(d=>`${d.title} ${d.contentMarkdown} ${d.tags.join(' ')}`.toLocaleLowerCase('ru').includes(needle)).map(d=>({title:d.title,detail:'Документ · '+d.category,path:'/docs',icon:'Знание'})),
      ...(channels.data ?? []).filter(c=>c.name.toLocaleLowerCase('ru').includes(needle)).map(c=>({title:c.name,detail:'Канал · '+c.type,path:'/channels',icon:'Канал'})),
      ...(deals.data ?? []).filter(d=>`${d.clientName} ${d.companyName??''} ${d.tariff}`.toLocaleLowerCase('ru').includes(needle)).map(d=>({title:d.clientName,detail:(d.companyName||'Сделка')+' · '+d.tariff,path:'/crm',icon:'Сделка'})),
    ];
    return all.slice(0, 12);
  }, [query,projects.data,docs.data,channels.data,deals.data]);
  const go = (path:string) => { setLocation(path); onOpenChange(false); };
  const searchVault = () => {
    if (query.trim().length < 2) return;
    setCredentials([]);
    setCredentialSearched(false);
    searchSecrets.mutate({ data: { query: query.trim() } }, {
      onSuccess: result => { setCredentials(result); setCredentialSearched(true); searchSecrets.reset(); },
      onError: () => { setCredentials([]); setCredentialSearched(false); },
    });
  };
  if (!open) return null;
  return <div className="fixed inset-0 z-[70] flex items-start justify-center bg-slate-950/45 p-3 pt-[9vh] backdrop-blur-[2px]" onMouseDown={event=>{if(event.target===event.currentTarget)onOpenChange(false);}}>
    <section role="dialog" aria-modal="true" aria-labelledby="command-title" className="w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
      <h2 id="command-title" className="sr-only">Поиск по рабочему пространству</h2>
       <div className="flex items-center gap-3 border-b border-border px-4"><Search size={17} className="text-muted-foreground"/><input ref={inputRef} className="h-14 min-w-0 flex-1 bg-transparent text-sm outline-none" value={query} onChange={e=>{setQuery(e.target.value);setCredentials([]);setCredentialSearched(false);searchSecrets.reset();}} onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setSelectedIndex(index=>Math.min(Math.max(entries.length-1,0),index+1));}else if(e.key==='ArrowUp'){e.preventDefault();setSelectedIndex(index=>Math.max(0,index-1));}else if(e.key==='Enter'&&entries[selectedIndex]){e.preventDefault();go(entries[selectedIndex].path);}else if(e.key==='Tab'){const dialog=e.currentTarget.closest('[role="dialog"]');const focusables=dialog?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled])');if(focusables?.length){const first=focusables[0];const last=focusables[focusables.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}}}} placeholder="Проект, заметка, канал или клиент…" aria-label="Поиск по рабочему пространству" data-testid="input-command-search"/><kbd className="rounded border border-border px-1.5 py-1 text-[10px] text-muted-foreground">ESC</kbd><button className="sr-only" onClick={()=>onOpenChange(false)} aria-label="Закрыть поиск"><X size={16}/></button></div>
      <div className="max-h-[55dvh] overflow-y-auto p-2" role="listbox" aria-label="Результаты поиска">
        {query.trim() && <div className="px-2 py-1 text-[9px] font-semibold uppercase tracking-widest text-muted-foreground">Рабочее пространство</div>}
        {entries.map((entry,index)=><button key={`${entry.path}-${entry.title}-${index}`} role="option" aria-selected={selectedIndex===index} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-accent focus:bg-accent focus:outline-none ${selectedIndex===index?'bg-accent':''}`} onMouseEnter={()=>setSelectedIndex(index)} onClick={()=>go(entry.path)} data-testid={`command-result-${index}`}><span className="w-16 shrink-0 text-[9px] font-semibold uppercase tracking-wide text-primary">{entry.icon}</span><span className="min-w-0 flex-1 truncate text-xs font-semibold">{entry.title}</span><span className="truncate text-[10px] text-muted-foreground">{entry.detail}</span></button>)}
        {query.trim() && !entries.length && <p className="px-3 py-5 text-center text-xs text-muted-foreground">{projects.isLoading||docs.isLoading||channels.isLoading||deals.isLoading?'Загружаем индекс…':'Совпадений пока нет.'}</p>}
        {query.trim().length >= 2 && <div className="mt-2 border-t border-border pt-2"><button type="button" onClick={searchVault} disabled={searchSecrets.isPending} className="flex w-full items-center gap-2 rounded-lg border border-amber-300/60 bg-amber-50/70 px-3 py-2.5 text-left text-[11px] font-semibold text-amber-900 hover:border-amber-500 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200" data-testid="button-search-protected-access"><KeyRound size={14}/>{searchSecrets.isPending?'Поиск в защищённых доступах…':'Искать в защищённых доступах'}<span className="ml-auto flex items-center gap-1 text-[9px] font-normal"><ShieldAlert size={12}/>по запросу</span></button>
          {searchSecrets.isError&&<p role="alert" className="px-2 py-2 text-[10px] text-destructive">Не удалось выполнить защищённый поиск. Попробуйте ещё раз.</p>}
          {credentials.map((credential,index)=><div key={`${credential.projectId}-${index}`} className="mt-2 rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-xs dark:border-amber-900 dark:bg-amber-950/20" data-testid={`credential-result-${index}`}><div className="font-semibold">{credential.projectName} <span className="font-normal text-muted-foreground">· {credential.role}</span></div><div className="mt-2 grid grid-cols-2 gap-2"><div><span className="text-[9px] text-muted-foreground">Логин</span><div className="break-all font-mono">{credential.username}</div></div><div><span className="text-[9px] text-muted-foreground">Пароль</span><div className="break-all font-mono">{credential.password}</div></div></div></div>)}
           {credentials.length===0&&credentialSearched&&<p className="px-2 py-2 text-[10px] text-muted-foreground">Защищённых доступов по запросу не найдено.</p>}
        </div>}
      </div>
      <footer className="flex items-center justify-between border-t border-border bg-muted/30 px-4 py-2 text-[9px] text-muted-foreground"><span>Поиск по доступным записям</span><span>↑ ↓ навигация · Enter открыть</span></footer>
    </section>
  </div>;
}
