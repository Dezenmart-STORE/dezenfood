import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

type Params = { search?: string; sort?: string; order?: string };
const ALL = [
  { code: '044', name: 'Access Bank' },
  { code: '058', name: 'GTBank' },
  { code: '057', name: 'Zenith Bank' },
];
const calls: Params[] = [];
const last = () => calls[calls.length - 1];

// Stands in for the server: filters by name/code and sorts by name.
vi.mock('../../store/api', () => ({
  useGetBanksQuery: (p: Params) => {
    calls.push(p);
    const term = p.search?.toLowerCase();
    const data = ALL.filter((b) => !term || b.name.toLowerCase().includes(term) || b.code.includes(term))
      .sort((a, b) => (p.order === 'desc' ? -1 : 1) * a.name.localeCompare(b.name));
    return { data, isError: false, isFetching: false, refetch: vi.fn() };
  },
}));

import BankSelect from '../../components/common/BankSelect';

function Harness() {
  const [code, setCode] = useState('');
  return (
    <>
      <label htmlFor="bank">Bank</label>
      <BankSelect id="bank" value={code} onChange={setCode} inputClassName="" />
    </>
  );
}

const optionNames = () =>
  screen.getAllByRole('option').map((o) => o.textContent).filter((t) => t !== 'Select bank');

describe('BankSelect', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('asks the server for banks sorted by name, A to Z by default', () => {
    render(<Harness />);
    expect(last()).toEqual({ search: undefined, sort: 'name', order: 'asc' });
    expect(optionNames()).toEqual(['Access Bank', 'GTBank', 'Zenith Bank']);
  });

  it('flips the sort order', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: /switch to z to a/i }));
    expect(last()).toMatchObject({ order: 'desc' });
    expect(optionNames()).toEqual(['Zenith Bank', 'GTBank', 'Access Bank']);
  });

  it('sends the search term after a pause and says when nothing matches', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText('Search banks'), 'zen');
    await waitFor(() => expect(last()).toMatchObject({ search: 'zen' }));
    expect(optionNames()).toEqual(['Zenith Bank']);

    await user.clear(screen.getByLabelText('Search banks'));
    await user.type(screen.getByLabelText('Search banks'), 'nope');
    expect(await screen.findByText(/no banks match "nope"/i)).toBeInTheDocument();
  });

  it('keeps the chosen bank selectable when a search hides it', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.selectOptions(screen.getByLabelText('Bank'), '058');
    await user.type(screen.getByLabelText('Search banks'), 'zen');
    await waitFor(() => expect(last()).toMatchObject({ search: 'zen' }));
    expect(screen.getByLabelText('Bank')).toHaveValue('058');
    expect(optionNames()).toEqual(['GTBank', 'Zenith Bank']);
  });
});
