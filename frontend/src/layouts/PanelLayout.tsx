import { useLayoutEffect, useState } from 'react';
import { MobileNavigationContext } from './MobileNavigation';
import { Outlet, useLocation } from 'react-router';

import { useWebSocketBridge } from '@/api/websocketBridge';
import { usePageTitle } from '@/hooks/usePageTitle';
import AppHeader from './AppHeader';
import './PanelLayout.css';
import CommandPalette from '@/components/command-palette/CommandPalette';

export default function PanelLayout() {
  const [open, setOpen] = useState(false);
  const { pathname, hash } = useLocation();
  useLayoutEffect(() => {
    if (window.matchMedia('(max-width: 768px)').matches) window.scrollTo(0, 0);
  }, [pathname, hash]);
  useWebSocketBridge();
  usePageTitle();
  return (
    <MobileNavigationContext.Provider value={{ open, setOpen }}>
      <div className="panel-app">
        <div className="header-scroll-shield" aria-hidden="true" />
        <AppHeader />
        <Outlet />
        <CommandPalette />
      </div>
    </MobileNavigationContext.Provider>
  );
}
