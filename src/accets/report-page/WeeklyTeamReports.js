import React, { useEffect, useRef, useState } from "react";
import { backendURLBackend } from "../../services/constants";
import SelectBox from '../select-box/select-box';
import { ChevronIcon } from '../app-shell/ControlIcons';

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const reports = [
  { type: "low-grade", label: "Низкий рейтинг" },
  { type: "missed-meetings", label: "Пропущенные встречи" },
];

export default function WeeklyTeamReports() {
  const [period, setPeriod] = useState("CURRENT");
  const [loadingReport, setLoadingReport] = useState(null);
  const [notice, setNotice] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = event => {
      if (event.type === 'keydown') {
        if (event.key !== 'Escape') return;
        trigger.current?.focus({ preventScroll: true });
      } else if (menu.current?.contains(event.target)) return;
      setMenuOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', dismiss);
    };
  }, [menuOpen]);

  async function downloadReport(type) {
    setMenuOpen(false);
    trigger.current?.focus({ preventScroll: true });
    setLoadingReport(type);
    setNotice(null);

    try {
      const response = await fetch(
        `${backendURLBackend}/api/v1/admin/reports/${type}?${new URLSearchParams({ period })}`,
        { credentials: "include", headers: { Accept: `${XLSX}, application/problem+json` } }
      );

      if (response.status === 204) {
        setNotice({ text: "За выбранную неделю список пуст." });
        return;
      }
      if (response.status === 404 && period === "PREVIOUS") {
        setNotice({ text: "Отчёт за прошлую неделю ещё не сохранён." });
        return;
      }
      if (!response.ok || response.headers.get("Content-Type")?.toLowerCase().split(";")[0].trim() !== XLSX) {
        setNotice({ error: true, text: "Не удалось скачать отчёт. Попробуйте ещё раз." });
        return;
      }

      const file = await response.blob();
      if (file.size === 0) {
        setNotice({ text: "За выбранную неделю список пуст." });
        return;
      }

      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      const label = reports.find(report => report.type === type).label.toLowerCase();
      const week = period === "CURRENT" ? "текущая неделя" : "прошлая неделя";
      link.download = `Сводка ${label} — ${week}.xlsx`;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      setNotice({ error: true, text: "Не удалось скачать отчёт. Попробуйте ещё раз." });
    } finally {
      setLoadingReport(null);
    }
  }

  return (
    <section className="weekly-team-reports" aria-label="Еженедельные отчёты по командам">
      <h2>Еженедельные сводки</h2>
      <p>По всем доступным потокам, независимо от фильтров таблицы.</p>
      <div className="weekly-team-reports__controls">
        <label className="weekly-team-reports__period">
          <span>Период</span>
          <SelectBox value={period} disabled={Boolean(loadingReport)} onChange={(event) => {
            setPeriod(event.target.value);
            setNotice(null);
          }}>
            <option value="CURRENT">Текущая неделя</option>
            <option value="PREVIOUS">Прошлая неделя</option>
          </SelectBox>
        </label>
        <div className="weekly-team-reports__download" ref={menu} onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
        }}>
          <button ref={trigger} type="button" className="report-btn" aria-expanded={menuOpen}
            disabled={Boolean(loadingReport)} onClick={() => setMenuOpen(open => !open)}>
            {loadingReport ? 'Скачиваем…' : 'Скачать сводку'}<ChevronIcon expanded={menuOpen} />
          </button>
          {menuOpen && <fieldset className="weekly-team-reports__menu" aria-label="Тип сводки">
            {reports.map(({ type, label }) => <button key={type} type="button" onClick={() => { void downloadReport(type); }}>
              <span>{label}</span><span className="weekly-team-reports__format" aria-hidden="true">CSV</span>
            </button>)}
          </fieldset>}
        </div>
      </div>
      {loadingReport && <output className="weekly-team-reports__notice">Формируем отчёт…</output>}
      {notice?.error && <p className="weekly-team-reports__notice weekly-team-reports__error" role="alert">{notice.text}</p>}
      {notice && !notice.error && <output className="weekly-team-reports__notice">{notice.text}</output>}
    </section>
  );
}
