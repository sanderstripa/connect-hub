const $=id=>document.getElementById(id);
const strings={
 en:{setup:'SERVER SETUP',server:'Server',options:'Options',installation:'Installation',ready:'Ready',alternative:'The same Connect Hub installer, in a Windows window.',step1:'STEP 01',step2:'STEP 02',step3:'STEP 03',step4:'STEP 04',welcome:'Your server. Your panel.',intro:'Connect to your Linux server. We will guide you through the setup.',host:'Server IP or hostname',port:'SSH port',username:'SSH username',sshPassword:'SSH password',sudoDifferent:'A different sudo password',sudoPassword:'sudo password, if different',privacy:'SSH passwords stay in memory for this session and are never saved to a file.',connect:'Connect',connecting:'Connecting…',configure:'Make yourself at home.',existing:'Connect Hub is already installed. Updating keeps your current settings, login and device keys.',address:'Panel address',byIP:'IP address + HTTPS',byDomain:'Domain name + HTTPS',domain:'Domain name',dns:'Point the domain to this server. Certificate validation needs TCP port 80.',bbr:'Enable BBR',bbrInfo:'Checks kernel support. Changes server-wide TCP defaults; does not directly accelerate UDP.',swap:'Additional swap',keepSwap:'Keep the current setup',swapInfo:'Existing swap stays intact. Free disk space is checked before allocation.',parallel:'Connect Hub uses its own folders and service. Existing panels and their data are kept separate.',back:'Back',showAccess:'Access details',install:'Install Connect Hub',update:'Update Connect Hub',working:'Getting things ready.',workingInfo:'The server is installing the verified Connect Hub package. This can take a few minutes.',resume:'The job runs on the server. If the connection drops, reconnect to continue watching.',done:'Welcome to Connect Hub.',doneInfo:'Your panel is ready. Keep these access details somewhere safe.',panelURL:'Panel address',login:'Login',password:'Password',copy:'Copy',copied:'Copied',qrInfo:'Address only.\nNo login or password.',open:'Open panel',footer:'CONNECT. HUB · SERVER SETUP',preparing:'Preparing the installation',installing:'Installing the panel and HTTPS',configuring:'Checking access and selected server options',elapsed:'Elapsed',reconnect:'Installation continues on the server. Enter your SSH password again to reconnect.',failed:'Installation did not complete. Connect again to retry. The server diagnostic log is in /var/lib/connect-hub-installer.',INVALID_HOST:'Enter a valid server IP or hostname.',INVALID_CONNECTION:'Check the SSH port and username.',INVALID_PASSWORD:'Enter your SSH password.',INVALID_DOMAIN:'Enter a domain name, such as panel.example.com.',INVALID_OPTIONS:'Check the selected setup options.',AUTH_FAILED:'The SSH username or password was not accepted.',HOST_NOT_TRUSTED:'The server key was not confirmed. No installation was started.',SUDO_FAILED:'Administrator access is required. Use root or an account allowed to run sudo. The server must be Linux x86_64.',CONNECTION_FAILED:'Could not connect to the server. Check the address, SSH port and network.',DISCONNECTED:'The connection dropped. Reconnect to check the server job.',REMOTE_TIMEOUT:'The server did not reply in time. Reconnect to check the job.',OPERATION_FAILED:'The operation did not complete. Please reconnect and try again.',TEMPORARY_CERTIFICATE:'HTTPS uses a temporary certificate. Your browser will warn until trusted issuance succeeds. Check DNS and external TCP port 80, then retry certificate setup with the connect-hub menu on your server.',DOMAIN_FALLBACK:'The domain could not be validated. The panel is available by IP.',BBR_UNAVAILABLE:'BBR could not be enabled on this server. The panel is installed.',SWAP_UNAVAILABLE:'The additional swap file could not be created. The panel is installed.'},
 ru:{setup:'УСТАНОВКА НА СЕРВЕР',server:'Сервер',options:'Настройка',installation:'Установка',ready:'Готово',alternative:'Тот же установщик Connect Hub — в окне Windows.',step1:'ШАГ 01',step2:'ШАГ 02',step3:'ШАГ 03',step4:'ШАГ 04',welcome:'Ваш сервер. Ваша панель.',intro:'Подключитесь к Linux-серверу. Мастер проведёт вас через настройку.',host:'IP-адрес или имя сервера',port:'Порт SSH',username:'Пользователь SSH',sshPassword:'Пароль SSH',sudoDifferent:'Отдельный пароль для sudo',sudoPassword:'Пароль sudo, если отличается',privacy:'Пароли SSH остаются в памяти на время сеанса и не сохраняются в файлы.',connect:'Подключиться',connecting:'Подключение…',configure:'Настроим под вас.',existing:'Connect Hub уже установлен. Обновление сохранит настройки, данные входа и ключи устройств.',address:'Адрес панели',byIP:'По IP-адресу + HTTPS',byDomain:'По доменному имени + HTTPS',domain:'Доменное имя',dns:'Направьте домен на этот сервер. Для проверки сертификата нужен доступный извне TCP-порт 80.',bbr:'Включить BBR',bbrInfo:'Сначала проверяется ядро. BBR меняет TCP-настройки сервера и не ускоряет UDP напрямую.',swap:'Дополнительная подкачка',keepSwap:'Оставить как есть',swapInfo:'Существующая подкачка сохраняется. Перед созданием проверяется свободное место.',parallel:'У Connect Hub свои каталоги и служба. Другие панели и их данные остаются отдельно.',back:'Назад',showAccess:'Данные входа',install:'Установить Connect Hub',update:'Обновить Connect Hub',working:'Готовим вашу панель.',workingInfo:'На сервер устанавливается проверенный пакет Connect Hub. Это может занять несколько минут.',resume:'Задание выполняется на сервере. Если связь оборвётся, подключитесь снова, чтобы увидеть результат.',done:'Добро пожаловать в Connect Hub.',doneInfo:'Панель готова. Сохраните данные входа в надёжном месте.',panelURL:'Адрес панели',login:'Логин',password:'Пароль',copy:'Копировать',copied:'Скопировано',qrInfo:'Только адрес панели.\nБез логина и пароля.',open:'Открыть панель',footer:'CONNECT. HUB · УСТАНОВКА ПАНЕЛИ',preparing:'Подготовка установки',installing:'Установка панели и HTTPS',configuring:'Проверка доступа и выбранных настроек',elapsed:'Прошло',reconnect:'Установка продолжается на сервере. Введите пароль SSH ещё раз, чтобы подключиться.',failed:'Установка не завершилась. Подключитесь снова для повторной попытки. Диагностика сохранена на сервере в /var/lib/connect-hub-installer.',INVALID_HOST:'Укажите корректный IP-адрес или имя сервера.',INVALID_CONNECTION:'Проверьте порт SSH и имя пользователя.',INVALID_PASSWORD:'Введите пароль SSH.',INVALID_DOMAIN:'Укажите доменное имя, например panel.example.com.',INVALID_OPTIONS:'Проверьте выбранные параметры установки.',AUTH_FAILED:'Сервер не принял имя пользователя или пароль SSH.',HOST_NOT_TRUSTED:'Ключ сервера не подтверждён. Установка не запускалась.',SUDO_FAILED:'Нужны права администратора: root или пользователь с доступом к sudo. Сервер должен работать на Linux x86_64.',CONNECTION_FAILED:'Не удалось подключиться. Проверьте адрес, порт SSH и доступность сервера.',DISCONNECTED:'Связь прервалась. Подключитесь снова для проверки установки.',REMOTE_TIMEOUT:'Сервер не ответил вовремя. Подключитесь снова для проверки задания.',OPERATION_FAILED:'Операция не завершилась. Подключитесь снова и повторите попытку.',TEMPORARY_CERTIFICATE:'HTTPS использует временный сертификат. Браузер будет предупреждать до выпуска доверенного. Проверьте DNS и доступность TCP-порта 80, затем повторите выпуск через меню connect-hub на сервере.',DOMAIN_FALLBACK:'Не удалось подтвердить домен. Панель доступна по IP-адресу.',BBR_UNAVAILABLE:'На этом сервере не удалось включить BBR. Панель установлена.',SWAP_UNAVAILABLE:'Не удалось создать дополнительную подкачку. Панель установлена.'}
};
Object.assign(strings.en,{
 connections:'Connections',manageConnections:'Set up VPN connections',yourServer:'YOUR SERVER',connectionsInfo:'Keys are loaded directly from your panel. Reconnect to this server next time to see them again.',createNew:'Create new',refresh:'Refresh',saveKeys:'Save all keys',changedLogin:'Changed the panel login?',retry:'Retry',serverOptions:'Panel update',chooseProtocols:'Choose your connections.',protocolInfo:'Select one or more. Each creates a separate inbound and device key in your panel.',deviceName:'Device / connection name',vlessInfo:'TCP + Vision. General VPN connection.',xhttpInfo:'XHTTP transport. Requires a compatible client.',sudokuInfo:'Native Sudoku. Requires a Sudoku client.',mtprotoInfo:'Telegram proxy, for Telegram traffic only.',connectionOptions:'Connection settings',publicHost:'Server IP or domain for clients',firstPort:'First port',portsInfo:'Following selections use consecutive ports. Busy ports produce an error; existing services stay intact. Allow these TCP ports in your provider firewall; Shadowsocks also uses UDP.',sni:'Reality / FakeTLS target domain',sniInfo:'Must support TLS 1.3 and be reachable from your server. XHTTP is a VLESS transport.',keysPrivate:'Links and QR codes contain private access keys. Share them only with their intended users.',createKeys:'Create connections',loading:'Loading…',creating:'Creating connections…',noConnections:'No connections yet. Create your first connection.',saveQR:'Save QR',showQR:'QR code',enabled:'Enabled',disabled:'Disabled',UNSUPPORTED_EXPORT:'Export this configuration in the web panel.',NO_CLIENTS:'No device keys. Add a client in the panel.',DISABLED:'This key is disabled or expired.',PANEL_ACCESS_FAILED:'Cannot reach the local panel API. Check that Connect Hub is running.',PANEL_AUTH_FAILED:'Panel login failed. Enter your current panel login below.',PANEL_REQUEST_FAILED:'The panel rejected this operation. Check the port, settings and engine logs in the panel.',PORT_IN_USE:'Port already used by another connection or service. Choose another first port.',BUSY:'Wait for the current operation to finish.',created:'Created',partialInfo:'Created connections are saved. Retry only the failed protocols to avoid duplicates.',runtimeInfo:'Creation saves the configuration and asks the panel to apply it. Test the key in your client; external reachability depends on your firewall and network.'});
Object.assign(strings.ru,{
 connections:'Подключения',manageConnections:'Настроить VPN-подключения',yourServer:'ВАШ СЕРВЕР',connectionsInfo:'Ключи загружаются прямо из панели. При следующем запуске подключитесь к этому серверу, чтобы увидеть их снова.',createNew:'Создать новое',refresh:'Обновить список',saveKeys:'Сохранить все ключи',changedLogin:'Изменили логин или пароль панели?',retry:'Повторить',serverOptions:'Обновление панели',chooseProtocols:'Выберите подключения.',protocolInfo:'Можно выбрать несколько вариантов. Для каждого в панели появятся отдельное подключение и ключ устройства.',deviceName:'Название устройства / подключения',vlessInfo:'TCP + Vision. Универсальное VPN-подключение.',xhttpInfo:'Транспорт XHTTP. Нужен совместимый клиент.',sudokuInfo:'Нативный Sudoku. Нужен клиент с поддержкой Sudoku.',mtprotoInfo:'Прокси только для Telegram.',connectionOptions:'Параметры подключения',publicHost:'IP-адрес или домен сервера для клиентов',firstPort:'Начальный порт',portsInfo:'Следующие варианты используют порты по порядку. Занятые порты дадут ошибку, существующие службы сохранятся. Разрешите эти TCP-порты в файрволе провайдера; для Shadowsocks нужен также UDP.',sni:'Домен назначения Reality / FakeTLS',sniInfo:'Домен должен поддерживать TLS 1.3 и быть доступен с сервера. XHTTP — транспорт VLESS.',keysPrivate:'Ссылки и QR-коды содержат приватные ключи доступа. Передавайте их только нужным пользователям.',createKeys:'Создать подключения',loading:'Загрузка…',creating:'Создание подключений…',noConnections:'Подключений пока нет. Создайте первое.',saveQR:'Сохранить QR',showQR:'QR-код',enabled:'Включено',disabled:'Отключено',UNSUPPORTED_EXPORT:'Экспортируйте эту конфигурацию в веб-панели.',NO_CLIENTS:'Нет ключей устройств. Добавьте клиента в панели.',DISABLED:'Ключ отключён или истёк срок действия.',PANEL_ACCESS_FAILED:'Локальный API панели недоступен. Проверьте, что Connect Hub запущен.',PANEL_AUTH_FAILED:'Не удалось войти в панель. Укажите текущие логин и пароль ниже.',PANEL_REQUEST_FAILED:'Панель отклонила операцию. Проверьте порт, параметры и журналы движка в панели.',PORT_IN_USE:'Порт занят другим подключением или службой. Выберите другой начальный порт.',BUSY:'Дождитесь завершения текущей операции.',created:'Создано',partialInfo:'Успешные подключения сохранены. Повторно выберите только неудачные варианты, чтобы не создать дубликаты.',runtimeInfo:'Конфигурация сохраняется и передаётся панели для применения. Проверьте ключ в клиенте: доступность извне зависит от файрвола и сети.'});
Object.assign(strings.en,{advancedMode:'Advanced settings',edit:'Edit',saveChanges:'Save changes',INVALID_ADVANCED:'Check the advanced settings and JSON. Reality needs valid target, SNI and matching keys. VLESS encryption requires both decryption and client encryption.'});
Object.assign(strings.ru,{advancedMode:'Расширенные настройки',edit:'Изменить',saveChanges:'Сохранить изменения',INVALID_ADVANCED:'Проверьте расширенные параметры и JSON. Для Reality нужны цель, SNI и пара ключей. Для шифрования VLESS заполните расшифрование и шифрование клиента.'});
Object.assign(strings.en,{serverOptions:'Panel management',removePanel:'Remove Connect Hub from server',removeInfo:'Permanently delete the panel, its connections and data. Save a database backup in the panel first.',removing:'Removing Connect Hub…',removed:'Connect Hub was removed from the server. You can install it again.',UNINSTALL_FAILED:'Removal did not complete. Reconnect to check the server. Only a default managed Connect Hub installation can be removed; active setup jobs and foreign services prevent removal.',JOB_RUNNING:'Wait for the server installation or update to finish.'});
Object.assign(strings.ru,{serverOptions:'Управление панелью',removePanel:'Удалить Connect Hub с сервера',removeInfo:'Безвозвратное удаление панели, её подключений и данных. При необходимости сначала сохраните резервную копию базы через панель.',removing:'Удаляем Connect Hub…',removed:'Connect Hub удалён с сервера. Вы можете установить его заново.',UNINSTALL_FAILED:'Удаление не завершилось. Подключитесь снова для проверки сервера. Удалить можно только стандартную управляемую установку Connect Hub; активная установка и посторонние службы блокируют удаление.',JOB_RUNNING:'Дождитесь завершения установки или обновления на сервере.'});
Object.assign(strings.en,{swap:'Additional swap (GB, 0 = keep as is)',applySwap:'Apply recommendation',swapSuggested:'Recommended: add {size} GB of swap as a memory reserve.',swapLimited:'Disk space permits adding {size} GB of swap. More space should stay available for the OS.',swapEnough:'Existing swap is sufficient. We recommend keeping it.',swapNotNeeded:'Enough RAM for a typical panel workload. Additional swap is not required.',swapUnknown:'No reliable recommendation: filesystem support or hardware data is unavailable. Keep the current setup.',swapOwned:'A Connect Hub swap file already exists. It will be retained without resizing.',swapNoSpace:'Not enough free disk space for additional swap while retaining an OS reserve.',swapMetrics:'RAM: {ram} GB · Existing swap: {swap} GB · Free disk: {free} GB',recommended:'Recommended',xhttpProfiles:'XHTTP configuration profile',basicProfile:'Basic',basicProfileInfo:'Original setup: Reality, Chrome fingerprint, auto mode, no VLESS encryption or sniffing.',recommendedProfile:'Recommended',recommendedProfileInfo:'Your profile: ML-KEM-768 native, stream-one, padding 100–1000, Reality / Safari / booking.com, HTTP + TLS + QUIC sniffing.',manualProfile:'Manual',manualProfileInfo:'Configure transport, security, encryption and sniffing in the advanced editor below.',keyName:'Key name / e-mail (optional)',keyNameInfo:'For example iPhone-Alex. This is a label in the panel, not a mailbox. Leave blank for an automatic device name. Use no spaces; multiple protocols get a suffix.',KEY_NAME_IN_USE:'This key name already exists. Choose another name or leave the field empty.',MLKEM_UNAVAILABLE:'The server did not provide ML-KEM-768 native keys. Update Xray or choose Basic / Manual.'});
Object.assign(strings.ru,{swap:'Дополнительная подкачка (ГБ, 0 — оставить как есть)',applySwap:'Применить рекомендацию',swapSuggested:'Рекомендуем добавить {size} ГБ подкачки как резерв оперативной памяти.',swapLimited:'С учётом свободного диска рекомендуем добавить {size} ГБ подкачки. Остальное место оставляем системе.',swapEnough:'Существующей подкачки достаточно. Рекомендуем оставить её как есть.',swapNotNeeded:'Для обычной нагрузки панели RAM достаточно. Дополнительная подкачка не требуется.',swapUnknown:'Нельзя дать надёжную рекомендацию: нет данных об оборудовании или поддержке файловой системы. Оставьте как есть.',swapOwned:'Файл подкачки Connect Hub уже существует. Он сохранится без изменения размера.',swapNoSpace:'Недостаточно свободного диска для подкачки с сохранением резерва для системы.',swapMetrics:'RAM: {ram} ГБ · Подкачка: {swap} ГБ · Свободный диск: {free} ГБ',recommended:'Рекомендуемый',xhttpProfiles:'Профиль настройки XHTTP',basicProfile:'Базовый',basicProfileInfo:'Первоначальный вариант: Reality, fingerprint Chrome, режим auto, без шифрования VLESS и сниффинга.',recommendedProfile:'Рекомендуемый',recommendedProfileInfo:'Ваш профиль: ML-KEM-768 native, stream-one, padding 100–1000, Reality / Safari / booking.com, сниффинг HTTP + TLS + QUIC.',manualProfile:'Ручной',manualProfileInfo:'Настройте транспорт, безопасность, шифрование и сниффинг в расширенном редакторе ниже.',keyName:'Название ключа / e-mail (необязательно)',keyNameInfo:'Например iPhone-Alex. Это метка в панели, не почтовый ящик. Пустое поле — автоматическое имя устройства. Без пробелов; для нескольких протоколов добавится суффикс.',KEY_NAME_IN_USE:'Такое название ключа уже существует. Укажите другое или оставьте поле пустым.',MLKEM_UNAVAILABLE:'Сервер не выдал ключи ML-KEM-768 native. Обновите Xray или выберите базовый / ручной профиль.'});
function swapAdvice(){
 if(!info)return;
 const rec=info.swapRecommendation||{size:0,reason:'swapUnknown'};
 const metric=value=>Number.isFinite(value)?value.toFixed(1):'—';
 $('swap-recommendation').textContent=t(rec.reason).replace('{size}',rec.size)+' '+t('swapMetrics').replace('{ram}',metric(info.ram)).replace('{swap}',metric(info.swapGB)).replace('{free}',metric(info.freeDisk));
 $('apply-swap').hidden=!rec.size;
}
$('apply-swap').addEventListener('click',()=>{$('swap').value=String(info?.swapRecommendation?.size||0);});
function xhttpProfile(){return document.querySelector('input[name="xhttp-profile"]:checked')?.value||'basic';}
function profileVisibility(){
 if(currentEdit)return;
 const enabled=document.querySelector('input[name="protocol"][value="xhttp"]').checked;
 $('xhttp-profiles').hidden=!enabled;
 const manual=enabled&&xhttpProfile()==='manual',recommended=enabled&&xhttpProfile()==='recommended';
 if(manual&&!$('advanced-mode').checked){editor.reset(null);editor.assign('streamSettings.network','xhttp');editor.assign('streamSettings.security','reality');}
 $('advanced-mode').checked=manual;$('advanced-mode').closest('label').hidden=enabled&&!manual;$('advanced-editor').hidden=!manual;
 if(recommended){$('target-sni').value='booking.com';}else if($('target-sni').value==='booking.com')$('target-sni').value='www.cloudflare.com';
 $('target-sni').readOnly=recommended;
}
Object.assign(strings.en,{shadowrocketInfo:'Direct YAML subscription, as in Sudoku UI. Add its URL as a subscription in Shadowrocket. The panel must be reachable; HTTPS needs a trusted certificate.',profileUnavailable:'Update the panel to generate the additional import link.'});
Object.assign(strings.ru,{shadowrocketInfo:'Прямая подписка YAML, как в Sudoku UI. Добавьте URL как подписку в Shadowrocket. Панель должна быть доступна; для HTTPS нужен доверенный сертификат.',profileUnavailable:'Обновите панель для получения дополнительной ссылки импорта.'});
Object.assign(strings.en,{
 deviceName:'Device / connection name (optional)',
 defaultDeviceName:'Device',
 portsInfo:'Leave blank to select free consecutive TCP ports on the server. Set a port to use it explicitly.',
 autoPort:'Automatic',
 NO_AVAILABLE_PORT:'No free port was found. Enter an available port in Connection settings.',
 MLKEM_UNAVAILABLE:'The panel could not generate ML-KEM keys. Update the panel or choose the Basic profile.',
 KEY_NAME_IN_USE:'That key name is already in use. Choose a different name.',
});
Object.assign(strings.ru,{
 deviceName:'Название устройства / подключения (необязательно)',
 defaultDeviceName:'Устройство',
 portsInfo:'Оставьте поле пустым, чтобы подобрать свободные порты TCP на сервере, или укажите начальный порт вручную.',
 autoPort:'Автоматически',
 NO_AVAILABLE_PORT:'Свободный порт не найден. Укажите доступный порт в параметрах подключения.',
 MLKEM_UNAVAILABLE:'Панель не смогла сгенерировать ключи ML-KEM. Обновите панель или выберите профиль «Базовый».',
 KEY_NAME_IN_USE:'Это имя ключа уже занято. Введите другое имя.',
});
function showCreateError(text){
 $('create-feedback').textContent=text;
 $('create-feedback').hidden=false;
 $('create-feedback').scrollIntoView({block:'nearest'});
}
Object.assign(strings.en,{authMethod:'Authentication method',sshKey:'SSH key',privateKey:'Private key',chooseKey:'Choose file',passphrase:'Passphrase (optional)',INVALID_KEY:'Select a valid private SSH key.',fail2ban:'Enable Fail2ban',fail2banInfo:'Recommended SSH protection; existing configuration is preserved.',FAIL2BAN_UNAVAILABLE:'Fail2ban could not be configured.',privacy:'Credentials are used only during this session and are not saved to files.',manageConnections:'Create connection'});
Object.assign(strings.ru,{authMethod:'Способ аутентификации',sshKey:'SSH-ключ',privateKey:'Приватный SSH-ключ',chooseKey:'Выбрать файл',passphrase:'Парольная фраза (необязательно)',INVALID_KEY:'Выберите корректный приватный SSH-ключ.',fail2ban:'Включить Fail2ban',fail2banInfo:'Рекомендуемая защита SSH; существующая конфигурация сохраняется.',FAIL2BAN_UNAVAILABLE:'Не удалось настроить Fail2ban.',privacy:'Данные входа используются только во время сеанса и не сохраняются в файлы.',manageConnections:'Создать подключение'});
Object.assign(strings.en,{legacyDetected:'3X-UI detected. The existing panel will be preserved.',legacyAbsent:'3X-UI panel not detected.',pending:'Pending',running:'In progress',completed:'Completed'});
Object.assign(strings.ru,{legacyDetected:'Обнаружена панель 3X-UI. Существующая панель будет сохранена.',legacyAbsent:'Панель 3X-UI не обнаружена',pending:'Ожидание',running:'Выполняется',completed:'Завершено'});
Object.assign(strings.en,{migrationTitle:'Detected 3X-UI',migrationDependency:'Linked configuration and credentials must be migrated together. Statistics, limits, expiry and the linked Xray template can be omitted. Omitting limits or expiry removes those restrictions. Final schema validation runs before switching services.',cleanInstall:'Continue clean installation',migrationAction:'Proceed with migration',migrationEligible:'Source check passed',migrationAbsent:'Not present',migrationBlocked:'Migration check failed',MIGRATED_CREDENTIALS:'Use the existing 3X-UI password. It cannot be recovered from its stored hash.',inbounds:'Inbounds',outbounds:'Outbounds',clients:'Clients and parameters',keys:'UUIDs, passwords and keys',transports:'Protocols and transports',tls:'TLS certificates',reality:'Reality',subscriptions:'Subscription links',limits:'Traffic limits',expiry:'Connection expiry',statistics:'Traffic statistics',routing:'Routing rules',dns:'DNS',other:'Other configuration'});
Object.assign(strings.ru,{migrationTitle:'Обнаружена панель 3X-UI',migrationDependency:'Связанные настройки и ключи переносятся вместе. Статистику, лимиты, сроки и связанный шаблон Xray можно исключить. При исключении лимитов или сроков эти ограничения будут сняты. Окончательная проверка схемы выполняется до переключения служб.',cleanInstall:'Продолжить чистую установку',migrationAction:'Перейти к миграции',migrationEligible:'Проверка источника пройдена',migrationAbsent:'Данные отсутствуют',migrationBlocked:'Проверка миграции не пройдена',MIGRATED_CREDENTIALS:'Используйте прежний пароль 3X-UI. Восстановить его из хеша невозможно.',inbounds:'Inbounds',outbounds:'Outbounds',clients:'Клиенты и их параметры',keys:'UUID, пароли и ключи',transports:'Протоколы и транспорты',tls:'Сертификаты TLS',reality:'Параметры Reality',subscriptions:'Ссылки подписок',limits:'Лимиты трафика',expiry:'Сроки действия',statistics:'Статистика трафика',routing:'Правила маршрутизации',dns:'Настройки DNS',other:'Другие конфигурации'});
const optionalMigration=['statistics','limits','expiry','template'];
const templateMigration=['outbounds','routing','dns'];
function migrationGroup(key){return templateMigration.includes(key)?'template':optionalMigration.includes(key)?key:'core';}
let migrationSelection={core:false,statistics:false,limits:false,expiry:false,template:false};
function renderMigration(){
 const box=$('migration-options'),items=$('migration-items'),data=info?.migration;
 box.hidden=!info?.legacyDetected||info.installed;
 items.replaceChildren();
 if(box.hidden)return;
 if(data?.error){const message=document.createElement('p');message.textContent=t('migrationBlocked')+': '+data.error;items.append(message);}
 for(const key of ['inbounds','outbounds','clients','keys','transports','tls','reality','subscriptions','limits','expiry','statistics','routing','dns','other']){
  const row=document.createElement('label');row.className='migration-item';const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.disabled=!data?.present?.[key]||(migrationGroup(key)!=='core'&&!migrationSelection.core);checkbox.checked=!checkbox.disabled&&migrationSelection[migrationGroup(key)];
  checkbox.addEventListener('change',()=>{const group=migrationGroup(key);migrationSelection[group]=checkbox.checked;if(group==='core'){for(const k of optionalMigration)migrationSelection[k]=checkbox.checked;}renderMigration();});
  const name=document.createElement('span');name.textContent=t(key);const status=document.createElement('small');status.textContent=data?.error?t('migrationBlocked'):data?.present?.[key]?t('migrationEligible'):t('migrationAbsent');row.append(checkbox,name,status);items.append(row);
 }
 $('install').textContent=t(migrationSelection.core?'migrationAction':'install');
}
$('clean-install').addEventListener('click',()=>{migrationSelection={core:false,statistics:false,limits:false,expiry:false,template:false};renderMigration();});
function renderOperations(){
 const steps=['preparing','installing','configuring'],current=steps.indexOf(stage);
 $('operation-status').replaceChildren(...steps.map((key,i)=>{const row=document.createElement('li');row.textContent=t(key)+' — '+t(i<current?'completed':i===current?'running':'pending');return row;}));
}
let editor=null,currentEdit=null;
let language='en',info=null,activeStep=1,pollTimer=null,clockTimer=null,started=0,stage='preparing',installing=false;
const t=key=>strings[language][key]||strings[language].OPERATION_FAILED;
async function api(method,...args){const response=await window.installer[method](...args);if(!response.ok){const error=new Error(response.error);error.code=response.error;throw error;}return response.value;}
function localize(){if(info){renderMigration();}if(info)$('migration-detection').textContent=t(info.legacyDetected?'legacyDetected':'legacyAbsent');updateThemeButton();swapAdvice();if(editor)editor.localize();document.documentElement.lang=language;$('first-port').placeholder=t('autoPort');document.querySelectorAll('[data-i18n]').forEach(el=>{el.textContent=t(el.dataset.i18n);});$('ru').classList.toggle('selected',language==='ru');$('en').classList.toggle('selected',language==='en');if(info)$('install').textContent=t(info.installed?'update':migrationSelection.core?'migrationAction':'install');$('stage-text').textContent=t(stage);if(typeof rows!=='undefined')renderConnections();api('language',language).catch(()=>{});}
function show(section,step){for(const id of ['connection','configuration','progress','result','connections','create-connection'])$(id).hidden=id!==section;document.querySelector('main').scrollTop=0;activeStep=step;document.querySelectorAll('#steps li').forEach(el=>{const n=Number(el.dataset.step);el.classList.toggle('active',n===step);el.classList.toggle('complete',n<step);if(n===step)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current');});$('error').hidden=true;}
function errorMessage(error){$('error').textContent=t(error.code||'OPERATION_FAILED');$('error').hidden=false;}
function stopPolling(){clearTimeout(pollTimer);clearInterval(clockTimer);pollTimer=null;clockTimer=null;}
function progress(){show('progress',3);stage='preparing';renderOperations();installing=true;if(!started)started=Date.now();clockTimer=setInterval(()=>{const seconds=Math.floor((Date.now()-started)/1000);$('elapsed').textContent=t('elapsed')+' '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');},1000);poll();}
async function result(value){stopPolling();installing=false;if(info)info.installed=true;migrationSelection={core:false,statistics:false,limits:false,expiry:false,template:false};$('remove-panel').hidden=false;$('fresh-options').hidden=true;$('existing').hidden=false;$('show-access').hidden=false;$('install').textContent=t('update');show('result',4);$('result-url').value=value.url;$('result-username').value=value.username;$('result-password').value=value.password;$('result-password').type='password';$('warnings').textContent=(value.warnings||[]).map(t).join('\n\n');$('warnings').hidden=!(value.warnings||[]).length;$('qr').src=await api('qr');}
async function poll(){try{const value=await api('status');if(value.state==='complete'){await result(value);return;}if(value.state==='failed'){stopPolling();installing=false;show('connection',1);errorMessage({code:'failed'});return;}stage=value.stage||'preparing';$('stage-text').textContent=t(stage);renderOperations();pollTimer=setTimeout(poll,1500);}catch(error){stopPolling();show('connection',1);$('connection-note').textContent=t('reconnect');errorMessage(error);}}
for(const code of ['ru','en'])$(code).addEventListener('click',()=>{language=code;localize();});
function updateThemeButton(){
 const dark=document.body.dataset.theme==='dark',ru=language==='ru';
 const label=dark?(ru?'Светлая тема':'Light theme'):(ru?'Тёмная тема':'Dark theme');
 $('theme').setAttribute('aria-label',label);$('theme').title=label;
 $('theme').setAttribute('aria-pressed',String(dark));
 $('theme-sun').style.removeProperty('display');$('theme-sun').toggleAttribute('hidden',!dark);
 $('theme-moon').toggleAttribute('hidden',dark);
 const labels=ru?['Свернуть','Закрыть']:['Minimize','Close'];
 ['minimize','close'].forEach((id,i)=>{$(id).setAttribute('aria-label',labels[i]);$(id).title=labels[i];});
}
function applyTheme(value){document.body.dataset.theme=value==='light'?'light':'dark';updateThemeButton();}
$('theme').addEventListener('click',async()=>{const next=document.body.dataset.theme==='dark'?'light':'dark';applyTheme(next);try{await api('setTheme',next);}catch(error){errorMessage(error);}});
api('getTheme').then(applyTheme).catch(()=>applyTheme('dark'));
$('minimize').addEventListener('click',()=>api('minimize'));

$('close').addEventListener('click',()=>api('close'));
$('address').addEventListener('change',()=>{$('domain-field').hidden=$('address').value!=='domain';$('domain').required=$('address').value==='domain';});
$('auth-method').addEventListener('change',()=>{const key=$('auth-method').value==='key';$('key-fields').hidden=!key;$('password-field').hidden=key;$('ssh-password').required=!key;});
$('choose-key').addEventListener('click',async()=>{try{const name=await api('chooseKey');if(name)$('ssh-key-name').value=name;}catch(error){errorMessage(error);}});
$('connection-form').addEventListener('submit',async event=>{event.preventDefault();$('error').hidden=true;$('connect').disabled=true;$('connect').textContent=t('connecting');try{info=await api('connect',{host:$('host').value,port:$('port').value,username:$('username').value,authMethod:$('auth-method').value,passphrase:$('passphrase').value,password:$('ssh-password').value,sudoPassword:$('sudo-password').value});$('ssh-password').value='';$('passphrase').value='';$('ssh-key-name').value='';$('sudo-password').value='';$('swap').value='0';swapAdvice();$('migration-detection').textContent=t(info.legacyDetected?'legacyDetected':'legacyAbsent');migrationSelection={core:!!info.migration?.present,statistics:!!info.migration?.present?.statistics,limits:!!info.migration?.present?.limits,expiry:!!info.migration?.present?.expiry,template:templateMigration.some(k=>info.migration?.present?.[k])};renderMigration();$('hardware').textContent=info.os+' · '+info.cpus+' CPU · '+info.ram+' GB RAM · '+info.disk+' GB disk';$('remove-panel').hidden=!info.installed;$('existing').hidden=!info.installed;$('fresh-options').hidden=info.installed;$('show-access').hidden=!info.installed;$('install').textContent=t(info.installed?'update':migrationSelection.core?'migrationAction':'install');if(info.job)progress();else if(info.installed)await loadConnections();else show('configuration',2);}catch(error){errorMessage(error);}finally{$('connect').disabled=false;$('connect').textContent=t('connect');}});
$('back').addEventListener('click',()=>show('connection',1));
$('options-form').addEventListener('submit',async event=>{event.preventDefault();$('install').disabled=true;try{await api('install',{language,theme:document.body.dataset.theme,addressMode:$('address').value,domain:$('domain').value,bbr:$('bbr').checked,fail2ban:$('fail2ban').checked,migrate:!info.installed&&migrationSelection.core,statistics:migrationSelection.statistics,omitted:[...['limits','expiry'].filter(k=>info.migration?.present?.[k]&&!migrationSelection[k]),...(!migrationSelection.template&&templateMigration.some(k=>info.migration?.present?.[k])?templateMigration:[])],swap:Number($('swap').value)});started=Date.now();progress();}catch(error){errorMessage(error);}finally{$('install').disabled=false;}});
$('show-access').addEventListener('click',async()=>{try{await result(await api('access'));}catch(error){errorMessage(error);}});
$('reveal').addEventListener('click',()=>{$('result-password').type=$('result-password').type==='password'?'text':'password';});
document.querySelectorAll('[data-copy]').forEach(button=>button.addEventListener('click',async()=>{try{await api('copy',button.dataset.copy);button.textContent=t('copied');setTimeout(()=>{button.textContent=t('copy');},1400);}catch(error){errorMessage(error);}}));
$('open-panel').addEventListener('click',()=>api('open').catch(errorMessage));
api('locale').then(value=>{language=value;localize();show('connection',1);}).catch(errorMessage);

let rows=[],connectionWorking=false;
function connectionsBusy(value){connectionWorking=value;for(const id of ['new-connection','refresh-connections','export-connections','create-submit','cancel-create','hub-access','hub-settings'])$(id).disabled=value;}
function renderConnections(){
 const list=$('connection-list');list.replaceChildren();
 if(!rows.length){const empty=document.createElement('p');empty.textContent=t('noConnections');list.append(empty);}
 for(const row of rows){
  const card=document.createElement('article');card.className='connection-card';
  const title=document.createElement('strong');title.textContent=row.name;card.append(title);
  const meta=document.createElement('small');meta.textContent=row.protocol.toUpperCase()+' · '+row.port+' · '+t(row.enabled?'enabled':'disabled');card.append(meta);
  if(row.url){
   const field=document.createElement('input');field.className='standard-key';field.readOnly=true;field.value=row.url;field.setAttribute('aria-label',row.name);card.append(field);
   const actions=document.createElement('div');actions.className='buttons';
   for(const [label,method]of [['copy','copyConnection'],['showQR','connectionQR'],['saveQR','saveConnectionQR']]){
    const button=document.createElement('button');button.textContent=t(label);button.addEventListener('click',async()=>{try{const value=await api(method,row.id);if(method==='connectionQR'){let img=card.querySelector('img');if(!img){img=document.createElement('img');img.className='key-qr';img.alt=row.name;card.append(img);}img.src=value;}if(method==='copyConnection'){button.textContent=t('copied');setTimeout(()=>button.textContent=t(label),1400);}}catch(error){errorMessage(error);}});actions.append(button);
   }card.append(actions);
  }else{const note=document.createElement('p');note.textContent=t(row.reason);card.append(note);}
  if(row.protocol==='sudoku'&&row.enabled){
   const title=document.createElement('strong');title.textContent='YAML · Shadowrocket';card.append(title);
   const note=document.createElement('small');note.textContent=t('shadowrocketInfo');card.append(note);
   if(row.shadowrocketUrl){
    const field=document.createElement('input');field.className='shadowrocket-key';field.readOnly=true;field.value=row.shadowrocketUrl;card.append(field);
    const actions=document.createElement('div');actions.className='buttons';
    for(const [label,method]of [['copy','copyConnection'],['showQR','connectionQR'],['saveQR','saveConnectionQR']]){
     const button=document.createElement('button');button.textContent=t(label);button.addEventListener('click',async()=>{try{const value=await api(method,row.id,'shadowrocket');if(method==='connectionQR'){let image=card.querySelector('.shadowrocket-qr');if(!image){image=document.createElement('img');image.className='key-qr shadowrocket-qr';image.alt='Shadowrocket';card.append(image);}image.src=value;}}catch(error){errorMessage(error);}});actions.append(button);
    }card.append(actions);
   }else{const hint=document.createElement('p');hint.textContent=t('profileUnavailable');card.append(hint);}
  }
  const edit=document.createElement('button');edit.type='button';edit.className='edit-connection';edit.textContent=t('edit');edit.addEventListener('click',()=>editConnection(row.id));card.append(edit);
  list.append(card);
 }
}
async function loadConnections(){
 show('connections',5);connectionsBusy(true);$('connection-list').replaceChildren();$('connection-status').textContent=t('loading');
 try{rows=await api('connections');renderConnections();$('connection-status').textContent=t('runtimeInfo');}catch(error){rows=[];renderConnections();$('connection-status').textContent='';errorMessage(error);}finally{connectionsBusy(false);}
}
$('manage-connections').addEventListener('click',loadConnections);
$('refresh-connections').addEventListener('click',loadConnections);
$('new-connection').addEventListener('click',async()=>{if(connectionWorking)return;await editor.ready;currentEdit=null;editor.reset(null);$('key-name').value='';$('first-port').value='';$('create-feedback').hidden=true;$('advanced-mode').closest('label').hidden=false;$('quick-settings').hidden=false;$('advanced-mode').checked=false;$('advanced-editor').hidden=true;document.querySelector('.protocols').hidden=false;$('create-submit').textContent=t('createKeys');$('public-host').value=info?.host||$('host').value;show('create-connection',5);profileVisibility();});
$('cancel-create').addEventListener('click',()=>{if(!connectionWorking)show('connections',5);});
$('hub-settings').addEventListener('click',()=>show('configuration',2));
$('hub-access').addEventListener('click',async()=>{try{await result(await api('access'));}catch(error){errorMessage(error);}});
$('export-connections').addEventListener('click',()=>api('saveConnections').catch(errorMessage));
$('panel-auth-form').addEventListener('submit',async event=>{event.preventDefault();try{await api('panelAuth',{username:$('panel-login').value,password:$('panel-password').value});$('panel-password').value='';await loadConnections();}catch(error){errorMessage(error);}});
$('create-form').addEventListener('submit',async event=>{
 event.preventDefault();if(connectionWorking)return;
 const protocols=Array.from(document.querySelectorAll('input[name=protocol]:checked'),el=>el.value);
 await editor.ready;
 if(!currentEdit&&!protocols.length){showCreateError(t('INVALID_OPTIONS'));return;}
 connectionsBusy(true);$('create-submit').textContent=t('creating');$('error').hidden=true;$('create-feedback').hidden=true;
 try{
  let advanced;try{advanced=$('advanced-mode').checked?editor.read():{};}catch{throw {code:'INVALID_ADVANCED'};}
  if(currentEdit){
   advanced.changes||={};
   if($('device-name').value!==currentEdit.remark)advanced.changes.remark=$('device-name').value;
   if(Number($('first-port').value)!==currentEdit.port)advanced.changes.port=Number($('first-port').value);
   if($('public-host').value!==(currentEdit.shareAddr||info?.host||$('host').value)){advanced.changes.shareAddr=$('public-host').value;advanced.changes.shareAddrStrategy='custom';}
   rows=await api('updateConnection',{id:currentEdit.id,advanced});currentEdit=null;show('connections',5);renderConnections();$('connection-status').textContent=t('runtimeInfo');return;
  }
  const port=$('first-port').value;
  const name=$('device-name').value.trim()||t('defaultDeviceName');
  const result=await api('createConnections',{advanced,email:$('key-name').value,xhttpProfile:xhttpProfile(),name,host:$('public-host').value,port:port===''?null:Number(port),sni:$('target-sni').value,protocols});
  const summary=result.outcomes.map(o=>o.protocol.toUpperCase()+' · '+o.port+' — '+t(o.ok?'created':o.error)).join('\n');
  if(!result.outcomes.some(o=>o.ok)){showCreateError(summary||t('PANEL_REQUEST_FAILED'));return;}
  rows=result.rows;show('connections',5);renderConnections();
  $('connection-status').textContent=summary+'\n\n'+(result.outcomes.some(o=>!o.ok)?t('partialInfo')+'\n':'')+t('runtimeInfo');
 }catch(error){showCreateError(t(error.code||'OPERATION_FAILED'));}finally{connectionsBusy(false);$('create-submit').textContent=t(currentEdit?'saveChanges':'createKeys');}
});

api('rememberedServer').then(value=>{if(value){$('host').value=value.host;$('port').value=value.port;$('username').value=value.username;}}).catch(()=>{});

editor=new window.AdvancedEditor($('advanced-editor'),api,()=>language);
editor.ready.catch(errorMessage);
$('advanced-mode').addEventListener('change',()=>{$('advanced-editor').hidden=!$('advanced-mode').checked;});
async function editConnection(id){
 if(connectionWorking)return;connectionsBusy(true);
 try{
  const value=await api('connectionDetails',id);await editor.ready;currentEdit=value;editor.reset(value);$('create-feedback').hidden=true;
  $('advanced-mode').closest('label').hidden=false;$('quick-settings').hidden=true;$('device-name').value=value.remark;$('public-host').value=value.shareAddr||info?.host||$('host').value;$('first-port').value=value.port;
  $('advanced-mode').checked=true;$('advanced-editor').hidden=false;document.querySelector('.protocols').hidden=true;$('create-submit').textContent=t('saveChanges');show('create-connection',5);
 }catch(error){errorMessage(error);}finally{connectionsBusy(false);}
}

$('uninstall').addEventListener('click',async()=>{
 if(connectionWorking||installing)return;
 connectionsBusy(true);$('uninstall').disabled=true;$('install').disabled=true;$('back').disabled=true;$('show-access').disabled=true;
 try{
  const value=await api('uninstall');
  if(value.removed){
   rows=[];currentEdit=null;info=null;
   for(const id of ['result-url','result-username','result-password','panel-login','panel-password'])$(id).value='';
   $('qr').removeAttribute('src');$('connection-list').replaceChildren();$('remove-panel').hidden=true;
   show('connection',1);$('connection-note').textContent=t('removed');
  }
 }catch(error){errorMessage(error);}finally{connectionsBusy(false);$('uninstall').disabled=false;$('install').disabled=false;$('back').disabled=false;$('show-access').disabled=false;}
});

for(const el of document.querySelectorAll('input[name="protocol"],input[name="xhttp-profile"]'))el.addEventListener('change',profileVisibility);
