import { useState } from 'react';
import { Alert, Button, Collapse, Divider, Input, InputNumber, Segmented, Select, Switch } from 'antd';
import { useTranslation } from 'react-i18next';
import { FormField } from '@/components/form/rhf';
import { selectTagRender } from '@/components/form/SelectTag';
import { recommendedSudokuSettings } from '@/lib/xray/sudoku-preset';

import type { SudokuUserLimits } from '@/schemas/protocols/inbound/sudoku';

type RegisteredClient = { id: string; email: string };
type Limits = Record<string, SudokuUserLimits>;

function UserLimitEditor({ clients, value = {}, onChange }: { clients: RegisteredClient[]; value?: Limits; onChange?: (value: Limits) => void }) {
  const { i18n } = useTranslation();
  const ru = i18n.language.startsWith('ru');
  const label = (english: string, russian: string) => ru ? russian : english;
  const empty = { downloadMbps: 0, uploadMbps: 0, monthlyGB: 0 };
  const labels = [
    ['downloadMbps', label('Download (Mbps)', 'Скачивание (Мбит/с)')],
    ['uploadMbps', label('Upload (Mbps)', 'Загрузка (Мбит/с)')],
    ['monthlyGB', label('Monthly wire traffic (GB)', 'Месячный трафик (ГБ)')],
  ] as const;
  return <Collapse items={clients.map(client => ({
    key: client.id,
    label: client.email,
    children: <>
      <div style={{display:'flex', alignItems:'center', gap:8, marginBottom:12}}>
        <Switch aria-label={label('Individual limits', 'Индивидуальные лимиты')} checked={!!value[client.id]} onChange={checked => {
          const next = {...value};
          if (checked) next[client.id] = {...empty};
          else delete next[client.id];
          onChange?.(next);
        }} />
        {label('Override defaults (0 = unlimited)', 'Свои лимиты (0 — без ограничения)')}
      </div>
      {value[client.id] && labels.map(([key, title]) => (
        <div key={key} style={{marginBottom:8}}>
          <div>{title}</div>
          <InputNumber aria-label={title} min={0} style={{width:'100%'}} value={value[client.id][key]} onChange={number => onChange?.({...value, [client.id]: {...value[client.id], [key]: number ?? 0}})} />
        </div>
      ))}
    </>,
  }))} />;
}

type ReverseRoute = { path: string; target: string; strip_prefix: boolean; host_header?: string };
function ReverseRoutes({value=[],onChange}: {value?: ReverseRoute[];onChange?:(value:ReverseRoute[])=>void}) {
  const {i18n}=useTranslation();
  const ru=i18n.language.startsWith('ru');
  const label=(en:string,ruText:string)=>ru?ruText:en;
  const set=(i:number,patch:Partial<ReverseRoute>)=>onChange?.(value.map((route,index)=>i===index?{...route,...patch}:route));
  return <div>
    {value.map((route,i)=><div key={i} style={{padding:8,marginBottom:8,border:'1px solid var(--ant-color-border-secondary)'}}>
      <Input aria-label={label('Public path','Публичный путь')} placeholder="/service" value={route.path} onChange={event=>set(i,{path:event.target.value})} />
      <Input aria-label={label('Client target','Клиентский адрес')} placeholder="127.0.0.1:8080" value={route.target} onChange={event=>set(i,{target:event.target.value})} />
      <Input aria-label="Host header" placeholder={label('Host header (optional)','Host header (необязательно)')} value={route.host_header||''} onChange={event=>set(i,{host_header:event.target.value})} />
      <Switch checked={route.strip_prefix} aria-label={label('Strip path prefix','Удалять префикс пути')} onChange={checked=>set(i,{strip_prefix:checked})} /> {label('Strip path prefix','Удалять префикс пути')}
      <Button type="text" danger onClick={()=>onChange?.(value.filter((_,index)=>index!==i))}>{label('Remove','Удалить')}</Button>
    </div>)}
    <Button disabled={value.length>=32} onClick={()=>onChange?.([...value,{path:'',target:'',strip_prefix:true}])}>{label('Add reverse route','Добавить reverse-маршрут')}</Button>
  </div>;
}

export default function SudokuFields({ registeredClients = [], onApplyRecommended }: { registeredClients?: RegisteredClient[]; onApplyRecommended?: (preset: ReturnType<typeof recommendedSudokuSettings>) => void }) {
  const [mode, setMode] = useState<'manual' | 'recommended'>('manual');
  const { t, i18n } = useTranslation();
  const ru = i18n.language.startsWith('ru');
  const label = (english: string, russian: string) => ru ? russian : english;
  const field = (name: string) => ['settings', 'advanced', name];
  const choices = (values: string[]) => values.map(value => ({ value, label: value }));
  const httpModes = [...choices(['auto','stream','poll','ws']), {value:'legacy', label:label('Legacy (deprecated)', 'Legacy (устарел)')}];
  return (
    <>
      {onApplyRecommended && <>
        <div style={{marginBottom:8}}>{label('Configuration mode', 'Режим настройки')}</div>
        <Segmented block value={mode} options={[{label:label('Recommended','Рекомендованная'),value:'recommended'},{label:label('Manual','Ручная'),value:'manual'}]} onChange={value => {
          if (value !== 'manual' && value !== 'recommended') return;
          if (value === 'recommended') onApplyRecommended(recommendedSudokuSettings());
          setMode(value);
        }} />
        {mode === 'recommended' && <Alert type="info" showIcon title={label('Recommended HTTPS connection. Connect Hub starts its own Nginx entry and local web fallback. A trusted panel certificate and free ports are required. All fields are editable.', 'Рекомендуемое HTTPS-подключение. Connect Hub запускает собственный Nginx и локальный веб-fallback. Требуются доверенный сертификат панели и свободные порты. Все поля можно изменить.')} />}
      </>}
      <FormField name={['settings', 'aead']} label={t('pages.inbounds.form.sudokuEncryption')}>
        <Select options={[...choices(['chacha20-poly1305', 'aes-128-gcm']), {value:'none', label:label('None (no AEAD encryption)', 'None (без AEAD-шифрования)')}]} />
      </FormField>
      <FormField name={['settings', 'table']} label={t('pages.inbounds.form.sudokuTable')}>
        <Select options={choices(['prefer_ascii', 'prefer_entropy', 'up_ascii_down_entropy', 'up_entropy_down_ascii'])} />
      </FormField>
      <Alert type="info" showIcon title={label('Protocol changes may require importing updated client links. Managed HTTPS uses the panel certificate; manual TLS without managed HTTPS requires an external entry.', 'После изменения параметров протокола может потребоваться импорт новых ссылок. Управляемый HTTPS использует сертификат панели; без него для ручного TLS требуется внешний HTTPS-вход.')} />
      <Divider>{label('Encoding and multiplex', 'Кодирование и мультиплексирование')}</Divider>
      <FormField name={field('name')} label={label('Node name', 'Название узла')}><Input /></FormField>
      <FormField name={field('paddingMin')} label={label('Minimum padding (%)', 'Минимальный padding (%)')}><InputNumber min={0} max={100} precision={0} style={{width:'100%'}} /></FormField>
      <FormField name={field('paddingMax')} label={label('Maximum padding (%)', 'Максимальный padding (%)')}><InputNumber min={0} max={100} precision={0} style={{width:'100%'}} /></FormField>
      <FormField name={field('customTable')} label={label('Custom table', 'Пользовательская таблица')} tooltip="2 × x, 2 × p, 4 × v"><Input placeholder="xpxvvpvv" /></FormField>
      <FormField name={field('customTables')} label={label('Table rotation', 'Ротация таблиц')} tooltip={label('Enter each pattern separately; applies to entropy directions.', 'Вводите каждый шаблон отдельно; применяется к направлениям entropy.')}><Select mode="tags" tagRender={selectTagRender} tokenSeparators={[',',' ']} options={[]} /></FormField>
      <FormField name={field('pureDownlink')} label={label('Pure Sudoku downlink', 'Чистый Sudoku downlink')} valueProp="checked"><Switch /></FormField>
      <FormField name={field('multiplex')} label={label('Server multiplex','Multiplex сервера')}><Select options={choices(['off','auto','on'])} /></FormField>
      <FormField name={field('clientMultiplex')} label={label('Client multiplex','Multiplex клиента')}><Select options={[{value:'',label:label('Same as server','Как на сервере')},...choices(['off','auto','on'])]} /></FormField>
      <Divider>{label('Fallback', 'Резервное направление')}</Divider>
      <FormField name={field('suspiciousAction')} label={label('Suspicious traffic action', 'Действие при подозрительном трафике')}><Select options={choices(['fallback','silent'])} /></FormField>
      <FormField name={field('fallbackAddress')} label={label('Fallback address', 'Адрес fallback')}><Input placeholder="127.0.0.1:1" /></FormField>
      <Divider>HTTPMask</Divider>
      <FormField name={field('httpMaskEnabled')} label={label('Enable HTTPMask', 'Включить HTTPMask')} valueProp="checked"><Switch /></FormField>
      <FormField name={field('httpMaskMode')} label={label('Server HTTPMask mode', 'Режим HTTPMask сервера')}><Select options={httpModes} /></FormField>
      <FormField name={field('clientHTTPMaskMode')} label={label('Client HTTPMask mode', 'Режим HTTPMask клиента')}><Select options={[{value:'',label:label('Same as server','Как на сервере')},...httpModes]} /></FormField>
      <FormField name={field('managedHTTPS')} label={label('Managed HTTPS / Nginx and web fallback', 'Управляемый HTTPS / Nginx и веб-fallback')} valueProp="checked"><Switch /></FormField>
      <FormField name={field('publicHost')} label={label('HTTPS hostname','Имя узла HTTPS')} tooltip={label('Empty: choose a name or IP from the trusted panel certificate. This is the advertised endpoint.','Пустое поле: выбрать имя или IP из доверенного сертификата панели. Этот адрес будет передан клиенту.')}><Input placeholder={label('Automatic from certificate','Автоматически из сертификата')} /></FormField>
      <FormField name={field('httpMaskTLS')} label={label('TLS (client profile)', 'TLS (профиль клиента)')} valueProp="checked"><Switch /></FormField>
      <FormField name={field('httpMaskHost')} label="HTTP Host / SNI"><Input placeholder="example.org" /></FormField>
      <FormField name={field('httpMaskPath')} label={label('Path prefix', 'Префикс пути')}><Input placeholder="sudoku" /></FormField>
      <Divider>{label('Additional listeners', 'Дополнительные порты')}</Divider>
      <FormField name={field('reverseListen')} label={label('Reverse proxy listen address', 'Адрес и порт reverse-прокси')} tooltip={label('Empty disables the server entry; routes are configured on the client.', 'Пустое поле отключает вход reverse-прокси; маршруты задаются клиентом.')}><Input placeholder="127.0.0.1:8081" /></FormField>
      <FormField name={field('reverseRoutes')} label={label('Native client reverse routes','Reverse-маршруты нативного клиента')} tooltip={label('Native JSON only. A reverse listener is required. Empty path maps raw TCP. Do not activate the same public path on multiple devices.','Только нативный JSON. Требуется reverse listener. Пустой путь — прямой TCP. Не активируйте один публичный путь на нескольких устройствах.')}><ReverseRoutes /></FormField>
      <FormField name={field('externalController')} label={label('External API listen address', 'Адрес и порт внешнего API')}><Input placeholder="127.0.0.1:9090" /></FormField>
      <FormField name={field('controllerSecret')} label={label('External API secret', 'Токен внешнего API')} tooltip={label('At least 16 characters for non-loopback addresses.', 'Не менее 16 символов для адресов, отличных от loopback.')}><Input.Password autoComplete="new-password" /></FormField>
      <Divider>{label('Client profile ports', 'Порты клиентских профилей')}</Divider>
      <FormField name={field('publicPort')} label={label('External connection port','Внешний порт подключения')} tooltip={label('Public HTTPS entry port when managed HTTPS is enabled. 0 = direct inbound port in manual mode.', 'Публичный порт HTTPS при управляемом HTTPS. 0 — прямой порт инбаунда в ручном режиме.')}><InputNumber min={0} max={65535} precision={0} style={{width:'100%'}} /></FormField>
      <FormField name={field('clientPort')} label={label('Native mixed proxy port', 'Локальный порт HTTP/SOCKS')}><InputNumber min={1} max={65535} precision={0} style={{width:'100%'}} /></FormField>
      <FormField name={field('clientRuleURLs')} label={label('Native client routing sources', 'Источники маршрутизации клиента')} tooltip={label('Empty = global. Use global/direct alone or enter HTTP(S) rule URLs. Prefix ! for reject, - or _ for proxy. Exported in native JSON only.', 'Пусто = global. Используйте global/direct отдельно или URL правил HTTP(S). Префикс ! — reject, - или _ — proxy. Только для нативного JSON.')}><Select mode="tags" options={[{value:"global"},{value:"direct"}]} tagRender={selectTagRender} /></FormField>
      <FormField name={field('yamlPort')} label={label('YAML mixed port', 'Локальный порт YAML')}><InputNumber min={1} max={65535} precision={0} style={{width:'100%'}} /></FormField>
      <Divider>{label('Core limits per registered user', 'Лимиты ядра для каждого ключа')}</Divider>
      <FormField name={field('downloadMbps')} label={label('Download (Mbps)', 'Скачивание (Мбит/с)')} tooltip={label('0 = unlimited; applies to each registered user.', '0 — без ограничения; применяется к каждому ключу.')}><InputNumber min={0} style={{width:'100%'}} /></FormField>
      <FormField name={field('uploadMbps')} label={label('Upload (Mbps)', 'Загрузка (Мбит/с)')}><InputNumber min={0} style={{width:'100%'}} /></FormField>
      <FormField name={field('monthlyGB')} label={label('Monthly wire traffic (GB)', 'Месячный трафик ядра (ГБ)')} tooltip={label('Independent of the panel quota; resets each calendar month.', 'Независимо от лимита панели; сбрасывается каждый календарный месяц.')}><InputNumber min={0} style={{width:'100%'}} /></FormField>
      {registeredClients.length > 0 && <FormField name={field('userLimits')} label={label('Individual key limits', 'Индивидуальные лимиты ключей')}><UserLimitEditor clients={registeredClients} /></FormField>}
    </>
  );
}
