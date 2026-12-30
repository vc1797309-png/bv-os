import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pause, Play, Save } from 'lucide-react';
import { getListDeveloperOsProjectsQueryKey, useUpdateDeveloperOsProject, type DeveloperOsProject } from '@workspace/api-client-react';

type TimerState = { projectId: string; startedAt: number | null; elapsedMs: number };
const EMPTY: TimerState = { projectId: '', startedAt: null, elapsedMs: 0 };
const KEY = 'bv-os-project-timer';
const read = (): TimerState => {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) || 'null') as Partial<TimerState> | null;
    if (!value || typeof value.projectId !== 'string' || typeof value.elapsedMs !== 'number') return EMPTY;
    if (value.startedAt !== null && typeof value.startedAt !== 'number') return EMPTY;
    return { projectId: value.projectId, startedAt: value.startedAt ?? null, elapsedMs: Math.max(0, value.elapsedMs) };
  } catch { return EMPTY; }
};
const clock = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds % 3600 / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};
export function ProjectTimer({ projects, compact = false, projectId }: { projects: DeveloperOsProject[]; compact?: boolean; projectId?: string }) {
  const qc = useQueryClient();
  const update = useUpdateDeveloperOsProject();
  const [timer, setTimer] = useState<TimerState>(read);
  const [now, setNow] = useState(Date.now());
  const targetProjectId = compact && projectId ? projectId : timer.projectId;
  const timerMatchesProject = targetProjectId !== '' && timer.projectId === targetProjectId;
  const active = timer.startedAt !== null;
  useEffect(() => {
    const sync = () => setTimer(read());
    window.addEventListener('bv-timer-change', sync);
    const isRelevantTimer = active && (!compact || timer.projectId === projectId);
    const tick = isRelevantTimer ? window.setInterval(() => setNow(Date.now()), 1000) : undefined;
    return () => { window.removeEventListener('bv-timer-change', sync); if (tick) window.clearInterval(tick); };
  }, [active, compact, projectId, timer.projectId]);
  const project = useMemo(() => projects.find(p => p.id === targetProjectId), [projects, targetProjectId]);
  const elapsed = timerMatchesProject ? timer.elapsedMs + (active && timer.startedAt ? now - timer.startedAt : 0) : 0;
  const persist = (next: TimerState) => { sessionStorage.setItem(KEY, JSON.stringify(next)); setTimer(next); window.dispatchEvent(new Event('bv-timer-change')); };
  const chooseProject = (nextProjectId: string) => {
    if (active) return;
    if (timer.elapsedMs > 0 && nextProjectId !== timer.projectId && !window.confirm('Сбросить незаписанное время предыдущего проекта?')) return;
    persist({ projectId: nextProjectId, startedAt: null, elapsedMs: 0 });
  };
  const save = () => {
    if (!project || elapsed < 1000) return;
    const hours = elapsed / 3600000;
    update.mutate({ projectId: project.id, data: { spentHours: Number((project.spentHours + hours).toFixed(2)) } }, {
      onSuccess: () => { qc.invalidateQueries({ queryKey: getListDeveloperOsProjectsQueryKey() }); persist({ projectId: '', startedAt: null, elapsedMs: 0 }); },
    });
  };
  const buttonClass = compact ? 'btn btn-quiet !px-2 !py-1.5 text-[10px]' : 'btn btn-quiet !h-9 !px-2.5 text-[10px]';
  const toggle = () => {
    if (active && timerMatchesProject) {
      persist({ ...timer, startedAt: null, elapsedMs: elapsed });
      return;
    }
    if (active) return;
    if (!timerMatchesProject) {
      if (timer.elapsedMs > 0 && !window.confirm('Сбросить незаписанное время предыдущего проекта и начать новый таймер?')) return;
      persist({ projectId: targetProjectId, startedAt: Date.now(), elapsedMs: 0 });
      return;
    }
    persist({ ...timer, startedAt: Date.now() });
  };
  return <div className="flex items-center gap-1.5" data-testid={compact ? 'project-timer-card' : 'project-timer-header'}>
    {!compact && <select aria-label="Проект для секундомера" className="field !h-9 min-w-0 max-w-[96px] !px-1.5 !py-1 text-[9px] sm:max-w-[150px] sm:!px-2 sm:text-[10px]" value={timer.projectId} disabled={active} onChange={e => chooseProject(e.target.value)}>
      <option value="">Проект</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>}
    {compact && <span className="max-w-[140px] truncate text-[9px] text-muted-foreground">{timerMatchesProject ? 'Таймер этого проекта' : active ? 'Запущен другой таймер' : 'Учёт времени проекта'}</span>}
    <span className="mono text-[11px] tabular-nums" aria-live="polite">{clock(elapsed)}</span>
    <button className={buttonClass} disabled={!targetProjectId || (active && !timerMatchesProject) || update.isPending} onClick={toggle} aria-label={active && timerMatchesProject ? 'Пауза таймера' : 'Старт таймера'}>{active && timerMatchesProject ? <Pause size={12}/> : <Play size={12}/>}</button>
    {elapsed > 0 && timerMatchesProject && <button className={buttonClass} disabled={!project || update.isPending} onClick={save} aria-label="Сохранить время проекта"><Save size={12}/>{!compact && <span className="hidden sm:inline">Сохранить</span>}</button>}
    {update.isError && <span role="alert" className="max-w-[110px] text-[9px] text-destructive">Не удалось сохранить</span>}
  </div>;
}
