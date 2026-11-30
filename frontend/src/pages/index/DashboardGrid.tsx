import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { Button } from 'antd';
import { EditOutlined, HolderOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';

export const DASHBOARD_LAYOUT_KEY = 'connect-hub-dashboard-layout-v1';
export type WidgetId = 'cpu' | 'memory' | 'swap' | 'disk' | 'keys' | 'traffic';
export type DashboardLayout = WidgetId[];
const DEFAULT_LAYOUT: DashboardLayout = ['cpu', 'memory', 'swap', 'disk', 'keys', 'traffic'];
const group = (id: WidgetId) => DEFAULT_LAYOUT.indexOf(id) < 4 ? 0 : 1;

export function parseDashboardLayout(raw: string | null): DashboardLayout {
  try {
    const ids: unknown = JSON.parse(raw ?? 'null');
    if (Array.isArray(ids) && ids.length === DEFAULT_LAYOUT.length &&
        new Set(ids).size === DEFAULT_LAYOUT.length &&
        ids.every((id, index) => DEFAULT_LAYOUT.includes(id) && group(id) === (index < 4 ? 0 : 1))) {
      return ids as DashboardLayout;
    }
  } catch {
    // Corrupt preferences must not hide any widget.
  }
  return [...DEFAULT_LAYOUT];
}

export function swapDashboardWidgets(layout: DashboardLayout, from: WidgetId, to: WidgetId): DashboardLayout {
  if (from === to || group(from) !== group(to)) return layout;
  const a = layout.indexOf(from), b = layout.indexOf(to);
  if (a < 0 || b < 0) return layout;
  const next = [...layout];
  next[a] = to;
  next[b] = from;
  return next;
}

function readLayout() {
  try { return parseDashboardLayout(localStorage.getItem(DASHBOARD_LAYOUT_KEY)); }
  catch { return [...DEFAULT_LAYOUT]; }
}

type Widget = { label: string; node: ReactNode };
export default function DashboardGrid({ widgets }: { widgets: Record<WidgetId, Widget> }) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState(readLayout);
  const [draft, setDraft] = useState<DashboardLayout | null>(null);
  const [dragging, setDragging] = useState<WidgetId | null>(null);
  const [target, setTarget] = useState<WidgetId | null>(null);
  const drag = useRef<{ id: WidgetId; pointer: number } | null>(null);
  const layout = draft ?? saved;
  function clearDrag() {
    drag.current = null;
    setDragging(null);
    setTarget(null);
  }
  function targetAt(event: PointerEvent<HTMLButtonElement>, id: WidgetId) {
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-widget]');
    const next = hit?.dataset.widget as WidgetId | undefined;
    return next && layout.includes(next) && group(id) === group(next) ? next : null;
  }
  function start(event: PointerEvent<HTMLButtonElement>, id: WidgetId) {
    if (!draft || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id, pointer: event.pointerId };
    setDragging(id);
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    setTarget(targetAt(event, current.id));
  }
  function finish(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    const next = targetAt(event, current.id);
    if (next) setDraft(value => value ? swapDashboardWidgets(value, current.id, next) : value);
    clearDrag();
  }
  function keyboard(event: KeyboardEvent<HTMLButtonElement>, id: WidgetId) {
    if (!draft) return;
    const index = layout.indexOf(id);
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const columns = group(id) === 0 ? 2 : 1;
    const offset = event.key === 'ArrowUp' ? -columns : event.key === 'ArrowDown' ? columns :
      event.key === 'ArrowLeft' ? (rtl ? 1 : -1) : event.key === 'ArrowRight' ? (rtl ? -1 : 1) : 0;
    if (!offset) return;
    event.preventDefault();
    const next = layout[index + offset];
    if (next && group(id) === group(next)) setDraft(swapDashboardWidgets(layout, id, next));
  }
  function save() {
    if (!draft) return;
    try { localStorage.setItem(DASHBOARD_LAYOUT_KEY, JSON.stringify(draft)); } catch { /* Current session still works. */ }
    setSaved(draft);
    setDraft(null);
    clearDrag();
  }
  function renderWidget(id: WidgetId) {
    const widget = widgets[id];
    return (
      <div key={id} className="ov-widget" data-widget={id}
        data-dragging={dragging === id} data-target={target === id && dragging !== id}>
        {widget.node}
        {draft && (
          <Button className="ov-widget-handle" size="small" icon={<HolderOutlined aria-hidden />}
            aria-label={t('edit') + ': ' + widget.label}
            aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
            onPointerDown={event => start(event, id)} onPointerMove={move}
            onPointerUp={finish} onPointerCancel={clearDrag} onLostPointerCapture={clearDrag}
            onKeyDown={event => keyboard(event, id)} />
        )}
      </div>
    );
  }
  return (
    <>
      <div className="ov-layout-toolbar">
        <hr className="ov-rule" />
        {draft ? <>
          <Button size="small" data-testid="dashboard-reset" onClick={() => { clearDrag(); setDraft([...DEFAULT_LAYOUT]); }}>{t('reset')}</Button>
          <Button size="small" data-testid="dashboard-cancel" onClick={() => { clearDrag(); setDraft(null); }}>{t('cancel')}</Button>
          <Button size="small" type="primary" data-testid="dashboard-save" onClick={save}>{t('save')}</Button>
        </> : <Button size="small" type="text" data-testid="dashboard-edit" icon={<EditOutlined aria-hidden />}
          onClick={() => setDraft([...saved])}>{t('edit')}</Button>}
      </div>
      <div className="ov-dashboard-grid" data-editing={!!draft}>
        <div className="ov-vitals">{layout.slice(0, 4).map(renderWidget)}</div>
        <div className="ov-mid">{layout.slice(4).map(renderWidget)}</div>
      </div>
    </>
  );
}
