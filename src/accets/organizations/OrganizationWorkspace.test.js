import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import OrganizationWorkspace from './OrganizationWorkspace';
import { loadOrganizationWorkspace } from '../../services/organizations';
jest.mock('../../services/organizations', () => ({ loadOrganizationWorkspace: jest.fn() }));

test('paginates scoped teams and resets the page after searching', async () => {
  loadOrganizationWorkspace.mockResolvedValue({ streams: [{ id: 's1', name: 'Поток' }], teams: Array.from({ length: 17 }, (_, index) => ({
    id: `t${index}`, name: `Команда ${index}`, username: `tracker${index}`, streams: [{ id: 's1', name: 'Поток' }],
  })) });
  render(<OrganizationWorkspace organization={{ id: 'org-1' }} />);
  expect(await screen.findByText('Команда 0')).toBeInTheDocument();
  expect(screen.queryByText('Команда 16')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Вперёд' }));
  expect(screen.getByText('Команда 16')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск команд организации' }), { target: { value: 'Команда 0' } });
  expect(screen.getByText('Команда 0')).toBeInTheDocument();
  expect(screen.queryByText('Команда 16')).not.toBeInTheDocument();
});

test('does not present a failed workspace request as an empty organization', async () => {
  loadOrganizationWorkspace.mockRejectedValueOnce(new Error('Нет доступа')).mockResolvedValueOnce({ streams: [], teams: [] });
  render(<OrganizationWorkspace organization={{ id: 'org-1' }} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет доступа');
  expect(screen.queryByText('Потоков пока нет.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByText('Потоков пока нет.')).toBeInTheDocument();
});
