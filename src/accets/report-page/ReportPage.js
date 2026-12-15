import SelectBox from '../select-box/select-box';
import { getPrimaryRole } from '../../utils/user-role';
// accets/report/ReportPage.js
import { useContext, useState, useEffect, useCallback, useRef } from "react";
import OrganizationWorkspaceContext, { useWorkspaceRole } from '../organizations/OrganizationWorkspaceContext';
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
export default function ReportPage({
  defaultIsActive = true,
  embedded = false,
  fixedStreamName = ''
}) {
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
  const [isActive, setIsActive] = useState(() => {
    return streamFromUrl || searchParams.get('inactive') === '1' ? false : defaultIsActive;
  });
  const [trackerFilterOpen, setTrackerFilterOpen] = useState(false);
  const [streamFilterOpen, setStreamFilterOpen] = useState(false);
  const [filterTrackers, setFilterTrackers] = useState(searchParams.get('tracker'));
  const [filterStreams, setFilterStreams] = useState(streamFromUrl);
  useEffect(() => {
    setFilterStreams(streamFromUrl);
    if (streamFromUrl) setIsActive(false);
  }, [streamFromUrl]);
  const [trackerSearchQuery, setTrackerSearchQuery] = useState('');
  const selectTrackerFilter = newTracker => {
    setFilterTrackers(newTracker);
    setTrackerSearchQuery("");
    setTrackerFilterOpen(false);
    updateUrl('tracker', newTracker);
  };
  const selectStreamFilter = newStreams => {
    setFilterStreams(newStreams);
    setStreamFilterOpen(false);
    updateUrl('stream', newStreams);
  };
  function updateUrl(key, value) {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      if (value) next.set(key, value);else next.delete(key);
      return next;
    }, {
      replace: true
    });
    setDisplayPage(0);
  }
  function toggleActive() {
    setIsActive(!isActive);
    updateUrl('inactive', isActive ? '1' : '');
  }

  // Определение активного потока
  const isStreamActive = stream => {
    const todayDate = new Date().toISOString().split('T')[0];
    return stream.startDate <= todayDate && stream.endDate >= todayDate;
  };

  // Сортировка потоков в фильтре
  const getSortedStreams = streamsToSort => {
    const activeStreams = streamsToSort.filter(isStreamActive);
    const inactiveStreams = streamsToSort.filter(s => {
      return !isStreamActive(s);
    });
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
  const getSortedReports = reportsToSort => {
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
      const sortValue = row => {
        if (sortColumn === 'teamCardName') return row.teamCardName || '';
        if (sortColumn === 'readinessLevel') return row.readinessLevel ? Number.parseInt(row.readinessLevel, 10) : -1;
        return row[sortColumn] === null ? -1 : Number.parseFloat(row[sortColumn]);
      };
      sorted.sort((a, b) => {
        const aVal = sortValue(a);
        const bVal = sortValue(b);
        const comparison = sortColumn === 'teamCardName' ? aVal.localeCompare(bVal) : aVal - bVal;
        return sortDirection === 'desc' ? -comparison : comparison;
      });
    }
    return passiveTeamsLast(sorted);
  };

  // Обработчик сортировки колонок
  const handleColumnSort = column => {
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
  const getSortIcon = field => {
    return <SortIcon direction={sortColumn === field ? sortDirection : null} />;
  };
  const buildFilters = useCallback(() => {
    const filters = [];
    if (query.trim() && !trackerView) filters.push({
      fieldName: 'name',
      type: 'LIKE',
      value: query.trim()
    });
    if (filterTrackers) filters.push({
      fieldName: "username",
      type: "EQ",
      value: filterTrackers
    });
    if (filterStreams) filters.push({
      fieldName: "streams.name",
      type: "EQ",
      value: filterStreams
    });
    if (isActive) {
      const todayDate = new Date().toISOString().split('T')[0];
      filters.push({
        fieldName: "streams.startDate",
        type: "LTE",
        value: todayDate
      }, {
        fieldName: "streams.endDate",
        type: "GTE",
        value: todayDate
      });
    }
    return filters;
  }, [filterTrackers, filterStreams, isActive, query, trackerView]);
  const handleExportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const response = await fetchReportExcel({
        filters: buildFilters()
      });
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
      setTimeout(() => {
        return URL.revokeObjectURL(url);
      }, 75);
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
      const content = await readAllPages(nextPage => {
        return fetchReports({
          page: nextPage,
          size,
          filters: buildFilters()
        });
      });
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
      const content = await readAllPages(nextPage => {
        return fetchStreams({
          page: nextPage,
          size
        });
      });
      setStreams(content);
    } catch (error) {
      console.error("Ошибка загрузки отчётов", error);
    }
  }, [size]);
  const loadTrackers = useCallback(async () => {
    try {
      const content = await readAllPages(nextPage => {
        return fetchTrackers({
          page: nextPage,
          size
        });
      });
      setTrackers(content);
    } catch (error) {
      console.error("Ошибка загрузки отчётов", error);
    }
  }, [size]);
  useEffect(() => {
    loadReports();
  }, [loadReports]);
  useEffect(() => {
    loadStreams();
    loadTrackers();
  }, [loadStreams, loadTrackers]);
  const user = useGetUserInfo();
  const workspace = useContext(OrganizationWorkspaceContext);
  const workspaceRole = useWorkspaceRole(getPrimaryRole(user?.roles));
  useEffect(() => {
    setUserRole(workspaceRole);
  }, [user, workspaceRole]);
  const reportUsernames = new Set(reports.map(report => {
    return report.username;
  }));
  const sortedReports = getSortedReports(reports);
  const visibleReports = sortedReports.slice(displayPage * 16, (displayPage + 1) * 16);
  const gradedReports = reports.filter(item => {
    return item.averageTeamGrade != null && Number.isFinite(Number(item.averageTeamGrade));
  });
  const average = gradedReports.length ? (gradedReports.reduce((sum, item) => {
    return sum + Number(item.averageTeamGrade);
  }, 0) / gradedReports.length).toLocaleString('ru-RU', {
    maximumFractionDigits: 2
  }) : '—';
  const selectedStream = streams.find(stream => {
    return stream.name === filterStreams;
  });
  function _renderContent() {
    return !embedded && <Header userRole={userRole}></Header>;
  }
  function _renderContent2() {
    return embedded ? <h2>Отчёт по командам</h2> : <h1>Отчёты</h1>;
  }
  function _renderContent3() {
    return exporting ? 'Выгружаем…' : 'Выгрузить отчет';
  }
  function _renderContent4() {
    return !trackerView && <button className="report-btn" onClick={handleExportExcel} disabled={exporting || Boolean(workspace)}>{_renderContent3()}</button>;
  }
  function _renderContent5() {
    return !workspace && !embedded && (userRole === 'ADMIN' || userRole === 'SUPER_ADMIN') && <WeeklyTeamReports />;
  }
  function _renderContent6() {
    return exportError && <div className="report-feedback" role="alert">{exportError}<button type="button" onClick={handleExportExcel}>Повторить</button></div>;
  }
  function _renderContent7() {
    return selectedStream?.id && <button type="button" className="report-btn" onClick={() => {
      return navigate(`/report/${selectedStream.id}`, {
        state: teamNavigation
      });
    }}>Открыть отчёт по встречам</button>;
  }
  function _renderContent8() {
    return trackerView ? 'Поиск по трекеру' : 'Поиск по команде';
  }
  function _renderContent9() {
    return trackerFilterOpen && <div data-testid="trackers-dropdown-menu" className="report-dropdown-menu">
      <input type="text" placeholder="Поиск по имени или логину..." className="report-dropdown-item report-search-input" value={trackerSearchQuery} onChange={e => {
        return setTrackerSearchQuery(e.target.value);
      }} />
      <button key={0} className="report-dropdown-item" onClick={() => {
        return selectTrackerFilter(null);
      }}>—</button>
      {trackers.filter(tracker => {
        const query = trackerSearchQuery.toLowerCase();
        return reportUsernames.has(tracker.username) && (tracker.fullName.toLowerCase().includes(query) || tracker.username.toLowerCase().includes(query));
      }).map(t => {
        return <button key={t.username} className="report-dropdown-item" onClick={() => {
          return selectTrackerFilter(t.username);
        }}>{`${t.fullName} (${t.username})`}</button>;
      })}
    </div>;
  }
  function _renderContent1() {
    return streamFilterOpen && <div data-testid="streams-dropdown-menu" className="report-dropdown-menu">
      <button key={0} className="report-dropdown-item" onClick={() => {
        return selectStreamFilter(null);
      }}>—</button>
      {getSortedStreams(streams).map(t => {
        function _renderContent0() {
          return isStreamActive(t) && <span className="active-stream-dot"></span>;
        }
        return <button key={t.id || t.name} className={`report-dropdown-item ${isStreamActive(t) ? 'active-stream' : ''}`} onClick={() => {
          return selectStreamFilter(t.name);
        }}>
          {_renderContent0()}
          {t.name}
        </button>;
      })}
    </div>;
  }
  function _renderContent10() {
    return !loading && !reportError && <div className="report-stat-grid" aria-label="Показатели отчёта">
          <article><span>Команд в выборке</span><strong>{reports.length}</strong></article>
          <article><span>Средняя оценка команд</span><strong>{average}</strong></article>
          <article><span>Встречи факт / план</span><strong>{reports.reduce((sum, item) => {
            return sum + (Number(item.meetingsCountFact) || 0);
          }, 0)} / {reports.reduce((sum, item) => {
            return sum + (Number(item.meetingsCountPlan) || 0);
          }, 0)}</strong></article>
          <article><span>Оценка ниже 0,5</span><strong>{gradedReports.filter(item => {
            return Number(item.averageTeamGrade) < 0.5;
          }).length}</strong></article>
        </div>;
  }
  function _renderContent11() {
    return loading && <tr>
      <td colSpan="10">Загрузка...</td>
    </tr>;
  }
  function _renderContent12() {
    return !loading && reportError && <tr><td colSpan="10"><div className="report-table-state" role="alert"><p>{reportError}</p><button type="button" className="report-btn" onClick={loadReports}>Повторить</button></div></td></tr>;
  }
  function _renderContent13() {
    return !loading && !reportError && reports.length === 0 && <tr>
      <td colSpan="10">Нет данных</td>
    </tr>;
  }
  function _renderContent17() {
    return !loading && visibleReports.map((item, index) => {
      const todayDate = new Date().toISOString().split('T')[0];
      const itemIsActive = item.startDate <= todayDate && item.endDate >= todayDate;
      function _renderContent14() {
        return item.passive ? ' (отчислена)' : '';
      }
      function _renderContent15() {
        return item.averageTeamGrade ?? "—";
      }
      function _renderContent16() {
        return item.averageUserGrade ?? "—";
      }
      return <tr key={`${item.streamId ?? item.streamName}:${item.teamId ?? item.teamCardName}`} className={!isActive && itemIsActive ? 'active-row' : ''}>
          <td data-label="№">{index + 1 + displayPage * 16}</td>

          <td data-label="Поток" style={{
          cursor: 'pointer',
          color: '#843AEB',
          textDecoration: 'underline'
        }} onClick={() => {
          return navigate(`/report/${item.streamId}`, {
            state: teamNavigation
          });
        }}>
            {item.streamName}
          </td>

          <td data-label="Сроки потока">
            {item.startDate} – {item.endDate}
          </td>

          <td data-label="Команда" style={{
          cursor: 'pointer',
          color: '#843AEB',
          textDecoration: 'underline'
        }} onClick={() => {
          return navigate(`/teamcard/${item.teamId}`, {
            state: teamNavigation
          });
        }}>
            {item.teamCardName}{_renderContent14()}
          </td>

          <td data-label="Трекер">{`${trackers?.find(tracker => {
            return tracker.username === item.username;
          })?.fullName || item.username || '—'} (${item.username || '—'})`}</td>

          <td data-label="Оценка команды">{_renderContent15()}</td>

          <td data-label="Оценка трекера">{_renderContent16()}</td>

          <td data-label="Встречи факт / план">
            {item.meetingsCountFact}/{item.meetingsCountPlan}
          </td>

          <td data-label="Рынки НТИ">{(item.ntiMarkets || []).join(", ")}</td>

          <td data-label="TRL">{item.readinessLevel}</td>
        </tr>;
    });
  }
  function _renderContent18() {
    return !loading && !reportError && reports.length > 0 && <div className="report-pagination"><span>Показаны {displayPage * 16 + 1}–{Math.min((displayPage + 1) * 16, reports.length)} из {reports.length}</span>
            <div><button type="button" disabled={displayPage === 0} onClick={() => {
          return setDisplayPage(value => {
            return value - 1;
          });
        }}>Назад</button><span>{displayPage + 1}</span>
              <button type="button" disabled={(displayPage + 1) * 16 >= reports.length} onClick={() => {
          return setDisplayPage(value => {
            return value + 1;
          });
        }}>Далее</button></div></div>;
  }
  function _getVariant() {
      return sortDirection === 'asc' ? 'ascending' : 'descending';
    }
  function _getVariant2() {
      return sortColumn === 'teamCardName' ? _getVariant() : 'none';
    }
  function _getVariant3() {
      return sortDirection === 'asc' ? 'ascending' : 'descending';
    }
  function _getVariant4() {
      return sortColumn === 'averageTeamGrade' ? _getVariant3() : 'none';
    }
  function _getVariant5() {
      return sortDirection === 'asc' ? 'ascending' : 'descending';
    }
  function _getVariant6() {
      return sortColumn === 'averageUserGrade' ? _getVariant5() : 'none';
    }
  function _getVariant7() {
      return sortDirection === 'asc' ? 'ascending' : 'descending';
    }
  function _getVariant8() {
      return sortColumn === 'readinessLevel' ? _getVariant7() : 'none';
    }
  function _renderContent19() {
    return trackerView ? <TrackerSummaryReport reports={reports} trackers={trackers} query={query} loading={loading} error={reportError} onRetry={loadReports} /> : <>
        {_renderContent10()}

        {/* таблица */}
        <div className="report-table-container">
          <h2>Команды <span>{reports.length}</span></h2>
          <table className="report-table">
            <thead>
              <tr>
                <th>№</th>
                <th>Название потока</th>
                <th>Сроки потока</th>
                <th aria-sort={_getVariant2()} className="sortable">
                  <button type="button" className="mrep-sort-button" onClick={() => {
                  return handleColumnSort('teamCardName');
                }}><span>Название команды</span>{getSortIcon('teamCardName')}</button>
                </th>
                <th>Имя трекера</th>
                <th aria-sort={_getVariant4()} className="sortable">
                  <button type="button" className="mrep-sort-button" onClick={() => {
                  return handleColumnSort('averageTeamGrade');
                }}><span>Средняя оценка команды</span>{getSortIcon('averageTeamGrade')}</button>
                </th>
                <th aria-sort={_getVariant6()} className="sortable">
                  <button type="button" className="mrep-sort-button" onClick={() => {
                  return handleColumnSort('averageUserGrade');
                }}><span>Средняя оценка трекера</span>{getSortIcon('averageUserGrade')}</button>
                </th>
                <th>Трекшн-митинги (факт/план)</th>
                <th>Рынки НТИ</th>
                <th aria-sort={_getVariant8()} className="sortable">
                  <button type="button" className="mrep-sort-button" onClick={() => {
                  return handleColumnSort('readinessLevel');
                }}><span>Уровень TRL</span>{getSortIcon('readinessLevel')}</button>
                </th>
              </tr>
            </thead>
            <tbody>
  {_renderContent11()}

  {_renderContent12()}
  {_renderContent13()}

  {_renderContent17()}
          </tbody>

          </table>
          {_renderContent18()}
        </div>
        </>;
  }
  function _getVariant9() {
      return trackerView ? 'Поиск по трекеру' : 'Поиск по команде';
    }
  function _getVariant0() {
      return trackerFilterOpen ? 'open' : '';
    }
  function _getVariant1() {
      return streamFilterOpen ? 'open' : '';
    }
  function _renderContent20() {
    return meetingChooser ? <section className="report-stream-picker"><h2>Встречи потока</h2>
          <label>Выберите поток<SelectBox value={filterStreams || ''} onChange={event => {
          return selectStreamFilter(event.target.value || null);
        }}><option value="">Выберите поток</option>
            {getSortedStreams(streams).map(stream => {
            return <option key={stream.id || stream.name} value={stream.name}>{stream.name}</option>;
          })}
          </SelectBox></label>
          {_renderContent7()}
        </section> : <>
        <div className="report-header">
          <label className="report-team-search"><span className="report-sr-only">{_renderContent8()}</span><input type="search" value={query} placeholder={_getVariant9()} onChange={event => {
            setQuery(event.target.value);
            updateUrl('q', event.target.value);
          }} /></label>

          {/* фильтры */}
          <div className="report-filters">
            <button data-testid="button-isactive" className="report-page_btn-isactive" onClick={toggleActive}>
              <input id="isActive" type="checkbox" checked={!isActive} onClick={e => {
              e.stopPropagation();
              toggleActive();
            }} />
              <label>Показывать неактивные</label>
            </button>
           <div className="report-dropdown1">
  <button data-testid="trackers-btn" className={`report-dropdown-btn ${_getVariant0()}`} aria-expanded={trackerFilterOpen} onClick={() => {
              return setTrackerFilterOpen(!trackerFilterOpen);
            }}>
    Трекеры
    <span className="report-dropdown-icon1">
  <ChevronIcon expanded={trackerFilterOpen} className="report-dropdown-icon-img" />
              </span>

  </button>
  {_renderContent9()}
          </div>

          <div className="report-dropdown2">
  <button className={`report-dropdown-btn ${_getVariant1()}`} aria-expanded={streamFilterOpen} onClick={() => {
              return setStreamFilterOpen(!streamFilterOpen);
            }}>
    Потоки
    <span className="report-dropdown-icon2">
  <ChevronIcon expanded={streamFilterOpen} className="report-dropdown-icon-img" />
              </span>

  </button>
  {_renderContent1()}
          </div>

          </div>
        </div>

        {_renderContent19()}
        </>;
  }
  return <div className={`Report${embedded ? ' tm-report-embedded' : ''}`}>
      {_renderContent()}

      {/* Контент */}
      <main className="Report-main">
        <div className="report-page-heading"><div>{_renderContent2()}<p>Встречи и оценки команд</p></div>
          {_renderContent4()}
        </div>
        <div className="report-view-tabs" aria-label="Разделы отчётности">
          <button type="button" className={!meetingChooser && !trackerView ? 'is-active' : ''} onClick={() => {
          setMeetingChooser(false);
          setTrackerView(false);
          setQuery('');
          setSearchParams(previous => {
            const next = new URLSearchParams(previous);
            next.delete('view');
            next.delete('q');
            return next;
          }, {
            replace: true
          });
        }}>По командам</button>
          <button type="button" className={trackerView ? 'is-active' : ''} onClick={() => {
          setMeetingChooser(false);
          setTrackerView(true);
          setQuery('');
          setSearchParams(previous => {
            const next = new URLSearchParams(previous);
            next.set('view', 'trackers');
            next.delete('q');
            return next;
          }, {
            replace: true
          });
        }}>По трекерам</button>
          <button type="button" className={meetingChooser ? 'is-active' : ''} onClick={() => {
          setTrackerView(false);
          setMeetingChooser(true);
        }}>По встречам</button>
        </div>
        {_renderContent5()}
        {_renderContent6()}
        {_renderContent20()}
      </main>
    </div>;
}
ReportPage.propTypes = {
  defaultIsActive: PropTypes.bool,
  embedded: PropTypes.bool,
  fixedStreamName: PropTypes.string
};
