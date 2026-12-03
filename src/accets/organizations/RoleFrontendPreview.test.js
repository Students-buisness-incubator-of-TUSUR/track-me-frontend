import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import RoleFrontendPreview from './RoleFrontendPreview';
jest.mock('../app-shell/AppShell', () => ({ children }) => <main>{children}</main>);

test('demonstrates approval, undo and organization editing locally without an API', async () => {
  const fetchSpy = jest.spyOn(global, 'fetch');
  fetchSpy.mockClear();
  render(<MemoryRouter><RoleFrontendPreview /></MemoryRouter>);
  expect(screen.getByText(/Предпросмотр интерфейса · тестовые данные/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Демонстрационный университет' }));
  fireEvent.click(screen.getByRole('button', { name: 'Подтвердить заявку: Анна Примерова' }));
  expect(await screen.findByText('Заявка подтверждена')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Отменить' }));
  expect(await screen.findByRole('button', { name: 'Подтвердить заявку: Анна Примерова' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Подтвердить заявку: Анна Примерова' }));
  await screen.findByText('Заявка подтверждена');
  fireEvent.click(screen.getByRole('button', { name: 'Трекеры · 2' }));
  expect(screen.getByText('Анна Примерова')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Заявки · 1' }));
  // Switching tabs remounts requests; the pending state remains owned by the preview.
  expect(screen.queryByRole('button', { name: 'Подтвердить заявку: Анна Примерова' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByLabelText('Название организации *'), { target: { value: 'Новое демо-название' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Сохранить' }));
  expect(await screen.findByRole('heading', { name: 'Новое демо-название' })).toBeInTheDocument();
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});
