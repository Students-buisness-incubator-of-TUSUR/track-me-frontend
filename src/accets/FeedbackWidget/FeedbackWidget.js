import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Dialog from '../app-shell/Dialog';
import { backendURLSSO } from '../../services/constants';
import './FeedbackWidget.css';

const hiddenRoutes = ['/', '/login', '/register', '/login-recovery', '/login-recovery-2', '/after-login', '/admin', '/superadmin', '/social-registration', '/yandex-registration'];
const empty = { design: '', usability: '', bugs: '', liked: '', disliked: '', improvements: '' };

export default function FeedbackWidget() {
  const location = useLocation();
  const hidden = hiddenRoutes.includes(location.pathname) || location.pathname.startsWith('/ui-preview/');
  const [open, setOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [fields, setFields] = useState(empty);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [user, setUser] = useState(null);
  const [sending, setSending] = useState(false);
  const submitting = useRef(false);
  const formRef = useRef(null);

  useEffect(() => {
    if (hidden) { setOpen(false); return; }
    let active = true;
    fetch(`${backendURLSSO}/api/v1/account/info`, { credentials: 'include', headers: { Accept: 'application/json' } })
      .then(async response => { if (!response.ok) return; const data = await response.json(); if (active) setUser(data); })
      .catch(() => { if (active) setUser(null); });
    return () => { active = false; };
  }, [hidden]);
  useEffect(() => {
    const show = () => { if (!hidden) { setSubmitted(false); setOpen(true); } };
    window.addEventListener('open-feedback', show);
    return () => window.removeEventListener('open-feedback', show);
  }, [hidden]);

  function change(name, value) {
    setFields(previous => ({ ...previous, [name]: value }));
    setErrors(previous => ({ ...previous, [name]: '' }));
    setError('');
  }
  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    const problems = {};
    if (!/^[1-5]$/.test(fields.design)) problems.design = 'Выберите оценку';
    if (!/^[1-5]$/.test(fields.usability)) problems.usability = 'Выберите оценку';
    if (fields.bugs && (!/^\d+$/.test(fields.bugs) || Number(fields.bugs) > 1000000)) problems.bugs = 'Укажите целое число от 0 до 1000000';
    setErrors(problems);
    if (Object.keys(problems).length) {
      formRef.current?.querySelector('[data-invalid="true"] input, input[aria-invalid="true"]')?.focus();
      return;
    }
    submitting.current = true;
    setSending(true);
    setError('');
    try {
      const data = new FormData();
      for (const [key, label] of Object.entries({ design: 'Дизайн сервиса', usability: 'Удобство использования', bugs: 'Количество багов', liked: 'Что понравилось', disliked: 'Что не понравилось', improvements: 'Рекомендации' })) data.append(label, fields[key]);
      if (user) {
        data.append('Username', user.username || '');
        data.append('Почта', user.email || '');
        data.append('ФИО', user.fullName || '');
      }
      const response = await fetch('https://formspree.io/f/xblyydjj', { method: 'POST', body: data, headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error();
      setSubmitted(true);
      setFields(empty);
    } catch {
      setError('Не получилось отправить отзыв. Ответы сохранились — попробуйте ещё раз.');
    } finally { submitting.current = false; setSending(false); }
  }
  if (hidden) return null;
  return <div className="feedback-widget">
    {!open && <button type="button" className="feedback-toggle" onClick={() => { setSubmitted(false); setOpen(true); }}>Обратная связь</button>}
    {open && <Dialog title={submitted ? 'Спасибо за ваш отзыв!' : 'Помогите нам стать лучше'} onClose={() => { if (!submitting.current) setOpen(false); }}>
      {submitted ? <div className="feedback-success" role="status"><p>Мы прочитаем ответы и учтём их в следующих версиях TrackMe.</p><button type="button" className="feedback-submit" onClick={() => setOpen(false)}>Готово</button></div>
        : <form ref={formRef} className="feedback-form" noValidate onSubmit={submit}>
          <p className="feedback-intro">Ответ займёт пару минут. Оценки обязательны, остальное — по желанию.</p>
          {error && <p className="feedback-error" role="alert">{error}</p>}
          {Object.values(errors).some(Boolean) && <p className="feedback-error" role="alert">Проверьте выделенные поля</p>}
          {['design', 'usability'].map(name => <fieldset key={name} className="feedback-rating" disabled={sending} data-invalid={Boolean(errors[name])}><legend>{name === 'design' ? 'Дизайн сервиса' : 'Удобство использования'} *</legend>
            <div>{[1, 2, 3, 4, 5].map(number => <label key={number} className={fields[name] === String(number) ? 'is-selected' : ''}>
              <input type="radio" name={name} value={number} checked={fields[name] === String(number)} onChange={event => change(name, event.target.value)}
                aria-label={String(number)} aria-describedby={errors[name] ? `feedback-${name}-error` : undefined} />{number}</label>)}</div>
            <p><span>1 — плохо</span><span>5 — отлично</span></p>{errors[name] && <small id={`feedback-${name}-error`} className="feedback-error">{errors[name]}</small>}
          </fieldset>)}
          <label className="feedback-field">Количество багов<input type="number" min="0" step="1" max="1000000" value={fields.bugs} onChange={event => change('bugs', event.target.value)} disabled={sending} aria-invalid={Boolean(errors.bugs)} placeholder="0" /></label>
          {errors.bugs && <small className="feedback-error">{errors.bugs}</small>}
          {[['liked', 'Что вам больше всего понравилось?'], ['disliked', 'Что можно улучшить?'], ['improvements', 'Ваши рекомендации']].map(([name, label]) => <label className="feedback-field" key={name}>{label}<textarea value={fields[name]} onChange={event => change(name, event.target.value)} disabled={sending} maxLength={5000} rows="3" /></label>)}
          <div className="feedback-actions"><button type="button" className="feedback-cancel" disabled={sending} onClick={() => setOpen(false)}>Отмена</button><button type="submit" className="feedback-submit" disabled={sending}>{sending ? 'Отправляем…' : 'Отправить отзыв'}</button></div>
        </form>}
    </Dialog>}
  </div>;
}
