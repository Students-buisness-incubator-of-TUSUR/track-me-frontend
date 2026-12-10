import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import OrganizationsPage from './OrganizationsPage';

jest.mock('../app-shell/AppShell', () => function Shell({ children }) {
  const { MemoryRouter } = require('react-router-dom');
  return <MemoryRouter><main>{children}</main></MemoryRouter>;
});
// Explicit UI fixtures, not production organization data or an API response.
const organization = { id: 'one', name: 'Университет', email: 'contact@example.org', phoneNumber: '+7 3822 70-15-00', registrationStart: '2020-01-01', registrationEnd: '2099-12-31', active: true, userCount: 27, pendingRequests: 3 };
function completeForm() {
  fireEvent.change(screen.getByLabelText('Название организации *'), { target: { value: 'Технопарк' } });
  fireEvent.change(screen.getByLabelText('Почта для связи *'), { target: { value: 'park@example.org' } });
  fireEvent.change(screen.getByLabelText('Телефон *'), { target: { value: '+7 999 123-45-67' } });
  fireEvent.change(screen.getByLabelText('Регистрация открыта с *'), { target: { value: '2026-01-01' } });
  fireEvent.change(screen.getByLabelText('по *'), { target: { value: '2099-12-31' } });
}

test('cancelling deletion returns to the unchanged edit draft', () => {
  render(<OrganizationsPage organizations={[organization]} onDelete={jest.fn()} onUpdate={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: `Изменить: ${organization.name}` }));
  fireEvent.change(screen.getByLabelText('Название организации *'), { target: { value: 'Несохранённое название' } });
  fireEvent.click(screen.getByRole('button', { name: 'Удалить организацию' }));
  expect(screen.getByText('Шаг 1 из 2')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
  expect(screen.getByLabelText('Название организации *')).toHaveValue('Несохранённое название');
});

test('default view never pretends empty data or successful saving; preview is editable but save unavailable', () => {
  render(<OrganizationsPage />);
  expect(screen.getByText('Список организаций пока недоступен')).toBeInTheDocument();
  expect(screen.queryByText('Организаций пока нет.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Создать организацию' }));
  completeForm();
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Создать организацию' })).toBeDisabled();
  expect(screen.getByText('Сохранение пока недоступно. Введённые данные не будут отправлены.')).toBeInTheDocument();
});

test('validates before invoking supplied create callback and keeps draft on failure', async () => {
  const onCreate = jest.fn().mockRejectedValue(new Error('Название уже занято'));
  render(<OrganizationsPage organizations={[]} onCreate={onCreate} />);
  fireEvent.click(screen.getByRole('button', { name: 'Создать организацию' }));
  const submit = within(screen.getByRole('dialog')).getByRole('button', { name: 'Создать организацию' });
  fireEvent.click(submit);
  expect(screen.getByText('Введите название организации')).toBeInTheDocument();
  expect(onCreate).not.toHaveBeenCalled();
  completeForm();
  fireEvent.change(screen.getByLabelText('по *'), { target: { value: '2025-01-01' } });
  fireEvent.click(submit);
  expect(screen.getByText('Дата окончания не может быть раньше начала')).toBeInTheDocument();
  expect(onCreate).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('по *'), { target: { value: '2099-12-31' } });
  fireEvent.click(submit);
  expect(await screen.findByRole('alert')).toHaveTextContent('Название уже занято');
  expect(screen.getByLabelText('Название организации *')).toHaveValue('Технопарк');
  expect(onCreate).toHaveBeenCalledTimes(1);
  onCreate.mockResolvedValue(undefined);
  fireEvent.click(submit);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByText('Организаций пока нет.')).toBeInTheDocument();
});

test('edits through callback without mutating supplied list and blocks duplicate names', async () => {
  const onUpdate = jest.fn().mockResolvedValue(undefined);
  render(<OrganizationsPage organizations={[organization, { ...organization, id: 'two', name: 'Другая организация' }]} onUpdate={onUpdate} />);
  fireEvent.click(screen.getByRole('button', { name: 'Изменить: Университет' }));
  fireEvent.change(screen.getByLabelText('Название организации *'), { target: { value: 'Другая организация' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  expect(screen.getByText('Организация с таким названием уже есть')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Название организации *'), { target: { value: 'Новое имя' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
  await waitFor(() => expect(onUpdate).toHaveBeenCalledWith('one', expect.objectContaining({ name: 'Новое имя' })));
  expect(organization.name).toBe('Университет');
});

test('search and status filter hide unrelated rows; expired activation opens period editing, never toggles', () => {
  const onToggle = jest.fn();
  render(<OrganizationsPage organizations={[organization, { ...organization, id: 'old', name: 'Архив', registrationEnd: '2020-12-31' }]} onToggle={onToggle} />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'архив' } });
  expect(screen.queryByText('Университет')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('switch', { name: 'Изменить статус: Архив' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Период регистрации закончился');
  expect(onToggle).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
  fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Неактивные' }));
  expect(screen.queryByText('Университет')).not.toBeInTheDocument();
  expect(screen.getByText('Архив')).toBeInTheDocument();
});

test('toggle errors preserve controlled status; valid contacts use mailto and tel only', async () => {
  const onToggle = jest.fn().mockRejectedValue(new Error('Не удалось изменить статус'));
  render(<OrganizationsPage organizations={[organization]} onToggle={onToggle} />);
  fireEvent.click(screen.getByRole('switch'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось изменить статус');
  expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Связаться: Университет' }));
  expect(screen.getByRole('link', { name: organization.email })).toHaveAttribute('href', 'mailto:contact@example.org');
  expect(screen.getByRole('link', { name: organization.phoneNumber })).toHaveAttribute('href', 'tel:+73822701500');
});

test('malformed contacts are not rendered as links', () => {
  // Deliberately unsafe fixture verifies that contact data cannot become a script link.
  // eslint-disable-next-line no-script-url
  render(<OrganizationsPage organizations={[{ ...organization, email: 'javascript:alert(1)', phoneNumber: 'javascript:alert(1)' }]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Связаться: Университет' }));
  expect(within(screen.getByRole('dialog')).queryByRole('link')).not.toBeInTheDocument();
});
