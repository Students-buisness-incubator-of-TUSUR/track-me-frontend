import SelectBox from '../select-box/select-box';
import './RegistrationRequestsPage.css';

export default function RoleFilter({ label, mobileLabel, filters, value, onChange, countFor }) {
  const options = filters.map(([key, title]) => [key, `${title} · ${countFor(key)}`]);
  return <>
    <fieldset className="tm-registration-role-filters" aria-label={label}>
      {options.map(([key, text]) => <button key={key} type="button" aria-pressed={value === key}
        className={value === key ? 'is-active' : ''} onClick={() => onChange(key)}>{text}</button>)}
    </fieldset>
    <label className="tm-registration-mobile-filter">{mobileLabel}
      <SelectBox value={value} onChange={event => onChange(event.target.value)}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </SelectBox>
    </label>
  </>;
}
