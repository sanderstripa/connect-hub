import { useState } from 'react';
import { Alert, Button, Modal, Space, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { HttpUtil, SizeFormatter } from '@/utils';

type Users = { Count: number; Active: number; Users: {name: string; Blocked: boolean; Exceeded: boolean; Conns: number; Up: number; Down: number; Used: number; Limit: number}[] };
type Core = { id: number; version?: string; traffic?: {Up: number; Down: number; UpTotal: number; DownTotal: number}; memory?: {Inuse: number}; users?: Users; logs?: {Type: string; Payload: string}[]; unavailable?: string[] };
type Snapshot = { cores?: Core[]; version?: string };

export function SudokuMonitorContent() {
  const {i18n}=useTranslation();
  const ru=i18n.language.startsWith('ru');
  const label=(en:string,ruText:string)=>ru?ruText:en;
  const [snapshot,setSnapshot]=useState<Snapshot>();
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(false);
  const [logRequested,setLogRequested]=useState(false);
  const load=async(logs=false)=>{
    setLoading(true);setError(false);setLogRequested(logs);
    try {
      const result=await HttpUtil.get<Snapshot>('/panel/hub/api/sudoku/monitor?details=true'+(logs?'&logs=true':''));
      if (!result.success || !result.obj) throw new Error('No snapshot');
      setSnapshot(result.obj);
    } catch {setError(true);setSnapshot(undefined);} finally {setLoading(false);}
  };
  return <>
    <Space wrap>
      <Button loading={loading} onClick={()=>void load()}>{label('Refresh statistics','Обновить статистику')}</Button>
      <Button disabled={loading} onClick={()=>void load(true)}>{label('Read live logs','Получить новые записи журнала')}</Button>
    </Space>
    {error && <Alert type="error" title={label('Controller unavailable','Контроллер недоступен')} />}
    {snapshot && !snapshot.cores?.length && <Typography.Paragraph type="secondary">{label('No running managed Sudoku inbounds','Нет запущенных управляемых подключений Sudoku')}</Typography.Paragraph>}
    {snapshot?.cores?.map(core=><div key={core.id} style={{padding:'12px 0',borderBottom:'1px solid var(--ant-color-border-secondary)'}}>
      <Typography.Text strong>{label('Inbound','Подключение')} {core.id} · {core.version||snapshot.version||'—'}</Typography.Text>
      {!!core.unavailable?.length && <Alert type="warning" title={label('Some controller data is unavailable','Некоторые данные контроллера недоступны')} description={core.unavailable.join(', ')} />}
      {core.memory && <div>{label('Memory','Память')}: {SizeFormatter.sizeFormat(core.memory.Inuse)}</div>}
      {core.traffic && <div>↑ {SizeFormatter.sizeFormat(core.traffic.Up)}/s · ↓ {SizeFormatter.sizeFormat(core.traffic.Down)}/s · {label('Total','Всего')}: {SizeFormatter.sizeFormat(core.traffic.UpTotal+core.traffic.DownTotal)}</div>}
      {core.users && <><div>{label('Users','Пользователи')}: {core.users.Active}/{core.users.Count} {label('active','активно')}</div>
        {(core.users.Users??[]).map((user,index)=><div key={user.name+index} style={{padding:'8px 0'}}>
          <Typography.Text strong>{user.name}</Typography.Text> · {user.Blocked?label('Blocked','Заблокирован'):user.Exceeded?label('Quota reached','Квота исчерпана'):label('Allowed','Разрешён')} · {user.Conns} {label('connections','соединений')}
          <div>↑ {SizeFormatter.sizeFormat(user.Up)}/s · ↓ {SizeFormatter.sizeFormat(user.Down)}/s</div>
          <div>{label('Monthly usage','Месячный трафик')}: {SizeFormatter.sizeFormat(user.Used)} {user.Limit?'/ '+SizeFormatter.sizeFormat(user.Limit)+' · '+label('remaining','осталось')+': '+SizeFormatter.sizeFormat(Math.max(0,user.Limit-user.Used)):label('· unlimited','· без лимита')}</div>
        </div>)}
      </>}
      {logRequested && (core.logs?.length?core.logs.map((log,index)=><Typography.Paragraph key={index}><Typography.Text code>{log.Type}: {log.Payload}</Typography.Text></Typography.Paragraph>):<Typography.Text type="secondary">{label('No live log sample received','Новые записи журнала не получены')}</Typography.Text>)}
    </div>)}
  </>;
}

export default function SudokuDetails({onClose}: {onClose: () => void}) {
  const {i18n}=useTranslation();
  return <Modal open onCancel={onClose} footer={null} title={i18n.language.startsWith('ru')?'Мониторинг Sudoku':'Sudoku monitoring'} width={640}>
    <SudokuMonitorContent />
  </Modal>;
}
