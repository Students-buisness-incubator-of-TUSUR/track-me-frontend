import SelectBox from '../select-box/select-box';
import { getPrimaryRole } from '../../utils/user-role';
// accets/report/ReportPage.js
import { useState, useEffect, useCallback, useRef } from "react";
import "./ReportPage.css";

import { ChevronIcon, SortIcon } from "../app-shell/ControlIcons";

import { fetchReportExcel, fetchReports, fetchStreams, fetchTrackers } from "../../services/requests";
import { passiveTeamsLast } from "../../services/passiveTeamsLast";
import { readAllPages } from '../../services/read-all-pages';
import { useGetUserInfo } from "../../services/util";

import Header from "../header/header";
import PropTypes from "prop-types";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTeamEntryState } from '../../utils/team-navigation';
import TrackerSummaryReport from './TrackerSummaryReport';
import WeeklyTeamReports from './WeeklyTeamReports';

export default function ReportPage({ defaultIsActive = true, embedded = false, fixedStreamName = '' }) {
  const teamNavigation = useTeamEntryState();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const streamFromUrl = fixedStreamName || searchParams.get('stream');
  const [reports, setReports] = useState([]);
  const [trackers, setTrackers] = useState([]);
  const [streams, setStreams] = useState([]);
  const [size] = useState(10000);
  const [loading, setLoading] = useState(false);
  const [userRole, setUserRole] = useState('');
  const [sortColumn, setSortColumn] = useState(null);
  const [sortDirection, setSortDirection] = useState('desc');
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [displayPage, setDisplayPage] = useState(0);
  const [reportError, setReportError] = useState('');
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [meetingChooser, setMeetingChooser] = useState(false);
  const [trackerView, setTrackerView] = useState(searchParams.get('view') === 'trackers');
  const requestRef = useRef(0);

  // фильтры
  const [isActive, setIsActive] = useState(() => streamFromUrl || searchParams.get('inactive') === '1' ? false : defaultIsActive);
  const [trackerFilterOpen, setTrackerFilterOpen] = useState(false);
  const [streamFilterOpen, setStreamFilterOpen] = useState(false);
  const [filterTrackers, _setFilterTrackers] = useState(searchParams.get('tracker'));
  const [filterStreams, _setFilterStreams] = useState(streamFromUrl);
  useEffect(() => {
    _setFilterStreams(streamFromUrl);
    if (streamFromUrl) setIsActive(false);
  }, [streamFromUrl]);
  const [trackerSearchQuery, setTrackerSearchQuery] = useState('');
  const setFilterTrackers = (newTracker) => {
    _setFilterTrackers(newTracker);
    setTrackerSearchQuery("");
    setTrackerFilterOpen(false);
    updateUrl('tracker', newTracker);
  }
  const setFilterStreams = (newStreams) => {
    _setFilterStreams(newStreams);
    setStreamFilterOpen(false);
    updateUrl('stream', newStreams);
  }

  function updateUrl(key, value) {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      if (value) next.set(key, value); else next.delete(key);
      return next;
    }, { replace: true });
    setDisplayPage(0);
  }

  function toggleActive() {
    setIsActive(!isActive);
    updateUrl('inactive', isActive ? '1' : '');
  }

  // Определение активного потока
  const isStreamActive = (stream) => {
    const todayDate = new Date().toISOString().split('T')[0];
    return stream.startDate <= todayDate && stream.endDate >= todayDate;
  };

  // Сортировка потоков в фильтре
  const getSortedStreams = (streamsToSort) => {
    const activeStreams = streamsToSort.filter(isStreamActive);
    const inactiveStreams = streamsToSort.filter(s => !isStreamActive(s));

    activeStreams.sort((a, b) => {
      if (a.endDate !== b.endDate) {
        return new Date(b.endDate) - new Date(a.endDate);
      }
      return a.name.localeCompare(b.name);
    });

    inactiveStreams.sort((a, b) => {
      if (a.endDate !== b.endDate) {
        return new Date(b.endDate) - new Date(a.endDate);
      }
      return a.name.localeCompare(b.name);
    });

    return [...activeStreams, ...inactiveStreams];
  };

  // Сортировка отчётов в таблице
  const getSortedReports = (reportsToSort) => {
    const todayDate = new Date().toISOString().split('T')[0];
    let sorted = [...reportsToSort];

    sorted.sort((a, b) => {
      const aActive = a.startDate <= todayDate && a.endDate >= todayDate;
      const bActive = b.startDate <= todayDate && b.endDate >= todayDate;

      if (aActive && !bActive) return -1;
      if (!aActive && bActive) return 1;

      if (aActive && bActive) {
        if (a.endDate !== b.endDate) {
          return new Date(b.endDate) - new Date(a.endDate);
        }
      } else if (!aActive && !bActive) {
        if (a.endDate !== b.endDate) {
          return new Date(b.endDate) - new Date(a.endDate);
        }
      }

        if (a.streamName !== b.streamName) {
          return a.streamName.localeCompare(b.streamName);
        }

        return a.teamCardName.localeCompare(b.teamCardName);
      });

      if (sortColumn) {
        sorted.sort((a, b) => {
          let aVal, bVal;

          if (sortColumn === 'averageTeamGrade') {
            aVal = a.averageTeamGrade === null ? -1 : parseFloat(a.averageTeamGrade);
            bVal = b.averageTeamGrade === null ? -1 : parseFloat(b.averageTeamGrade);
          } else if (sortColumn === 'averageUserGrade') {
            aVal = a.averageUserGrade === null ? -1 : parseFloat(a.averageUserGrade);
            bVal = b.averageUserGrade === null ? -1 : parseFloat(b.averageUserGrade);
          } else if (sortColumn === 'readinessLevel') {
            aVal = a.readinessLevel ? parseInt(a.readinessLevel) : -1;
            bVal = b.readinessLevel ? parseInt(b.readinessLevel) : -1;
          } else if (sortColumn === 'teamCardName') {
            aVal = a.teamCardName || '';
            bVal = b.teamCardName || '';
            if (sortDirection === 'desc') {
              return bVal.localeCompare(aVal);
            } else {
              return aVal.localeCompare(bVal);
            }
          }

          if (sortDirection === 'desc') {
            return bVal - aVal;
          } else {
            return aVal - bVal;
          }
        });
      }

      return passiveTeamsLast(sorted);
    };

  // Обработчик сортировки колонок
  const handleColumnSort = (column) => {
    if (sortColumn === column) {
      if (sortDirection === 'asc') {
        setSortColumn(null);
        setSortDirection('desc');
      } else {
        setSortDirection('asc');
      }
    } else {
      setSortColumn(column);
      setSortDirection('desc');
    }
  };

  const getSortIcon = field => <SortIcon direction={sortColumn === field ? sortDirection : null} />;

  const buildFilters = useCallback(() => {
    const filters = [];
    if (query.trim() && !trackerView) filters.push({ fieldName: 'name', type: 'LIKE', value: query.trim() });
    if (filterTrackers) filters.push({
      fieldName: "username",
      type: "EQ",
      value: filterTrackers,
    });
    if (filterStreams) filters.push({
      fieldName: "streams.name",
      type: "EQ",
      value: filterStreams,
    });
    if (isActive) {
      const todayDate = new Date().toISOString().split('T')[0];
      filters.push({
        fieldName: "streams.startDate",
        type: "LTE",
        value: todayDate,
      }, {
        fieldName: "streams.endDate",
        type: "GTE",
        value: todayDate,
      });
    }
    return filters;
  }, [filterTrackers, filterStreams, isActive, query, trackerView]);

  const handleExportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const response = await fetchReportExcel({ filters: buildFilters() });
      if (!response.ok) throw new Error(`Ошибка HTTP: ${response.status}`);

      const disposition = response.headers.get("Content-Disposition");
      let filename = "отчёт-по-командам.xlsx";
      if (disposition) {
        const match = disposition.match(/filename\*=UTF-8''(.+)/);
        if (match) {
          filename = decodeURIComponent(match[1]);
        }
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 75);
    } catch (error) {
      console.error("Ошибка выгрузки отчёта", error);
      setExportError('Не удалось выгрузить отчёт. Попробуйте ещё раз.');
    } finally {
      setExporting(false);
    }
  };

  const loadReports = useCallback(async () => {
    const request = ++requestRef.current;
    setLoading(true);
    setReportError('');
    try {
      const content = await readAllPages(nextPage => fetchReports({ page: nextPage, size, filters: buildFilters() }));
      if (request === requestRef.current) {
        setReports(content);
        setDisplayPage(0);
      }
    } catch (error) {
      console.error("Ошибка загрузки отчётов", error);
      if (request === requestRef.current) {
        setReports([]);
        setReportError('Не удалось загрузить отчёт. Попробуйте ещё раз.');
      }
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [size, buildFilters]);

  const loadStreams = useCallback(async () => {
    try {
      const content = await readAllPages(nextPage => fetchStreams({ page: nextPage, size }));
      setStreams(content);
    } catch (error) {
      console.error("Ошибка загрузки отчётов", error);
    }
  }, [size]);

  const loadTrackers = useCallback(async () => {
    try {
      const content = await readAllPages(nextPage => fetchTrackers({ page: nextPage, size }));
      setTrackers(content);
    } catch (error) {
      console.error("Ошибка загрузки отчётов", error);
    }
  }, [size]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  useEffect(() => { loadStreams(); loadTrackers(); }, [loadStreams, loadTrackers]);

  const user = useGetUserInfo();
  useEffect(() => {
    setUserRole(getPrimaryRole(user?.roles));
  }, [user]);

  const reportUsernames = reports.map((report) => report.username);
  const sortedReports = getSortedReports(reports);
  const visibleReports = sortedReports.slice(displayPage * 16, (displayPage + 1) * 16);
  const gradedReports = reports.filter(item => item.averageTeamGrade != null && Number.isFinite(Number(item.averageTeamGrade)));
  const average = gradedReports.length ? (gradedReports.reduce((sum, item) => sum + Number(item.averageTeamGrade), 0) / gradedReports.length).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) : '—';
  const selectedStream = streams.find(stream => stream.name === filterStreams);
  return (
    <div className={`Report${embedded ? ' tm-report-embedded' : ''}`}>
      {!embedded && <Header userRole={userRole}></Header>}

      {/* Контент */}
      <main className="Report-main">
        <div className="report-page-heading"><div>{embedded ? <h2>Отчёт по командам</h2> : <h1>Отчёты</h1>}<p>Встречи и оценки команд</p></div>
          {!trackerView && <button className="report-btn" onClick={handleExportExcel} disabled={exporting}>{exporting ? 'Выгружаем…' : 'Выгрузить отчет'}</button>}
        </div>
        <div className="report-view-tabs" aria-label="Разделы отчётности">
          <button type="button" className={!meetingChooser && !trackerView ? 'is-active' : ''} onClick={() => { setMeetingChooser(false); setTrackerView(false); setQuery(''); setSearchParams(previous => { const next = new URLSearchParams(previous); next.delete('view'); next.delete('q'); return next; }, { replace: true }); }}>По командам</button>
          <button type="button" className={trackerView ? 'is-active' : ''} onClick={() => { setMeetingChooser(false); setTrackerView(true); setQuery(''); setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('view', 'trackers'); next.delete('q'); return next; }, { replace: true }); }}>По трекерам</button>
          <button type="button" className={meetingChooser ? 'is-active' : ''} onClick={() => { setTrackerView(false); setMeetingChooser(true); }}>По встречам</button>
        </div>
        {!embedded && (userRole === 'ADMIN' || userRole === 'SUPER_ADMIN') && <WeeklyTeamReports />}
        {exportError && <div className="report-feedback" role="alert">{exportError}<button type="button" onClick={handleExportExcel}>Повторить</button></div>}
        {meetingChooser ? <section className="report-stream-picker"><h2>Встречи потока</h2>
          <label>Выберите поток<SelectBox value={filterStreams || ''} onChange={event => setFilterStreams(event.target.value || null)}><option value="">Выберите поток</option>
            {getSortedStreams(streams).map(stream => <option key={stream.id || stream.name} value={stream.name}>{stream.name}</option>)}
          </SelectBox></label>
          {selectedStream?.id && <button type="button" className="report-btn" onClick={() => navigate(`/report/${selectedStream.id}`, { state: teamNavigation })}>Открыть отчёт по встречам</button>}
        </section> : <>
        <div className="report-header">
          <label className="report-team-search"><span className="report-sr-only">{trackerView ? 'Поиск по трекеру' : 'Поиск по команде'}</span><input type="search" value={query} placeholder={trackerView ? 'Поиск по трекеру' : 'Поиск по команде'}
            onChange={event => { setQuery(event.target.value); updateUrl('q', event.target.value); }} /></label>

          {/* фильтры */}
          <div className="report-filters">
            <button
              data-testid="button-isactive"
              className="report-page_btn-isactive"
              onClick={toggleActive}
            >
              <input
                id="isActive"
                type="checkbox"
                checked={!isActive}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleActive();
                }}
              />
              <label>Показывать неактивные</label>
            </button>
           <div className="report-dropdown1">
  <button
    data-testid="trackers-btn"
    className={`report-dropdown-btn ${trackerFilterOpen ? 'open' : ''}`} aria-expanded={trackerFilterOpen}
    onClick={() => setTrackerFilterOpen(!trackerFilterOpen)}
  >
    Трекеры
    <span className="report-dropdown-icon1">
  <ChevronIcon expanded={trackerFilterOpen} className="report-dropdown-icon-img" />
</span>

  </button>
  {trackerFilterOpen && (
    <div data-testid="trackers-dropdown-menu" className="report-dropdown-menu">
      <input
        type="text"
        placeholder="Поиск по имени или логину..."
        className="report-dropdown-item report-search-input"
        value={trackerSearchQuery}
        onChange={(e) => setTrackerSearchQuery(e.target.value)}
      />
      <button
        key={0}
        className="report-dropdown-item"
        onClick={() => setFilterTrackers(null)}
      >—</button>
      {trackers.filter((tracker) => {
        const query = trackerSearchQuery.toLowerCase();
        return reportUsernames.includes(tracker.username) && (
          tracker.fullName.toLowerCase().includes(query) ||
          tracker.username.toLowerCase().includes(query)
        );
      }).map((t, i) => (
        <button
          key={i}
          className="report-dropdown-item"
          onClick={() => setFilterTrackers(t.username)}
        >{`${t.fullName} (${t.username})`}</button>
      ))}
    </div>
  )}
</div>

<div className="report-dropdown2">
  <button
    className={`report-dropdown-btn ${streamFilterOpen ? 'open' : ''}`} aria-expanded={streamFilterOpen}
    onClick={() => setStreamFilterOpen(!streamFilterOpen)}
  >
    Потоки
    <span className="report-dropdown-icon2">
  <ChevronIcon expanded={streamFilterOpen} className="report-dropdown-icon-img" />
</span>

  </button>
  {streamFilterOpen && (
    <div data-testid="streams-dropdown-menu" className="report-dropdown-menu">
      <button
        key={0}
        className="report-dropdown-item"
        onClick={() => setFilterStreams(null)}
      >—</button>
      {getSortedStreams(streams).map((t, i) => (
        <button
          key={i}
          className={`report-dropdown-item ${isStreamActive(t) ? 'active-stream' : ''}`}
          onClick={() => setFilterStreams(t.name)}
        >
          {isStreamActive(t) && <span className="active-stream-dot"></span>}
          {t.name}
        </button>
      ))}
    </div>
  )}
</div>

          </div>
        </div>

        {trackerView ? <TrackerSummaryReport reports={reports} trackers={trackers} query={query} loading={loading} error={reportError} onRetry={loadReports} /> : <>
        {!loading && !reportError && <div className="report-stat-grid" aria-label="Показатели отчёта">
          <article><span>Команд в выборке</span><strong>{reports.length}</strong></article>
          <article><span>Средняя оценка команд</span><strong>{average}</strong></article>
          <article><span>Встречи факт / план</span><strong>{reports.reduce((sum, item) => sum + (Number(item.meetingsCountFact) || 0), 0)} / {reports.reduce((sum, item) => sum + (Number(item.meetingsCountPlan) || 0), 0)}</strong></article>
          <article><span>Оценка ниже 0,5</span><strong>{gradedReports.filter(item => Number(item.averageTeamGrade) < 0.5).length}</strong></article>
        </div>}

        {/* таблица */}
        <div className="report-table-container">
          <h2>Команды <span>{reports.length}</span></h2>
          <table className="report-table">
            <thead>
              <tr>
                <th>№</th>
                <th>Название потока</th>
                <th>Сроки потока</th>
                <th aria-sort={sortColumn === 'teamCardName' ? sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'} className="sortable">
                  <button type="button" className="mrep-sort-button" onClick={() => handleColumnSort('teamCardName')}><span>Название команды</span>{getSortIcon('teamCardName')}</button>
                </th>
                <th>Имя трекера</th>
                <th aria-sort={sortColumn === 'averageTeamGrade' ? sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'} className="sortable">
                  <button type="button" className="mrep-sort-button" onClick={() => handleColumnSort('averageTeamGrade')}><span>Средняя оценка команды</span>{getSortIcon('averageTeamGrade')}</button>
                </th>
                <th aria-sort={sortColumn === 'averageUserGrade' ? sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'} className="sortable">
                  <button type="button" className="mrep-sort-button" onClick={() => handleColumnSort('averageUserGrade')}><span>Средняя оценка трекера</span>{getSortIcon('averageUserGrade')}</button>
                </th>
                <th>Трекшн-митинги (факт/план)</th>
                <th>Рынки НТИ</th>
                <th aria-sort={sortColumn === 'readinessLevel' ? sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'} className="sortable">
                  <button type="button" className="mrep-sort-button" onClick={() => handleColumnSort('readinessLevel')}><span>Уровень TRL</span>{getSortIcon('readinessLevel')}</button>
                </th>
              </tr>
            </thead>
            <tbody>
  {loading && (
    <tr>
      <td colSpan="10">Загрузка...</td>
    </tr>
  )}

  {!loading && reportError && <tr><td colSpan="10"><div className="report-table-state" role="alert"><p>{reportError}</p><button type="button" className="report-btn" onClick={loadReports}>Повторить</button></div></td></tr>}
  {!loading && !reportError && reports.length === 0 && (
    <tr>
      <td colSpan="10">Нет данных</td>
    </tr>
  )}

  {!loading &&
    visibleReports.map((item, index) => {
      const todayDate = new Date().toISOString().split('T')[0];
      const itemIsActive = item.startDate <= todayDate && item.endDate >= todayDate;
      return (
        <tr key={index} className={!isActive && itemIsActive ? 'active-row' : ''}>
          <td data-label="№">{index + 1 + displayPage * 16}</td>

          <td data-label="Поток"
            style={{ cursor: 'pointer', color: '#843AEB', textDecoration: 'underline' }}
            onClick={() => navigate(`/report/${item.streamId}`, { state: teamNavigation })}
          >
            {item.streamName}
          </td>

          <td data-label="Сроки потока">
            {item.startDate} – {item.endDate}
          </td>

          <td data-label="Команда"
            style={{ cursor: 'pointer', color: '#843AEB', textDecoration: 'underline' }}
            onClick={() => navigate(`/teamcard/${item.teamId}`, { state: teamNavigation })}
          >
            {item.teamCardName}{item.passive ? ' (отчислена)' : ''}
          </td>

          <td data-label="Трекер">{`${trackers?.find((tracker) => tracker.username === item.username)?.fullName || item.username || '—'} (${item.username || '—'})`}</td>

          <td data-label="Оценка команды">{item.averageTeamGrade ?? "—"}</td>

          <td data-label="Оценка трекера">{item.averageUserGrade ?? "—"}</td>

          <td data-label="Встречи факт / план">
            {item.meetingsCountFact}/{item.meetingsCountPlan}
          </td>

          <td data-label="Рынки НТИ">{(item.ntiMarkets || []).join(", ")}</td>

          <td data-label="TRL">{item.readinessLevel}</td>
        </tr>
      );
    })}
</tbody>

          </table>
          {!loading && !reportError && reports.length > 0 && <div className="report-pagination"><span>Показаны {displayPage * 16 + 1}–{Math.min((displayPage + 1) * 16, reports.length)} из {reports.length}</span>
            <div><button type="button" disabled={displayPage === 0} onClick={() => setDisplayPage(value => value - 1)}>Назад</button><span>{displayPage + 1}</span>
              <button type="button" disabled={(displayPage + 1) * 16 >= reports.length} onClick={() => setDisplayPage(value => value + 1)}>Далее</button></div></div>}
        </div>
        </>}
        </>}
      </main>
    </div>
  );
}

ReportPage.propTypes = {
  defaultIsActive: PropTypes.bool,
  embedded: PropTypes.bool,
  fixedStreamName: PropTypes.string,
};
