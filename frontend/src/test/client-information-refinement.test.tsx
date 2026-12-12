import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ClientInfoModal from '@/pages/clients/ClientInfoModal';
import type { ClientRecord } from '@/hooks/useClients';
import { HttpUtil } from '@/utils';
import { renderWithProviders } from './test-utils';

const client = { email: 'history-client', enable: true, inboundIds: [] } as ClientRecord;
afterEach(() => vi.restoreAllMocks());

it('shows the most recent IP and HWID count as usable links', async () => {
  vi.spyOn(HttpUtil, 'get').mockResolvedValue({success:true,obj:[
    {ip:'192.0.2.1',firstSeen:100,lastSeen:150,country:'DE',city:'Berlin'},
    {ip:'192.0.2.2',firstSeen:120,lastSeen:200,country:'FR',city:'Paris'},
  ]} as never);
  vi.spyOn(HttpUtil, 'post').mockResolvedValue({success:true,obj:[
    {id:1,fingerprint:'test',firstSeen:100,lastSeen:200,blocked:false},
  ]} as never);
  renderWithProviders(<ClientInfoModal open embedded client={client} inboundsById={{}} isOnline={false} onOpenChange={()=>{}} />);
  const ip = await screen.findByRole('button',{name:'192.0.2.2'});
  expect(screen.getByText(/Paris/)).toBeTruthy();
  expect(screen.getByRole('button',{name:'1'})).toBeTruthy();
  fireEvent.click(ip);
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('192.0.2.1')).toBeTruthy();
  expect(within(dialog).getAllByText(/First seen:/)).toHaveLength(2);
  expect(within(dialog).getAllByText(/Last seen:/)).toHaveLength(2);
});
