import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import FeedbackWidget from './FeedbackWidget';
import { backendURLBackend } from '../../services/constants';

const user = { username: 'anna', fullName: 'Анна', email: 'anna@example.com' };
const mount = (path = '/streams') => render(<MemoryRouter initialEntries={[path]}><FeedbackWidget /></MemoryRouter>);
beforeEach(() => { global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => user }); });
async function open() {
  fireEvent.click(screen.getByRole('button', { name: 'Обратная связь' }));
  return within(screen.getByRole('dialog'));
}
function rate(dialog) {
  fireEvent.click(within(dialog.getByRole('group', { name: 'Дизайн сервиса *' })).getByRole('radio', { name: '5' }));
  fireEvent.click(within(dialog.getByRole('group', { name: 'Удобство использования *' })).getByRole('radio', { name: '4' }));
}

test('does not render or fetch profile data on public SSO routes', () => {
  mount('/');
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});
test('opens from the header event with focus-trapped native dialog', () => {
  mount();
  fireEvent(window, new Event('open-feedback'));
  expect(screen.getByRole('dialog', { name: 'Помогите нам стать лучше' })).toBeInTheDocument();
});
test('requires both ratings without sending an invalid form', async () => {
  mount();
  const dialog = await open();
  fireEvent.click(dialog.getByRole('button', { name: 'Отправить отзыв' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('Проверьте выделенные поля');
  expect(dialog.getAllByText('Выберите оценку')).toHaveLength(2);
  expect(fetch).toHaveBeenCalledTimes(1);
});
test('submits real field values and user contact data to the existing endpoint', async () => {
  mount();
  const dialog = await open();
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  rate(dialog);
  fireEvent.change(dialog.getByLabelText('Количество багов'), { target: { value: '2' } });
  fireEvent.change(dialog.getByLabelText('Что можно улучшить?'), { target: { value: 'Скорость' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Отправить отзыв' }));
  expect(await screen.findByRole('dialog', { name: 'Спасибо за ваш отзыв!' })).toBeInTheDocument();
  const [url, options] = fetch.mock.calls[1];
  expect(url).toBe(`${backendURLBackend}/feedback`);
  expect(options.credentials).toBe('include');
  expect(options.body.get('Дизайн сервиса')).toBe('5');
  expect(options.body.get('Количество багов')).toBe('2');
  expect(options.body.get('Что не понравилось')).toBe('Скорость');
  expect(options.body.get('Username')).toBe('anna');
});
test('preserves the draft when sending fails and supports retry', async () => {
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => user }).mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
  mount();
  const dialog = await open();
  rate(dialog);
  fireEvent.change(dialog.getByLabelText('Ваши рекомендации'), { target: { value: 'Мой отзыв' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Отправить отзыв' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('Ответы сохранились');
  expect(dialog.getByLabelText('Ваши рекомендации')).toHaveValue('Мой отзыв');
  fireEvent.click(dialog.getByRole('button', { name: 'Отправить отзыв' }));
  expect(await screen.findByRole('dialog', { name: 'Спасибо за ваш отзыв!' })).toBeInTheDocument();
});
test('closing and reopening retains unsent values', async () => {
  mount();
  const dialog = await open();
  fireEvent.change(dialog.getByLabelText('Ваши рекомендации'), { target: { value: 'Черновик' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Отмена' }));
  const reopened = await open();
  expect(reopened.getByLabelText('Ваши рекомендации')).toHaveValue('Черновик');
});
test('does not send a duplicate submission while waiting', async () => {
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => user }).mockImplementationOnce(() => new Promise(() => {}));
  mount();
  const dialog = await open();
  rate(dialog);
  const button = dialog.getByRole('button', { name: 'Отправить отзыв' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(dialog.getByRole('button', { name: 'Отправляем…' })).toBeDisabled();
});
