import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent, PointerEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Drawer, Menu, Tooltip } from 'antd';
import {
  ApiOutlined,
  ArrowLeftOutlined,
  ExperimentOutlined,
  UserOutlined,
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
} from '@ant-design/icons';
import { HttpUtil } from '@/utils';
import { formatPanelVersion } from '@/lib/panel-version';
import { useAllSettings } from '@/api/queries/useAllSettings';
import { useCommandPalette } from '@/components/command-palette/useCommandPalette';
import './AppSidebar.css';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useTheme } from '@/hooks/useTheme';
import { MobileSettingsNavigationTrigger, useMobileNavigation } from './MobileNavigation';

type NavigationEntry = { key: string; label: React.ReactNode; icon: React.ReactNode };
const REPO_URL = 'https://github.com/sanderstripa/connect-hub';

export default function AppSidebar({ header = false, groupContent = false }: { header?: boolean; groupContent?: boolean }) {
  const { t } = useTranslation();
  const { isMobile } = useMediaQuery();
  const { isDark, setMode, settingsMenu } = useTheme();
  const appearanceLabel = t('pages.settings.appearance', { defaultValue: 'Appearance' });
  const nextThemeLabel = isDark
    ? t('pages.settings.themeLight', { defaultValue: 'Light' })
    : t('pages.settings.themeDark', { defaultValue: 'Dark' });
  const { open: mobileOpen, setOpen: setMobileOpen } = useMobileNavigation();

  const { open: openSearch } = useCommandPalette();
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!header) setMobileOpen(false);
  }, [pathname, hash, isMobile, header, setMobileOpen]);
  const { allSetting } = useAllSettings();
  const showSubFormats = !!(allSetting.subJsonEnable || allSetting.subClashEnable);
  const showSubBalancers = !!allSetting.subJsonEnable;
  const openLink = useCallback(
    (key: string) => {
      setMobileOpen(false);
      navigate(key);
    },
    [navigate, setMobileOpen],
  );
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
  const primarySettings = selectEntries(['/settings#general', '/settings#appearance', '/settings#security', '/settings#ssh-security', '/settings#migration']);
  const standaloneSettings = selectEntries(['/hub', '/settings#about']);
  const settingsGroups = [
    { key: 'subscriptions', label: t('pages.settings.subSettings'), icon: <CloudServerOutlined aria-hidden />, children: selectEntries(['/settings#subscription', '/settings#subscription-formats', '/settings#subscription-balancers', '/settings#subscription-chains']) },
    { key: 'integrations', label: t('menu.integrations', { defaultValue: 'Integrations' }), icon: <ApiOutlined aria-hidden />, children: selectEntries(['/settings#telegram', '/settings#discord', '/settings#wechat', '/settings#email', '/settings#ldap', '/settings#external-traffic', '/settings#api', '/api-docs', '/assistant']) },
    { key: 'maintenance', label: t('menu.maintenance', { defaultValue: 'Maintenance' }), icon: <ToolOutlined aria-hidden />, children: selectEntries(['/settings#storage', '/logs']) },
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

  function settingsLink(key: string) {
    const entry = entries[key];
    if (!entry) return null;
    return (
      <Link key={key} to={key} onClick={isMobile ? () => setMobileOpen(false) : undefined} aria-current={selected === key ? 'page' : undefined}>
        {entry.icon}
        <span>{entry.label}</span>
        {network.children.some((item) => item.key === key) && (
          <RightOutlined className="settings-nav-chevron" aria-hidden />
        )}
      </Link>
    );
  }

  function settingsSections() {
    return (
      <>
        <section>{primarySettings.map(({ key }) => settingsLink(key))}</section>
        <details className="settings-network" open={network.active || undefined}>
          <summary>
            {network.icon}
            <span>{network.title}</span>
            <RightOutlined className="settings-nav-chevron" aria-hidden />
          </summary>
          <div className="settings-network-links">
            {network.children.map(({ key }) => settingsLink(key))}
          </div>
        </details>
        <section>
          <h3>{t('menu.networkCores')}</h3>
          <h4>Xray</h4>
          {xrayChildren.map(({ key }) => settingsLink(key))}
        </section>
        {settingsGroups.map((group) => (
          <section key={group.key}>
            <h3>{group.label}</h3>
            {group.children.map(({ key }) => settingsLink(key))}
          </section>
        ))}
        <section>{standaloneSettings.map(({ key }) => settingsLink(key))}</section>
      </>
    );
  }

  function settingsDrawer() {
    return (
      <Drawer
        placement="left"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title={settingsItem.title}
        size="min(320px, 86vw)"
        rootClassName="mobile-navigation-drawer"
      >
        <nav id="mobile-navigation" aria-label={t('menu.navigation')}>
          <Menu
            mode="inline"
            selectedKeys={[selected, pathname]}
            defaultOpenKeys={[
              ...(network.active ? [network.key] : []),
              ...(xray.active ? [xray.key] : []),
              ...settingsGroups.filter((group) => group.children.some((entry) => entry.key === selected)).map((group) => group.key),
            ]}
            items={[
              ...primarySettings,
              {
                key: network.key,
                label: network.title,
                icon: network.icon,
                children: network.children,
              },
              { key: xray.key, label: t('menu.networkCores'), icon: xray.icon, children: xray.children },
              ...settingsGroups,
              ...standaloneSettings,
            ]}
            onClick={({ key }) => openLink(key)}
          />
          <div className="mobile-nav-utilities">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                openSearch();
              }}
            >
              <SearchOutlined aria-hidden />
              {t('commandPalette.title')}
            </button>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
              <GithubOutlined aria-hidden />
              GitHub
            </a>
            <button type="button" onClick={logout}>
              <LogoutOutlined aria-hidden />
              {t('logout')}
            </button>
          </div>
        </nav>
      </Drawer>
    );
  }

  if (settingsMenu === 'tiles' && settingsActive) {
    const groups = [
      { ...network, label: network.title },
      { ...xray, label: t('menu.networkCores') },
      ...settingsGroups.map((entry) =>
        entry.key === 'subscriptions'
          ? {
              ...entry,
              label: t('menu.settingsSubscriptionTile', { defaultValue: 'Subscription' }),
            }
          : entry,
      ),
    ];
    const group =
      pathname === '/settings' ? groups.find(({ key }) => hash === `#menu-${key}`) : undefined;
    const back = (to: string, label: React.ReactNode) => (
      <Link className="settings-tile-back" to={to}>
        <ArrowLeftOutlined aria-hidden />
        <span>{label}</span>
      </Link>
    );
    const mainTiles = [
      {
        ...entries['/settings#general'],
        label: t('menu.settingsPanelTile', { defaultValue: 'Panel' }),
      },
      entries['/settings#appearance'],
      {
        ...entries['/settings#security'],
        icon: <UserOutlined aria-hidden />,
        label: t('menu.settingsAccountTile', { defaultValue: 'Account' }),
      },
      entries['/settings#ssh-security'],
      entries['/settings#migration'],
      ...groups.map(({ key, label, icon }) => ({
        key: `/settings#menu-${key}`,
        label,
        icon,
      })),
      ...standaloneSettings,
    ];
    if (pathname === '/settings' && (!hash || (group && groupContent))) {
      const tiles = group?.children ?? mainTiles;
      return (
        <nav className="settings-tile-page" aria-label={settingsItem.title}>
          {group && back('/settings', settingsItem.title)}
          <h1>{group?.label ?? settingsItem.title}</h1>
          <div className="settings-tile-grid">
            {tiles.map(({ key, icon, label }) => (
              <Link key={key} to={key} className="settings-tile">
                {icon}
                <span>{label}</span>
              </Link>
            ))}
          </div>
        </nav>
      );
    }
    const parent =
      group ??
      groups.find(({ children }) =>
        children.some(({ key }) => key === selected || key === pathname),
      );
    const activeTile = parent ? `/settings#menu-${parent.key}` : selected;
    const compactTiles = (
      <div className="settings-compact-tiles">
        {mainTiles.map(({ key, icon, label }) => (
          <Link
            key={key}
            to={key}
            className="settings-tile"
            aria-current={activeTile === key ? 'page' : undefined}
            onClick={() => setMobileOpen(false)}
          >
            {icon}
            <span>{label}</span>
          </Link>
        ))}
      </div>
    );
    const innerLinks = parent && !group && (
      <div className="settings-inner-tabs">
        {parent.children.map(({ key }) => settingsLink(key))}
      </div>
    );
    if (!isMobile) {
      return (
        <nav className="settings-navigation" data-view="tiles" aria-label={settingsItem.title}>
          <div className="settings-navigation-inner">
            {back('/settings', settingsItem.title)}
            {compactTiles}
            {innerLinks}
          </div>
        </nav>
      );
    }
    return (
      <>
        <div className="settings-subpage-navigation settings-tile-subpage">
          {back(
            parent ? `/settings#menu-${parent.key}` : '/settings',
            parent?.label ?? settingsItem.title,
          )}
          {innerLinks}
        </div>
        <Drawer
          placement="left"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          title={settingsItem.title}
          size="min(320px, 86vw)"
        >
          {compactTiles}
        </Drawer>
      </>
    );
  }

  if (isMobile && settingsActive)
    return (
      <>
        {pathname !== '/settings' && (
          <div className="settings-subpage-navigation">
            <MobileSettingsNavigationTrigger />
          </div>
        )}
        {settingsDrawer()}
      </>
    );
  if (!settingsActive) return null;

  if (isMobile) return null;

  return (
    <nav className="settings-navigation" data-view={settingsMenu} aria-label={t('menu.settings')}>
      <div className="settings-navigation-inner">
        <h2>{t('menu.settings')}</h2>
        {settingsSections()}
      </div>
    </nav>
  );
}
