import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import AppShell from '../app-shell/AppShell';
import Dialog from '../app-shell/Dialog';
import SelectBox from '../select-box/select-box';
import './TrackerDirectoryPage.css';
import './RegistrationRequestsPage.css';

const roles = { TRACKER: 'Трекер', ADMIN: 'Администратор' };
const sources = { EMAIL: 'по почте', YANDEX: 'через Яндекс' };

function requestDetails(request) {
  const date = request.submittedAt ? new Date(request.submittedAt) : new Date(NaN);
  return [roles[request.requestedRole] || 'Роль не указана',
    Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace(/\.$/, ''),
    sources[request.registrationSource]].filter(Boolean).join(' · ');
}

// The connected adapter maps unlocked, not-yet-activated accounts to requests.
// Callbacks must resolve only after a confirmed operation, or reject on failure.
export default function RegistrationRequestsPage({ requests = null, onApprove, onReject, onUndo, onRetry,
  organizationName = '', embedded = false, role = 'SUPER_ADMIN', allowRejectionReason = true,
  managedRequests = false, loading = false, loadError = '' }) {
  const [roleFilter, setRoleFilter] = useState('');
  const [handled, setHandled] = useState(() => new Set());
  const [rejectedRequest, setRejectedRequest] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [undoRequest, setUndoRequest] = useState(null);
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const mounted = useRef(false);
  const heading = useRef(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!undoRequest) return;
    const timeout = setTimeout(() => setUndoRequest(null), 5000);
    return () => clearTimeout(timeout);
  }, [undoRequest]);

  const available = Array.isArray(requests);
  const pending = available ? requests.filter(request => managedRequests || !handled.has(request.id)) : [];
  const visible = pending.filter(request => !roleFilter || request.requestedRole === roleFilter);
  const filters = [['', 'Все'], ['TRACKER', 'Трекеры'], ['ADMIN', 'Администраторы']];
  const countFor = role => pending.filter(request => !role || request.requestedRole === role).length;

  async function perform(kind, request) {
    const callback = { approve: onApprove, reject: onReject, undo: onUndo, retry: onRetry }[kind];
    if (typeof callback !== 'function' || operation.current) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try {
      const result = kind === 'retry' ? await callback() : kind === 'reject'
        ? await callback(request, reason.trim()) : await callback(request);
      if (result === false || result?.ok === false) throw new Error('Не удалось обработать заявку. Попробуйте ещё раз.');
      if (!mounted.current) return;
      if (kind === 'retry') return;
      if (!managedRequests) setHandled(previous => {
        const next = new Set(previous);
        if (kind === 'undo') next.delete(request.id); else next.add(request.id);
        return next;
      });
      setRejectedRequest(null);
      setReason('');
      setNotice(kind === 'approve' ? 'Заявка подтверждена' : kind === 'reject' ? 'Заявка отклонена' : 'Подтверждение отменено');
      setUndoRequest(kind === 'approve' && typeof onUndo === 'function' ? request : null);
      heading.current?.focus({ preventScroll: true });
    } catch (failure) {
      if (mounted.current) setError(failure?.message || 'Не удалось обработать заявку. Попробуйте ещё раз.');
    } finally {
      operation.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function closeReject() {
    if (operation.current) return;
    setRejectedRequest(null);
    setReason('');
    setError('');
  }

  const Shell = embedded ? Fragment : AppShell;
  return <Shell {...(embedded ? {} : { role, requestCount: available ? pending.length : undefined })}>
    <section className="tm-registration-requests">
      {!embedded && <><div className="tm-registration-heading"><h1>Пользователи</h1>
        <p>{organizationName ? `${organizationName} · заявки, трекеры и администраторы` : 'Заявки, трекеры и администраторы'}</p></div>
      <nav className="tm-directory-tabs" aria-label="Категории пользователей">
        <button type="button" className="is-active" aria-current="page">Заявки{available ? ` · ${pending.length}` : ''}</button>
        <Link to="/list-trackers">Трекеры</Link><Link to="/list-admins">Администраторы</Link>
        <Link to="/list-trackers?tab=locked">Заблокированные</Link>
      </nav></>}
      {available && <>
        <div className="tm-registration-role-filters" role="group" aria-label="Фильтр заявок по роли">
          {filters.map(([value, label]) => <button key={value} type="button" aria-pressed={roleFilter === value}
            className={roleFilter === value ? 'is-active' : ''} onClick={() => setRoleFilter(value)}>{label} · {countFor(value)}</button>)}
        </div>
        <label className="tm-registration-mobile-filter">Роль заявителя<SelectBox value={roleFilter} onChange={event => setRoleFilter(event.target.value)}>
          {filters.map(([value, label]) => <option key={value} value={value}>{label} · {countFor(value)}</option>)}
        </SelectBox></label>
      </>}
      {error && !rejectedRequest && <p role="alert" className="tm-registration-error">{error}</p>}
      {notice && <div className="tm-registration-notice" role="status"><span>{notice}</span>
        {undoRequest && typeof onUndo === 'function' && <button type="button" disabled={busy} onClick={() => perform('undo', undoRequest)}>Отменить</button>}</div>}
      <div className="tm-registration-panel">
        {!available ? <div className="tm-registration-state" role={loadError ? 'alert' : 'status'}><h2>{loading ? 'Загружаем заявки…' : 'Заявки сейчас недоступны'}</h2>
          {!loading && <><p>{loadError || 'Попробуйте позже.'}</p>{typeof onRetry === 'function' && <button type="button" className="tm-button tm-button-secondary" disabled={busy} onClick={() => perform('retry')}>Повторить</button>}</>}</div>
          : <><h2 ref={heading} tabIndex={-1}>Ждут подтверждения <span>{visible.length}</span></h2>
            {!visible.length ? <div className="tm-registration-state"><h3>{pending.length ? 'Нет заявок на эту роль' : 'Заявок пока нет'}</h3>
              <p>{pending.length ? 'Выберите другую роль, чтобы увидеть остальные заявки.' : 'Здесь появятся новые заявки на регистрацию.'}</p></div>
              : <ul className="tm-registration-list">{visible.map(request => {
                const name = request.fullName || request.username || 'Без имени';
                const invalid = !request.id || !roles[request.requestedRole];
                return <li key={request.id}>
                  <div className="tm-registration-copy"><h3>{name}</h3>
                    <p>{[request.email, request.username ? `@${request.username}` : '', request.phoneNumber].filter(Boolean).join(' · ')}</p>
                    <p>{requestDetails(request)}{request.existingOrganizationName && <> · уже работает в «{request.existingOrganizationName}» · добавляет организацию</>}</p>
                  </div>
                  <div className="tm-registration-actions">
                    <button type="button" className="tm-button tm-button-secondary" disabled={busy || invalid || typeof onReject !== 'function'}
                      aria-label={`Отклонить заявку: ${name}`} onClick={() => { setRejectedRequest(request); setReason(''); setError(''); }}>Отклонить</button>
                    <button type="button" className="tm-button tm-button-primary" disabled={busy || invalid || typeof onApprove !== 'function'}
                      aria-label={`Подтвердить заявку: ${name}`} onClick={() => perform('approve', request)}>Подтвердить</button>
                  </div>
                </li>;
              })}</ul>}
            {pending.length > 0 && typeof onApprove !== 'function' && typeof onReject !== 'function' && <p className="tm-registration-unavailable">Действия с заявками временно недоступны.</p>}
          </>}
      </div>
    </section>
    {rejectedRequest && <Dialog title="Отклонить заявку" onClose={closeReject} className="tm-registration-dialog">
      <form onSubmit={event => { event.preventDefault(); perform('reject', rejectedRequest); }}>
        <p>Заявитель: <strong>{rejectedRequest.fullName || rejectedRequest.username || 'Без имени'}</strong></p>
        {allowRejectionReason ? <label>Причина отклонения <span className="tm-registration-optional">(необязательно)</span>
          <textarea value={reason} onChange={event => setReason(event.target.value)} disabled={busy} rows={4} maxLength={2000} /></label> : <p>Аккаунт будет заблокирован и появится во вкладке «Заблокированные».</p>}
        {error && <p className="tm-registration-error" role="alert">{error}</p>}
        <div className="tm-registration-dialog-actions"><button type="button" className="tm-button tm-button-secondary" disabled={busy} onClick={closeReject}>Отмена</button>
          <button type="submit" className="tm-button tm-button-primary" disabled={busy}>{busy ? 'Отклоняем…' : 'Отклонить'}</button></div>
      </form>
    </Dialog>}
  </Shell>;
}
