import { getPrimaryRole } from '../../utils/user-role';
import { StatusLabel } from '../app-shell/TrackerIcon';
import { useWorkspaceRole } from '../organizations/OrganizationWorkspaceContext';
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { returnTarget, useTeamEntryState } from '../../utils/team-navigation';
import PropTypes from "prop-types";
import "../report-page/ReportPage.css";
import { ChevronIcon, SortIcon } from "../app-shell/ControlIcons";
import { fetchMeetingReport, fetchMeetingReportExcel } from "../../services/requests";
import { initialMeetingReportSort, nextMeetingReportSort } from "../../services/meetingReportSort";
import { passiveTeamsLast } from "../../services/passiveTeamsLast";
import { readAllPages } from '../../services/read-all-pages';
import { useGetUserInfo } from "../../services/util";
import Header from "../header/header";
const COMBINED_STATUS_OPTIONS = {
  OK: {
    label: "Всё ок",
    isTeamStatus: true
  },
  WITH_ISSUES: {
    label: "Есть проблемы",
    isTeamStatus: true
  },
  MANY_ISSUES: {
    label: "Есть большие проблемы",
    isTeamStatus: true
  },
  SCHEDULED: {
    label: "Запланирована",
    isTeamStatus: false
  },
  COMPLETED_AS_NOT_HAPPENED: {
    label: "Не состоялась",
    isTeamStatus: false
  }
};
const getStatusInfo = item => {
  if (item.status === "SCHEDULED") {
    const teamStatusLabel = item.teamStatus ? COMBINED_STATUS_OPTIONS[item.teamStatus]?.label : null;
    return {
      text: teamStatusLabel ? `Запланирована (${teamStatusLabel})` : "Запланирована",
      className: "mrep-status-lavender"
    };
  }
  if (item.status === "COMPLETED_AS_NOT_HAPPENED") {
    return {
      text: "Не состоялась",
      className: ""
    };
  }
  const statusMap = {
    OK: "mrep-status-green",
    WITH_ISSUES: "mrep-status-yellow",
    MANY_ISSUES: "mrep-status-red"
  };
  return {
    text: COMBINED_STATUS_OPTIONS[item.teamStatus]?.label || "—",
    className: statusMap[item.teamStatus] || ""
  };
};
export default function MeetingReportPage({
  embedded = false,
  streamId: suppliedStreamId
} = {}) {
  const teamNavigation = useTeamEntryState();
  const routeParams = useParams();
  const streamId = suppliedStreamId || routeParams.streamId;
  const navigate = useNavigate();
  const isFirstRun = useRef(true);
  const requestRef = useRef(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(false);
  const [availableData, setAvailableData] = useState({
    trackers: [],
    teams: []
  });
  const [openMenu, setOpenMenu] = useState({
    tracker: false,
    team: false,
    status: false
  });
  const [filters, setFilters] = useState(() => {
    return {
      tracker: searchParams.get('tracker') ? {
        username: searchParams.get('tracker'),
        fullName: searchParams.get('trackerName') || searchParams.get('tracker')
      } : null,
      team: searchParams.get('team'),
      status: COMBINED_STATUS_OPTIONS[searchParams.get('status')] ? searchParams.get('status') : null
    };
  });
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [displayPage, setDisplayPage] = useState(0);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [trackerSearchQuery, setTrackerSearchQuery] = useState("");
  const [sortConfig, setSortConfig] = useState(initialMeetingReportSort);
  const user = useGetUserInfo();
  const userRole = useWorkspaceRole(getPrimaryRole(user?.roles));
  const updateFilter = (key, value) => {
    setFilters(prev => {
      return {
        ...prev,
        [key]: value
      };
    });
    setOpenMenu({
      tracker: false,
      team: false,
      status: false
    });
    if (key === 'tracker') setTrackerSearchQuery("");
    setDisplayPage(0);
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      if (value) next.set(key, key === 'tracker' ? value.username : value);else next.delete(key);
      if (key === 'tracker') {
        if (value) next.set('trackerName', value.fullName);else next.delete('trackerName');
      }
      return next;
    }, {
      replace: true
    });
  };
  const toggleMenu = key => {
    setOpenMenu(prev => {
      return {
        tracker: false,
        team: false,
        status: false,
        [key]: !prev[key]
      };
    });
  };
  const requestSort = field => {
    setSortConfig(prev => {
      return nextMeetingReportSort(prev, field);
    });
  };
  const effectiveSortParams = useMemo(() => {
    const params = [`teamName,${sortConfig.teamNameDir}`];
    if (sortConfig.secondary.field) {
      params.push(`${sortConfig.secondary.field},${sortConfig.secondary.direction}`);
    }
    return params;
  }, [sortConfig]);
  const apiFilters = useMemo(() => {
    const result = [];
    if (query.trim()) result.push({
      fieldName: 'teamName',
      type: 'LIKE',
      value: query.trim()
    });
    if (filters.tracker) result.push({
      fieldName: "trackerFullName",
      type: "EQ",
      value: filters.tracker.fullName
    });
    if (filters.team) result.push({
      fieldName: "teamName",
      type: "EQ",
      value: filters.team
    });
    if (filters.status) {
      const config = COMBINED_STATUS_OPTIONS[filters.status];
      if (config.isTeamStatus) {
        result.push({
          fieldName: "teamStatus",
          type: "EQ",
          value: filters.status
        }, {
          fieldName: "status",
          type: "EQ",
          value: "COMPLETED"
        });
      } else {
        result.push({
          fieldName: "status",
          type: "EQ",
          value: filters.status
        });
      }
    }
    return result;
  }, [filters, query]);
  const loadReports = useCallback(async (isInitial = false) => {
    const request = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const content = await readAllPages(page => {
        return fetchMeetingReport({
          streamId,
          filters: apiFilters,
          page,
          size: 10000,
          sort: effectiveSortParams
        });
      });
      if (request !== requestRef.current) return;
      setReports(passiveTeamsLast(content));
      setDisplayPage(0);
      if (isInitial) {
        const trackersMap = new Map();
        content.forEach(item => {
          if (item.trackerName && !trackersMap.has(item.trackerName)) {
            trackersMap.set(item.trackerName, {
              fullName: item.trackerFullName || item.trackerName,
              username: item.trackerName
            });
          }
        });
        setAvailableData({
          trackers: Array.from(trackersMap.values()).sort((a, b) => {
            return a.fullName.localeCompare(b.fullName);
          }),
          teams: [...new Set(content.map(i => {
            return i.teamName;
          }))].filter(Boolean).sort((a, b) => {
            return a.localeCompare(b, 'ru', {
              numeric: true
            });
          })
        });
      }
    } catch (error_) {
      console.error(error_);
      if (request === requestRef.current) {
        setReports([]);
        setError('Не удалось загрузить отчёт. Попробуйте ещё раз.');
      }
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [streamId, apiFilters, effectiveSortParams]);
  useEffect(() => {
    loadReports(isFirstRun.current).finally(() => {
      isFirstRun.current = false;
    });
  }, [loadReports]);
  const handleExportExcel = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const response = await fetchMeetingReportExcel({
        streamId,
        filters: apiFilters,
        sort: effectiveSortParams
      });
      if (!response.ok) throw new Error(`Ошибка HTTP: ${response.status}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `отчёт-по-встречам.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error_) {
      console.error(error_);
      setExportError('Не удалось выгрузить отчёт. Попробуйте ещё раз.');
    } finally {
      setExporting(false);
    }
  };
  const renderTableContent = () => {
    if (loading) return <tr><td colSpan="7">Загрузка...</td></tr>;
    if (error) return <tr><td colSpan="7"><div className="mrep-table-state" role="alert"><p>{error}</p><button type="button" className="mrep-btn-export" onClick={() => {
            return loadReports(isFirstRun.current);
          }}>Повторить</button></div></td></tr>;
    if (reports.length === 0) return <tr><td colSpan="7">Нет данных</td></tr>;
    return reports.slice(displayPage * 16, (displayPage + 1) * 16).map((item, index) => {
      const absoluteIndex = displayPage * 16 + index;
      const isNotHappened = item.status === "COMPLETED_AS_NOT_HAPPENED";
      const isFirstInGroup = index === 0 || reports[absoluteIndex - 1].teamName !== item.teamName;
      const isLastInGroup = absoluteIndex === reports.length - 1 || reports[absoluteIndex + 1].teamName !== item.teamName;
      const rowClass = `${isNotHappened ? "mrep-row-not-happened" : ""} ${isFirstInGroup ? "mrep-group-start" : ""} ${isLastInGroup ? "mrep-group-end" : ""}`;
      const {
        text: displayStatus,
        className: statusCellClass
      } = getStatusInfo(item);
      const showTasks = item.status === "COMPLETED";
      function _renderContent() {
        return item.passive ? ' (отчислена)' : '';
      }
      function _renderContent2() {
        return item.startDate ? new Date(item.startDate).toLocaleDateString("ru-RU") : "—";
      }
      function _renderContent3() {
        return item.trackerFullName || item.trackerName || "—";
      }
      function _renderContent4() {
        return showTasks ? item.tasksNextMeeting || "—" : "—";
      }
      function _renderContent5() {
        return showTasks ? item.tasksCurrentMeeting || "—" : "—";
      }
      return <tr key={`${item.teamName}-${item.startDate}`} className={rowClass}>
          <td data-label="№" className="mrep-cell-left">{absoluteIndex + 1}</td>
          <td data-label="Команда" style={{
          cursor: 'pointer',
          color: '#843AEB',
          textDecoration: 'underline'
        }} onClick={() => {
          return navigate(`/teamcard/${item.teamId}`, {
            state: teamNavigation
          });
        }}>
            {item.teamName}{_renderContent()}
          </td>
          <td data-label="Дата встречи">{_renderContent2()}</td>
          <td data-label="Трекер">{_renderContent3()}</td>
          <td data-label="Выполнение задач / инфо по команде" className="mrep-text-wrap">{_renderContent4()}</td>
          <td data-label="Задачи к следующей встрече" className="mrep-text-wrap">{_renderContent5()}</td>
          <td data-label="Статус встречи" className="mrep-cell-right"><StatusLabel status={['SCHEDULED', 'COMPLETED_AS_NOT_HAPPENED', 'NOT_HAPPENED'].includes(item.status) ? item.status : item.teamStatus} className={`mrep-status ${statusCellClass}`}>{displayStatus}</StatusLabel></td>
        </tr>;
    });
  };
  function _renderContent6() {
    return !embedded && <Header userRole={userRole} />;
  }
  function _renderContent7() {
    return embedded ? <h2>Встречи потока</h2> : <h1>Отчёты</h1>;
  }
  function _renderContent8() {
    return exporting ? 'Выгружаем…' : 'Выгрузить отчет';
  }
  function _renderContent9() {
    return exportError && <div className="mrep-feedback" role="alert">{exportError}<button type="button" onClick={handleExportExcel}>Повторить</button></div>;
  }
  function _renderContent0() {
    return !loading && !error && reports.length > 0 && <div className="mrep-pagination"><span>Показаны {displayPage * 16 + 1}–{Math.min((displayPage + 1) * 16, reports.length)} из {reports.length}</span>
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
  return <div className={`mrep-page${embedded ? ' tm-report-embedded' : ''}`}>
      {_renderContent6()}
      <main className="mrep-main">
        <div className="mrep-page-heading"><div>{_renderContent7()}<p>Встречи и оценки команд</p></div>
          <button className="mrep-btn-export" onClick={handleExportExcel} disabled={exporting}>{_renderContent8()}</button>
        </div>
        <nav className="mrep-view-tabs" aria-label="Разделы отчётности"><button type="button" onClick={() => {
          return navigate('/report');
        }}>По командам</button><span className="is-active" aria-current="page">По встречам</span></nav>
        {_renderContent9()}
        <div className="mrep-header">
          <button className="mrep-btn-back" onClick={() => {
          return navigate(returnTarget(teamNavigation.returnState, '/report'), {
            state: teamNavigation.returnState?.returnState
          });
        }}>← Назад</button>
          <label className="mrep-team-search"><span className="mrep-sr-only">Поиск по команде</span><input type="search" value={query} placeholder="Поиск по команде" onChange={event => {
            const value = event.target.value;
            setQuery(value);
            setDisplayPage(0);
            setSearchParams(previous => {
              const next = new URLSearchParams(previous);
              if (value) next.set('q', value);else next.delete('q');
              return next;
            }, {
              replace: true
            });
          }} /></label>
          
          <div className="mrep-filters-container">
            <Dropdown label={filters.team || "Команда"} isOpen={openMenu.team} onToggle={() => {
            return toggleMenu('team');
          }}>
              <button className="mrep-dropdown-item" onClick={() => {
              return updateFilter('team', null);
            }}>— Все —</button>
              {availableData.teams.map(name => {
              return <button key={name} className="mrep-dropdown-item" title={name} onClick={() => {
                return updateFilter('team', name);
              }}>{name}</button>;
            })}
            </Dropdown>

            <Dropdown label={filters.tracker?.fullName || "Трекеры"} className="mrep-dropdown--tracker" isOpen={openMenu.tracker} onToggle={() => {
            return toggleMenu('tracker');
          }}>
              <input type="text" placeholder="Поиск по имени или логину..." className="mrep-dropdown-item mrep-search-input" value={trackerSearchQuery} onChange={e => {
              return setTrackerSearchQuery(e.target.value);
            }} />
              <button className="mrep-dropdown-item" onClick={() => {
              return updateFilter('tracker', null);
            }}>— Все —</button>
              {availableData.trackers.filter(t => {
              const q = trackerSearchQuery.toLowerCase();
              return t.fullName.toLowerCase().includes(q) || t.username.toLowerCase().includes(q);
            }).map(t => {
              return <button key={t.username} className="mrep-dropdown-item" onClick={() => {
                return updateFilter('tracker', t);
              }}>{`${t.fullName} (@${t.username})`}</button>;
            })}
            </Dropdown>

            <Dropdown label={filters.status ? COMBINED_STATUS_OPTIONS[filters.status].label : "Статус"} isOpen={openMenu.status} onToggle={() => {
            return toggleMenu('status');
          }}>
              <button className="mrep-dropdown-item" onClick={() => {
              return updateFilter('status', null);
            }}>— Все —</button>
              {Object.entries(COMBINED_STATUS_OPTIONS).map(([key, opt]) => {
              return <button key={key} className="mrep-dropdown-item" onClick={() => {
                return updateFilter('status', key);
              }}>{opt.label}</button>;
            })}
            </Dropdown>
          </div>

        </div>

        <div className="mrep-table-container">
          <h2>Встречи <span>{reports.length}</span></h2>
          <table className="mrep-table">
            <thead>
              <tr>
                <th>№</th>
                <SortableHeader title="Название команды" dir={sortConfig.teamNameDir} onSort={() => {
                return requestSort("teamName");
              }} />
                <SortableHeader title="Дата встречи" currentSort={sortConfig.secondary} field="startDate" onSort={() => {
                return requestSort("startDate");
              }} />
                <th>Трекер</th>
                <th>Выполнение задач / инфо по команде</th>
                <th>Задачи к следующей встрече</th>
                <SortableHeader title="Статус встречи" currentSort={sortConfig.secondary} field="teamStatusValue" onSort={() => {
                return requestSort("teamStatusValue");
              }} />
              </tr>
            </thead>
            <tbody>
              {renderTableContent()}
            </tbody>
          </table>
          {_renderContent0()}
        </div>
      </main>
    </div>;
}
function Dropdown({
  label,
  isOpen,
  onToggle,
  children,
  className = ""
}) {
  function _renderContent1() {
    return isOpen && <div className="mrep-dropdown-menu"><div className="mrep-dropdown-menu-inner">{children}</div></div>;
  }
  return <div className={`mrep-dropdown ${className}`}>
      <button className={`mrep-dropdown-btn ${isOpen ? "open" : ""}`} aria-expanded={isOpen} onClick={onToggle}>
        {label}
        <ChevronIcon expanded={isOpen} className="mrep-dropdown-arrow" />
      </button>
      {_renderContent1()}
    </div>;
}
Dropdown.propTypes = {
  label: PropTypes.string.isRequired,
  isOpen: PropTypes.bool.isRequired,
  onToggle: PropTypes.func.isRequired,
  children: PropTypes.node,
  className: PropTypes.string
};
function SortableHeader({
  title,
  dir,
  currentSort,
  field,
  onSort
}) {
  const isActive = currentSort ? currentSort.field === field : true;
  const direction = isActive ? currentSort?.direction || dir : null;
  function _getVariant() {
    return (currentSort?.direction || dir) === 'asc' ? 'ascending' : 'descending';
  }
  return <th aria-sort={isActive ? _getVariant() : 'none'} className="mrep-th-sortable">
      <button type="button" className="mrep-sort-button" onClick={onSort}><span>{title}</span><SortIcon direction={direction} /></button>
    </th>;
}
SortableHeader.propTypes = {
  title: PropTypes.string.isRequired,
  dir: PropTypes.string,
  currentSort: PropTypes.shape({
    field: PropTypes.string,
    direction: PropTypes.string
  }),
  field: PropTypes.string,
  onSort: PropTypes.func.isRequired
};
