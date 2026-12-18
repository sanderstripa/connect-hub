import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Status } from '@/models/status';
import OverviewActionBar from '@/pages/index/OverviewActionBar';

import { renderWithProviders } from './test-utils';

const noop = () => {};

// The dashboard exposes one keyboard-accessible update entry point.
describe('OverviewActionBar update tag', () => {
  it('only opens updates through the shared button', () => {
    const onOpenPanelUpdate = vi.fn();
    const onOpenUpdates = vi.fn();
    renderWithProviders(
      <OverviewActionBar
        onOpenUpdates={onOpenUpdates}
        updateCount={0}
        status={new Status()}
        isMobile={false}
        accessLogEnable={false}
        onStopXray={noop}
        onRestartXray={noop}
        onOpenLogs={noop}
        onOpenXrayLogs={noop}
        onOpenAmneziaWGLogs={noop}
        onOpenConfig={noop}
        onOpenBackup={noop}
        onOpenSystemHistory={noop}
        onOpenXrayMetrics={noop}
      />,
    );

    expect(screen.queryByRole('button', { name: /3\.10\.1/ })).toBeNull();
    const button = screen.getByRole('button', { name: 'Updates' });
    fireEvent.click(button);
    expect(onOpenUpdates).toHaveBeenCalledOnce();
    expect(onOpenPanelUpdate).not.toHaveBeenCalled();
  });
});
