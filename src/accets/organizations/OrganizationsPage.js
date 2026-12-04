import { Fragment, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import AppShell from '../app-shell/AppShell';
import Dialog from '../app-shell/Dialog';
import SelectBox from '../select-box/select-box';
import OrganizationDeleteDialog from './OrganizationDeleteDialog';
import './OrganizationsPage.css';

// Frontend view model only, NOT an API DTO: id, name, email, phoneNumber,
// registrationStart/registrationEnd (YYYY-MM-DD), active, userCount, pendingRequests.
// The owner supplies verified data and callbacks; this view never fetches or persists organizations.
// Callbacks: onCreate(draft), onUpdate(id, draft), onToggle(id, active); reject to keep
// the draft/status and show an error. The owner must pass refreshed organizations after success.
const blankOrganization = { name: '', email: '', phoneNumber: '', registrationStart: '', registrationEnd: '', active: true };
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const emailValid = value => {
  const parts = value.split('@');
  if (parts.length !== 2 || !parts[0] || /[\s<>]/.test(value)) return false;
  const dot = parts[1].lastIndexOf('.');
  return dot > 0 && dot < parts[1].length - 1;
};
const phoneValue = value => /^[+\d\s().-]+$/.test(value || '') ? value.replace(/[\s().-]/g, '') : '';
const phoneValid = value => /^\+?\d{10,15}$/.test(phoneValue(value));
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const expired = organization => organization.expired === true || (validDate(organization.registrationEnd) && organization.registrationEnd < today());
const isActive = organization => organization.active !== false && !expired(organization);
const dateLabel = value => validDate(value) ? value.split('-').reverse().join('.') : 'Не указан';
const icon = name => `/icons/organization-${name}.svg`;

function Switch({ checked, label, onChange, disabled = false }) {
  return <button className="tm-org-switch" type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={onChange}>
    <img src={icon(checked ? 'toggle-on' : 'toggle-off')} alt="" />
  </button>;
}

export function OrganizationContacts({ organization: contact, onClose }) {
  return <Dialog title="Связаться с организацией" className="tm-org-dialog" onClose={onClose}>
    <p className="tm-org-contact-name">{contact.name}</p><div className="tm-org-contact">
      {emailValid(contact.email || '') ? <a href={`mailto:${encodeURIComponent(contact.email).replace('%40', '@')}`}>{contact.email}</a> : <p>Корректная почта не указана</p>}
      {phoneValid(contact.phoneNumber) ? <a href={`tel:${phoneValue(contact.phoneNumber)}`}>{contact.phoneNumber}</a> : <p>Корректный телефон не указан</p>}
    </div>
  </Dialog>;
}

const draftFor = organization => organization ? Object.fromEntries(Object.keys(blankOrganization).map(key => [key, organization[key] ?? blankOrganization[key]])) : { ...blankOrganization };

function organizationPeriod(organization, apiMode) {
  if (apiMode) return organization.registrationEnd ? dateLabel(organization.registrationEnd) : 'Бессрочно';
  return `${dateLabel(organization.registrationStart)} – ${dateLabel(organization.registrationEnd)}`;
}

function OrganizationRow({ organization, apiMode, onOpen, toggling, onToggle, onContact, onEdit, onStatusChange }) {
  return <tr><td className="tm-org-name">{onOpen ? <button className="tm-org-name-link" onClick={() => onOpen(organization)}>{organization.name}</button> : <Link className="tm-org-name-link" to={`/organizations/${encodeURIComponent(organization.id)}`}>{organization.name}</Link>}{organization.pendingRequests > 0 && <small>{organization.pendingRequests} заявок ждут подтверждения</small>}</td>
          <td><div className="tm-org-status"><Switch checked={isActive(organization)} label={`Изменить статус: ${organization.name}`} disabled={toggling !== null || (!onToggle && !expired(organization))} onChange={() => onStatusChange(organization)} /><span>{isActive(organization) ? 'Активна' : 'Неактивна'}</span></div>{!isActive(organization) && <small>{expired(organization) ? `регистрация закончилась ${dateLabel(organization.registrationEnd)}` : 'выключена вручную'}</small>}{!onToggle && !expired(organization) && <small>Изменение статуса пока недоступно</small>}</td>
          <td className="tm-org-wide">{organizationPeriod(organization, apiMode)}</td>{!apiMode && <><td className="tm-org-wide"><span>{organization.email || 'Почта не указана'}</span><small>{organization.phoneNumber || 'Телефон не указан'}</small></td><td className="tm-org-users"><span className="tm-org-mobile-label">Пользователей: </span>{organization.userCount ?? '—'}</td></>}
          <td><div className="tm-org-actions">{!apiMode && <button className="tm-org-button" onClick={() => onContact(organization)} aria-label={`Связаться: ${organization.name}`}>Связаться</button>}<button className="tm-org-button" onClick={() => onEdit(organization)} aria-label={`Изменить: ${organization.name}`}>Изменить</button></div></td></tr>;
}

function legacyDraftIssues(draft) {
  const issues = {};
  if (!emailValid(draft.email.trim())) issues.email = 'Введите корректную почту';
  if (!phoneValid(draft.phoneNumber.trim())) issues.phoneNumber = 'Введите телефон: от 10 до 15 цифр';
  if (!validDate(draft.registrationStart)) issues.registrationStart = 'Укажите дату начала';
  if (!validDate(draft.registrationEnd)) issues.registrationEnd = 'Укажите дату окончания';
  else if (draft.registrationStart > draft.registrationEnd) issues.registrationEnd = 'Дата окончания не может быть раньше начала';
  else if (draft.active && draft.registrationEnd < today()) issues.registrationEnd = 'Для включения организации продлите период регистрации';
  return issues;
}

function OrganizationEditorActions({ editor, busy, onDelete, setDeleting, closeEditor, callback, saveLabel }) {
  return <div className="tm-org-form-actions">{editor.organization && <span className="tm-org-delete"><button type="button" disabled={busy || !onDelete || editor.organization.id === '00000000-0000-0000-0000-000000000001'} onClick={() => setDeleting(editor.organization)}>Удалить организацию</button>{!onDelete && <small>Удаление пока недоступно</small>}</span>}<div><button className="tm-org-button" type="button" disabled={busy} onClick={closeEditor}>Отмена</button><button className="tm-org-button tm-org-primary" type="submit" disabled={busy || !callback}>{busy ? 'Сохранение…' : saveLabel}</button></div></div>;
}

function OrganizationTable({ apiMode, filtered, query, status, onOpen, toggling, onToggle, onContact, onEdit, onStatusChange }) {
  return <div className="tm-org-panel"><table className={`tm-org-table${apiMode ? ' tm-org-table-api' : ''}`}><caption className="tm-org-sr-only">Список организаций</caption><thead><tr><th>Организация</th><th>Статус</th><th className="tm-org-wide">{apiMode ? 'Срок действия' : 'Период регистрации'}</th>{!apiMode && <><th className="tm-org-wide">Контакты</th><th>Польз.</th></>}<th><span className="tm-org-sr-only">Действия</span></th></tr></thead><tbody>
        {filtered.map(organization => <OrganizationRow key={organization.id} organization={organization} apiMode={apiMode} onOpen={onOpen} toggling={toggling} onToggle={onToggle} onContact={onContact} onEdit={onEdit} onStatusChange={onStatusChange} />)}
      </tbody></table>{filtered.length === 0 && <p className="tm-org-empty">{query || status ? 'Организации не найдены. Измените условия поиска.' : 'Организаций пока нет.'}</p>}</div>;
}

export default function OrganizationsPage({ organizations = null, onCreate, onUpdate, onToggle, onDelete, deletionPreview = false, onOpen,
  embedded = false, initialEditor = null, onEditorClose, apiMode = false }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [editor, setEditor] = useState(initialEditor ? { organization: initialEditor } : null);
  const [draft, setDraft] = useState(() => draftFor(initialEditor));
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const [contact, setContact] = useState(null);
  const [toggleError, setToggleError] = useState('');
  const [toggling, setToggling] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const items = organizations || [];
  const filtered = items.filter(item => item.name?.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru')) &&
    (!status || (status === 'active') === isActive(item)));
  const callback = editor?.organization ? onUpdate : onCreate;

  function openEditor(organization = null, extend = false) {
    setDraft(draftFor(organization));
    setErrors({});
    setSaveError('');
    setEditor({ organization, extend });
  }

  function change(field, value) {
    setDraft(previous => ({ ...previous, [field]: value }));
    setErrors(previous => ({ ...previous, [field]: '' }));
    setSaveError('');
  }

  function validate() {
    const issues = {};
    if (!draft.name.trim()) issues.name = 'Введите название организации';
    else if (draft.name.trim().length > 255) issues.name = 'Название не должно превышать 255 символов';
    else if (items.some(item => item.id !== editor.organization?.id && item.name?.trim().toLocaleLowerCase('ru') === draft.name.trim().toLocaleLowerCase('ru'))) issues.name = 'Организация с таким названием уже есть';
    if (!apiMode) {
      Object.assign(issues, legacyDraftIssues(draft));
    } else if (draft.registrationEnd && !validDate(draft.registrationEnd)) issues.registrationEnd = 'Укажите корректную дату окончания';
    setErrors(issues);
    return Object.keys(issues).length === 0;
  }

  async function save(event) {
    event.preventDefault();
    if (operation.current || !validate() || !callback) return;
    operation.current = true;
    setBusy(true);
    setSaveError('');
    const value = apiMode ? { name: draft.name.trim(), registrationEnd: draft.registrationEnd } : { ...draft, name: draft.name.trim(), email: draft.email.trim(), phoneNumber: draft.phoneNumber.trim() };
    try {
      const result = editor.organization ? await callback(editor.organization.id, value) : await callback(value);
      if (result === false || result?.ok === false) throw new Error('Не удалось сохранить организацию.');
      setEditor(null);
      onEditorClose?.();
    } catch (error) {
      setSaveError(error?.message || 'Не удалось сохранить организацию. Попробуйте ещё раз.');
    } finally { operation.current = false; setBusy(false); }
  }

  function closeEditor() {
    if (operation.current) return;
    setEditor(null);
    onEditorClose?.();
  }

  async function toggle(organization) {
    if (expired(organization)) { openEditor(organization, true); return; }
    if (!onToggle || operation.current) return;
    operation.current = true;
    setToggling(organization.id);
    setToggleError('');
    try {
      const result = await onToggle(organization.id, !isActive(organization));
      if (result === false || result?.ok === false) throw new Error('Не удалось изменить статус организации.');
    }
    catch (error) { setToggleError(error?.message || 'Не удалось изменить статус организации.'); }
    finally { operation.current = false; setToggling(null); }
  }

  function field(name, label, type, hint = '', required = true) {
    const hintId = hint ? `organization-${name}-hint` : undefined;
    const describedBy = errors[name] ? `organization-${name}-error` : hintId;
    return <div className="tm-org-field"><label htmlFor={`organization-${name}`}>{label}{required ? ' *' : ''}</label>
      <input id={`organization-${name}`} type={type} value={draft[name]} required={required} aria-invalid={Boolean(errors[name])}
        aria-describedby={describedBy}
        onChange={event => change(name, event.target.value)} disabled={busy} onBlur={() => { if (!callback) validate(); }} />
      {hint && <small id={`organization-${name}-hint`}>{hint}</small>}
      {errors[name] && <small className="tm-org-error" id={`organization-${name}-error`}>{errors[name]}</small>}
    </div>;
  }

  const Shell = embedded ? Fragment : AppShell;
  const saveLabel = editor?.organization ? 'Сохранить' : 'Создать организацию';
  return <Shell {...(embedded ? {} : { role: 'OVERLORD' })}><section className="tm-organizations">
    {!embedded && <>
    <header className="tm-org-heading"><div><h1>Организации</h1>
      {organizations !== null && <p>Организаций: {items.length} · активных: {items.filter(isActive).length}{items.every(item => typeof item.pendingRequests === 'number') && items.length > 0 ? ` · заявок ждут подтверждения: ${items.reduce((sum, item) => sum + item.pendingRequests, 0)}` : ''}</p>}
    </div><button className="tm-org-button tm-org-primary" onClick={() => openEditor()}><img src={icon('plus')} alt="" />Создать организацию</button></header>
    <div className="tm-org-filters"><label className="tm-org-search"><img src={icon('search')} alt="" /><input type="search" aria-label="Поиск по названию" placeholder="Поиск по названию" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <SelectBox aria-label="Статус организации" value={status} onChange={event => setStatus(event.target.value)}><option value="">Статус: все</option><option value="active">Активные</option><option value="inactive">Неактивные</option></SelectBox></div>
    {organizations === null ? <output className="tm-org-unavailable"><h2>Список организаций пока недоступен</h2><p>Получение и сохранение организаций ещё не подключены. Форму можно посмотреть, но изменения не сохранятся.</p></output>
      : <OrganizationTable apiMode={apiMode} filtered={filtered} query={query} status={status} onOpen={onOpen} toggling={toggling} onToggle={onToggle} onContact={setContact} onEdit={openEditor} onStatusChange={toggle} />}
    {toggleError && <p className="tm-org-error" role="alert">{toggleError}</p>}
    </>}
    {editor && !deleting && <Dialog title={editor.organization ? 'Изменить организацию' : 'Новая организация'} className="tm-org-dialog" onClose={closeEditor}>
      <form onSubmit={save} noValidate>
        {editor.extend && <p className="tm-org-hint">Период регистрации закончился. Чтобы включить организацию, продлите его и включите статус «Активна».</p>}
        {field('name', 'Название организации', 'text', 'Так её увидят пользователи при регистрации')}
        {apiMode ? <>{field('registrationEnd', 'Действует до', 'date', 'Оставьте пустым для бессрочного действия.', false)}{editor.organization && <p className="tm-org-hint">Продление срока не снимает ручную блокировку. После сохранения включите организацию переключателем в списке.</p>}</> : <>
        {field('email', 'Почта для связи', 'email')}{field('phoneNumber', 'Телефон', 'tel')}
        <div className="tm-org-dates">{field('registrationStart', 'Регистрация открыта с', 'date')}{field('registrationEnd', 'по', 'date')}</div>
        <p className="tm-org-hint">После этой даты организация станет неактивной и пропадёт из списка при регистрации. Включить её снова можно, продлив период.</p>
        <div className="tm-org-status"><Switch checked={draft.active} label="Активна — доступна при регистрации" disabled={busy} onChange={() => change('active', !draft.active)} /><span>Активна — доступна при регистрации</span></div>
        </>}
        {!callback && <output className="tm-org-hint">Сохранение пока недоступно. Введённые данные не будут отправлены.</output>}
        {saveError && <p className="tm-org-error" role="alert">{saveError}</p>}
        <OrganizationEditorActions editor={editor} busy={busy} onDelete={onDelete} setDeleting={setDeleting} closeEditor={closeEditor} callback={callback} saveLabel={saveLabel} />
      </form>
    </Dialog>}
    {deleting && <OrganizationDeleteDialog apiMode={apiMode} organization={deleting} onDelete={onDelete} onDeactivate={onToggle ? id => onToggle(id, false) : undefined} preview={deletionPreview} onClose={() => setDeleting(null)} onCompleted={() => { setDeleting(null); closeEditor(); }} />}
    {contact && <OrganizationContacts organization={contact} onClose={() => setContact(null)} />}
  </section></Shell>;
}
