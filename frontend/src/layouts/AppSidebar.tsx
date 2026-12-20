import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent, PointerEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Drawer, Input, Tooltip } from 'antd';
import {
  ApiOutlined,
  ArrowLeftOutlined,
  ExperimentOutlined,
  ApartmentOutlined,
  CloudServerOutlined,
  ClusterOutlined,
  CodeOutlined,
  DashboardOutlined,
  RightOutlined,
  DatabaseOutlined,
  DiscordOutlined,
  ExportOutlined,
  FileTextOutlined,
  GithubOutlined,
  GlobalOutlined,
  LinkOutlined,
  LogoutOutlined,
  MailOutlined,
  MoonOutlined,
  SunOutlined,
  BgColorsOutlined,
  SafetyOutlined,
  SearchOutlined,
  RobotOutlined,
  SettingOutlined,
  SwapOutlined,
  TelegramFilled,
  ThunderboltOutlined,
  WechatOutlined,
  ToolOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { HttpUtil } from '@/utils';
import { formatPanelVersion } from '@/lib/panel-version';
import { useAllSettings } from '@/api/queries/useAllSettings';
import { useCommandPalette } from '@/components/command-palette/useCommandPalette';
import { settingsSearchKeys } from '@/pages/settings/settings-search';
import './AppSidebar.css';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useTheme } from '@/hooks/useTheme';
import { MobileSettingsNavigationTrigger, useMobileNavigation } from './MobileNavigation';

type NavigationEntry = { key: string; label: React.ReactNode; icon: React.ReactNode };
const REPO_URL = 'https://github.com/sanderstripa/connect-hub';

export default function AppSidebar({ header = false }: { header?: boolean }) {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const { isDark, setMode } = useTheme();
  const [settingsQuery, setSettingsQuery] = useState('');
  const appearanceLabel = t('pages.settings.appearance', { defaultValue: 'Appearance' });
  const nextThemeLabel = isDark
    ? t('pages.settings.themeLight', { defaultValue: 'Light' })
    : t('pages.settings.themeDark', { defaultValue: 'Dark' });
  const { open: mobileOpen, setOpen: setMobileOpen } = useMobileNavigation();

  const { open: openSearch } = useCommandPalette();
  const navigate = useNavigate();
  const openLink = useCallback((key: string) => { setMobileOpen(false); navigate(key); }, [navigate, setMobileOpen]);
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!header) setMobileOpen(false);
  }, [pathname, hash, isMobile, header, setMobileOpen]);
  const { allSetting } = useAllSettings();
  const showSubFormats = !!(allSetting.subJsonEnable || allSetting.subClashEnable);
  const showSubBalancers = !!allSetting.subJsonEnable;
  const settingsChildren = useMemo<NavigationEntry[]>(() => {
    const children: NavigationEntry[] = [
      {
        key: '/settings#general',
        icon: <SettingOutlined aria-hidden />,
        label: t('pages.settings.panelSettings'),
      },
      {
        key: '/settings#security',
        icon: <SafetyOutlined aria-hidden />,
        label: t('pages.settings.securitySettings'),
      },
      {
        key: '/settings#migration',
        icon: <SettingOutlined aria-hidden />,
        label: 'Миграция',
      },
      { key: '/settings#storage', icon: <ToolOutlined aria-hidden />, label: t('storage.title') },
      {
        key: '/settings#ssh-security',
        icon: <SafetyOutlined aria-hidden />,
        label: t('sshSecurity.title'),
      },
      {
        key: '/settings#appearance',
        icon: <BgColorsOutlined aria-hidden />,
        label: t('pages.settings.appearance', { defaultValue: 'Appearance' }),
      },
      {
        key: '/settings#telegram',
        icon: <TelegramFilled aria-hidden />,
        label: t('pages.settings.TGBotSettings'),
      },
      {
        key: '/settings#email',
        icon: <MailOutlined aria-hidden />,
        label: t('pages.settings.emailSettings'),
      },
      {
        key: '/settings#discord',
        icon: <DiscordOutlined aria-hidden />,
        label: t('pages.settings.discordSettings'),
      },
      {
        key: '/settings#wechat',
        icon: <WechatOutlined aria-hidden />,
        label: t('pages.settings.wechatSettings'),
      },
      {
        key: '/settings#subscription',
        icon: <CloudServerOutlined aria-hidden />,
        label: t('pages.settings.subSettings'),
      },
      { key: '/settings#ldap', icon: <ApartmentOutlined aria-hidden />, label: 'LDAP' },
      { key: '/settings#external-traffic', icon: <GlobalOutlined aria-hidden />, label: t('pages.settings.externalTraffic') },
      { key: '/settings#api', icon: <ApiOutlined aria-hidden />, label: t('pages.nodes.apiToken') },
      { key: '/settings#about', icon: <CloudServerOutlined aria-hidden />, label: t('menu.aboutHub', { defaultValue: 'About Connect Hub' }) },
    ];
    if (showSubFormats) {
      children.push({
        key: '/settings#subscription-formats',
        icon: <CodeOutlined aria-hidden />,
        label: t('menu.subFormats'),
      });
    }
    if (showSubBalancers) {
      children.push({
        key: '/settings#subscription-balancers',
        icon: <ApartmentOutlined aria-hidden />,
        label: t('pages.settings.subBalancers.menu'),
      });
      children.push({
        key: '/settings#subscription-chains',
        icon: <SwapOutlined aria-hidden />,
        label: t('pages.settings.chainProxies.menu'),
      });
    }
    children.push(
      { key: '/logs', icon: <FileTextOutlined aria-hidden />, label: t('menu.logs') },
      { key: '/assistant', icon: <RobotOutlined aria-hidden />, label: t('menu.assistant') },
      { key: '/api-docs', icon: <ApiOutlined aria-hidden />, label: t('menu.apiDocs') },
      { key: '/hub', icon: <ExperimentOutlined aria-hidden />, label: 'Connect Labs' },
    );
    return children;
  }, [t, showSubFormats, showSubBalancers]);

  const xrayChildren = useMemo<NavigationEntry[]>(
    () => [
      {
        key: '/xray#basic',
        icon: <SettingOutlined aria-hidden />,
        label: t('pages.xray.basicTemplate'),
      },
      {
        key: '/xray#balancer',
        icon: <ClusterOutlined aria-hidden />,
        label: t('pages.xray.Balancers'),
      },
      { key: '/xray#dns', icon: <DatabaseOutlined aria-hidden />, label: 'DNS' },
      {
        key: '/xray#advanced',
        icon: <CodeOutlined aria-hidden />,
        label: t('pages.xray.advancedTemplate'),
      },
    ],
    [t],
  );

  const items = [
    {
      key: '/',
      title: t('menu.dashboard'),
      icon: <DashboardOutlined aria-hidden />,
      active: pathname === '/',
    },
    {
      key: '/connections',
      title: t('menu.connections'),
      icon: <LinkOutlined aria-hidden />,
      active: ['/connections', '/inbounds', '/clients'].includes(pathname),
    },
  ];
  const network = {
    key: 'network',
    title: t('menu.network'),
    icon: <ThunderboltOutlined aria-hidden />,
    active: [
      '/groups',
      '/nodes',
      '/hosts',
      '/outbound',
      '/routing',
      '/clean-ip',
      '/dns-tunnel',
      '/tunnels',
      '/node-routing',
    ].includes(pathname),
    children: [
      { key: '/groups', icon: <ApartmentOutlined aria-hidden />, label: t('menu.groups') },
      { key: '/nodes', icon: <ClusterOutlined aria-hidden />, label: t('menu.nodes') },
      { key: '/hosts', icon: <GlobalOutlined aria-hidden />, label: t('menu.hosts') },
      { key: '/clean-ip', icon: <SearchOutlined aria-hidden />, label: 'Clean IP' },
      { key: '/dns-tunnel', icon: <DatabaseOutlined aria-hidden />, label: 'DNS Tunnel' },
      { key: '/tunnels', icon: <SwapOutlined aria-hidden />, label: t('menu.tunnels') },
      { key: '/outbound', icon: <ExportOutlined aria-hidden />, label: t('menu.outbounds') },
      { key: '/routing', icon: <SwapOutlined aria-hidden />, label: t('menu.routing') },
    ],
  };
  const xray = {
    key: 'xray',
    title: t('menu.xray'),
    icon: <ToolOutlined aria-hidden />,
    active: pathname === '/xray',
    children: xrayChildren,
  };
  const settingsItem = {
    title: t('menu.settings'),
    icon: <SettingOutlined aria-hidden />,
    active: ['/settings', '/logs', '/assistant', '/api-docs', '/hub'].includes(pathname),
  };
  const entries = Object.fromEntries([...settingsChildren, ...network.children, ...xrayChildren].map((entry) => [entry.key, entry]));
  const selectEntries = (keys: string[]) => keys.flatMap((key) => entries[key] ? [entries[key]] : []);
  const settingsGroups = [
    { key: 'subscriptions', label: t('menu.settingsSubscriptionTile'), icon: <CloudServerOutlined aria-hidden />, children: selectEntries(['/settings#subscription', '/settings#subscription-formats', '/settings#subscription-balancers', '/settings#subscription-chains']) },
    { key: 'integrations', label: t('menu.integrations', { defaultValue: 'Integrations' }), icon: <ApiOutlined aria-hidden />, children: selectEntries(['/settings#telegram', '/settings#discord', '/settings#wechat', '/settings#email', '/settings#ldap', '/settings#external-traffic', '/settings#api', '/api-docs', '/assistant']) },
    { key: 'maintenance', label: t('menu.maintenance', { defaultValue: 'Maintenance' }), icon: <ToolOutlined aria-hidden />, children: selectEntries(['/settings#storage', '/logs']) },
  ];
  const section = (id: string, label: string, icon: React.ReactNode, children: NavigationEntry[]) => ({
    id, key: children[0].key, label, icon, children,
    description: t('menu.settingsDescriptions.' + id),
  });
  const cards = [
    section('panel', t('menu.settingsPanelTile'), entries['/settings#general'].icon, selectEntries(['/settings#general'])),
    section('appearance', appearanceLabel, entries['/settings#appearance'].icon, selectEntries(['/settings#appearance'])),
    section('account', t('menu.settingsAccountTile'), <UserOutlined aria-hidden />, selectEntries(['/settings#security'])),
    section('security', t('menu.settingsSecurityTile', { defaultValue: 'Security' }), entries['/settings#ssh-security'].icon, selectEntries(['/settings#ssh-security'])),
    section('migration', String(entries['/settings#migration'].label), entries['/settings#migration'].icon, selectEntries(['/settings#migration'])),
    section('network', network.title, network.icon, network.children),
    section('cores', t('menu.networkCores'), xray.icon, [...xrayChildren, { key: '/settings#sudoku', label: 'Sudoku', icon: <CodeOutlined aria-hidden /> }]),
    ...settingsGroups.map(group => section(group.key, String(group.label), group.icon, group.children)),
    section('labs', 'Connect Labs', entries['/hub'].icon, selectEntries(['/hub'])),
    section('about', String(entries['/settings#about'].label), entries['/settings#about'].icon, selectEntries(['/settings#about'])),
  ];
  const selected =
    pathname +
    (hash || (pathname === '/settings' ? '#general' : pathname === '/xray' ? '#basic' : ''));
  const settingsActive = settingsItem.active || xray.active || network.active;
  const activeIndex = items.findIndex((item) => item.active);
  const [dragPosition, setDragPosition] = useState<number | null>(null);
  const drag = useRef<{
    pointer: number;
    x: number;
    y: number;
    width: number;
    direction: number;
    horizontal: boolean;
  } | null>(null);
  const suppressClick = useRef(false);

  function startDrag(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    if (activeIndex < 0 || !event.target || !(event.target instanceof Element)) return;
    const control = event.target.closest<HTMLElement>('.header-control[aria-current="page"]');
    if (!control) return;
    drag.current = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      width: control.offsetWidth,
      direction: getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1,
      horizontal: false,
    };
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    const session = drag.current;
    if (!session || session.pointer !== event.pointerId) return;
    const dx = event.clientX - session.x;
    const dy = event.clientY - session.y;
    if (!session.horizontal) {
      if (Math.abs(dy) >= 10 && Math.abs(dy) >= Math.abs(dx)) {
        drag.current = null;
        suppressClick.current = true;
        return;
      }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
      session.horizontal = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    setDragPosition(
      Math.max(
        0,
        Math.min(items.length - 1, activeIndex + (dx * session.direction) / session.width),
      ),
    );
  }

  function finishDrag(event: PointerEvent<HTMLElement>, cancelled = false) {
    const session = drag.current;
    if (!session || session.pointer !== event.pointerId) return;
    drag.current = null;
    setDragPosition(null);
    if (!session.horizontal) return;
    suppressClick.current = true;
    if (cancelled) return;
    const displacement = (event.clientX - session.x) * session.direction;
    const offset =
      Math.abs(displacement) >= 24
        ? Math.sign(displacement) * Math.max(1, Math.round(Math.abs(displacement) / session.width))
        : 0;
    const index = Math.max(0, Math.min(items.length - 1, activeIndex + offset));
    if (index === activeIndex) return;
    openLink(items[index].key);
  }

  function preventDragClick(event: MouseEvent) {
    if (!suppressClick.current || event.detail === 0) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClick.current = false;
  }

  function logout() {
    return HttpUtil.post('/logout').then(() => {
      window.location.href = window.X_UI_BASE_PATH || '/';
    });
  }

  if (header) {
    return (
      <>
        {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Dragging is a pointer shortcut for the accessible links. */}
        <nav
          className="desktop-navigation"
          aria-label={t('menu.navigation')}
          data-active={activeIndex >= 0}
          data-dragging={dragPosition !== null}
          style={{ '--nav-position': dragPosition ?? activeIndex } as CSSProperties}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={(event) => finishDrag(event)}
          onPointerCancel={(event) => finishDrag(event, true)}
          onLostPointerCapture={(event) => {
            // A touch starts with implicit capture on the link. Transferring
            // capture to the navigation emits a separate loss on that link.
            if (event.target === event.currentTarget) finishDrag(event, true);
          }}
          onPointerLeave={(event) => {
            if (!drag.current?.horizontal) finishDrag(event, true);
          }}
          onDragStart={(event) => event.preventDefault()}
        >
          <span className="header-nav-indicator" aria-hidden />
          {items.map((item) => (
            <Link
              key={item.key}
              to={item.key}
              onClickCapture={preventDragClick}
              className="header-control"
              aria-label={item.key === '/' ? t('pages.logs.tabs.overview') : item.title}
              aria-current={item.active ? 'page' : undefined}
            >
              {item.icon}
              <span>{item.key === '/' ? t('pages.logs.tabs.overview') : item.title}</span>
            </Link>
          ))}
        </nav>
        <div className="header-utilities">
          <Tooltip title={t('commandPalette.title')} open={isMobile ? false : undefined}>
            <button
              type="button"
              className="header-control global-search-trigger"
              aria-label={t('commandPalette.title')}
              aria-keyshortcuts="Control+k Meta+k"
              onClick={openSearch}
            >
              <SearchOutlined aria-hidden />
            </button>
          </Tooltip>
          <Tooltip title={settingsItem.title} open={isMobile ? false : undefined}>
            <Link
              className="header-control"
              to="/settings"
              aria-label={settingsItem.title}
              aria-current={settingsActive ? 'page' : undefined}
            >
              {settingsItem.icon}
            </Link>
          </Tooltip>
          <Tooltip title={`${appearanceLabel}: ${nextThemeLabel}`} open={isMobile ? false : undefined}>
            <button
              type="button"
              className="header-control theme-toggle"
              aria-label={appearanceLabel}
              aria-pressed={isDark}
              onClick={() => setMode(isDark ? 'light' : 'dark')}
            >
              {isDark ? <SunOutlined aria-hidden /> : <MoonOutlined aria-hidden />}
            </button>
          </Tooltip>
          <Tooltip
            title={'GitHub ' + formatPanelVersion(window.X_UI_CUR_VER || '')}
            open={isMobile ? false : undefined}
          >
            <a
              className="header-control"
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub"
            >
              <GithubOutlined aria-hidden />
            </a>
          </Tooltip>
          <Tooltip title={t('logout')} open={isMobile ? false : undefined}>
            <button
              type="button"
              className="header-control"
              aria-label={t('logout')}
              onClick={logout}
            >
              <LogoutOutlined aria-hidden />
            </button>
          </Tooltip>
        </div>
      </>
    );
  }

  const activeSection = cards.find(card => card.children.some(entry => entry.key === selected || entry.key === pathname)) ?? (network.active ? cards.find(card => card.id === 'network') : undefined);
  const allSettingsLabel = t('menu.allSettings', { defaultValue: 'All settings' });
  const backToSettings = (
    <Link className="settings-tile-back" to="/settings" onClick={() => setMobileOpen(false)}>
      <ArrowLeftOutlined aria-hidden />
      <span>{allSettingsLabel}</span>
    </Link>
  );

  function sectionLinks() {
    return cards.map(card => (
      <Link key={card.id} to={card.key} aria-current={activeSection?.id === card.id ? 'page' : undefined}
        onClick={() => setMobileOpen(false)}>
        {card.icon}<span>{card.label}</span>
      </Link>
    ));
  }

  function groupLinks() {
    if (!activeSection || activeSection.children.length < 2) return null;
    return (
      <nav className="settings-group-links" aria-label={activeSection.label}>
        {activeSection.children.map(entry => (
          <Link key={entry.key} to={entry.key} aria-current={selected === entry.key ? 'page' : undefined}>
            {entry.label}
          </Link>
        ))}
      </nav>
    );
  }

  if (pathname === '/settings' && !hash) {
    const query = settingsQuery.trim().toLocaleLowerCase();
    const keywordMap: Record<string, string> = {
      '/settings#general': 'port ssl tls certificate domain path ip часовой пояс порт сертификат домен адрес',
      '/settings#security': 'password login user 2fa authentication пароль логин вход двухфакторная',
      '/settings#appearance': 'theme dark light palette color тема цвет оформление палитра',
      '/settings#ssh-security': 'fail2ban ssh ban firewall блокировка защита',
      '/settings#migration': '3x-ui import migrate импорт перенос',
      '/settings#storage': 'disk backup cleanup memory диск очистка резервное копирование',
      '/settings#subscription': 'url subscription port certificate подписка ссылка порт',
      '/settings#api': 'api token key токен ключ',
      '/settings#ldap': 'ldap authentication directory каталог',
      '/settings#external-traffic': 'traffic usage трафик',
      '/hub': 'mist experimental эксперимент',
      '/settings#sudoku': 'sudoku monitor traffic memory logs мониторинг трафик память журнал',
    };
    const matches = (entry: NavigationEntry) =>
      [String(entry.label), entry.key, keywordMap[entry.key] ?? '', ...(settingsSearchKeys[entry.key] ?? []).map(key => t(key))].join(' ').toLocaleLowerCase().includes(query);
    const results = query ? cards.flatMap(card => card.children).filter(entry => matches(entry) || cards.some(card => card.children.some(child => child.key === entry.key) && [card.label, card.description].join(' ').toLocaleLowerCase().includes(query))) : cards;
    return (
      <nav className="settings-tile-page" aria-label={settingsItem.title}>
        <div className="settings-index-header">
          <h1>{settingsItem.title}</h1>
          <Input allowClear prefix={<SearchOutlined aria-hidden />} value={settingsQuery}
            onChange={event => setSettingsQuery(event.target.value)}
            placeholder={t('menu.searchSettings', { defaultValue: 'Search settings' })}
            aria-label={t('menu.searchSettings', { defaultValue: 'Search settings' })} />
        </div>
        <div className="settings-tile-grid">
          {results.map(entry => (
            <Link key={entry.key} to={entry.key} className="settings-tile" aria-label={String(entry.label)} aria-describedby={'id' in entry ? 'settings-description-'+String(entry.id) : undefined} onClick={() => setSettingsQuery('')}>
              {entry.icon}
              <span className="settings-card-text">
                <strong>{entry.label}</strong>
                {'description' in entry && <small id={'settings-description-'+String('id' in entry ? entry.id : entry.key)}>{String(entry.description)}</small>}
              </span>
              <RightOutlined className="settings-card-chevron" aria-hidden />
            </Link>
          ))}
        </div>
        {query && !results.length && <p role="status">{t('menu.noSettingsResults', { defaultValue: 'No matching settings' })}</p>}
      </nav>
    );
  }

  if (!settingsActive) return null;

  if (isMobile) return (
    <>
      <div className="settings-mobile-navigation">
        <div className="settings-mobile-bar">
          {backToSettings}
          <MobileSettingsNavigationTrigger />
        </div>
        {groupLinks()}
      </div>
      <Drawer placement="left" open={mobileOpen} onClose={() => setMobileOpen(false)}
        title={settingsItem.title} size="min(320px, 86vw)" rootClassName="mobile-navigation-drawer">
        <nav className="settings-mobile-links" id="mobile-navigation" aria-label={t('menu.navigation')}>
          {backToSettings}
          {sectionLinks()}
        </nav>
      </Drawer>
    </>
  );

  return (
    <>
      <nav className="settings-navigation" data-view="list" aria-label={t('menu.settings')}>
        <div className="settings-navigation-inner">
          {backToSettings}
          {sectionLinks()}
        </div>
      </nav>
      {groupLinks()}
    </>
  );
}
