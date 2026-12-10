import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AccountDataCard } from './AccountDataCard';
import { authApi } from '../api/auth';
import { ApiError } from '../api/client';
import { ToastProvider } from '../context/ToastContext';

const signOut = vi.fn().mockResolvedValue(undefined);
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ signOut }) }));

afterEach(() => vi.restoreAllMocks());

// jsdom has no real <dialog>, so open and close it by hand
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

function show() {
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={['/profile']}>
        <Routes>
          <Route path="/profile" element={<AccountDataCard />} />
          <Route path="/login" element={<p>Login page</p>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe('AccountDataCard', () => {
  it('links to the download of their data', () => {
    show();
    expect(screen.getByRole('link', { name: /Download my data/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/api\/auth\/me\/export$/),
    );
  });

  it('deletes the account only after DELETE is typed, then signs out', async () => {
    const remove = vi.spyOn(authApi, 'deleteMe').mockResolvedValue(undefined);
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete your account?' });
    const confirm = () => dialog.querySelector('button[type="submit"]') as HTMLButtonElement;

    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'delete');
    expect(confirm()).toBeDisabled();
    await userEvent.clear(screen.getByLabelText('Type DELETE to confirm'));
    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    await userEvent.click(confirm());

    expect(remove).toHaveBeenCalled();
    expect(signOut).toHaveBeenCalled();
    expect(await screen.findByText('Login page')).toBeInTheDocument();
  });

  it('says why when the server refuses, eg for a shop owner', async () => {
    vi.spyOn(authApi, 'deleteMe').mockRejectedValue(
      new ApiError(409, 'CONFLICT', 'You run a shop. Ask for it to be closed first.'),
    );
    show();
    await userEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    const dialog = screen.getByRole('dialog', { name: 'Delete your account?' });
    await userEvent.click(dialog.querySelector('button[type="submit"]') as HTMLButtonElement);
    expect(await screen.findByRole('alert')).toHaveTextContent('You run a shop');
  });
});
