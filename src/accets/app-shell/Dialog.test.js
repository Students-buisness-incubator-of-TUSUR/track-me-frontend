import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import Dialog from './Dialog';

test('opens a native modal and handles cancel/backdrop without closing on content clicks', () => {
  const onClose = jest.fn();
  render(<Dialog title="Выберите команду" onClose={onClose}><button type="button">Альфа</button></Dialog>);
  const dialog = screen.getByRole('dialog', { name: 'Выберите команду' });
  expect(dialog).toHaveAttribute('open');
  fireEvent.click(screen.getByRole('button', { name: 'Альфа' }));
  expect(onClose).not.toHaveBeenCalled();
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent.click(dialog);
  expect(onClose).toHaveBeenCalledTimes(2);
});
