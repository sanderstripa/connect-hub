import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { Button } from 'antd';
import { EditOutlined, EyeInvisibleOutlined, EyeOutlined, HolderOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';

export const DASHBOARD_LAYOUT_KEY = 'connect-hub-dashboard-layout-v1';
export type WidgetId = 'cpu' | 'memory' | 'swap' | 'disk' | 'keys' | 'security' | 'traffic';
export type DashboardLayout = WidgetId[];
const DEFAULT_LAYOUT: DashboardLayout = [
  'cpu',
  'memory',
  'keys',
  'security',
  'swap',
  'disk',
  'traffic',
];
const group = (id: WidgetId) => (id === 'traffic' ? 1 : 0);
const legacyVitals = ['cpu', 'memory', 'swap', 'disk'];
const SECURITY_VISIBILITY_KEY = 'connect-hub-dashboard-security-hidden';

export function parseDashboardLayout(raw: string | null): DashboardLayout {
  try {
    const ids: unknown = JSON.parse(raw ?? 'null');
    if (
      Array.isArray(ids) &&
      ids.length === DEFAULT_LAYOUT.length &&
      new Set(ids).size === DEFAULT_LAYOUT.length &&
      ids.every((id, index) => DEFAULT_LAYOUT.includes(id) && group(id) === (index < 6 ? 0 : 1))
    ) {
      return ids as DashboardLayout;
    }
    if (
      Array.isArray(ids) &&
      ids.length === 6 &&
      new Set(ids).size === 6 &&
      ids.slice(0, 4).every((id) => legacyVitals.includes(id)) &&
      ids.slice(4).every((id) => id === 'keys' || id === 'traffic')
    ) {
      return [ids[0], ids[1], 'keys', 'security', ids[2], ids[3], 'traffic'];
    }
  } catch {
    // Invalid browser preferences fall back to the default grid.
  }
  return [...DEFAULT_LAYOUT];
}

export function swapDashboardWidgets(
  layout: DashboardLayout,
  from: WidgetId,
  to: WidgetId,
): DashboardLayout {
  if (from === to || group(from) !== group(to)) return layout;
  const a = layout.indexOf(from),
    b = layout.indexOf(to);
  if (a < 0 || b < 0) return layout;
  const next = [...layout];
  next[a] = to;
  next[b] = from;
  return next;
}

function readLayout() {
  try {
    return parseDashboardLayout(localStorage.getItem(DASHBOARD_LAYOUT_KEY));
  } catch {
    return [...DEFAULT_LAYOUT];
  }
}

type Widget = { label: string; node: ReactNode };
export default function DashboardGrid({ widgets }: { widgets: Record<WidgetId, Widget> }) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState(readLayout);
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(SECURITY_VISIBILITY_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [draftHidden, setDraftHidden] = useState(hidden);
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
  function targetAt(event: PointerEvent<HTMLElement>, id: WidgetId) {
    const hit = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-widget]');
    const next = hit?.dataset.widget as WidgetId | undefined;
    return next && layout.includes(next) && group(id) === group(next) ? next : null;
  }
  function start(event: PointerEvent<HTMLElement>, id: WidgetId) {
    if (!draft || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id, pointer: event.pointerId };
    setDragging(id);
  }
  function move(event: PointerEvent<HTMLElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    setTarget(targetAt(event, current.id));
  }
  function finish(event: PointerEvent<HTMLElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    const next = targetAt(event, current.id);
    if (next) setDraft((value) => (value ? swapDashboardWidgets(value, current.id, next) : value));
    clearDrag();
  }
  function keyboard(event: KeyboardEvent<HTMLElement>, id: WidgetId) {
    if (!draft) return;
    const index = layout.indexOf(id);
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const columns = window.matchMedia('(min-width: 1101px)').matches ? 4 : 2;
    const offset =
      event.key === 'ArrowUp'
        ? -columns
        : event.key === 'ArrowDown'
          ? columns
          : event.key === 'ArrowLeft'
            ? rtl
              ? 1
              : -1
            : event.key === 'ArrowRight'
              ? rtl
                ? -1
                : 1
              : 0;
    if (!offset) return;
    event.preventDefault();
    const next = layout[index + offset];
    if (next && group(id) === group(next)) setDraft(swapDashboardWidgets(layout, id, next));
  }
  function save() {
    if (!draft) return;
    try {
      localStorage.setItem(DASHBOARD_LAYOUT_KEY, JSON.stringify(draft));
      localStorage.setItem(SECURITY_VISIBILITY_KEY, String(draftHidden));
    } catch {
      /* Current session still works. */
    }
    setSaved(draft);
    setHidden(draftHidden);
    setDraft(null);
    clearDrag();
  }
  function renderWidget(id: WidgetId) {
    if (id === 'security' && hidden && !draft) return null;
    const widget = widgets[id];
    return (
      <div
        key={id}
        className="ov-widget"
        data-widget={id}
        data-dragging={dragging === id}
        data-target={target === id && dragging !== id}
      >
        {id === 'security' && draft && draftHidden ? (
          <div className="ov-hidden-widget">{widget.label}</div>
        ) : (
          widget.node
        )}
        {draft && id === 'security' && (
          <Button
            className="ov-widget-visibility"
            size="small"
            icon={draftHidden ? <EyeOutlined aria-hidden /> : <EyeInvisibleOutlined aria-hidden />}
            aria-label={t(draftHidden ? 'sshSecurity.show' : 'sshSecurity.hide')}
            title={t(draftHidden ? 'sshSecurity.show' : 'sshSecurity.hide')}
            onClick={() => setDraftHidden((value) => !value)}
          />
        )}
        {draft && (
          <Button
            className="ov-widget-handle"
            size="small"
            icon={<HolderOutlined aria-hidden />}
            aria-label={t('edit') + ': ' + widget.label}
            aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
            onPointerDown={(event) => start(event, id)}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={clearDrag}
            onLostPointerCapture={clearDrag}
            onKeyDown={(event) => keyboard(event, id)}
          />
        )}
      </div>
    );
  }
  return (
    <>
      <div className="ov-layout-toolbar">
        <hr className="ov-rule" />
        {draft ? (
          <>
            <Button
              size="small"
              data-testid="dashboard-reset"
              onClick={() => {
                clearDrag();
                setDraftHidden(false);
                setDraft([...DEFAULT_LAYOUT]);
              }}
            >
              {t('reset')}
            </Button>
            <Button
              size="small"
              data-testid="dashboard-cancel"
              onClick={() => {
                clearDrag();
                setDraft(null);
              }}
            >
              {t('cancel')}
            </Button>
            <Button size="small" type="primary" data-testid="dashboard-save" onClick={save}>
              {t('save')}
            </Button>
          </>
        ) : (
          <Button
            size="small"
            type="text"
            data-testid="dashboard-edit"
            icon={<EditOutlined aria-hidden />}
            onClick={() => {
              setDraftHidden(hidden);
              setDraft([...saved]);
            }}
          >
            {t('edit')}
          </Button>
        )}
      </div>
      <div className="ov-dashboard-grid ov-vitals" data-editing={!!draft}>
        {layout.map(renderWidget)}
      </div>
    </>
  );
}
