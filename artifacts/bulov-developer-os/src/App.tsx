import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  Activity, ArrowDownRight, ArrowRight, BookOpen, BriefcaseBusiness,
  CircleHelp, Clock3, Code2, Copy, DatabaseBackup, DollarSign, Download,
  ExternalLink, FileText, FolderKanban, GitBranch, Globe2, KeyRound, LayoutDashboard,
  LockKeyhole, LogOut, Menu, Moon, MoreHorizontal, Pencil, Plus, Search, ShieldCheck,
  Sun, Trash2, TrendingUp, Wallet, X, Zap,
} from 'lucide-react';
import {
  getGetDeveloperOsDashboardQueryKey, getGetDeveloperOsSessionQueryKey,
  getGetDeveloperOsProjectVaultQueryKey, getListDeveloperOsChannelsQueryKey,
  getListDeveloperOsContentQueryKey, getListDeveloperOsDealsQueryKey,
  getListDeveloperOsDocsQueryKey, getListDeveloperOsFinanceQueryKey,
  getListDeveloperOsProjectsQueryKey, useCheckDeveloperOsProjectHealth,
  useCreateDeveloperOsChannel, useCreateDeveloperOsContent, useCreateDeveloperOsDeal,
  useCreateDeveloperOsDoc, useCreateDeveloperOsFinanceRecord, useCreateDeveloperOsProject,
  useCreateDeveloperOsUtmLink, useDeleteDeveloperOsChannel, useDeleteDeveloperOsContent,
  useDeleteDeveloperOsDeal, useDeleteDeveloperOsDoc, useDeleteDeveloperOsFinanceRecord,
  useDeleteDeveloperOsProject, useGetDeveloperOsDashboard, useGetDeveloperOsProjectVault,
  useGetDeveloperOsSession, useListDeveloperOsChannels, useListDeveloperOsContent,
  useListDeveloperOsDeals, useListDeveloperOsDocs, useListDeveloperOsFinance,
  useListDeveloperOsProjectTasks, useListDeveloperOsProjects, useLoginDeveloperOs, useLogoutDeveloperOs,
  useSyncDeveloperOsGithub, useUpdateDeveloperOsChannel, useUpdateDeveloperOsContent,
  useUpdateDeveloperOsDeal, useUpdateDeveloperOsDoc, useUpdateDeveloperOsFinanceRecord,
  useUpdateDeveloperOsProject, useUpdateDeveloperOsProjectVault, useLookupDeveloperOsInn,
} from '@workspace/api-client-react';
import type {
  DeveloperOsClientDeal, DeveloperOsContentPost, DeveloperOsDocItem,
  DeveloperOsFinanceRecord, DeveloperOsMarketingChannel, DeveloperOsProject,
} from '@workspace/api-client-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import NotFound from '@/pages/not-found';
import { Link, Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import { CommandPalette, CrmSavings, ProjectOffer, ProjectTasks } from '@/components/stage-three';

const queryClient = new QueryClient();
const navGroups = [
  { title: 'Рабочее пространство', links: [
    { path: '/', label: 'Обзор', number: '01', icon: LayoutDashboard },
    { path: '/projects', label: 'Проекты', number: '02', icon: FolderKanban },
    { path: '/docs', label: 'База знаний', number: '03', icon: BookOpen },
  ] },
  { title: 'Операции', links: [
    { path: '/channels', label: 'Каналы', number: '04', icon: Zap },
    { path: '/crm', label: 'Сделки', number: '05', icon: BriefcaseBusiness },
    { path: '/finance', label: 'Финансы', number: '06', icon: Wallet },
  ] },
];
const money = (n?: number | null) => n == null ? '—' : new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(n);
const dateText = (v?: string | null) => v ? new Date(v).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Не задано';
const labels: Record<string,string> = {
  concept:'Идея', live_demo:'Демо', prod:'Продакшен', production:'Продакшен', mockup:'Макет', in_progress:'В работе', archive:'Архив',
  main_site:'Основной сайт', b2b_crm:'B2B / CRM', knowledge_base:'Справочник', design_concept:'Дизайн-концепт', pet_project:'Пет-проект',
  lead:'Лид', call:'Созвон', call_estimate:'Созвон и смета', contract_30:'Договор', in_work:'В работе', done_70:'Приёмка', acceptance_70:'Приёмка', support:'Поддержка', support_14d:'Гарантия 14 дней', closed:'Завершённые', closed_won:'Успешно закрыта', closed_lost:'Не состоялась',
  landing_9k:'Лендинг · 9 тыс. ₽', company_16k:'Сайт компании · 16 тыс. ₽', catalog_24k:'Каталог · 24 тыс. ₽', portal_30k:'Портал · 30 тыс. ₽', crm_38k:'CRM · от 38 тыс. ₽', custom:'Индивидуальный расчёт',
  active:'Активен', paused:'На паузе', unconfigured:'Не настроен',
  messenger:'Мессенджер', classified:'Объявления', social:'Соцсеть', ads:'Реклама', analytics:'Аналитика',
  arch:'Архитектура', architecture:'Архитектура', tz:'Техническое задание', tz_spec:'Техническое задание', prompt_gemini:'Промпт Gemini', prompt_deepseek:'Промпт DeepSeek', prompt_alisa:'Промпт Алиса', checklist:'Чек-лист',
  idea:'Идея', draft_ai:'Черновик', media_ready:'Медиа готовы', published:'Опубликовано',
  project:'Проект', doc:'Документ', deal:'Сделка', finance:'Финансы', content:'Публикация',
  income:'Доход', expense:'Расход', client_pay:'Оплата клиента', hosting:'Хостинг', domain:'Домен', ai_api:'ИИ и API', other:'Другое',
  fiz_4:'Физлицо · 4%', yur_6:'ИП / юрлицо · 6%',
  all:'Все сделки', ok:'Доступен', error:'Ошибка',
};
const label = (v?: string | null) => v ? (labels[v] || v.replaceAll('_', ' ')) : labels.unconfigured;
const errText = (e: unknown) => e instanceof Error ? e.message : 'Не удалось выполнить действие. Попробуйте ещё раз.';

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
  return <button className="btn btn-quiet h-9 w-9 !p-0" onClick={() => setDark(!dark)} aria-label={dark ? 'Включить светлую тему' : 'Включить тёмную тему'} data-testid="button-theme-toggle">{dark ? <Sun size={16}/> : <Moon size={16}/>}</button>;
}
function Shell({ children }: { children: ReactNode }) {
  const [path] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const queryClient = useQueryClient();
  const logout = useLogoutDeveloperOs({ mutation: { onSuccess: () => {
    queryClient.clear();
    queryClient.setQueryData(getGetDeveloperOsSessionQueryKey(), { authenticated: false, expiresAt: null });
  } } });
  const nav = <div className="flex h-full flex-col">
    <Link href="/" className="mb-10 flex items-center gap-3 px-2 pt-2" onClick={() => setMobileOpen(false)}>
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Code2 size={19}/></div>
      <div><div className="font-[var(--app-font-serif)] text-[15px] font-extrabold tracking-tight">BV</div><div className="mono text-[9px] uppercase tracking-[.14em] text-muted-foreground">OS</div></div>
    </Link>
    <nav className="flex-1 space-y-7">
      {navGroups.map(group => <div key={group.title}>
      <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.15em] text-blue-200/60">{group.title}</div>
        <div className="space-y-1">{group.links.map(item => {
          const Icon = item.icon; const active = path === item.path;
          return <Link key={item.path} href={item.path} onClick={() => setMobileOpen(false)} className={`relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-semibold transition-colors ${active ? 'bg-blue-600 text-white before:absolute before:inset-y-2 before:left-0 before:w-[2px] before:rounded-full before:bg-blue-300' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`} data-testid={`link-nav-${item.label.toLowerCase().replaceAll(' ', '-')}`}>
            <span className={`mono w-5 text-[9px] ${active?'text-blue-100':'text-slate-400'}`}>{item.number}</span><Icon size={16} strokeWidth={1.8}/>{item.label}{active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-blue-200"/>}
          </Link>;
        })}</div>
      </div>)}
    </nav>
    <div className="rounded-xl border border-white/10 bg-white/[.06] p-3.5 text-white">
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold"><ShieldCheck size={15} className="text-emerald-300"/> Личное пространство</div>
      <p className="text-[11px] leading-relaxed text-blue-100/65">Доступ к записям защищён мастер-паролем. Секреты запрашиваются только при открытии хранилища.</p>
    </div>
    <button className="mt-4 flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-50" onClick={() => logout.mutate()} disabled={logout.isPending} data-testid="button-sign-out"><LogOut size={15}/>{logout.isPending ? 'Блокировка…' : 'Заблокировать'}</button>
  </div>;
  return <div className="min-h-[100dvh] bg-background">
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[242px] border-r border-[#1E3A5F] bg-gradient-to-b from-[#0B192C] to-[#172554] px-5 py-6 text-white lg:block">{nav}</aside>
    {mobileOpen && <div className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden" onClick={() => setMobileOpen(false)}><aside className="h-full w-[270px] bg-gradient-to-b from-[#0B192C] to-[#172554] px-5 py-6 text-white" onClick={e => e.stopPropagation()}>{nav}</aside></div>}
    <main className="lg:pl-[242px]"><header className="sticky top-0 z-20 flex h-[62px] items-center justify-between border-b border-border bg-background/90 px-4 backdrop-blur-md sm:px-7">
      <div className="flex items-center gap-3"><button onClick={() => setMobileOpen(true)} className="btn btn-quiet !p-2 lg:hidden" aria-label="Открыть меню"><Menu size={16}/></button><div className="text-xs text-muted-foreground">Личное пространство <span className="px-1.5">/</span><span className="font-semibold capitalize text-foreground">{path === '/' ? 'Обзор' : navGroups.flatMap(g=>g.links).find(l=>l.path===path)?.label || 'Раздел'}</span></div></div>
      <div className="flex items-center gap-2"><span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300 sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/> System Online · Omsk UTC+6</span><button className="btn btn-quiet !h-9 !px-3 text-[10px]" onClick={()=>setCommandOpen(true)} aria-label="Открыть командный поиск" data-testid="button-command-open"><Search size={13}/><span className="hidden sm:inline">Команды</span><kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-[9px]">Ctrl K</kbd></button><ThemeToggle/></div>
    </header><div className="mx-auto max-w-[1440px] p-4 sm:p-7 lg:p-9">{children}</div></main>
    <CommandPalette open={commandOpen} onOpenChange={setCommandOpen}/>
  </div>;
}
function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><div className="mono mb-2 text-[10px] uppercase tracking-[.16em] text-primary">{eyebrow}</div><h1 className="font-[var(--app-font-serif)] text-[28px] font-extrabold tracking-[-.04em] sm:text-[34px]">{title}</h1><p className="mt-1.5 text-sm text-muted-foreground">{description}</p></div>{action}</div>;
}
function Stat({ title, value, detail, icon: Icon, tone = 'blue' }: { title: string; value: string; detail: string; icon: typeof DollarSign; tone?: string }) {
  const bg = tone === 'green' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400' : tone === 'orange' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400' : 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400';
  return <section className="panel p-4 sm:p-5"><div className="flex items-start justify-between"><div className="text-xs font-medium text-muted-foreground">{title}</div><div className={`rounded-lg p-2 ${bg}`}><Icon size={16}/></div></div><div className="numeric mt-4 text-[25px] font-semibold tracking-tight">{value}</div><div className="mt-1 text-[11px] text-muted-foreground">{detail}</div></section>;
}
function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return <div className="flex min-h-[190px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 px-5 py-8 text-center"><div className="mb-3 rounded-xl bg-card p-3 text-primary shadow-sm"><CircleHelp size={18}/></div><h3 className="text-sm font-semibold">{title}</h3><p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">{text}</p>{action && <div className="mt-4">{action}</div>}</div>;
}
function LoadingRows() { return <div className="space-y-3 py-2">{[0,1,2].map(i => <div className="skeleton h-[54px] w-full" key={i}/>)}</div>; }
function ErrorState({ error, retry }: { error: unknown; retry: () => void }) { return <div className="flex items-center justify-between rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-xs"><span className="text-destructive">{errText(error)}</span><button className="btn btn-quiet" onClick={retry}>Повторить</button></div>; }

type FieldDef = { name: string; label: string; type?: string; value?: string | number; placeholder?: string; options?: { value: string; label: string }[]; required?: boolean; multiline?: boolean; hint?: string };
function FormModal({ title, description, fields, submitLabel = 'Сохранить', busy = false, error, extraActions, onClose, onSubmit }: { title: string; description?: string; fields: FieldDef[]; submitLabel?: string; busy?: boolean; error?: string; extraActions?: ReactNode; onClose: () => void; onSubmit: (data: Record<string,string>) => void }) {
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const fd = new FormData(event.currentTarget); onSubmit(Object.fromEntries([...fd.entries()].map(([k,v]) => [k, String(v)]))); };
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[2px]" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <form onSubmit={submit} className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6">
      <div className="mb-5 flex items-start justify-between"><div><h2 className="font-[var(--app-font-serif)] text-xl font-bold">{title}</h2>{description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}</div><button type="button" onClick={onClose} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" aria-label="Закрыть"><X size={17}/></button></div>
      <div className="grid gap-4 sm:grid-cols-2">{fields.map(f => <label className={`block ${f.multiline ? 'sm:col-span-2' : ''}`} key={f.name}><span className="mb-1.5 block text-[11px] font-semibold text-muted-foreground">{f.label}</span>
         {f.options ? <select name={f.name} className="field text-sm" defaultValue={String(f.value ?? f.options[0]?.value ?? '')} required={f.required}>{f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
          : f.multiline ? <textarea name={f.name} className="field min-h-[100px] resize-y text-sm" defaultValue={f.value ?? ''} placeholder={f.placeholder} required={f.required}/>
          : <input name={f.name} className="field text-sm" type={f.type ?? 'text'} defaultValue={f.value ?? ''} placeholder={f.placeholder} required={f.required}/>}
         {f.hint&&<span className="mt-1 block text-[10px] leading-relaxed text-muted-foreground">{f.hint}</span>}
      </label>)}</div>
      {error&&<div role="alert" className="mt-4 rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">{error}</div>}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2"><div>{extraActions}</div><div className="flex justify-end gap-2"><button type="button" className="btn btn-quiet" onClick={onClose}>Отмена</button><button className="btn btn-primary" disabled={busy} type="submit">{busy ? 'Сохранение…' : submitLabel}</button></div></div>
    </form>
  </div>;
}
function Toolbar({ query, setQuery, placeholder = 'Поиск по записям…' }: { query: string; setQuery: (v: string) => void; placeholder?: string }) {
  return <div className="relative w-full sm:max-w-xs"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input className="field h-10 pl-9 text-sm" value={query} onChange={e => setQuery(e.target.value)} placeholder={placeholder} data-testid="input-search"/></div>;
}
function Login() {
  const [password, setPassword] = useState(''); const [error, setError] = useState('');
  const queryClient = useQueryClient(); const login = useLoginDeveloperOs({ mutation: { onSuccess: session => {
    queryClient.setQueryData(getGetDeveloperOsSessionQueryKey(), session); queryClient.invalidateQueries({ queryKey: getGetDeveloperOsSessionQueryKey() });
  }, onError: e => setError(errText(e)) } });
  return <div className="flex min-h-[100dvh] items-center justify-center bg-background px-5">
    <div className="grid w-full max-w-[920px] overflow-hidden rounded-3xl border border-border bg-card shadow-xl md:grid-cols-[1.02fr_.98fr]">
      <div className="relative hidden min-h-[560px] flex-col justify-between overflow-hidden bg-[#101d37] p-10 text-white md:flex">
        <div className="absolute inset-0 opacity-40" style={{ backgroundImage: 'radial-gradient(circle at 80% 15%, rgba(37,99,235,.5), transparent 40%), linear-gradient(135deg, transparent 60%, rgba(255,255,255,.04) 60%)' }}/>
        <div className="relative flex items-center gap-3"><div className="rounded-xl bg-blue-500 p-2.5"><Code2 size={19}/></div><span className="font-[var(--app-font-serif)] text-lg font-extrabold">BV</span></div>
        <div className="relative"><div className="mono mb-4 text-[10px] uppercase tracking-[.18em] text-blue-300">Ваше личное рабочее пространство</div><h1 className="font-[var(--app-font-serif)] text-4xl font-extrabold leading-[1.1] tracking-[-.05em]">Важная работа<br/>в одном месте.</h1><p className="mt-5 max-w-sm text-sm leading-6 text-slate-300">Проекты, клиенты, заметки и финансы — в закрытом личном кабинете.</p></div>
        <div className="relative flex items-center gap-2 text-xs text-slate-300"><LockKeyhole size={14}/> Доступ защищён мастер-паролем</div>
      </div>
      <form className="flex min-h-[500px] flex-col justify-center p-7 sm:p-11" onSubmit={e => { e.preventDefault(); setError(''); login.mutate({ data: { password } }); }}>
        <div className="mb-8 md:hidden"><div className="inline-flex rounded-xl bg-primary p-2.5 text-primary-foreground"><Code2 size={19}/></div></div>
        <div className="mono mb-3 text-[10px] uppercase tracking-[.16em] text-primary">BV OS</div><h2 className="font-[var(--app-font-serif)] text-[28px] font-extrabold tracking-tight">Откройте рабочее пространство</h2><p className="mt-2 text-sm text-muted-foreground">Введите мастер-пароль, чтобы продолжить.</p>
        <input type="text" name="username" autoComplete="username" value="owner" readOnly tabIndex={-1} aria-hidden="true" className="sr-only"/>
        <label className="mt-8 block"><span className="mb-2 block text-xs font-semibold">Мастер-пароль</span><div className="relative"><KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input autoFocus className="field h-12 pl-10" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required data-testid="input-master-password"/></div></label>
        {error && <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">{error}</p>}
        <button className="btn btn-primary mt-5 h-11 w-full" disabled={login.isPending || !password} data-testid="button-unlock">{login.isPending ? 'Проверка доступа…' : 'Войти'}<ArrowRight size={15}/></button>
        <p className="mt-6 flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground"><ShieldCheck size={14} className="mt-0.5 shrink-0"/> Пароль не сохраняется в браузере. Сессия хранится в защищённой cookie.</p>
      </form>
    </div>
  </div>;
}

function Overview() {
  const queryClient = useQueryClient();
  const dashboard = useGetDeveloperOsDashboard();
  const projects = useListDeveloperOsProjects();
  const health = useCheckDeveloperOsProjectHealth({ mutation: { onSuccess: () => queryClient.invalidateQueries({ queryKey: getGetDeveloperOsDashboardQueryKey() }) } });
  const [backupStatus,setBackupStatus]=useState<{
    status:{at:string;telegram:'success'|'skipped'|'error';github:'success'|'skipped'|'error';counts:Record<string,number>;totalEntities:number;error:string|null}|null;
    telegramConfigured:boolean;
    githubConfigured:boolean;
  }|null>(null);
  const [backupBusy,setBackupBusy]=useState(false);
  const [backupMessage,setBackupMessage]=useState('');
  useEffect(()=>{let active=true;fetch('/api/developer-os/backup/status',{credentials:'include'}).then(async r=>{if(!r.ok)throw new Error(await r.text());return r.json()}).then((data)=>{if(active)setBackupStatus(data)}).catch(()=>{});return()=>{active=false}},[]);
  const runBackup=async()=>{if(!window.confirm('Создать резервную копию и отправить её в настроенные Telegram и закрытый GitHub? В копию войдут проекты, сделки, финансы и документы; данные хранилища паролей исключены.'))return;setBackupBusy(true);setBackupMessage('');try{const response=await fetch('/api/developer-os/backup/run',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:'{}'});if(!response.ok)throw new Error(await response.text());const data=await response.json();setBackupMessage(`Резервная копия создана. Telegram: ${data.telegram}; GitHub: ${data.github}.${data.error?` ${data.error}`:''}`);const statusResponse=await fetch('/api/developer-os/backup/status',{credentials:'include'});if(statusResponse.ok)setBackupStatus(await statusResponse.json());}catch(error){setBackupMessage(errText(error))}finally{setBackupBusy(false)}};
  const d = dashboard.data;
  return <div className="page-enter"><PageHeading eyebrow="Сводка рабочего пространства" title="С возвращением." description="Что сейчас в работе, какие сроки приближаются и что требует внимания." action={<button className="btn btn-quiet" onClick={() => health.mutate({ data: {} })} disabled={health.isPending}><Activity size={15}/>{health.isPending ? 'Проверка…' : 'Проверить сайты'}</button>}/>
    {dashboard.isLoading ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[0,1,2,3].map(i => <div className="skeleton h-32" key={i}/>)}</div> : dashboard.isError ? <ErrorState error={dashboard.error} retry={() => dashboard.refetch()}/> : <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat title="Активные проекты" value={String(d?.activeProjects ?? 0)} detail="В реестре проектов" icon={FolderKanban}/>
        <Stat title="Доход за месяц" value={money(d?.monthlyRevenue)} detail="По внесённым доходам" icon={TrendingUp} tone="green"/>
        <Stat title="Оценка налога" value={money(d?.monthlyTax)} detail="По сохранённым финансовым записям" icon={DollarSign} tone="orange"/>
        <Stat title="Баланс рекламы" value={money(d?.adBalance)} detail="По настроенным каналам" icon={Wallet}/>
      </div>
      <section className="panel mt-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-accent p-2.5 text-primary"><DatabaseBackup size={17}/></div>
            <div>
              <h2 className="text-sm font-bold">Резервное копирование БД</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {backupStatus?.status ? `${new Date(backupStatus.status.at).toLocaleString('ru-RU')} · сохранено сущностей: ${backupStatus.status.totalEntities}` : 'Статус резервной копии загружается'}
              </p>
              <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-muted-foreground">JSON включает проекты, сделки, финансы и документы; зашифрованное хранилище паролей не экспортируется. Скачивание остаётся в браузере, ручная отправка требует подтверждения; облачный сервер может копировать данные по расписанию.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${backupStatus?.telegramConfigured?'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300':'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'}`}>Telegram: {backupStatus?.telegramConfigured?'готов':'не настроен'}</span>
            <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${backupStatus?.githubConfigured?'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300':'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'}`}>Закрытый GitHub: {backupStatus?.githubConfigured?'настроен':'не настроен'}</span>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div role="status" className="text-xs text-muted-foreground">{backupStatus?.status?.error || backupMessage}</div>
          <div className="flex gap-2">
            <a className="btn btn-quiet" href="/api/developer-os/backup/download" download><Download size={14}/> Скачать JSON</a>
            <button className="btn btn-primary" disabled={backupBusy} onClick={runBackup}><DatabaseBackup size={14}/>{backupBusy?'Создание…':'Создать и отправить'}</button>
          </div>
        </div>
      </section>
      <div className="mt-4 grid gap-4 xl:grid-cols-[1.25fr_.75fr]">
        <section className="panel p-5 sm:p-6"><div className="mb-5 flex items-start justify-between"><div><h2 className="text-sm font-bold">Продление домена и хостинга</h2><p className="mt-1 text-xs text-muted-foreground">Ближайшие сроки из карточек проектов</p></div><Link href="/projects" className="text-xs font-semibold text-primary">К проектам <ArrowRight size={13} className="ml-1 inline"/></Link></div>
          {d?.deadlines?.length ? <div className="divide-y divide-border">{d.deadlines.map((item,i) => <div key={`${item.projectId}-${item.kind}-${i}`} className="flex items-center justify-between gap-3 py-3"><div className="flex min-w-0 items-center gap-3"><div className="rounded-lg bg-muted p-2 text-muted-foreground"><Globe2 size={15}/></div><div className="min-w-0"><div className="truncate text-sm font-semibold">{item.projectName}</div><div className="mt-0.5 text-[11px] capitalize text-muted-foreground">{item.kind === 'domain' ? 'Домен' : 'Хостинг'}</div></div></div><div className="text-right"><div className="mono text-xs">{dateText(item.dueDate)}</div><div className={`mt-1 text-[10px] ${item.daysLeft <= 14 ? 'text-amber-600' : 'text-muted-foreground'}`}>{item.daysLeft < 0 ? `Просрочено на ${Math.abs(item.daysLeft)} дн.` : `Осталось ${item.daysLeft} дн.`}</div></div></div>)}</div> : <Empty title="Сроки пока не добавлены" text="Укажите даты продления домена и хостинга в карточке проекта." action={<Link href="/projects" className="btn btn-quiet">Открыть реестр</Link>}/>}
        </section>
        <section className="panel p-5 sm:p-6"><div className="mb-4"><h2 className="text-sm font-bold">Окупаемость каналов</h2><p className="mt-1 text-xs text-muted-foreground">Внесённый доход относительно рекламных расходов</p></div>
          {d?.channelROI?.length ? <div className="space-y-4">{d.channelROI.map(row => <div key={row.channelId}><div className="mb-2 flex justify-between text-xs"><span className="font-semibold">{row.channelName}</span><span className="mono text-muted-foreground">{row.roiPercent == null ? 'Пока нет данных' : `${row.roiPercent.toFixed(1)}%`}</span></div><div className="flex h-1.5 overflow-hidden rounded-full bg-muted"><div className="rounded-full bg-primary" style={{ width: `${Math.max(4, Math.min(100, row.roiPercent ?? 0))}%` }}/></div><div className="mt-1.5 flex justify-between text-[10px] text-muted-foreground"><span>Доход {money(row.revenue)}</span><span>Расходы {money(row.adSpend)}</span></div></div>)}</div> : <Empty title="Здесь появятся данные по каналам" text="Добавьте каналы и финансовые записи, чтобы видеть результат рекламы." action={<Link href="/channels" className="btn btn-quiet">Настроить каналы</Link>}/>}
        </section>
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_1fr]">
        <section className="panel p-5 sm:p-6"><div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-bold">Последние изменения</h2><p className="mt-1 text-xs text-muted-foreground">Недавние записи в рабочем пространстве</p></div><Clock3 size={16} className="text-muted-foreground"/></div>
          {d?.recentActivity?.length ? <div className="space-y-3">{d.recentActivity.map((a) => <div key={a.id} className="flex items-center gap-3"><span className="h-2 w-2 rounded-full bg-primary/70"/><div className="min-w-0 flex-1"><div className="truncate text-xs font-medium">{a.title}</div><div className="mt-0.5 text-[10px] capitalize text-muted-foreground">{label(a.kind)}</div></div><time className="mono text-[10px] text-muted-foreground">{dateText(a.occurredAt)}</time></div>)}</div> : <Empty title="Пока тихо" text="Здесь будут появляться важные изменения по мере добавления записей."/>}
        </section>
        <section className="panel p-5 sm:p-6"><div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-bold">Состояние проектов</h2><p className="mt-1 text-xs text-muted-foreground">Текущий статус отслеживаемых проектов</p></div><GitBranch size={16} className="text-muted-foreground"/></div>
          {projects.isLoading ? <LoadingRows/> : projects.isError ? <ErrorState error={projects.error} retry={() => projects.refetch()}/> : projects.data?.length ? <div className="space-y-2">{projects.data.slice(0,4).map(p => <div className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2.5" key={p.id}><div className="flex min-w-0 items-center gap-2.5"><div className="rounded-md bg-card p-1.5 text-primary"><Code2 size={14}/></div><div className="truncate text-xs font-semibold">{p.name}</div></div><span className="rounded-full bg-card px-2 py-1 text-[10px] capitalize text-muted-foreground">{label(p.status)}</span></div>)}<Link href="/projects" className="mt-2 inline-flex items-center text-xs font-semibold text-primary">Все проекты <ArrowRight size={13} className="ml-1"/></Link></div> : <Empty title="Проекты не добавлены" text="Создайте карточку проекта, чтобы хранить ссылки, сроки и доступы в одном месте." action={<Link href="/projects" className="btn btn-primary"><Plus size={14}/> Добавить проект</Link>}/>}
        </section>
      </div>
      {health.data && <div className="panel mt-4 p-5"><div className="mb-3 flex items-center justify-between"><div><h2 className="text-sm font-bold">Последняя проверка доступности</h2><div className="mono mt-1 text-[10px] text-muted-foreground">{dateText(health.data.checkedAt)}</div></div><span className="text-xs text-muted-foreground">Проверено: {health.data.results.length}</span></div>{health.data.results.length ? <div className="grid gap-2 sm:grid-cols-2">{health.data.results.map((r,i) => <div key={`${r.projectId}-${i}`} className="flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs"><span className={`h-2 w-2 rounded-full ${r.status === 'ok' ? 'bg-emerald-500' : 'bg-destructive'}`}/><span className="font-semibold">{r.projectName}</span><span className="ml-auto mono text-muted-foreground">{r.responseMs == null ? label(r.status) : `${r.responseMs} мс`}</span></div>)}</div> : <p className="text-xs text-muted-foreground">Нет публичных ссылок для проверки.</p>}</div>}
    </>}</div>;
}

function Projects() {
  const qc = useQueryClient(); const [q,setQ] = useState(''); const [category,setCategory] = useState('all'); const [modal,setModal] = useState(false); const [edit,setEdit] = useState<DeveloperOsProject | null>(null); const [vault,setVault] = useState<DeveloperOsProject | null>(null); const [offer,setOffer] = useState<DeveloperOsProject|null>(null); const [copiedContext,setCopiedContext] = useState<string|null>(null);
  const params = useMemo(() => ({ ...(q.trim() ? { q: q.trim() } : {}), ...(category !== 'all' ? { category: category as DeveloperOsProject['category'] } : {}) }), [q,category]);
  const list = useListDeveloperOsProjects(params); const fullRegistry = useListDeveloperOsProjects(); const allTasks = useListDeveloperOsProjectTasks(); const create = useCreateDeveloperOsProject(); const update = useUpdateDeveloperOsProject(); const del = useDeleteDeveloperOsProject(); const sync = useSyncDeveloperOsGithub({ mutation: { onSuccess: () => { qc.invalidateQueries({ queryKey: getListDeveloperOsProjectsQueryKey() }); qc.invalidateQueries({ queryKey: getGetDeveloperOsDashboardQueryKey() }); } } });
  const save = (v: Record<string,string>) => {
    const common = { name:v.name, niche:v.niche, category:v.category as DeveloperOsProject['category'], description:v.description, status:v.status as DeveloperOsProject['status'], stack:v.stack.split(',').map(s=>s.trim()).filter(Boolean), aiSystemPrompt:v.aiSystemPrompt };
    const createData = { ...common, githubUrl:v.githubUrl || undefined, replitUrl:v.replitUrl || undefined, liveUrl:v.liveUrl || undefined, adminUrl:v.adminUrl || undefined, hostingProvider:v.hostingProvider || undefined, hostingPaidUntil:v.hostingPaidUntil || undefined, domainPaidUntil:v.domainPaidUntil || undefined };
    const updateData = { ...common, githubUrl:v.githubUrl || null, replitUrl:v.replitUrl || null, liveUrl:v.liveUrl || null, adminUrl:v.adminUrl || null, hostingProvider:v.hostingProvider || null, hostingPaidUntil:v.hostingPaidUntil || null, domainPaidUntil:v.domainPaidUntil || null };
    const onSuccess = () => { setModal(false); setEdit(null); qc.invalidateQueries({ queryKey: getListDeveloperOsProjectsQueryKey() }); qc.invalidateQueries({ queryKey: getGetDeveloperOsDashboardQueryKey() }); };
    edit ? update.mutate({ projectId:edit.id, data:updateData }, { onSuccess }) : create.mutate({ data:createData }, { onSuccess });
  };
  const copyContext = async (p:DeveloperOsProject) => {
    const pack = [`Проект: ${p.name}`,`Направление: ${p.niche || 'не указано'}`,`Статус: ${label(p.status)}`,`Стек: ${p.stack.join(', ') || 'не указан'}`,`Описание: ${p.description || 'не указано'}`,`Системный контекст: ${p.aiSystemPrompt || 'не добавлен'}`].join('\n');
    try { await navigator.clipboard.writeText(pack); setCopiedContext(p.id); }
    catch { alert('Не удалось скопировать контекст. Проверьте разрешение буфера обмена.'); }
  };
  const exportRegistry = () => {
    if (!fullRegistry.data || !allTasks.data) return;
    const projects = fullRegistry.data.map(p => ({
      id:p.id, name:p.name, niche:p.niche, category:p.category, status:p.status,
      description:p.description, stack:p.stack, githubUrl:p.githubUrl,
      githubLastCommitAt:p.githubLastCommitAt, replitUrl:p.replitUrl,
      liveUrl:p.liveUrl, adminUrl:p.adminUrl, hostingProvider:p.hostingProvider,
      hostingPaidUntil:p.hostingPaidUntil, domainPaidUntil:p.domainPaidUntil,
      lastHttpStatus:p.lastHttpStatus, lastResponseMs:p.lastResponseMs,
      lastCheckedAt:p.lastCheckedAt, aiSystemPrompt:p.aiSystemPrompt,
      createdAt:p.createdAt, updatedAt:p.updatedAt,
      tasks:allTasks.data.filter(task=>task.projectId===p.id).map(task=>({
        id:task.id, title:task.title, isDone:task.isDone, dueDate:task.dueDate,
        createdAt:task.createdAt, updatedAt:task.updatedAt,
      })),
    }));
    const json = { format:'bv-os-project-registry', exportedAt:new Date().toISOString(), projects };
    const blob = new Blob([JSON.stringify(json, null, 2)], { type:'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'bv-os-project-registry.json'; a.click(); URL.revokeObjectURL(url);
  };
  const projectFields = (p?: DeveloperOsProject | null): FieldDef[] => [
    {name:'name',label:'Название проекта',value:p?.name,required:true},{name:'niche',label:'Направление',value:p?.niche},
    {name:'category',label:'Категория',value:p?.category??'pet_project',options:['main_site','b2b_crm','knowledge_base','design_concept','pet_project'].map(x=>({value:x,label:label(x)}))},
    {name:'status',label:'Статус',value:p?.status,options:['concept','in_progress','live_demo','prod','production','mockup','archive'].map(x=>({value:x,label:label(x)}))},
    {name:'stack',label:'Технологии через запятую',value:p?.stack.join(', ')},
    {name:'description',label:'Описание',value:p?.description ?? '',multiline:true},
    {name:'githubUrl',label:'Ссылка GitHub',value:p?.githubUrl ?? ''},{name:'replitUrl',label:'Ссылка Replit',value:p?.replitUrl ?? ''},
    {name:'liveUrl',label:'Сайт или демо',value:p?.liveUrl ?? ''},{name:'adminUrl',label:'Ссылка на админку',value:p?.adminUrl ?? ''},
    {name:'hostingProvider',label:'Хостинг-провайдер',value:p?.hostingProvider ?? ''},
    {name:'hostingPaidUntil',label:'Оплачен хостинг до',type:'date',value:p?.hostingPaidUntil?.slice(0,10) ?? ''},
    {name:'domainPaidUntil',label:'Оплачен домен до',type:'date',value:p?.domainPaidUntil?.slice(0,10) ?? ''},
    {name:'aiSystemPrompt',label:'Контекст проекта для ИИ',value:p?.aiSystemPrompt ?? '',multiline:true},
  ];
  return <div className="page-enter"><PageHeading eyebrow="Разработка и поддержка" title="Реестр проектов" description="Код, публикация, контекст проекта и даты продления в одной карточке." action={<div className="flex flex-wrap gap-2"><button className="btn btn-quiet" disabled={!fullRegistry.data?.length || fullRegistry.isLoading || allTasks.isLoading || allTasks.isError} onClick={exportRegistry} data-testid="button-export-projects"><ArrowDownRight size={14}/> JSON</button><button className="btn btn-quiet" disabled={sync.isPending} onClick={()=>sync.mutate()}><GitBranch size={15}/>{sync.isPending?'Синхронизация…':'Импортировать GitHub'}</button><button className="btn btn-primary" onClick={()=>setModal(true)}><Plus size={15}/> Новый проект</button></div>}/>
    {sync.data && <div className="mb-4 rounded-xl border border-primary/20 bg-accent px-4 py-3 text-xs text-accent-foreground">Импорт GitHub завершён: добавлено {sync.data.imported}, обновлено {sync.data.updated}, без изменений {sync.data.unchanged}.</div>}
    {sync.isError && <div className="mb-4 text-xs text-destructive">{errText(sync.error)}. Проверьте соединение и повторите попытку.</div>}
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap items-center gap-2"><Toolbar query={q} setQuery={setQ} placeholder="Найти проект…"/><select className="field h-10 min-w-44 text-xs" value={category} onChange={e=>setCategory(e.target.value)} aria-label="Фильтр по категории"><option value="all">Все категории</option>{['main_site','b2b_crm','knowledge_base','design_concept','pet_project'].map(x=><option key={x} value={x}>{label(x)}</option>)}</select></div><div className="text-xs text-muted-foreground">Записей: {list.data?.length ?? 0}</div></div>
    {list.isLoading ? <LoadingRows/> : list.isError ? <ErrorState error={list.error} retry={()=>list.refetch()}/> : list.data?.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{list.data.map(p=><article className="panel flex flex-col p-5" key={p.id} data-testid={`card-project-${p.id}`}>
       <div className="mb-4 flex items-start justify-between"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-primary"><Code2 size={18}/></div><div className="flex flex-wrap justify-end gap-1.5"><span className="rounded-full bg-accent px-2.5 py-1 text-[10px] font-semibold text-accent-foreground">{label(p.category)}</span><span className="rounded-full bg-muted px-2.5 py-1 text-[10px] font-semibold capitalize text-muted-foreground">{label(p.status)}</span></div></div>
      <h2 className="font-[var(--app-font-serif)] text-lg font-bold tracking-tight">{p.name}</h2><div className="mt-1 text-xs text-muted-foreground">{p.niche || 'Направление не указано'}</div><p className="mt-3 line-clamp-2 min-h-[36px] text-xs leading-relaxed text-muted-foreground">{p.description || 'Добавьте краткое описание проекта для контекста.'}</p>
       <div className="mt-4 flex flex-wrap gap-1.5">{p.stack.slice(0,4).map(s=><span key={s} className="rounded-md border border-border px-2 py-1 text-[10px]">{s}</span>)}{!p.stack.length && <span className="text-[10px] text-muted-foreground">Технологии не указаны</span>}</div>
       <div className="mt-4 grid grid-cols-2 gap-2 text-[10px] text-muted-foreground"><span>Хостинг {p.hostingProvider&&<b className="block pt-1 font-medium text-foreground">{p.hostingProvider}</b>}<b className="mono block pt-1 font-medium text-foreground">{dateText(p.hostingPaidUntil)}</b></span><span>Домен <b className="mono block pt-1 font-medium text-foreground">{dateText(p.domainPaidUntil)}</b></span></div>
       {p.githubLastCommitAt&&<div className="mt-2 text-[10px] text-muted-foreground">Последняя активность GitHub <b className="mono font-medium text-foreground">{dateText(p.githubLastCommitAt)}</b></div>}
       <div className="mt-3 text-[10px] text-muted-foreground">{p.lastCheckedAt?<>Проверка: <b className="mono font-medium text-foreground">{p.lastHttpStatus?`HTTP ${p.lastHttpStatus}`:'нет ответа'}{p.lastResponseMs!=null?` · ${p.lastResponseMs} мс`:''}</b> · {dateText(p.lastCheckedAt)}</>:'Доступность ещё не проверялась'}</div>
       <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">{p.githubUrl && <a href={p.githubUrl} target="_blank" rel="noreferrer" className="btn btn-quiet !px-2.5 !py-1.5 text-[10px]"><GitBranch size={12}/>GitHub</a>}{p.liveUrl && <a href={p.liveUrl} target="_blank" rel="noreferrer" className="btn btn-quiet !px-2.5 !py-1.5 text-[10px]"><ExternalLink size={12}/>Сайт</a>}{p.replitUrl && <a href={p.replitUrl} target="_blank" rel="noreferrer" className="btn btn-quiet !px-2.5 !py-1.5 text-[10px]"><ExternalLink size={12}/>Replit</a>}{p.adminUrl&&<a href={p.adminUrl} target="_blank" rel="noreferrer" className="btn btn-quiet !px-2.5 !py-1.5 text-[10px]"><LockKeyhole size={12}/>Админка</a>}<button className="btn btn-quiet !px-2.5 !py-1.5 text-[10px]" onClick={()=>setOffer(p)} data-testid={`button-project-offer-${p.id}`}><FileText size={12}/>Предложение</button><button className="btn btn-quiet !px-2.5 !py-1.5 text-[10px]" onClick={()=>copyContext(p)}><Copy size={12}/>{copiedContext===p.id?'Контекст скопирован':'AI Context'}</button>
        <button className="btn btn-quiet !ml-auto !px-2.5 !py-1.5 text-[10px]" onClick={()=>setVault(p)}><LockKeyhole size={12}/>{p.hasVault?'Хранилище':'Добавить доступы'}</button><button className="btn btn-quiet !px-2.5 !py-1.5 text-[10px]" onClick={()=>{setEdit(p);setModal(true)}} aria-label={`Редактировать ${p.name}`}><Pencil size={12}/></button><button className="btn btn-danger !px-2.5 !py-1.5 text-[10px]" onClick={()=>{if(confirm(`Удалить проект «${p.name}»?`)) del.mutate({projectId:p.id},{onSuccess:()=>{qc.invalidateQueries({queryKey:getListDeveloperOsProjectsQueryKey()});qc.invalidateQueries({queryKey:getGetDeveloperOsDashboardQueryKey()});}})}} aria-label={`Удалить ${p.name}`}><Trash2 size={12}/></button></div>
       <ProjectTasks projectId={p.id}/>
    </article>)}</div> : <Empty title={q?'Проекты не найдены':'Реестр проектов пока пуст'} text={q?'Измените запрос поиска.':'Добавьте проект или импортируйте публичные репозитории GitHub. Неизвестные данные останутся пустыми.'} action={<button className="btn btn-primary" onClick={()=>setModal(true)}><Plus size={14}/> Добавить проект</button>}/>}
    {modal && <FormModal title={edit?'Редактировать проект':'Новый проект'} description="Данные сохраняются в личной карточке проекта." fields={projectFields(edit)} busy={create.isPending||update.isPending} onClose={()=>{setModal(false);setEdit(null)}} onSubmit={save}/>}
    {vault && <VaultModal project={vault} onClose={()=>setVault(null)}/>}
    {offer && <ProjectOffer project={offer} onClose={()=>setOffer(null)}/>}
  </div>;
}
function VaultModal({ project, onClose }: { project: DeveloperOsProject; onClose: () => void }) {
  const qc=useQueryClient(); const [open,setOpen]=useState(false); const [credentials,setCredentials]=useState<Array<{role:string;username:string;password:string}>>([]); const [environmentVariables,setEnvironmentVariables]=useState<Array<{key:string;value:string}>>([]);
  const vault=useGetDeveloperOsProjectVault(project.id,{query:{enabled:open,queryKey:getGetDeveloperOsProjectVaultQueryKey(project.id),retry:false}});
  const save=useUpdateDeveloperOsProjectVault({mutation:{onSuccess:()=>{qc.invalidateQueries({queryKey:getGetDeveloperOsProjectVaultQueryKey(project.id)});qc.invalidateQueries({queryKey:getListDeveloperOsProjectsQueryKey()});setOpen(true);}}});
  useEffect(()=>{if(vault.data){setCredentials(vault.data.demoCredentials);setEnvironmentVariables(vault.data.environmentVariables);}},[vault.data]);
  const close=()=>{setOpen(false);setCredentials([]);setEnvironmentVariables([]);qc.removeQueries({queryKey:getGetDeveloperOsProjectVaultQueryKey(project.id)});onClose();};
  const copy=async(value:string)=>{try{await navigator.clipboard.writeText(value);}catch{alert('Не удалось скопировать значение. Проверьте разрешение буфера обмена.');}};
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onMouseDown={e=>{if(e.target===e.currentTarget)close();}}>
    <div className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6"><div className="flex items-start justify-between"><div><div className="mb-2 flex items-center gap-2 text-primary"><LockKeyhole size={16}/><span className="mono text-[10px] uppercase tracking-widest">Зашифрованное хранилище</span></div><h2 className="font-[var(--app-font-serif)] text-xl font-bold">{project.name}</h2><p className="mt-1 max-w-lg text-xs leading-relaxed text-muted-foreground">Доступы загружаются после открытия и очищаются при закрытии. Они не входят в обычную карточку проекта.</p></div><button onClick={close} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" aria-label="Закрыть хранилище"><X size={17}/></button></div>
      {!open ? <div className="mt-6 rounded-xl border border-border bg-muted/30 p-5 text-center"><ShieldCheck size={22} className="mx-auto text-emerald-600"/><p className="mt-3 text-sm font-semibold">Показать защищённые данные?</p><p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">Хранилище будет загружено только после подтверждения.</p><button className="btn btn-primary mt-4" onClick={()=>setOpen(true)}><KeyRound size={14}/> Открыть</button></div>
      : vault.isLoading ? <div className="mt-5"><LoadingRows/></div> : vault.isError ? <div className="mt-5"><ErrorState error={vault.error} retry={()=>vault.refetch()}/></div>
      : <div className="mt-5 space-y-5">
        <section><div className="mb-2 flex items-center justify-between"><div><h3 className="text-xs font-bold">Демо-доступы</h3><p className="mt-1 text-[10px] text-muted-foreground">Копируйте логин или пароль в один клик.</p></div><button className="btn btn-quiet !py-1.5 text-[10px]" onClick={()=>setCredentials(rows=>[...rows,{role:'',username:'',password:''}])}><Plus size={12}/> Добавить роль</button></div>
          <div className="space-y-2">{credentials.map((item,index)=><div className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_1fr_1fr_auto]" key={`credential-${index}`}><input className="field h-9 text-xs" aria-label="Роль демо-доступа" placeholder="Роль, например Администратор" value={item.role} onChange={e=>setCredentials(rows=>rows.map((row,i)=>i===index?{...row,role:e.target.value}:row))}/><div className="flex gap-1"><input className="field h-9 min-w-0 text-xs" aria-label="Логин демо-доступа" placeholder="Логин" value={item.username} onChange={e=>setCredentials(rows=>rows.map((row,i)=>i===index?{...row,username:e.target.value}:row))}/><button type="button" className="btn btn-quiet !p-2" onClick={()=>copy(item.username)} aria-label="Скопировать логин"><Copy size={13}/></button></div><div className="flex gap-1"><input className="field h-9 min-w-0 text-xs" aria-label="Пароль демо-доступа" placeholder="Пароль" type="text" value={item.password} onChange={e=>setCredentials(rows=>rows.map((row,i)=>i===index?{...row,password:e.target.value}:row))}/><button type="button" className="btn btn-quiet !p-2" onClick={()=>copy(item.password)} aria-label="Скопировать пароль"><Copy size={13}/></button></div><button type="button" className="btn btn-danger !p-2" onClick={()=>setCredentials(rows=>rows.filter((_,i)=>i!==index))} aria-label="Удалить демо-доступ"><Trash2 size={13}/></button></div>)}{!credentials.length&&<p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">Демо-доступы не добавлены.</p>}</div>
        </section>
        <section><div className="mb-2 flex items-center justify-between"><div><h3 className="text-xs font-bold">Переменные окружения</h3><p className="mt-1 text-[10px] text-muted-foreground">Значения шифруются перед сохранением.</p></div><button className="btn btn-quiet !py-1.5 text-[10px]" onClick={()=>setEnvironmentVariables(rows=>[...rows,{key:'',value:''}])}><Plus size={12}/> Добавить переменную</button></div>
          <div className="space-y-2">{environmentVariables.map((item,index)=><div className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_1fr_auto]" key={`env-${index}`}><input className="field h-9 text-xs" aria-label="Ключ переменной" placeholder="Ключ" value={item.key} onChange={e=>setEnvironmentVariables(rows=>rows.map((row,i)=>i===index?{...row,key:e.target.value}:row))}/><div className="flex gap-1"><input className="field h-9 min-w-0 text-xs" aria-label="Значение переменной" placeholder="Значение" type="password" value={item.value} onChange={e=>setEnvironmentVariables(rows=>rows.map((row,i)=>i===index?{...row,value:e.target.value}:row))}/><button type="button" className="btn btn-quiet !p-2" onClick={()=>copy(item.value)} aria-label="Скопировать значение переменной"><Copy size={13}/></button></div><button type="button" className="btn btn-danger !p-2" onClick={()=>setEnvironmentVariables(rows=>rows.filter((_,i)=>i!==index))} aria-label="Удалить переменную"><Trash2 size={13}/></button></div>)}{!environmentVariables.length&&<p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">Переменные окружения не добавлены.</p>}</div>
        </section>
        <div className="flex justify-end"><button className="btn btn-primary" disabled={save.isPending} onClick={()=>save.mutate({projectId:project.id,data:{demoCredentials:credentials,environmentVariables}})}>{save.isPending?'Шифрование…':'Сохранить зашифрованно'}</button></div>{save.isError&&<div role="alert" className="text-xs text-destructive">{errText(save.error)}</div>}
      </div>}
    </div></div>;
}

type DocumentDraft = {
  title:string;
  category:DeveloperOsDocItem['category'];
  tags:string[];
  projectId:string|null;
  contentMarkdown:string;
};
function MarkdownPreview({content,className=''}:{content:string;className?:string}) {
  return <div className={`markdown-preview ${className}`}><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>{content||'*Предпросмотр появится здесь.*'}</ReactMarkdown></div>;
}
function MarkdownDocumentEditor({document,projects,busy,error,onClose,onSave}:{document?:DeveloperOsDocItem|null;projects:DeveloperOsProject[];busy:boolean;error?:string;onClose:()=>void;onSave:(draft:DocumentDraft)=>void}) {
  const [title,setTitle]=useState(document?.title??'');
  const [category,setCategory]=useState<DeveloperOsDocItem['category']>(document?.category??'architecture');
  const [tags,setTags]=useState(document?.tags.join(', ')??'');
  const [projectId,setProjectId]=useState(document?.projectId??'');
  const [contentMarkdown,setContentMarkdown]=useState(document?.contentMarkdown??'');
  const categories=['architecture','tz_spec','prompt_gemini','prompt_deepseek','prompt_alisa','checklist'] as const;
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <form className="flex max-h-[96dvh] w-full max-w-7xl flex-col overflow-y-auto rounded-2xl border border-border bg-card p-4 shadow-2xl sm:p-6" onSubmit={event=>{event.preventDefault();onSave({title,category,tags:tags.split(',').map(tag=>tag.trim()).filter(Boolean),projectId:projectId||null,contentMarkdown});}}>
      <div className="mb-4 flex items-start justify-between gap-4"><div><div className="mono text-[10px] uppercase tracking-widest text-primary">База знаний · Markdown</div><h2 className="mt-1 font-[var(--app-font-serif)] text-xl font-bold">{document?'Редактировать документ':'Новый документ'}</h2><p className="mt-1 text-xs text-muted-foreground">Изменения сохраняются только после нажатия кнопки.</p></div><button type="button" onClick={onClose} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" aria-label="Закрыть редактор"><X size={17}/></button></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="block xl:col-span-2"><span className="mb-1 block text-[10px] font-semibold text-muted-foreground">Название</span><input className="field h-10 text-sm" value={title} onChange={event=>setTitle(event.target.value)} required maxLength={200}/></label>
        <label className="block"><span className="mb-1 block text-[10px] font-semibold text-muted-foreground">Категория</span><select className="field h-10 text-xs" value={category} onChange={event=>setCategory(event.target.value as DeveloperOsDocItem['category'])}>{categories.map(value=><option key={value} value={value}>{label(value)}</option>)}</select></label>
        <label className="block"><span className="mb-1 block text-[10px] font-semibold text-muted-foreground">Связанный проект</span><select className="field h-10 text-xs" value={projectId} onChange={event=>setProjectId(event.target.value)}><option value="">Без проекта</option>{projects.map(project=><option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
        <label className="block sm:col-span-2 xl:col-span-4"><span className="mb-1 block text-[10px] font-semibold text-muted-foreground">Теги через запятую</span><input className="field h-10 text-xs" value={tags} onChange={event=>setTags(event.target.value)} placeholder="архитектура, запуск, клиент"/></label>
      </div>
      <div className="mt-4 grid min-h-[45vh] flex-1 gap-3 lg:grid-cols-2">
        <label className="flex min-h-[360px] flex-col"><span className="mb-1 block text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Редактор</span><textarea className="field mono min-h-[340px] flex-1 resize-y text-xs leading-5" value={contentMarkdown} onChange={event=>setContentMarkdown(event.target.value)} spellCheck={false} aria-label="Содержимое Markdown"/></label>
        <div className="flex min-h-[360px] flex-col"><span className="mb-1 block text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Предпросмотр</span><div className="min-h-[340px] flex-1 overflow-auto rounded-lg border border-border bg-background p-4"><MarkdownPreview content={contentMarkdown}/></div></div>
      </div>
      {error&&<p role="alert" className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
      <div className="mt-4 flex justify-end gap-2"><button type="button" className="btn btn-quiet" onClick={onClose}>Отмена</button><button type="submit" className="btn btn-primary" disabled={busy||!title.trim()}>{busy?'Сохраняю…':'Сохранить документ'}</button></div>
    </form>
  </div>;
}
function Docs() {
  const qc=useQueryClient(); const [q,setQ]=useState(''); const [category,setCategory]=useState('all'); const [tag,setTag]=useState('all'); const [item,setItem]=useState<DeveloperOsDocItem|null>(null); const [create,setCreate]=useState(false);
  const params=useMemo(()=>({...(q.trim()?{q:q.trim()}:{}),...(category!=='all'?{category:category as DeveloperOsDocItem['category']}:{} )}),[q,category]); const docs=useListDeveloperOsDocs(params); const projects=useListDeveloperOsProjects(); const add=useCreateDeveloperOsDoc(); const update=useUpdateDeveloperOsDoc(); const del=useDeleteDeveloperOsDoc();
  const tags=[...new Set((docs.data??[]).flatMap(document=>document.tags))].sort((a,b)=>a.localeCompare(b,'ru'));
  const visible=(docs.data??[]).filter(document=>tag==='all'||document.tags.includes(tag));
  const save=(draft:DocumentDraft)=>{const done=()=>{setItem(null);setCreate(false);qc.invalidateQueries({queryKey:getListDeveloperOsDocsQueryKey()});qc.invalidateQueries({queryKey:getGetDeveloperOsDashboardQueryKey()});};item?update.mutate({docId:item.id,data:draft},{onSuccess:done}):add.mutate({data:draft},{onSuccess:done});};
  return <div className="page-enter"><PageHeading eyebrow="Личная база знаний" title="Заметки, которые пригодятся." description="Архитектура, ТЗ, промпты и чек-листы с поиском по тексту и тегам." action={<button className="btn btn-primary" onClick={()=>setCreate(true)}><Plus size={15}/> Новая заметка</button>}/>
    <div className="mb-4 flex flex-wrap items-center gap-2"><Toolbar query={q} setQuery={setQ} placeholder="Поиск по заметкам и промптам…"/><select className="field h-10 min-w-44 text-xs" aria-label="Фильтр документов по категории" value={category} onChange={event=>setCategory(event.target.value)}><option value="all">Все категории</option>{['architecture','tz_spec','prompt_gemini','prompt_deepseek','prompt_alisa','checklist'].map(value=><option key={value} value={value}>{label(value)}</option>)}</select><select className="field h-10 min-w-36 text-xs" aria-label="Фильтр документов по тегу" value={tag} onChange={event=>setTag(event.target.value)}><option value="all">Все теги</option>{tags.map(value=><option key={value} value={value}>{value}</option>)}</select><span className="ml-auto text-xs text-muted-foreground">Заметок: {visible.length}</span></div>
    {docs.isLoading?<LoadingRows/>:docs.isError?<ErrorState error={docs.error} retry={()=>docs.refetch()}/>:visible.length?<div className="grid gap-3 lg:grid-cols-2">{visible.map(document=><article className="panel p-5" key={document.id}><div className="flex items-start justify-between"><div className="min-w-0"><div className="mono text-[9px] uppercase tracking-widest text-primary">{label(document.category)}</div><h2 className="mt-2 truncate font-[var(--app-font-serif)] text-lg font-bold">{document.title}</h2></div><div className="flex gap-1"><button className="rounded-md p-2 text-muted-foreground hover:bg-muted" onClick={()=>setItem(document)} aria-label={`Редактировать ${document.title}`}><Pencil size={14}/></button><button className="rounded-md p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={()=>{if(confirm(`Удалить «${document.title}»?`))del.mutate({docId:document.id},{onSuccess:()=>qc.invalidateQueries({queryKey:getListDeveloperOsDocsQueryKey()})})}} aria-label={`Удалить ${document.title}`}><Trash2 size={14}/></button></div></div><MarkdownPreview content={document.contentMarkdown} className="mt-3 max-h-52 overflow-hidden text-xs"/><div className="mt-4 flex flex-wrap items-center gap-1.5">{document.tags.map(value=><span key={value} className="rounded-md bg-muted px-2 py-1 text-[10px]">{value}</span>)}<time className="mono ml-auto text-[10px] text-muted-foreground">{dateText(document.updatedAt)}</time></div></article>)}</div>:<Empty title={q||category!=='all'||tag!=='all'?'Документы не найдены':'База знаний пока пуста'} text="Добавляйте заметки в Markdown и связывайте их с проектами." action={<button className="btn btn-primary" onClick={()=>setCreate(true)}><Plus size={14}/> Создать заметку</button>}/>}
    {(item||create)&&<MarkdownDocumentEditor key={item?.id??'new-document'} document={item} projects={projects.data??[]} busy={add.isPending||update.isPending} error={add.isError?errText(add.error):update.isError?errText(update.error):undefined} onClose={()=>{setItem(null);setCreate(false);add.reset();update.reset();}} onSave={save}/>}
  </div>;
}

const postStages=[{value:'idea',label:'Идея'},{value:'draft_ai',label:'Черновик'},{value:'media_ready',label:'Медиа готовы'},{value:'published',label:'Опубликовано'}];
function Channels() {
  const qc=useQueryClient(); const [q,setQ]=useState(''); const [newChannel,setNewChannel]=useState(false); const [channelEdit,setChannelEdit]=useState<DeveloperOsMarketingChannel|null>(null); const [postEdit,setPostEdit]=useState<DeveloperOsContentPost|null>(null); const [newPost,setNewPost]=useState(false); const [utmChannel,setUtmChannel]=useState<DeveloperOsMarketingChannel|null>(null);
  const [websiteStatus,setWebsiteStatus]=useState<{webhookConfigured:boolean;telegramConfigured:boolean;acceptedLeads:number;availability:{isAvailable:boolean;freeSlots:number;nextWindowText:string}}|null>(null);
  const [availability,setAvailability]=useState({isAvailable:true,freeSlots:2,nextWindowText:'Ближайший старт: через 2 дня'});
  const [telegramWebhook,setTelegramWebhook]=useState<{ok:boolean;result?:{url?:string;pending_update_count?:number}}|null>(null);
  const [integrationBusy,setIntegrationBusy]=useState(false);
  const [integrationMessage,setIntegrationMessage]=useState('');
  useEffect(()=>{let active=true;fetch('/api/developer-os/integrations/website',{credentials:'include'}).then(async r=>{if(!r.ok)throw new Error(await r.text());return r.json()}).then((data:any)=>{if(!active)return;setWebsiteStatus(data);setAvailability(data.availability)}).catch(()=>{if(active)setIntegrationMessage('Не удалось загрузить статус интеграции.');});fetch('/api/developer-os/integrations/telegram/webhook-info',{credentials:'include'}).then(async r=>r.ok?r.json():null).then((data:any)=>{if(active&&data)setTelegramWebhook(data)}).catch(()=>{});return()=>{active=false}},[]);
  const channels=useListDeveloperOsChannels(); const content=useListDeveloperOsContent(); const createCh=useCreateDeveloperOsChannel(); const updateCh=useUpdateDeveloperOsChannel(); const deleteCh=useDeleteDeveloperOsChannel(); const createPost=useCreateDeveloperOsContent(); const updatePost=useUpdateDeveloperOsContent(); const deletePost=useDeleteDeveloperOsContent(); const utm=useCreateDeveloperOsUtmLink();
  const visible=(channels.data??[]).filter(c=>c.name.toLowerCase().includes(q.toLowerCase())||c.type.includes(q.toLowerCase()));
  const channelFields=(c?:DeveloperOsMarketingChannel|null):FieldDef[]=>[{name:'name',label:'Название канала',value:c?.name,required:true},{name:'type',label:'Тип канала',value:c?.type,options:['messenger','classified','social','ads','analytics'].map(x=>({value:x,label:label(x)}))},{name:'profileUrl',label:'Ссылка на профиль',value:c?.profileUrl??''},{name:'loginPhoneOrEmail',label:'Логин или почта (необязательно)',value:c?.loginPhoneOrEmail??''},{name:'adBalance',label:'Баланс рекламы (пусто, если неизвестен)',type:'number',value:c?.adBalance??''},{name:'utmSource',label:'Источник UTM',value:c?.utmSource??''},{name:'status',label:'Статус',value:c?.status,options:['active','paused','unconfigured'].map(x=>({value:x,label:label(x)}))},{name:'notes',label:'Заметки',value:c?.notes??'',multiline:true}];
  const saveChannel=(v:Record<string,string>)=>{const common={name:v.name,type:v.type as 'messenger'|'classified'|'social'|'ads'|'analytics',utmSource:v.utmSource,status:v.status as 'active'|'paused'|'unconfigured',notes:v.notes};const createData={...common,profileUrl:v.profileUrl||undefined,loginPhoneOrEmail:v.loginPhoneOrEmail||undefined,adBalance:v.adBalance?Number(v.adBalance):undefined};const updateData={...common,profileUrl:v.profileUrl||null,loginPhoneOrEmail:v.loginPhoneOrEmail||null,adBalance:v.adBalance?Number(v.adBalance):null}; const done=()=>{setNewChannel(false);setChannelEdit(null);qc.invalidateQueries({queryKey:getListDeveloperOsChannelsQueryKey()});qc.invalidateQueries({queryKey:getGetDeveloperOsDashboardQueryKey()});};channelEdit?updateCh.mutate({channelId:channelEdit.id,data:updateData},{onSuccess:done}):createCh.mutate({data:createData},{onSuccess:done});};
  const postFields=(p?:DeveloperOsContentPost|null):FieldDef[]=>[{name:'title',label:'Название публикации',value:p?.title,required:true},{name:'targetChannelId',label:'Канал',value:p?.targetChannelId??'',options:[{value:'',label:'Не назначен'},...(channels.data??[]).map(c=>({value:c.id,label:c.name}))]},{name:'stage',label:'Этап',value:p?.stage,options:postStages},{name:'publishDate',label:'Дата публикации',type:'date',value:p?.publishDate?.slice(0,10)??''},{name:'projectId',label:'ID проекта (необязательно)',value:p?.projectId??''},{name:'postText',label:'Текст публикации',value:p?.postText??'',multiline:true}];
  const savePost=(v:Record<string,string>)=>{const data={title:v.title,targetChannelId:v.targetChannelId||null,stage:v.stage as 'idea'|'draft_ai'|'media_ready'|'published',publishDate:v.publishDate||null,projectId:v.projectId||null,postText:v.postText};const done=()=>{setPostEdit(null);setNewPost(false);qc.invalidateQueries({queryKey:getListDeveloperOsContentQueryKey()});qc.invalidateQueries({queryKey:getGetDeveloperOsDashboardQueryKey()});};postEdit?updatePost.mutate({postId:postEdit.id,data},{onSuccess:done}):createPost.mutate({data},{onSuccess:done});};
  const movePost=(post:DeveloperOsContentPost,stage:DeveloperOsContentPost['stage'])=>updatePost.mutate({postId:post.id,data:{title:post.title,targetChannelId:post.targetChannelId,stage,publishDate:post.publishDate,projectId:post.projectId,postText:post.postText}},{onSuccess:()=>qc.invalidateQueries({queryKey:getListDeveloperOsContentQueryKey()})});
  const saveAvailability=async()=>{setIntegrationBusy(true);setIntegrationMessage('');try{const response=await fetch('/api/developer-os/integrations/website/availability',{method:'PATCH',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(availability)});if(!response.ok)throw new Error(await response.text());const data=await response.json();setAvailability(data.availability);setWebsiteStatus(value=>value?({...value,availability:data.availability}):value);setIntegrationMessage('Настройки виджета сохранены.')}catch(error){setIntegrationMessage(errText(error))}finally{setIntegrationBusy(false)}};
  const sendTestLead=async()=>{setIntegrationBusy(true);setIntegrationMessage('');try{const response=await fetch('/api/developer-os/integrations/website/test-lead',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:'{}'});if(!response.ok)throw new Error(await response.text());const data=await response.json();setIntegrationMessage(`Тестовый лид ${data.leadNumber} отправлен.`);qc.invalidateQueries({queryKey:getListDeveloperOsDealsQueryKey()});qc.invalidateQueries({queryKey:getGetDeveloperOsDashboardQueryKey()});fetch('/api/developer-os/integrations/website',{credentials:'include'}).then(r=>r.json()).then((data:any)=>setWebsiteStatus(data)).catch(()=>{});}catch(error){setIntegrationMessage(errText(error))}finally{setIntegrationBusy(false)}};
  const setupTelegramWebhook=async()=>{setIntegrationBusy(true);setIntegrationMessage('');try{const response=await fetch('/api/developer-os/integrations/telegram/setup-webhook',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:'{}'});if(!response.ok)throw new Error(await response.text());const data=await response.json();setIntegrationMessage(data.ok?'Интерактивный Telegram webhook подключён.':'Не удалось подключить Telegram webhook.');const info=await fetch('/api/developer-os/integrations/telegram/webhook-info',{credentials:'include'});if(info.ok)setTelegramWebhook(await info.json());}catch(error){setIntegrationMessage(errText(error))}finally{setIntegrationBusy(false)}};
  return <div className="page-enter"><PageHeading eyebrow="Продвижение и публикации" title="Каналы и контент" description="Соберите ссылки на аккаунты, UTM-кампании и контент-план в одном месте." action={<div className="flex gap-2"><button className="btn btn-quiet" onClick={()=>setNewPost(true)}><FileText size={14}/> Запланировать пост</button><button className="btn btn-primary" onClick={()=>setNewChannel(true)}><Plus size={15}/> Добавить канал</button></div>}/>
    <div className="mb-4"><Toolbar query={q} setQuery={setQ} placeholder="Поиск по каналам…"/></div>
    <section className="panel mb-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mono mb-2 text-[10px] uppercase tracking-[.16em] text-primary">Telegram Bot API</div>
          <h2 className="font-[var(--app-font-serif)] text-lg font-bold">Интерактивный Telegram-бот</h2>
          <p className="mt-1 break-all text-xs text-muted-foreground">{telegramWebhook?.result?.url || 'Webhook ещё не подключён'}</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${telegramWebhook?.result?.url?'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300':'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'}`}>{telegramWebhook?.result?.url?'Webhook подключён':'Webhook не подключён'}</span>
      </div>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Ожидающие обновления</div>
          <div className="numeric mt-1 text-xl font-semibold">{telegramWebhook?.result?.pending_update_count??0}</div>
        </div>
        <button className="btn btn-primary" disabled={integrationBusy} onClick={setupTelegramWebhook}>Подключить интерактивный Webhook</button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">{['/stats','/leads','/расход','/доход','/идея','/бэкап'].map(command=><span key={command} className="rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 mono text-[10px]">{command}</span>)}</div>
    </section>
    <section className="panel mb-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mono mb-2 text-[10px] uppercase tracking-[.16em] text-primary">developer-omsk.ru</div>
          <h2 className="font-[var(--app-font-serif)] text-lg font-bold">Интеграция с developer-omsk.ru</h2>
          <p className="mt-1 text-xs text-muted-foreground">Заявки с портфолио, доступность и тестовая доставка в Telegram.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${websiteStatus?.webhookConfigured?'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300':'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'}`}>Webhook: {websiteStatus?.webhookConfigured?'настроен':'не настроен'}</span>
          <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${websiteStatus?.telegramConfigured?'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300':'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'}`}>Telegram: {websiteStatus?.telegramConfigured?'настроен':'не настроен'}</span>
        </div>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[.65fr_1.35fr]">
        <div className="rounded-xl border border-border bg-muted/20 p-4">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Принято заявок с сайта</div>
          <div className="numeric mt-2 text-[28px] font-semibold">{websiteStatus?.acceptedLeads??0}</div>
        </div>
        <div className="grid gap-3 sm:grid-cols-[auto_120px_1fr] sm:items-end">
          <label className="flex h-10 items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={availability.isAvailable} onChange={e=>setAvailability(v=>({...v,isAvailable:e.target.checked}))} className="h-4 w-4 accent-primary"/><span>Принимаю заказы</span></label>
          <label className="text-[11px] font-semibold text-muted-foreground">Свободные слоты<input type="number" min={0} max={100} className="field mt-1 h-10 text-sm" value={availability.freeSlots} onChange={e=>setAvailability(v=>({...v,freeSlots:Number(e.target.value)}))}/></label>
          <label className="text-[11px] font-semibold text-muted-foreground">Ближайшее окно<input className="field mt-1 h-10 text-sm" value={availability.nextWindowText} onChange={e=>setAvailability(v=>({...v,nextWindowText:e.target.value}))}/></label>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div role="status" className="text-xs text-muted-foreground">{integrationMessage}</div>
        <div className="flex gap-2">
          <button className="btn btn-quiet" disabled={integrationBusy} onClick={sendTestLead}>Отправить тестовый лид</button>
          <button className="btn btn-primary" disabled={integrationBusy} onClick={saveAvailability}>Сохранить</button>
        </div>
      </div>
    </section>
    {channels.isLoading?<LoadingRows/>:channels.isError?<ErrorState error={channels.error} retry={()=>channels.refetch()}/>:visible.length?<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{visible.map(c=><article className="panel p-5" key={c.id}><div className="flex items-start justify-between"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-primary"><Zap size={16}/></div><div className="flex gap-1"><button className="rounded-md p-2 text-muted-foreground hover:bg-muted" onClick={()=>setChannelEdit(c)} aria-label={`Edit ${c.name}`}><Pencil size={14}/></button><button className="rounded-md p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={()=>{if(confirm(`Delete channel “${c.name}”?`))deleteCh.mutate({channelId:c.id},{onSuccess:()=>qc.invalidateQueries({queryKey:getListDeveloperOsChannelsQueryKey()})})}} aria-label={`Delete ${c.name}`}><Trash2 size={14}/></button></div></div>
      <div className="mt-3 flex items-center justify-between"><h2 className="font-[var(--app-font-serif)] text-lg font-bold">{c.name}</h2><span className="rounded-full bg-muted px-2 py-1 text-[10px] capitalize">{label(c.status)}</span></div><div className="mt-1 text-xs capitalize text-muted-foreground">{label(c.type)} · источник <span className="mono">{c.utmSource||'не задан'}</span></div><div className="mt-4 flex justify-between border-y border-border py-3 text-xs"><span className="text-muted-foreground">Баланс рекламы</span><b className="numeric">{money(c.adBalance)}</b></div>
       <div className="mt-3 flex items-center justify-between gap-3 text-[10px] text-muted-foreground"><span className="truncate">{c.loginPhoneOrEmail||'Логин не указан'}</span>{c.profileUrl&&<a target="_blank" rel="noreferrer" href={c.profileUrl} className="inline-flex shrink-0 items-center gap-1 text-primary">Открыть профиль <ExternalLink size={11}/></a>}</div>
      <div className="mt-4 flex gap-2"><button className="btn btn-quiet flex-1 !py-2 text-xs" onClick={()=>setUtmChannel(c)}><Plus size={13}/> Создать UTM-ссылку</button><button className="btn btn-quiet flex-1 !py-2 text-xs" onClick={()=>{navigator.clipboard?.writeText(c.utmSource||'').catch(()=>{});}}><Copy size={13}/> Скопировать источник</button></div>
       {c.utmHistory?.length>0&&<div className="mt-4 border-t border-border pt-3"><div className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Сохранённые ссылки</div>{c.utmHistory.slice(0,2).map(l=><div key={l.id} className="mb-1 flex items-center gap-2 text-[10px]"><a href={l.url} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center justify-between gap-2 text-primary"><span className="truncate">{l.campaign}</span><ExternalLink size={11} className="shrink-0"/></a><button type="button" onClick={()=>navigator.clipboard?.writeText(l.url).catch(()=>{})} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label={`Скопировать UTM-ссылку ${l.campaign}`}><Copy size={12}/></button></div>)}</div>}
    </article>)}</div>:<Empty title={q?'Каналы не найдены':'Каналы ещё не добавлены'} text="Добавляйте только те каналы, которыми действительно пользуетесь. Пароли здесь не храните." action={<button className="btn btn-primary" onClick={()=>setNewChannel(true)}><Plus size={14}/> Добавить канал</button>}/>}
    <section className="panel mt-6 p-5 sm:p-6"><div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-bold">Контент-план</h2><p className="mt-1 text-xs text-muted-foreground">Перемещайте публикации по этапам подготовки.</p></div><button className="btn btn-quiet" onClick={()=>setNewPost(true)}><Plus size={14}/> Добавить публикацию</button></div>
      {content.isLoading?<LoadingRows/>:content.isError?<ErrorState error={content.error} retry={()=>content.refetch()}/>:content.data?.length?<div className="overflow-x-auto"><div className="grid min-w-[1000px] grid-cols-4 gap-3">{postStages.map(stage=>{const posts=content.data!.filter(post=>post.stage===stage.value);return <section key={stage.value} className="rounded-xl border border-border bg-muted/20 p-3"><div className="mb-3 flex items-center justify-between"><h3 className="text-xs font-bold">{stage.label}</h3><span className="mono rounded-full bg-card px-2 py-0.5 text-[10px] text-muted-foreground">{posts.length}</span></div><div className="space-y-2">{posts.map(p=><article className="rounded-lg border border-border bg-card p-3 shadow-sm" key={p.id}><div className="flex items-start justify-between gap-2"><h4 className="text-xs font-semibold">{p.title}</h4><div className="flex shrink-0"><button className="rounded p-1 text-muted-foreground hover:bg-muted" onClick={()=>setPostEdit(p)} aria-label={`Редактировать ${p.title}`}><Pencil size={12}/></button><button className="rounded p-1 text-muted-foreground hover:text-destructive" onClick={()=>{if(confirm(`Удалить публикацию «${p.title}»?`))deletePost.mutate({postId:p.id},{onSuccess:()=>qc.invalidateQueries({queryKey:getListDeveloperOsContentQueryKey()})})}} aria-label={`Удалить ${p.title}`}><Trash2 size={12}/></button></div></div><p className="mt-2 line-clamp-3 whitespace-pre-wrap text-[10px] leading-relaxed text-muted-foreground">{p.postText||'Текст пока не добавлен.'}</p><div className="mt-3 text-[10px] text-muted-foreground">{channels.data?.find(c=>c.id===p.targetChannelId)?.name??'Канал не выбран'} · {p.publishDate?dateText(p.publishDate):'Дата не задана'}</div><select className="field mt-2 h-8 text-[10px]" aria-label={`Этап публикации ${p.title}`} value={p.stage} onChange={e=>movePost(p,e.target.value as DeveloperOsContentPost['stage'])}>{postStages.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></article>)}</div></section>})}</div></div>:<Empty title="Запланируйте следующую публикацию" text="Начните с заголовка. Текст и дата публикации необязательны." action={<button className="btn btn-quiet" onClick={()=>setNewPost(true)}>Создать публикацию</button>}/>}
    </section>
    {(newChannel||channelEdit)&&<FormModal title={channelEdit?'Редактировать канал':'Добавить канал'} fields={channelFields(channelEdit)} busy={createCh.isPending||updateCh.isPending} onClose={()=>{setNewChannel(false);setChannelEdit(null)}} onSubmit={saveChannel}/>}
    {(newPost||postEdit)&&<FormModal title={postEdit?'Редактировать публикацию':'Запланировать публикацию'} fields={postFields(postEdit)} busy={createPost.isPending||updatePost.isPending} onClose={()=>{setNewPost(false);setPostEdit(null)}} onSubmit={savePost}/>}
    {utmChannel&&<FormModal title={`UTM-ссылка · ${utmChannel.name}`} description="Ссылка кампании будет сохранена в истории этого канала." fields={[{name:'targetUrl',label:'Адрес страницы',required:true},{name:'campaign',label:'Кампания',required:true},{name:'medium',label:'Канал размещения'},{name:'content',label:'Вариант объявления'},{name:'term',label:'Ключевое слово'}]} busy={utm.isPending} onClose={()=>setUtmChannel(null)} onSubmit={v=>utm.mutate({channelId:utmChannel.id,data:{targetUrl:v.targetUrl,campaign:v.campaign,medium:v.medium,content:v.content,term:v.term}},{onSuccess:()=>{setUtmChannel(null);qc.invalidateQueries({queryKey:getListDeveloperOsChannelsQueryKey()})}})}/>}
  </div>;
}

const dealBoardStages=[
  {value:'lead',stages:['lead']},
  {value:'call_estimate',stages:['call','call_estimate']},
  {value:'contract_30',stages:['contract_30']},
  {value:'in_work',stages:['in_work']},
  {value:'acceptance_70',stages:['done_70','acceptance_70']},
  {value:'support_14d',stages:['support','support_14d']},
  {value:'closed',stages:['closed_won','closed_lost']},
];
const dealStageOptions=['lead','call_estimate','contract_30','in_work','acceptance_70','support_14d','closed_won','closed_lost'];
const tariffs=['landing_9k','company_16k','catalog_24k','portal_30k','crm_38k','custom'];
function Deals() {
  const qc=useQueryClient(); const [editing,setEditing]=useState<DeveloperOsClientDeal|null>(null); const [adding,setAdding]=useState(false); const [contract,setContract]=useState<DeveloperOsClientDeal|null>(null); const [draft,setDraft]=useState('');
  const deals=useListDeveloperOsDeals(); const channels=useListDeveloperOsChannels(); const projects=useListDeveloperOsProjects(); const create=useCreateDeveloperOsDeal(); const update=useUpdateDeveloperOsDeal(); const del=useDeleteDeveloperOsDeal(); const innLookup=useLookupDeveloperOsInn();
  const fields=(d?:DeveloperOsClientDeal|null):FieldDef[]=>[
    {name:'clientName',label:'Контактное лицо',value:d?.clientName,required:true},{name:'companyName',label:'Компания или ИП',value:d?.companyName??''},{name:'companyInn',label:'ИНН',value:d?.companyInn??''},
    {name:'phoneOrTg',label:'Телефон или Telegram',value:d?.phoneOrTg??''},{name:'tariff',label:'Тариф',value:d?.tariff,options:tariffs.map(x=>({value:x,label:label(x)}))},
    {name:'totalAmount',label:'Согласованная сумма',type:'number',value:d?.totalAmount??'',hint:'До 25 000 ₽ — 0% аванс и 100% после приёмки; выше — 30/70. Расчёт виден в карточке сделки.'},{name:'stage',label:'Этап сделки',value:d?.stage,options:dealStageOptions.map(x=>({value:x,label:label(x)}))},
    {name:'channelId',label:'Канал привлечения',value:d?.channelId??'',options:[{value:'',label:'Не назначен'},...(channels.data??[]).map(c=>({value:c.id,label:c.name}))]},
    {name:'projectId',label:'Связанный проект',value:d?.projectId??'',options:[{value:'',label:'Не назначен'},...(projects.data??[]).map(p=>({value:p.id,label:p.name}))]},
    {name:'notes',label:'Заметки',value:d?.notes??'',multiline:true},
  ];
  const save=(v:Record<string,string>)=>{const data={clientName:v.clientName,companyName:v.companyName,companyInn:v.companyInn,phoneOrTg:v.phoneOrTg,tariff:v.tariff as DeveloperOsClientDeal['tariff'],totalAmount:v.totalAmount?Number(v.totalAmount):undefined,stage:v.stage as DeveloperOsClientDeal['stage'],channelId:v.channelId||null,projectId:v.projectId||null,notes:v.notes};const done=()=>{setAdding(false);setEditing(null);innLookup.reset();qc.invalidateQueries({queryKey:getListDeveloperOsDealsQueryKey()});qc.invalidateQueries({queryKey:getGetDeveloperOsDashboardQueryKey()});};editing?update.mutate({dealId:editing.id,data},{onSuccess:done}):create.mutate({data},{onSuccess:done});};
  const openTemplate=(d:DeveloperOsClientDeal,appendix='')=>{setContract(d);const template=d.contractText||`ДОГОВОР ОКАЗАНИЯ УСЛУГ (ИСПОЛНИТЕЛЬ НА НПД)

ВАЖНО: Это общий редактируемый шаблон, а не юридическая консультация. Перед подписанием проверьте его с профильным специалистом и заполните все условия.

Дата: [указать дату]

Исполнитель: [указать сведения об исполнителе]
Заказчик: ${d.companyName || d.clientName || '[указать заказчика]'}
Контактное лицо: ${d.clientName || '[указать контактное лицо]'}
ИНН заказчика: ${d.companyInn || '[указать при наличии]'}

Предмет работ: [описать согласованный результат]
Выбранный тариф: ${label(d.tariff)}
Стоимость: ${d.totalAmount ? money(d.totalAmount) : '[не указана]'}
Порядок оплаты: ${!d.totalAmount ? '[согласовать сумму и порядок оплаты]' : d.totalAmount <= 25_000 ? `предоплата 0 ₽; после приёмки — ${money(d.finalPayment70)} (100% стоимости)` : `аванс — ${money(d.prepayment30)} (30%); после приёмки — ${money(d.finalPayment70)} (70%)`}
Сроки и приёмка: [указать срок выполнения и способ передачи результата]. Заказчик проверяет результат и направляет замечания в согласованный сторонами срок.
Гарантийные исправления: 14 календарных дней после приёмки результата; объём гарантии — исправление ошибок, связанных с выполненными работами. Новые требования и расширение объёма согласуются отдельно.

АКТ СДАЧИ-ПРИЁМКИ
Исполнитель передал, а Заказчик принял результат работ: [описать результат].
Замечания: [указать замечания либо написать «нет»].
Дата приёмки: [указать дату].

Стороны подтверждают, что внесли необходимые сведения и согласовали условия до подписания.

Подпись Исполнителя: ____________________   Дата: __________
Подпись Заказчика: ______________________   Дата: __________`;setDraft(`${template}${appendix}`);};
  const download=()=>{const blob=new Blob([draft],{type:'text/markdown;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`dogovor-shablon-${contract?.id ?? 'draft'}.md`;a.click();URL.revokeObjectURL(url);};
  const saveContract=()=>{if(!contract)return;update.mutate({dealId:contract.id,data:{contractText:draft}},{onSuccess:()=>{qc.invalidateQueries({queryKey:getListDeveloperOsDealsQueryKey()});setContract({...contract,contractText:draft});}});};
  const appendSavings=(deal:DeveloperOsClientDeal,text:string)=>openTemplate(deal,text);
  const moveDeal=(deal:DeveloperOsClientDeal,stage:string)=>update.mutate({dealId:deal.id,data:{stage:stage as DeveloperOsClientDeal['stage']}},{onSuccess:()=>{qc.invalidateQueries({queryKey:getListDeveloperOsDealsQueryKey()});qc.invalidateQueries({queryKey:getGetDeveloperOsDashboardQueryKey()});}});
  const normalizedStage=(stage:string)=>stage==='call'?'call_estimate':stage==='done_70'?'acceptance_70':stage==='support'?'support_14d':stage;
  return <div className="page-enter"><PageHeading eyebrow="Работа с клиентами" title="Воронка сделок" description="История общения, объём работ и следующий шаг. Неизвестные сведения о клиентах не подставляются автоматически." action={<button className="btn btn-primary" onClick={()=>setAdding(true)}><Plus size={15}/> Добавить сделку</button>}/>
    {deals.isLoading?<LoadingRows/>:deals.isError?<ErrorState error={deals.error} retry={()=>deals.refetch()}/>:<div className="overflow-x-auto pb-2"><div className="grid min-w-[1190px] grid-cols-7 gap-3">{dealBoardStages.map(column=>{const columnDeals=(deals.data??[]).filter(deal=>column.stages.includes(normalizedStage(deal.stage)));return <section key={column.value} className="rounded-xl border border-border bg-muted/20 p-3"><div className="mb-3 flex items-center justify-between"><h2 className="text-xs font-bold">{label(column.value)}</h2><span className="mono rounded-full bg-card px-2 py-0.5 text-[10px] text-muted-foreground">{columnDeals.length}</span></div><div className="space-y-2">{columnDeals.map(d=><article className="rounded-lg border border-border bg-card p-3 shadow-sm" key={d.id}><div className="flex items-start justify-between gap-2"><h3 className="truncate text-xs font-semibold">{d.companyName||d.clientName}</h3><div className="flex shrink-0"><button className="rounded p-1 text-muted-foreground hover:bg-muted" onClick={()=>setEditing(d)} aria-label={`Редактировать ${d.clientName}`}><Pencil size={12}/></button><button className="rounded p-1 text-muted-foreground hover:text-destructive" onClick={()=>{if(confirm(`Удалить сделку «${d.clientName}»?`))del.mutate({dealId:d.id},{onSuccess:()=>{qc.invalidateQueries({queryKey:getListDeveloperOsDealsQueryKey()});qc.invalidateQueries({queryKey:getGetDeveloperOsDashboardQueryKey()});}})}} aria-label={`Удалить ${d.clientName}`}><Trash2 size={12}/></button></div></div><div className="mt-1 text-[10px] text-muted-foreground">{label(d.tariff)} · {channels.data?.find(c=>c.id===d.channelId)?.name??'Источник не указан'}</div><div className="numeric mt-3 text-lg font-semibold">{d.totalAmount ? money(d.totalAmount) : 'Сумма не указана'}</div><div className="mt-1 text-[10px] text-muted-foreground">Аванс {money(d.prepayment30)} · приёмка {money(d.finalPayment70)}</div><div className="mt-1 line-clamp-2 text-[10px] text-muted-foreground">{projects.data?.find(p=>p.id===d.projectId)?.name ?? (d.notes || 'Проект не связан')}</div><select className="field mt-3 h-8 text-[10px]" aria-label={`Этап сделки ${d.clientName}`} value={d.stage} onChange={e=>moveDeal(d,e.target.value)}>{dealStageOptions.map(stage=><option key={stage} value={stage}>{label(stage)}</option>)}</select><button className="btn btn-quiet mt-2 w-full !py-1.5 text-[10px]" onClick={()=>openTemplate(d)}><FileText size={12}/> Договор НПД</button><CrmSavings deal={d} onAppend={text=>appendSavings(d,text)}/></article>)}{!columnDeals.length&&<p className="rounded-lg border border-dashed border-border px-3 py-5 text-center text-[10px] text-muted-foreground">Нет сделок на этом этапе</p>}</div></section>})}</div></div>}
     {(adding||editing)&&<FormModal title={editing?'Редактировать сделку':'Новая сделка'} description="Сумма автоматически распределяется по правилам 0/100 или 30/70." fields={fields(editing)} busy={create.isPending||update.isPending} error={innLookup.isError?errText(innLookup.error):undefined} extraActions={<div className="space-y-2"><button type="button" className="btn btn-quiet !py-2 text-xs" disabled={innLookup.isPending} onClick={e=>{const form=e.currentTarget.closest('form');const innField=form?.elements.namedItem('companyInn') as HTMLInputElement|null;const inn=innField?.value.trim()??'';if(!/^\d{10}(\d{2})?$/.test(inn)){alert('Введите ИНН из 10 или 12 цифр.');return;}innLookup.mutate({data:{inn}},{onSuccess:result=>{if(!result.configured)return;const companyField=form?.elements.namedItem('companyName') as HTMLInputElement|null;if(companyField&&result.companyName)companyField.value=result.companyName;}});}}><Search size={13}/>{innLookup.isPending?'Поиск…':'Заполнить по ИНН'}</button>{innLookup.data?.configured===false&&<p role="status" className="max-w-[230px] text-[10px] leading-relaxed text-muted-foreground">{innLookup.data.message??'DaData не настроена. Можно заполнить реквизиты вручную.'}</p>}</div>} onClose={()=>{setAdding(false);setEditing(null);innLookup.reset()}} onSubmit={save}/>}
     {contract&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"><div className="flex max-h-[92dvh] w-full max-w-3xl flex-col rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6"><div className="flex items-start justify-between"><div><div className="mono text-[10px] uppercase tracking-widest text-amber-600">Редактируемый шаблон · не юридическая консультация</div><h2 className="mt-1 font-[var(--app-font-serif)] text-xl font-bold">Договор НПД и акт приёмки</h2><p className="mt-1 text-xs text-muted-foreground">Условия 0/100 или 30/70 и гарантия 14 дней. Проверьте текст перед подписанием.</p></div><button onClick={()=>setContract(null)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" aria-label="Закрыть шаблон"><X size={17}/></button></div><textarea className="field mono mt-4 min-h-[330px] flex-1 resize-y text-xs leading-5" value={draft} onChange={e=>setDraft(e.target.value)}/>{update.isError&&<div role="alert" className="mt-3 text-xs text-destructive">{errText(update.error)}</div>}<div className="mt-4 flex flex-wrap justify-end gap-2"><button className="btn btn-quiet" onClick={()=>setContract(null)}>Закрыть</button><button className="btn btn-quiet" disabled={update.isPending} onClick={saveContract}><FileText size={14}/>{update.isPending?'Сохраняю…':'Сохранить договор'}</button><button className="btn btn-primary" onClick={download}><ArrowDownRight size={14}/> Скачать черновик</button></div></div></div>}
  </div>;
}

function Finance() {
  const qc=useQueryClient(); const [editing,setEditing]=useState<DeveloperOsFinanceRecord|null>(null); const [adding,setAdding]=useState(false); const finance=useListDeveloperOsFinance(); const deals=useListDeveloperOsDeals(); const channels=useListDeveloperOsChannels(); const create=useCreateDeveloperOsFinanceRecord(); const update=useUpdateDeveloperOsFinanceRecord(); const del=useDeleteDeveloperOsFinanceRecord();
  const records=finance.data??[];
  const exportCsv=()=>{
    const escape=(value:unknown)=>`"${String(value??'').replaceAll('"','""')}"`;
    const header=['Дата','Тип','Категория','Сумма, ₽','Ставка налога, %','Налог, ₽','Чек','Описание'];
    const rows=records.map(record=>[record.date,record.type,record.category,record.amount,record.taxRate,record.taxAmount,record.receiptIssued?'Выдан':'Не выдан',record.description]);
    const csv='\uFEFF'+[header,...rows].map(row=>row.map(escape).join(',')).join('\r\n');
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='bv-os-finance.csv';a.click();URL.revokeObjectURL(url);
  };
  const omskDateParts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Omsk',year:'numeric',month:'2-digit'}).formatToParts(new Date());
  const currentMonth=`${omskDateParts.find(p=>p.type==='year')?.value}-${omskDateParts.find(p=>p.type==='month')?.value}`;
  const incomes=records.filter(r=>r.type==='income'); const monthRows=incomes.filter(r=>r.date.slice(0,7)===currentMonth);
  const monthIncome=monthRows.reduce((s,r)=>s+r.amount,0); const monthTax=monthRows.reduce((s,r)=>s+r.taxAmount,0); const pendingReceipts=incomes.filter(r=>!r.receiptIssued).length;
  const fields=(r?:DeveloperOsFinanceRecord|null):FieldDef[]=>[
    {name:'type',label:'Тип записи',value:r?.type,options:['income','expense'].map(x=>({value:x,label:label(x)}))},
    {name:'category',label:'Категория',value:r?.category,options:['client_pay','hosting','domain','ai_api','ads','other'].map(x=>({value:x,label:label(x)}))},
    {name:'amount',label:'Сумма',type:'number',value:r?.amount,required:true},
    {name:'clientType',label:'Налоговый профиль (доход)',value:r?.clientType??'fiz_4',options:[{value:'fiz_4',label:'Физлицо · 4%'},{value:'yur_6',label:'ИП или юрлицо · 6%'}]},
    {name:'date',label:'Дата записи',type:'date',value:r?.date.slice(0,10),required:true},
    {name:'dealId',label:'Связанная сделка',value:r?.dealId??'',options:[{value:'',label:'Не связана'},...(deals.data??[]).map(d=>({value:d.id,label:d.clientName}))]},
    {name:'channelId',label:'Связанный канал',value:r?.channelId??'',options:[{value:'',label:'Не связан'},...(channels.data??[]).map(c=>({value:c.id,label:c.name}))]},
    {name:'receiptIssued',label:'Статус чека',value:String(r?.receiptIssued??false),options:[{value:'false',label:'Не выдан'},{value:'true',label:'Выдан'}]},
    {name:'description',label:'Описание',value:r?.description??'',multiline:true},
  ];
  const save=(v:Record<string,string>)=>{const data={type:v.type as 'income'|'expense',category:v.category as 'client_pay'|'hosting'|'domain'|'ai_api'|'ads'|'other',amount:Number(v.amount),clientType:v.type==='income'?v.clientType as 'fiz_4'|'yur_6':undefined,date:v.date,dealId:v.dealId||null,channelId:v.channelId||null,receiptIssued:v.receiptIssued==='true',description:v.description};const done=()=>{setAdding(false);setEditing(null);qc.invalidateQueries({queryKey:getListDeveloperOsFinanceQueryKey()});qc.invalidateQueries({queryKey:getGetDeveloperOsDashboardQueryKey()});};editing?update.mutate({recordId:editing.id,data},{onSuccess:done}):create.mutate({data},{onSuccess:done});};
  return <div className="page-enter"><PageHeading eyebrow="Финансы и чеки" title="Финансовый учёт без догадок." description="Вносите доходы и расходы. Оценка налога рассчитывается по указанному профилю." action={<div className="flex gap-2"><button className="btn btn-quiet" disabled={!records.length} onClick={exportCsv} data-testid="button-export-finance"><ArrowDownRight size={14}/> CSV</button><button className="btn btn-primary" onClick={()=>setAdding(true)}><Plus size={15}/> Добавить запись</button></div>}/>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Stat title="Доход за месяц" value={money(monthIncome)} detail="По доходам текущего месяца" icon={TrendingUp} tone="green"/><Stat title="Налог за месяц" value={money(monthTax)} detail="4% или 6% по выбранному профилю" icon={DollarSign} tone="orange"/><Stat title="Расходы за месяц" value={money(records.filter(r=>r.type==='expense'&&r.date.slice(0,7)===currentMonth).reduce((s,r)=>s+r.amount,0))} detail="По внесённым расходам" icon={ArrowDownRight}/><Stat title="Чеки к выдаче" value={String(pendingReceipts)} detail="Доходы без отметки о чеке" icon={FileText}/></div>
    <div className="panel mt-5 overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5"><div><h2 className="text-sm font-bold">Журнал операций</h2><p className="mt-1 text-xs text-muted-foreground">Добавляйте фактические операции по мере их возникновения.</p></div><span className="mono text-[10px] text-muted-foreground">Записей: {records.length}</span></div>
      {finance.isLoading?<div className="p-5"><LoadingRows/></div>:finance.isError?<div className="p-5"><ErrorState error={finance.error} retry={()=>finance.refetch()}/></div>:records.length?<div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-xs"><thead className="bg-muted/30 text-[10px] uppercase tracking-widest text-muted-foreground"><tr><th className="px-5 py-3">Дата и запись</th><th className="py-3">Категория</th><th className="py-3">Связано с</th><th className="py-3">Оценка налога</th><th className="py-3">Чек</th><th className="py-3 text-right">Сумма</th><th className="px-5 py-3"/></tr></thead><tbody className="divide-y divide-border">{records.map(r=><tr key={r.id} className="hover:bg-muted/20"><td className="px-5 py-3"><div className="mono text-[10px] text-muted-foreground">{dateText(r.date)}</div><div className="mt-1 max-w-[250px] truncate font-semibold">{r.description||'Без названия'}</div></td><td className="py-3 capitalize text-muted-foreground">{label(r.category)}<span className={`ml-2 rounded-full px-1.5 py-0.5 text-[9px] ${r.type==='income'?'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300':'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'}`}>{label(r.type)}</span></td><td className="py-3 text-muted-foreground">{(r.dealId&&deals.data?.find(d=>d.id===r.dealId)?.clientName)||(r.channelId&&channels.data?.find(c=>c.id===r.channelId)?.name)||'—'}</td><td className="py-3"><div className="numeric">{r.type==='income'?money(r.taxAmount):'—'}</div>{r.type==='income'&&<div className="mt-0.5 text-[10px] text-muted-foreground">{r.taxRate}% · {r.clientType==='fiz_4'?'физлицо':'ИП / юрлицо'}</div>}</td><td className="py-3"><span className={`rounded-full px-2 py-1 text-[10px] ${r.receiptIssued?'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300':'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'}`}>{r.receiptIssued?'Выдан':'Ожидает'}</span></td><td className={`numeric py-3 text-right font-semibold ${r.type==='expense'?'text-muted-foreground':'text-foreground'}`}>{r.type==='expense'?'−':''}{money(r.amount)}</td><td className="px-5 py-3 text-right"><button className="rounded-md p-2 text-muted-foreground hover:bg-muted" onClick={()=>setEditing(r)} aria-label="Редактировать запись"><Pencil size={13}/></button><button className="rounded-md p-2 text-muted-foreground hover:text-destructive" onClick={()=>{if(confirm('Удалить финансовую запись?'))del.mutate({recordId:r.id},{onSuccess:()=>{qc.invalidateQueries({queryKey:getListDeveloperOsFinanceQueryKey()});qc.invalidateQueries({queryKey:getGetDeveloperOsDashboardQueryKey()});}})}} aria-label="Удалить запись"><Trash2 size={13}/></button></td></tr>)}</tbody></table></div>:<div className="p-5"><Empty title="Журнал пока пуст" text="Баланс, оплаты клиентов и расходы не создаются автоматически. Добавьте фактическую запись для учёта доходов и налогов." action={<button className="btn btn-primary" onClick={()=>setAdding(true)}><Plus size={14}/> Добавить первую запись</button>}/></div>}
    </div>
    <div className="mt-4 flex gap-2 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs leading-relaxed text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200"><ShieldCheck size={15} className="mt-0.5 shrink-0"/><span><b>Только предварительная оценка.</b> Расчёт использует внесённые данные и ставку 4% или 6%. Проверьте налоговые обязанности и требования к чекам у налогового специалиста.</span></div>
    {(adding||editing)&&<FormModal title={editing?'Редактировать финансовую запись':'Новая финансовая запись'} description="Сервер оценивает налог по типу записи, налоговому профилю и сумме." fields={fields(editing)} busy={create.isPending||update.isPending} onClose={()=>{setAdding(false);setEditing(null)}} onSubmit={save}/>}
  </div>;
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}
function ProtectedApp() {
  const session=useGetDeveloperOsSession({query:{queryKey:getGetDeveloperOsSessionQueryKey(),retry:false,staleTime:20_000}});
  const [location,setLocation]=useLocation();
  useEffect(()=>{if(session.data?.authenticated&&location==='/login')setLocation('/');if(session.data && !session.data.authenticated&&location!=='/login')setLocation('/login');},[session.data,location,setLocation]);
  if(session.isLoading) return <div className="flex min-h-[100dvh] items-center justify-center bg-background"><div className="w-full max-w-sm space-y-3 px-6"><div className="skeleton h-8 w-2/3"/><div className="skeleton h-4 w-full"/><div className="skeleton h-11 w-full"/></div></div>;
  if(location==='/login'||session.isError||!session.data?.authenticated)return <Login/>;
  return <Shell><RoutedErrorBoundary><Switch>
    <Route path="/" component={Overview}/><Route path="/projects" component={Projects}/><Route path="/docs" component={Docs}/><Route path="/channels" component={Channels}/><Route path="/crm" component={Deals}/><Route path="/finance" component={Finance}/><Route component={NotFound}/>
  </Switch></RoutedErrorBoundary></Shell>;
}
function App() {
  return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/,'')}><ProtectedApp/></WouterRouter><Toaster/></TooltipProvider></QueryClientProvider>;
}
export default App;

