import { useRef, useState } from 'react';
import { workspaceFetch as fetch } from '../../services/organization-workspace-fetch';
import { Link, useNavigate } from 'react-router-dom';
import CreateStream from '../stream-page-create/create-stream-page';
import Dialog from '../app-shell/Dialog';
import { backendURLBackend } from '../../services/constants';
import { getCsrfConfigForFetch } from '../../utils/csrf-utils';
import { fetchStreams, fetchTeams } from '../../services/requests';
import { readAllPages } from '../../services/read-all-pages';
import { useTeamEntryState } from '../../utils/team-navigation';

export default function StreamSettings({ stream }) {
  const teamNavigation = useTeamEntryState();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attached, setAttached] = useState(null);
  const [checking, setChecking] = useState(false);
  const saving = useRef(false);
  function close() { if (!saving.current) setOpen(false); }
  async function openDelete() {
    setOpen(true); setStep(1); setConfirmation(''); setError(''); setAttached(null); setChecking(true);
    try {
      const teams = await readAllPages(page => fetchTeams({ page, size: 100, admin: true,
        filters: [{ fieldName: 'streams.name', type: 'EQ', value: stream.name }] }));
      setAttached(teams.filter(team => team.streams?.some(item => String(item.id) === String(stream.id))));
    } catch { setError('Не удалось проверить команды потока. Закройте окно и попробуйте ещё раз.'); }
    finally { setChecking(false); }
  }
  async function remove() {
    if (saving.current || step !== 2 || confirmation !== stream.name || !attached || attached.length) return;
    saving.current = true; setBusy(true); setError('');
    try {
      const url = `${backendURLBackend}/api/v1/admin/stream/${encodeURIComponent(stream.id)}`;
      const response = await fetch(url, { method: 'DELETE', credentials: 'include', headers: getCsrfConfigForFetch() });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || 'Не удалось удалить поток');
      }
      const verification = await fetch(url, { credentials: 'include', headers: getCsrfConfigForFetch() });
      // Older backend versions return 400 instead of 404 for a missing stream.
      // Verify against the actual paginated list rather than interpreting that as a failed delete.
      const remains = verification.status === 404 ? false : (await readAllPages(page => fetchStreams({ admin: true, page, size: 100 })))
        .some(item => String(item.id) === String(stream.id));
      if (remains) throw new Error('Запрос отправлен, но удаление не подтверждено. Обновите список потоков.');
      navigate('/streams');
    } catch (error_) { setError(error_.message || 'Не удалось удалить поток'); }
    finally { saving.current = false; setBusy(false); }
  }
  return <div className="tm-stream-settings">
    <CreateStream streamId={stream.id} openStreamDetails embedded />
    <section className="tm-panel tm-stream-danger"><h2>Удаление потока</h2>
      <div><div><h3>Удалить поток</h3><p>Удаление потока нельзя отменить. Сначала удалите или перенесите его команды.</p></div><button type="button" className="tm-button tm-stream-danger-button" onClick={openDelete}>Удалить поток</button></div>
    </section>
    {open && <Dialog title={step === 1 ? 'Удалить поток?' : 'Удалить поток навсегда?'} onClose={close}>
      <div className="tm-stream-confirm"><p><strong>{stream.name}</strong></p><p>Шаг {step} из 2</p>
        <p>Это необратимое действие. Данные потока могут быть удалены вместе со связанными записями.</p>
        {checking && <output>Проверяем команды потока…</output>}
        {attached?.length > 0 && <><p>В потоке есть команды. Удалите или перепривяжите их перед удалением потока.</p><ul>{attached.map(team => <li key={team.id}><Link to={`/teamcard/${team.id}`} state={teamNavigation}>{team.name}</Link></li>)}</ul></>}
        {step === 2 && <label>Введите название потока для подтверждения<input autoComplete="off" value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={busy} /></label>}
        {error && <p role="alert" className="tm-stream-action-error">{error}</p>}
        <div className="tm-stream-confirm-actions"><button type="button" className="tm-button tm-button-secondary" onClick={close} disabled={busy}>Отмена</button>
          {step === 1 ? <button type="button" className="tm-button tm-stream-danger-button" disabled={checking || !attached || attached.length > 0} onClick={() => setStep(2)}>Продолжить</button>
            : <button type="button" className="tm-button tm-stream-danger-button" disabled={busy || confirmation !== stream.name} onClick={remove}>{busy ? 'Удаляем…' : 'Удалить навсегда'}</button>}</div>
      </div>
    </Dialog>}
  </div>;
}
