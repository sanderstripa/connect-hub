import { useEffect, useEffectEvent, useState } from 'react';
import { Alert, Button, Card, Flex, Modal } from 'antd';
import { HttpUtil } from '@/utils';

type Entry = { id: string; time: number; status: string; error?: string; local: boolean };
type Result = { history?: Entry[]; local?: boolean; token?: string; ports?: number[]; inbounds?: number; path?: string; error?: string; queued?: boolean };

export default function Migration() {
  const [state, setState] = useState<Result>({});
  const [plan, setPlan] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [modal, context] = Modal.useModal();
  async function run(action: string, file?: File) {
    setBusy(true);
    setNotice('');
    setPlan(undefined);
    try {
      const form = new FormData();
      if (file) form.append('database', file);
      const result = await HttpUtil.post<Result>('/panel/hub/api/migration?action=' + action + '&token=' + (plan?.token ?? ''), file ? form : {}, {
        headers: { 'Content-Type': 'application/json', 'X-Confirm-Migration': action },
        silent: true, timeout: 65000,
      });
      if (!result.success || !result.obj || result.obj.error) throw new Error(result.obj?.error || 'Миграция недоступна');
      if (result.obj.history) setState(result.obj);
      else if (result.obj.queued) setNotice('Задание принято. После перезапуска откройте прежний адрес соответствующей панели и проверьте историю.');
      else setPlan(result.obj);
    } catch (e) {
      setNotice(String(e));
    } finally { setBusy(false); }
  }
  const refresh = useEffectEvent(() => { void run('status'); });
  useEffect(() => {
    const timer = window.setTimeout(() => refresh(), 0);
    return () => window.clearTimeout(timer);
  }, []);
  const last = state.history?.find(item => !['blocked', 'rolled-back'].includes(item.status));
  const confirm = (action: string, title: string) => modal.confirm({
    title, okText: 'Продолжить', cancelText: 'Отмена', okButtonProps: { danger: true },
    onOk: () => run(action),
  });
  return <section className="settings-editor" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
    {context}
    <Flex vertical gap="middle">
      <h1>Миграция</h1>
      {notice && <Alert type="warning" title={notice} />}
      <Card title="Перенос из 3X-UI">
        <Flex vertical gap="middle">
          <span>Перенос заменит базу Connect Hub целиком. Сохранятся адрес и данные входа 3X-UI. Службы временно остановятся. Используйте только свою доверенную копию SQLite до 64 МБ.</span>
          <Button disabled={busy || !state.local} onClick={() => run('check')}>Проверить установленную 3X-UI</Button>
          <label>Импорт резервной копии <input style={{ maxWidth: '100%' }} disabled={busy || state.local} type="file" accept=".db,.sqlite,.sqlite3" onChange={e => {
            const file = e.target.files?.[0];
            if (file) void run('preview',file);
            e.target.value = '';
          }} /></label>
          {plan && <>
            <span>Входящих подключений — {plan.inbounds}. Порты — {plan.ports?.join(', ')}. Путь панели — {plan.path}</span>
            <Button type="primary" disabled={busy || !!last} onClick={() => confirm(plan.token ? 'import' : 'local','Заменить текущую базу после резервного копирования?')}>Перенести</Button>
          </>}
        </Flex>
      </Card>
      <Card title="История миграций">
        <Flex vertical gap="middle">
          <Button disabled={busy} onClick={() => run('status')}>Обновить</Button>
          {state.history?.map(item => <div key={item.id}>{new Date(item.time*1000).toLocaleString()} · {item.local ? '3X-UI' : 'SQLite'} · {item.status} {item.error}</div>)}
          {last && ['checking','switching','recovering'].includes(last.status) &&
            <Button disabled={busy} onClick={() => confirm('rollback','Восстановить прерванную миграцию?')}>Восстановить исходное состояние</Button>}
          {last?.status === 'verified' && <>
            <Button disabled={busy} onClick={() => confirm('rollback','Восстановить состояние до миграции? Текущие данные останутся в резервной копии.')}>Откатить миграцию</Button>
            {last.local && <Button danger disabled={busy} onClick={() => confirm('remove','Удалить службу и программу 3X-UI? База и архив сохранятся. Автоматический откат станет недоступен.')}>Удалить 3X-UI</Button>}
          </>}
        </Flex>
      </Card>
    </Flex>
  </section>;
}
