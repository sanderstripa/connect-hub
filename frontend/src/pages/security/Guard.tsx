import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Checkbox, Flex, Input, InputNumber, Modal, Select, Spin, Tag } from 'antd';
import { HttpUtil } from '@/utils';

type Policy = { maxretry: number; findtime: number; bantime: number; increment: boolean };
type State = Policy & {
  error?: string;
  now: number;
  installed: boolean;
  version: string;
  active: boolean;
  auto: boolean;
  ssh: boolean;
  trusted: string[];
  bans: Record<string, { start: string; end: string | null; expiry: number | null }>;
};
type Request = { action: string; ip?: string; confirm?: boolean } & Partial<Policy>;

async function request(body: Request) {
  const reply = await HttpUtil.post<State>('/panel/hub/api/security/fail2ban', body, {
    headers: { 'Content-Type': 'application/json' },
    silent: true, timeout: 420000,
  });
  if (!reply.success || !reply.obj || reply.obj.error)
    throw new Error(reply.obj?.error || reply.msg || 'Fail2ban недоступен');
  return reply.obj;
}

const key = ['ssh-guard'];
export function useGuard() {
  const cache = useQueryClient();
  const [ip, setIP] = useState('');
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: request,
    onSuccess: (result) => { cache.setQueryData(key, result); },
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: ['ssh-security'] });
      void cache.invalidateQueries({ queryKey: key });
    },
  });
  const query = useQuery({
    queryKey: key,
    queryFn: () => request({ action: 'status' }),
    enabled: !mutation.isPending,
    refetchInterval: 30000,
    retry: false,
  });
  return {
    state: query.data, error: mutation.error || query.error, busy: mutation.isPending,
    send: mutation.mutate, ip, setIP, open, setOpen,
    select: (value: string) => { setIP(value); setOpen(true); },
  };
}

const units = [
  { value: 1, label: 'сек.' }, { value: 60, label: 'мин.' },
  { value: 3600, label: 'ч' }, { value: 86400, label: 'дн.' },
];

function Duration({ label, value, change }: { label: string; value: number; change: (n: number) => void }) {
  const [unit, setUnit] = useState(() => [...units].reverse().find(u => value % u.value === 0)?.value || 1);
  return <Flex vertical gap={4}>
    {label}
    <Flex gap={4}>
      <InputNumber aria-label={label} min={1} precision={0} value={value / unit}
        onChange={n => change((n || 0) * unit)} />
      <Select aria-label="Единица времени" options={units} value={unit}
        onChange={n => { change(value / unit * n); setUnit(n); }} />
    </Flex>
  </Flex>;
}

function Editor({ state, save }: { state: State; save: (p: Policy) => void }) {
  const [maxretry, max] = useState(state.maxretry);
  const [findtime, find] = useState(state.findtime);
  const [bantime, ban] = useState(state.bantime);
  const [increment, inc] = useState(state.increment);
  return <Flex vertical gap={12}>
    <Flex wrap="wrap" gap={12}>
      <Flex vertical gap={4}>Ошибок до блокировки
        <InputNumber aria-label="Ошибок до блокировки" min={1} precision={0} value={maxretry} onChange={v => max(v || 0)} />
      </Flex>
      <Duration label="Период подсчёта" value={findtime} change={find} />
      {bantime !== -1 && <Duration label="Блокировка" value={bantime} change={ban} />}
    </Flex>
    <Checkbox checked={bantime === -1} onChange={e => ban(e.target.checked ? -1 : Math.max(1, state.bantime))}>Бессрочно</Checkbox>
    <Checkbox checked={increment} disabled={bantime === -1} onChange={e => inc(e.target.checked)}>Увеличивать срок при повторной блокировке</Checkbox>
    <Button type="primary" onClick={() => save({ maxretry, findtime, bantime, increment: bantime !== -1 && increment })}>Применить к SSH</Button>
  </Flex>;
}

export function Guard({ state: s, error, busy, send, select, ip, setIP, open, setOpen }: ReturnType<typeof useGuard>) {
  const address = ip.trim();
  const entry = s?.bans?.[address];
  const trusted = s?.trusted?.includes(address);
  const warning = error && <Alert type="error" message={error.message} style={{ overflowWrap: 'anywhere' }} />;
  function run(action: string) {
    if (action === 'ban' && !window.confirm('Заблокировать ' + address + '? Вы можете потерять доступ к SSH.')) return;
    if (['stop','restart','remove','disable'].includes(action) &&
      !window.confirm((action === 'remove' ? 'Удалить Fail2ban? ' : 'Изменить работу Fail2ban? ') + 'Это затронет все jail службы.')) return;
    send({ action, ip: address, confirm: true });
  }
  const button = (action: string, label: string) =>
    <Button disabled={busy} danger={action === 'remove'} onClick={() => run(action)}>{label}</Button>;
  return <Flex vertical gap={12}>
    {warning}
    {busy && <Spin />}
    {!s ? (!error && <Spin />) : !s.installed ? button('install','Установить Fail2ban') : <>
      <Flex wrap="wrap" align="center" gap={8}>
        <Tag>v{s.version}</Tag>
        {s.active ? button('stop','Остановить') : button('start','Запустить')}
        {s.active && button('restart','Перезапустить')}
        {button('remove','Удалить')}
      </Flex>
      <Checkbox disabled={busy} checked={s.auto} onChange={() => run(s.auto ? 'disable' : 'enable')}>Автозапуск</Checkbox>
      {s.active && <Checkbox disabled={busy} checked={s.ssh} onChange={() => run(s.ssh ? 'unprotect' : 'protect')}>Защита SSH (sshd)</Checkbox>}
      {s.ssh && <>
        <Alert type="warning" message="При ошибках входа можно заблокировать свой IP. Проверьте доверенные адреса." />
        <Editor state={s} key={[s.maxretry,s.findtime,s.bantime,s.increment].join('/')}
          save={policy => { if (!busy) send({ action: 'save', ...policy }); }} />
        <Button onClick={() => select('')}>IP-адреса · блокировки ({Object.keys(s.bans).length})</Button>
        <Modal title="SSH · IP-адреса" open={open} footer={null} onCancel={() => setOpen(false)}>
          <Flex vertical gap={12}>
            {warning}
            <Input aria-label="IP" placeholder="IPv4 / IPv6" value={ip} onChange={e => setIP(e.target.value)} />
            {entry && <div>Серверное время · {entry.start} — {entry.end || 'бессрочно'}
              {entry.expiry !== null && <div>Осталось ≈ {Math.max(0, Math.ceil((entry.expiry - s.now)/60))} мин.</div>}
            </div>}
            {address && <Flex gap={8} wrap="wrap">
              {entry ? button('unban','Разблокировать') : !trusted && button('ban','Заблокировать')}
              {trusted ? button('untrust','Убрать из доверенных') : button('trust','Доверять')}
            </Flex>}
            <Select aria-label="Блокировки" showSearch placeholder="Действующие блокировки" value={undefined} onChange={(v: string) => setIP(v)}
              options={Object.keys(s.bans).map(value => ({ value, label: value }))} />
            <Select aria-label="Доверенные IP" showSearch placeholder="Доверенные адреса" value={undefined} onChange={(v: string) => setIP(v)}
              options={s.trusted.map(value => ({ value, label: value }))} />
          </Flex>
        </Modal>
      </>}
    </>}
  </Flex>;
}
