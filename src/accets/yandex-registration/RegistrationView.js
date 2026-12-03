import React, { useRef } from 'react';
import { agreement } from './agreement';
const consentLabels = {
  licenseAccepted: 'Принимаю условия лицензионного соглашения',
  policyAccepted: 'Подтверждаю ознакомление с политикой обработки персональных данных',
  consent: 'Даю согласие на обработку персональных данных'
};
function Brand() {
  return <a className="registration-brand" href="/" aria-label="TrackMe — главная">
        <img src="/icons/trackme-mark.svg" width="28" height="32" alt="" /><span>TrackMe</span>
    </a>;
}
function FieldError({
  name,
  children
}) {
  return children ? <p className="field-error" id={`${name}-error`}><span aria-hidden="true">ⓘ</span> {children}</p> : null;
}
export default function RegistrationView({
  profile,
  sso,
  values,
  errors,
  busy,
  message,
  registered,
  onChange,
  onBlur,
  onSubmit,
  organizations = [],
  organizationsLoading = false,
  organizationsError = '',
  onRetryOrganizations
}) {
  const dialog = useRef(null);
  const provider = profile?.provider === 'google' ? 'Google' : 'Яндекс';
  const openLicense = () => {
    return dialog.current.showModal();
  };
  const closeLicense = () => {
    return dialog.current.close();
  };
  const consentError = ['licenseAccepted', 'policyAccepted', 'consent'].some(key => {
    return errors[key];
  });
  const canSubmit = values.username.length >= 6 && ['TRACKER', 'ADMIN'].includes(values.role) && !organizationsLoading && !organizationsError && organizations.some(item => {
    return item.id === values.organizationId;
  }) && values.licenseAccepted && values.policyAccepted && values.consent && !Object.values(errors).some(Boolean);
  const loginUri = sso ? `${sso}/client/login` : '/';
  function acceptLicense() {
    onChange({
      target: {
        name: 'licenseAccepted',
        type: 'checkbox',
        checked: true
      }
    });
    closeLicense();
  }
  function _renderContent() {
    return message && <output className="registration-notice">{message}</output>;
  }
  function _renderContent2() {
    return !profile && !message && <output className="registration-notice">Загрузка…</output>;
  }
  function _renderContent3() {
    return profile && !profile.pending && !message && <p className="registration-notice">Сначала подтвердите вход через Google или Яндекс или начните вход повторно: срок регистрации — 10 минут.</p>;
  }
  function _renderContent4() {
    return !errors.username && <p className="field-hint" id="username-hint">Без @. Латиница, цифры, точка, дефис или подчёркивание, от 6 символов</p>;
  }
  function _renderContent5() {
    return profile.phoneNumber ? `Взяли из ${provider} ID. Если номер другой — исправьте` : 'Необязательно. Укажите номер для связи';
  }
  function _renderContent6() {
    return !errors.phoneNumber && <p className="field-hint" id="phone-hint">{_renderContent5()}</p>;
  }
  function _renderContent7() {
    return !errors.role && <p className="field-hint" id="role-hint">Роль подтвердит администратор программы</p>;
  }
  function _renderContent8() {
    function _getVariant() {
      return !organizations.length ? <p className="field-hint">Нет организаций, доступных для регистрации.</p> : null;
    }
    function _getVariant2() {
      return organizationsError ? <><p className="field-error" role="alert">{organizationsError}</p><button type="button" className="license-link" onClick={onRetryOrganizations}>Повторить загрузку организаций</button></> : _getVariant();
    }
    return organizationsLoading ? <output className="field-hint">Загрузка организаций…</output> : _getVariant2();
  }
  function _renderContent1() {
    return consentError && <FieldError name="consents">Отметьте все три пункта, чтобы продолжить</FieldError>;
  }
  function _renderContent10() {
    return busy ? 'Отправка…' : 'Завершить регистрацию';
  }
  function _renderContent11() {
    return profile?.pending && <>
                    <p className="registration-intro">Вы вошли через {provider} как <strong>{profile.email}</strong>.<br />Осталось указать данные для TrackMe.</p>
                    <form onSubmit={onSubmit} noValidate aria-label="Регистрация">
                        <div className="registration-field">
                            <label htmlFor="yandex-username">Имя пользователя в Telegram</label>
                            <div className="username-input"><span aria-hidden="true">@</span><input id="yandex-username" name="username" placeholder="username" autoComplete="username" value={values.username} onChange={onChange} onBlur={onBlur} required minLength={6} maxLength={100} aria-invalid={Boolean(errors.username)} aria-describedby={errors.username ? 'username-error' : 'username-hint'} /></div>
                            <FieldError name="username">{errors.username}</FieldError>
                            {_renderContent4()}
                        </div>
                        <div className="registration-field">
                            <label htmlFor="social-phone">Телефон</label>
                            <input id="social-phone" name="phoneNumber" type="tel" autoComplete="tel" placeholder="+7 913 123-45-67" value={values.phoneNumber} onChange={onChange} onBlur={onBlur} aria-invalid={Boolean(errors.phoneNumber)} aria-describedby={errors.phoneNumber ? 'phoneNumber-error' : 'phone-hint'} />
                            <FieldError name="phoneNumber">{errors.phoneNumber}</FieldError>
                            {_renderContent6()}
                        </div>
                        <div className="registration-field role-field">
                            <label htmlFor="yandex-role">Роль</label>
                            <div className="select-input"><select id="yandex-role" name="role" value={values.role} onChange={onChange} onBlur={onBlur} required aria-invalid={Boolean(errors.role)} aria-describedby={errors.role ? 'role-error' : 'role-hint'}>
                                <option value="">Выберите роль</option><option value="TRACKER">Трекер</option><option value="ADMIN">Администратор</option>
                            </select><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg></div>
                            <FieldError name="role">{errors.role}</FieldError>
                            {_renderContent7()}
                        </div>
                        <div className="registration-field">
                            <label htmlFor="social-organization">Организация</label>
                            <div className="select-input"><select id="social-organization" name="organizationId" value={values.organizationId} onChange={onChange} onBlur={onBlur} required disabled={organizationsLoading || Boolean(organizationsError) || !organizations.length || busy} aria-invalid={Boolean(errors.organizationId)} aria-describedby={errors.organizationId ? 'organizationId-error' : 'organization-hint'}>
                                <option value="">Выберите организацию</option>
                                {organizations.map(item => {
                return <option key={item.id} value={item.id}>{item.name}</option>;
              })}
                            </select><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg></div>
                            <FieldError name="organizationId">{errors.organizationId}</FieldError>
                            <div id="organization-hint" aria-live="polite">
                                {_renderContent8()}
                            </div>
                        </div>
                        <div className="registration-consents">
                            {Object.entries(consentLabels).map(([name, label]) => {
            function _renderContent9() {
              return name === 'policyAccepted' && ' (раздел лицензионного соглашения)';
            }
            function _renderContent0() {
              return name === 'licenseAccepted' ? <span><label htmlFor={`social-${name}`}>Принимаю условия </label><button type="button" className="license-link" onClick={openLicense}>лицензионного соглашения</button></span> : <label htmlFor={`social-${name}`}>{label}{_renderContent9()}</label>;
            }
            return <div className="consent-row" key={name}>
                                <input id={`social-${name}`} type="checkbox" name={name} checked={values[name]} onChange={onChange} required aria-label={label} aria-invalid={Boolean(errors[name])} aria-describedby={consentError ? 'consents-error' : undefined} />
                                {_renderContent0()}
                            </div>;
          })}
                            {_renderContent1()}
                        </div>
                        <button className="registration-primary" type="submit" disabled={busy || !canSubmit}>{_renderContent10()}</button>
                        <p className="registration-note">Войти через {provider} можно будет после того, как администратор подтвердит аккаунт.</p>
                    </form>
                    <div className="registration-divider"><span>или</span></div>
                    <details className="existing-account"><summary>У меня уже есть аккаунт TrackMe<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg></summary><p>Войдите в существующий аккаунт с помощью логина и пароля. Повторная регистрация не требуется.</p></details>
                    <a className="return-login" href={loginUri}>Войти по имени пользователя и паролю</a>
                </>;
  }
  function _renderContent12() {
    return registered ? <>
                <svg className="success-icon" viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="29" /><path d="m18 32 9 9 19-20" /></svg>
                <h1>Заявка принята</h1>
                <p className="registration-intro">Вы зарегистрированы с почтой <strong>{profile?.email}</strong>.</p>
                <section className="next-steps" aria-labelledby="next-steps-title">
                    <h2 id="next-steps-title">Что дальше</h2>
                    <ol><li>Администратор программы проверит заявку и подтвердит роль.</li><li>После активации аккаунта вы сможете войти через {provider}.</li></ol>
                </section>
                <a className="return-login" href="/">Вернуться на страницу входа</a>
            </> : <>
                <h1>Завершите регистрацию</h1>
                {_renderContent()}
                {_renderContent2()}
                {_renderContent3()}
                {_renderContent11()}
            </>;
  }
  return <div className="yandex-registration">
        <Brand />
        <main className={registered ? 'registration-card registration-success' : 'registration-card'}>
            {_renderContent12()}
        </main>
        <dialog className="registration-license" ref={dialog} aria-labelledby="yandex-license-title">
            <header><h2 id="yandex-license-title">Лицензионное соглашение</h2><button type="button" className="license-close" aria-label="Закрыть соглашение" onClick={closeLicense}>×</button></header>
            <div className="license-full-text">{agreement.map(paragraph => {
          return <p key={paragraph}>{paragraph}</p>;
        })}</div>
            <footer><button type="button" className="license-dismiss" onClick={closeLicense}>Закрыть</button><button type="button" className="license-accept" onClick={acceptLicense}>Принимаю условия</button></footer>
        </dialog>
    </div>;
}
