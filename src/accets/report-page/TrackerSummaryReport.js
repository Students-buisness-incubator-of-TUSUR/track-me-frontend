import SelectBox from '../select-box/select-box';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
const mean = values => {
  return values.length ? values.reduce((sum, value) => {
    return sum + value;
  }, 0) / values.length : null;
};
const grade = value => {
  return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
};
const numberText = value => {
  return value == null ? '—' : value.toLocaleString('ru-RU', {
    maximumFractionDigits: 2
  });
};
export function summarizeTrackers(reports, trackers) {
  const groups = new Map();
  for (const report of reports) {
    if (!report.username) continue;
    if (!groups.has(report.username)) groups.set(report.username, []);
    groups.get(report.username).push(report);
  }
  return [...groups].map(([username, rows]) => {
    const grades = rows.map(row => {
      return grade(row.averageTeamGrade);
    }).filter(value => {
      return value !== null;
    });
    const userGrades = rows.map(row => {
      return grade(row.averageUserGrade);
    }).filter(value => {
      return value !== null;
    });
    return {
      username,
      name: trackers.find(user => {
        return user.username === username;
      })?.fullName || username,
      teams: rows.length,
      fact: rows.every(row => {
        return grade(row.meetingsCountFact) !== null;
      }) ? rows.reduce((sum, row) => {
        return sum + Number(row.meetingsCountFact);
      }, 0) : null,
      plan: rows.every(row => {
        return grade(row.meetingsCountPlan) !== null;
      }) ? rows.reduce((sum, row) => {
        return sum + Number(row.meetingsCountPlan);
      }, 0) : null,
      teamGrade: mean(grades),
      userGrade: userGrades.length ? userGrades[0] : null
    };
  }).sort((a, b) => {
    return a.name.localeCompare(b.name, 'ru');
  });
}
function csvValue(value) {
  let text = value == null ? '' : String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export function trackerSummaryCsv(rows) {
  const header = ['Трекер', 'Имя пользователя', 'Команд', 'Встречи факт', 'Встречи план', 'Средняя оценка команд', 'Оценка трекера'];
  return '\uFEFF' + [header, ...rows.map(row => {
    return [row.name, row.username, row.teams, row.fact, row.plan, row.teamGrade, row.userGrade];
  })].map(row => {
    return row.map(csvValue).join(';');
  }).join('\r\n');
}
export default function TrackerSummaryReport({
  reports,
  trackers,
  query,
  loading,
  error,
  onRetry
}) {
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState('name');
  const rows = useMemo(() => {
    return summarizeTrackers(reports, trackers).filter(row => {
      return `${row.name} ${row.username}`.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru'));
    }).sort((a, b) => {
      return sort === 'name' ? a.name.localeCompare(b.name, 'ru') : (b[sort] ?? -1) - (a[sort] ?? -1);
    });
  }, [reports, trackers, query, sort]);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(rows.length / 16) - 1));
  function download() {
    const url = URL.createObjectURL(new Blob([trackerSummaryCsv(rows)], {
      type: 'text/csv;charset=utf-8'
    }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'отчёт-по-трекерам.csv';
    link.click();
    setTimeout(() => {
      return URL.revokeObjectURL(url);
    }, 100);
  }
  function _renderContent() {
    return rows.every(row => {
      return row.fact != null && row.plan != null;
    }) ? `${rows.reduce((sum, row) => {
      return sum + row.fact;
    }, 0)} / ${rows.reduce((sum, row) => {
      return sum + row.plan;
    }, 0)}` : '—';
  }
  function _renderContent2() {
    return !loading && !error && <div className="report-stat-grid"><article><span>Трекеров</span><strong>{rows.length}</strong></article>
      <article><span>Команд в выборке</span><strong>{rows.reduce((sum, row) => {
            return sum + row.teams;
          }, 0)}</strong></article>
      <article><span>Встречи факт / план</span><strong>{_renderContent()}</strong></article>
      <article><span>Средняя оценка трекеров</span><strong>{numberText(mean(rows.map(row => {
            return row.userGrade;
          }).filter(value => {
            return value != null;
          })))}</strong></article></div>;
  }
  function _renderContent5() {
    function _getVariant() {
      return !rows.length ? <p>Нет данных</p> : <>
        <table className="report-table report-tracker-table"><thead><tr><th>Трекер</th><th>Команд</th><th>Встречи факт / план</th><th>Средняя оценка команд</th><th>Оценка трекера</th></tr></thead>
          <tbody>{rows.slice(currentPage * 16, (currentPage + 1) * 16).map(row => {
              function _renderContent3() {
                return row.fact ?? '—';
              }
              function _renderContent4() {
                return row.plan ?? '—';
              }
              return <tr key={row.username}><td data-label="Трекер"><Link to={`/profile/${encodeURIComponent(row.username)}`}>{row.name}</Link></td><td data-label="Команд">{row.teams}</td><td data-label="Встречи факт / план">{_renderContent3()} / {_renderContent4()}</td><td data-label="Средняя оценка команд">{numberText(row.teamGrade)}</td><td data-label="Оценка трекера">{numberText(row.userGrade)}</td></tr>;
            })}</tbody></table>
        <div className="report-pagination"><span>Показаны {currentPage * 16 + 1}–{Math.min((currentPage + 1) * 16, rows.length)} из {rows.length}</span><div><button disabled={!currentPage} onClick={() => {
              return setPage(currentPage - 1);
            }}>Назад</button><span>{currentPage + 1}</span><button disabled={(currentPage + 1) * 16 >= rows.length} onClick={() => {
              return setPage(currentPage + 1);
            }}>Далее</button></div></div>
      </>;
    }
    function _getVariant2() {
      return error ? <div role="alert"><p>{error}</p><button className="report-btn" onClick={onRetry}>Повторить</button></div> : _getVariant();
    }
    return loading ? <output>Загрузка...</output> : _getVariant2();
  }
  return <>
    {_renderContent2()}
    <section className="report-table-container"><div className="report-tracker-toolbar"><h2>Трекеры <span>{rows.length}</span></h2><label>Сортировка<SelectBox value={sort} onChange={event => {
            setSort(event.target.value);
            setPage(0);
          }}><option value="name">По имени</option><option value="teams">По количеству команд</option><option value="teamGrade">По оценке команд</option><option value="userGrade">По оценке трекера</option></SelectBox></label>
      <button type="button" className="report-btn" onClick={download} disabled={loading || Boolean(error) || !rows.length}>Выгрузить CSV</button></div>
      {_renderContent5()}
    </section>
  </>;
}
