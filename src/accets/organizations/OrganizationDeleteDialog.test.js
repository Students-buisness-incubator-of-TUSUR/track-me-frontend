import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import OrganizationDeleteDialog from './OrganizationDeleteDialog';

test('does not invoke delete before both confirmation steps and keeps server errors visible', async () => {
  const onDelete = jest.fn().mockRejectedValue(Object.assign(new Error('Неверные данные'), { remainingAttempts: 4 }));
  const onClose = jest.fn();
  render(<OrganizationDeleteDialog organization={{ id: 'o1', name: 'Тест' }} onDelete={onDelete} onClose={onClose} preview />);
  expect(onDelete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Продолжить удаление' }));
  const submit = screen.getByRole('button', { name: 'Удалить навсегда' });
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Имя пользователя'), { target: { value: 'demo' } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'test-value' } });
  fireEvent.click(submit);
  expect(await screen.findByRole('alert')).toHaveTextContent('Неверные данные');
  expect(screen.getByText('Осталось попыток: 4')).toBeInTheDocument();
  expect(screen.getByLabelText('Пароль')).toHaveValue('');
  expect(onClose).not.toHaveBeenCalled();
  onDelete.mockResolvedValue(undefined);
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'test-value' } });
  fireEvent.click(submit);
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(onDelete).toHaveBeenLastCalledWith('o1', { username: 'demo', password: 'test-value' });
});
