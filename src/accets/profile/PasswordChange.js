import { useRef, useState } from 'react';
import Dialog from '../app-shell/Dialog';
import { backendURLSSO } from '../../services/constants';
import { getCsrfConfigForFetch } from '../../utils/csrf-utils';
export default function PasswordChange({
  username
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({
    oldPassword: '',
    newPassword: '',
    repeated: ''
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [notice, setNotice] = useState('');
  const saving = useRef(false);
  const form = useRef(null);
  function close() {
    if (saving.current) return;
    setOpen(false);
    setValues({
      oldPassword: '',
      newPassword: '',
      repeated: ''
    });
    setError('');
    setErrors({});
    setVisible(false);
  }
  async function submit(event) {
    event.preventDefault();
    if (saving.current) return;
    const problems = {};
    if (!values.oldPassword) problems.oldPassword = 'Введите текущий пароль';
    if (values.newPassword.length < 6) problems.newPassword = 'Не меньше 6 символов';
    if (values.newPassword === values.oldPassword) problems.newPassword = 'Новый пароль должен отличаться от текущего';
    if (!values.repeated || values.repeated !== values.newPassword) problems.repeated = 'Пароли не совпадают';
    setErrors(problems);
    if (Object.keys(problems).length) {
      form.current?.elements.namedItem(Object.keys(problems)[0])?.focus();
      return;
    }
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      // Spring MVC @RequestParam accepts form fields as well as query parameters.
      // Passwords belong only in the HTTPS request body, never in a URL or browser storage.
      const response = await fetch(`${backendURLSSO}/api/v1/account/changePassword`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          ...getCsrfConfigForFetch()
        },
        body: new URLSearchParams({
          oldPassword: values.oldPassword,
          newPassword: values.newPassword
        })
      });
      if (!response.ok) throw new Error(response.status === 401 ? 'Сессия истекла. Войдите ещё раз.' : 'Не удалось изменить пароль. Проверьте текущий пароль и попробуйте ещё раз.');
      if (response.redirected || response.headers?.get('Content-Type')?.toLowerCase().includes('text/html')) {
        throw new Error('Сессия истекла. Войдите ещё раз.');
      }
      setOpen(false);
      setValues({
        oldPassword: '',
        newPassword: '',
        repeated: ''
      });
      setVisible(false);
      setNotice('Пароль изменён');
    } catch (error_) {
      setError(error_.message || 'Не удалось изменить пароль');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  function _renderContent() {
    return notice && <output className="tm-profile-success">{notice}</output>;
  }
  function _renderContent2() {
    return error && <p role="alert" className="tm-profile-field-error">{error}</p>;
  }
  function _renderContent4() {
    return visible ? 'Скрыть пароли' : 'Показать пароли';
  }
  function _renderContent5() {
    return busy ? 'Сохраняем…' : 'Изменить пароль';
  }
  function _renderContent6() {
    return open && <Dialog title="Смена пароля" onClose={close}>
      <form ref={form} className="tm-password-form" onSubmit={submit} noValidate>
        <input type="text" autoComplete="username" value={username} readOnly hidden />
        {_renderContent2()}
        {Object.entries({
          oldPassword: 'Текущий пароль',
          newPassword: 'Новый пароль',
          repeated: 'Повторите новый пароль'
        }).map(([name, label]) => {
          function _renderContent3() {
            return errors[name] && <span id={`password-${name}-error`} className="tm-profile-field-error">{errors[name]}</span>;
          }
          return <label key={name}>{label}
          <input name={name} aria-label={label} type={visible ? 'text' : 'password'} value={values[name]} autoComplete={name === 'oldPassword' ? 'current-password' : 'new-password'} disabled={busy} required aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `password-${name}-error` : undefined} onChange={event => {
              setValues(previous => {
                return {
                  ...previous,
                  [name]: event.target.value
                };
              });
              setErrors(previous => {
                return {
                  ...previous,
                  [name]: ''
                };
              });
              setError('');
            }} />
          {_renderContent3()}
        </label>;
        })}
        <button type="button" className="tm-profile-text-link tm-password-visibility" aria-pressed={visible} onClick={() => {
          return setVisible(value => {
            return !value;
          });
        }}>{_renderContent4()}</button>
        <div className="tm-profile-form-actions"><button type="button" className="tm-profile-button" disabled={busy} onClick={close}>Отмена</button><button type="submit" className="tm-profile-button tm-profile-button-primary" disabled={busy}>{_renderContent5()}</button></div>
      </form>
    </Dialog>;
  }
  return <section className="tm-profile-card tm-profile-login-method">
    <h2>Способы входа</h2><div><div><strong>Имя пользователя и пароль</strong><p>{username}</p></div>
      <button type="button" className="tm-profile-button" onClick={() => {
        setNotice('');
        setOpen(true);
      }}>Сменить пароль</button></div>
    {_renderContent()}
    {_renderContent6()}
  </section>;
}
