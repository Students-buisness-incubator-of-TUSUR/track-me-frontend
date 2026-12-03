import { useRef, useState } from 'react';
import Dialog from '../app-shell/Dialog';

function deletionConfirmed(apiMode, confirmation, name, username, password, remainingAttempts) {
  if (apiMode) return confirmation.trim().toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru');
  return Boolean(username.trim() && password && remainingAttempts !== 0);
}

export default function OrganizationDeleteDialog({ organization, onDelete, onDeactivate, onClose, onCompleted = onClose, preview = false, apiMode = false }) {
  const [step, setStep] = useState(1);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [remainingAttempts, setRemainingAttempts] = useState(null);
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  async function perform(deactivate = false) {
    const confirmed = deletionConfirmed(apiMode, confirmation, organization.name, username, password, remainingAttempts);
    if (operation.current || (deactivate ? !onDeactivate : !onDelete || !confirmed)) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try {
      const credentials = apiMode ? { confirmation: confirmation.trim() } : { username: username.trim(), password };
      const result = deactivate ? await onDeactivate(organization.id) : await onDelete(organization.id, credentials);
      if (result === false || result?.ok === false) throw new Error('Не удалось выполнить действие.');
      setPassword('');
      onCompleted();
    } catch (error_) {
      setError(error_?.message || 'Не удалось выполнить действие. Попробуйте ещё раз.');
      setPassword('');
      // Only the server can count authentication attempts; a network error is not a failed password.
      if (Number.isInteger(error_?.remainingAttempts) && error_.remainingAttempts >= 0) setRemainingAttempts(error_.remainingAttempts);
    } finally { operation.current = false; setBusy(false); }
  }
  return <Dialog title={step === 1 ? `Удалить «${organization.name}»?` : 'Удалить навсегда?'} className="tm-org-dialog" onClose={() => { if (!operation.current) onClose(); }}>
    <p className="tm-org-hint">Шаг {step} из 2</p>
    {step === 1 ? <><p>{apiMode ? 'Организация и её пользователи будут удалены. Сервер также отправит запросы на удаление связанных потоков, команд и встреч. Действие необратимо.' : 'Удалятся все потоки, команды, встречи, отчёты и пользователи организации. Восстановить данные будет нельзя.'}</p>
      {!apiMode && <ul><li>Потоков: {organization.streamCount ?? 'данные не подключены'}</li><li>Активных команд: {organization.activeTeamCount ?? 'данные не подключены'}</li><li>Пользователей: {organization.userCount ?? 'данные не подключены'}</li></ul>}
      <p>Если организация просто не работает сейчас — сделайте её неактивной.</p>
      {error && <p role="alert" className="tm-org-error">{error}</p>}
      <div className="tm-org-form-actions"><button type="button" className="tm-org-button" disabled={busy || !onDeactivate} onClick={() => perform(true)}>Сделать неактивной</button><button type="button" className="tm-org-button tm-org-primary" disabled={busy || !onDelete} onClick={() => setStep(2)}>Продолжить удаление</button></div>
    </> : <form onSubmit={event => { event.preventDefault(); void perform(); }}>
      {apiMode ? <><p>Для подтверждения введите название организации: <strong>{organization.name}</strong>.</p><div className="tm-org-field"><label htmlFor="org-delete-confirmation">Название организации</label><input id="org-delete-confirmation" value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" required disabled={busy} /></div></> : <>
      <p>Восстановить организацию «{organization.name}» и её данные будет нельзя. Чтобы подтвердить, введите своё имя пользователя и пароль.</p>
      {preview && <output className="tm-org-hint">Это тестовое окно: введите любые тестовые значения, не используйте настоящий пароль. Проверка пароля здесь не выполняется.</output>}
      <div className="tm-org-field"><label htmlFor="org-delete-username">Имя пользователя</label><input id="org-delete-username" value={username} onChange={event => setUsername(event.target.value)} autoComplete={preview ? 'off' : 'username'} required disabled={busy} /></div>
      <div className="tm-org-field"><label htmlFor="org-delete-password">Пароль</label><input id="org-delete-password" type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete={preview ? 'off' : 'current-password'} required disabled={busy} /></div>
      {remainingAttempts !== null && <output>Осталось попыток: {remainingAttempts}</output>}
      </>}
      {error && <p role="alert" className="tm-org-error">{error}</p>}
      <div className="tm-org-form-actions"><button type="button" className="tm-org-button" disabled={busy} onClick={() => { setStep(1); setPassword(''); setError(''); }}>Назад</button><button type="submit" className="tm-org-button tm-org-primary" disabled={busy || !onDelete || !deletionConfirmed(apiMode, confirmation, organization.name, username, password, remainingAttempts)}>{busy ? 'Удаление…' : 'Удалить навсегда'}</button></div>
    </form>}
  </Dialog>;
}
