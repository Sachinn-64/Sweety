// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { ReadingForm } from './Forms.jsx';

const date = '2026-10-15';
const reading = { id: 7, date, slot: 'morning', value: 107 };

function setup(props) {
  const handlers = { onSave: vi.fn(), onCancel: vi.fn(), onExpired: vi.fn() };
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  render(<ReadingForm date={date} today={date} slot="" {...handlers} {...props} />);
  return { fetch, user: userEvent.setup(), ...handlers };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('submits a new reading, shows progress, and clears the value after saving', async () => {
  const { fetch, user, onSave } = setup();
  let answer;
  fetch.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  await user.selectOptions(screen.getByLabelText('Time slot'), 'morning');
  const value = screen.getByLabelText('Glucose value');
  await user.type(value, '107');
  await user.click(screen.getByRole('button', { name: 'Save reading' }));

  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  expect(fetch).toHaveBeenCalledWith('/api/readings', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ date, slot: 'morning', value: '107' }),
  }));
  answer(Response.json({ reading }, { status: 201 }));
  await screen.findByRole('button', { name: 'Save reading' });
  expect(onSave).toHaveBeenCalledWith(reading, false);
  expect(value).toHaveValue('');
});

test('shows API validation errors alongside the input and keeps the entered value for correction', async () => {
  const { fetch, user, onSave } = setup({ slot: 'morning' });
  const message = 'Value must be a whole number between 40 and 600 mg/dl.';
  fetch.mockResolvedValue(Response.json({ field: 'value', message }, { status: 400 }));
  const value = screen.getByLabelText('Glucose value');
  await user.type(value, '601');
  await user.click(screen.getByRole('button', { name: 'Save reading' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(value).toHaveAccessibleDescription(`mg/dl ${message}`);
  expect(value).toHaveAttribute('aria-invalid', 'true');
  expect(value).toHaveValue('601');
  expect(onSave).not.toHaveBeenCalled();
});

test('prefills an edit, supports cancel, and updates the existing reading', async () => {
  const { fetch, user, onSave, onCancel } = setup({ reading });
  const changed = { ...reading, value: 115 };
  fetch.mockResolvedValue(Response.json({ reading: changed }));
  const value = screen.getByLabelText('Glucose value');
  expect(value).toHaveValue('107');
  expect(screen.getByLabelText('Date')).toHaveValue(date);
  expect(screen.getByLabelText('Time slot')).toHaveValue('morning');

  await user.click(screen.getByRole('button', { name: 'Cancel edit' }));
  expect(onCancel).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();

  await user.clear(value);
  await user.type(value, '115');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(fetch).toHaveBeenCalledWith('/api/readings/7', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ date, slot: 'morning', value: '115' }),
  }));
  expect(onSave).toHaveBeenCalledWith(changed, true);
});

test('returns control to the session handler if the login has expired', async () => {
  const { fetch, user, onExpired, onSave } = setup();
  fetch.mockResolvedValue(Response.json({ message: 'Please log in to continue.' }, { status: 401 }));
  await user.click(screen.getByRole('button', { name: 'Save reading' }));
  expect(onExpired).toHaveBeenCalledOnce();
  expect(onSave).not.toHaveBeenCalled();
});
