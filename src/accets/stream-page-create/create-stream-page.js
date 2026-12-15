import React, { useEffect, useRef, useState } from 'react';
import './create-stream-page.css';
import { useNavigate, useParams } from 'react-router-dom';
import { returnTarget, useTeamEntryState } from '../../utils/team-navigation';
import { useStreamForm } from '../stream-page-hooks/useStreamForm';
import CustomSelect from './CustomSelect'; // Импортируем новый компонент
import StreamCheckboxes from '../stream-checkboxes/stream-checkboxes';
import { fetchTeams } from '../../services/requests';

// id == null: Create stream; id != null: Edit stream
export default function CreateStream({ openStreamDetails = false, streamId = null, embedded = false }) {
  const teamNavigation = useTeamEntryState();
  const params = useParams();
  const id = streamId || params?.id || null;
  const isEditMode = id !== null;
  const submitLabel = isEditMode ? 'Обновить' : 'Создать';
  const navigate = useNavigate();

  const meetingOptions = [5, 10, 15, 20];

  const {
    name,
    saving,
    startDate,
    endDate,
    trackStartDate,
    trackingStages,
    addTrackingStage,
    updateTrackingStage,
    removeTrackingStage,
    meetingsCount,
    customMeetingsCount,
    showCheckboxes2,
    error,
    setError,
    checkboxesData2,
    selectedCheckboxes,
    image,
    checkboxesRef,
    errorRef,
    handleNameChange,
    handleStartDateChange,
    handleEndDateChange,
    handleTrackStartDateChange,
    handleMeetingsCountChange,
    handleCustomMeetingsCountChange,
    handleShowCheckboxes2,
    handleCheckboxChange,
    handleImageUpload,
    handleSubmit,
    showCustomInput,
    setShowCustomInput,
    deleteStream,
  } = useStreamForm(id, navigate, openStreamDetails);

  // Edit mode stuff next
  const streamName = name;
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showTeamsWarning, setShowTeamsWarning] = useState(false);
  const [attachedTeams, setAttachedTeams] = useState([]);
  const restoreTeamsWarning = useRef(Boolean(teamNavigation.returnState?.showTeamsWarning));
  const [allTeamCards, setAllTeamCards] = useState([]);

  useEffect(() => {
    if (!isEditMode || embedded) return;
    const fetchAllTeams = async () => {
      try {
        const response = await fetchTeams({ page: 0, size: 1000, admin: true });

        if (!response.ok) throw new Error("Ошибка при получении карточек команд");

        const data = await response.json();
        setAllTeamCards(data.content || []);
      } catch (error_) {
        console.error("Ошибка при загрузке команд:", error_);
      }
    };

    fetchAllTeams();
  }, [isEditMode, embedded]);

  useEffect(() => {
    if (restoreTeamsWarning.current && attachedTeams.length > 0) {
      restoreTeamsWarning.current = false;
      setShowTeamsWarning(true);
    }
  }, [attachedTeams]);

  useEffect(() => {
    if (!isEditMode) return;
    if (streamName && allTeamCards.length > 0) {
      const teamsAttachedToThisStream = allTeamCards.filter(team =>
        team.streams && team.streams.some(stream => stream.name === streamName)
      );

      setAttachedTeams(teamsAttachedToThisStream.map(team => ({
        id: team.id,
        name: team.name || `Команда ${team.id}`,
        isHyperlink: true
      })));
    }
  }, [streamName, allTeamCards, isEditMode]);

  const handleTeamClick = (teamId) => {
    navigate(`/teamcard/${teamId}`, {
      state: {
        ...teamNavigation,
        returnState: { ...teamNavigation.returnState, showTeamsWarning: true }
      }
    });
  };

  const handleDeleteClick = () => {
    if (attachedTeams.length > 0) {
      setShowTeamsWarning(true);
    } else {
      setShowDeleteConfirm(true);
    }
  };

  useEffect(() => {
    if (!isEditMode) return;
    if (attachedTeams.length === 0 && showTeamsWarning) {
      setShowTeamsWarning(false);
      setShowDeleteConfirm(true);
    }
  }, [attachedTeams, showTeamsWarning, isEditMode]);

  return (
    <div className={`create-stream_main tm-stream-form${embedded ? ' tm-stream-form-embedded' : ''}`}>
      {showTeamsWarning && (
        <div data-testid="delete-teams-modal" className="create-stream_delete-confirm-modal">
          <div className="create-stream_delete-confirm-content">
            <h3>К этому потоку привязаны следующие команды:</h3>
            <ul className="create-stream_attached-teams-list">
              {attachedTeams.map(team => (
                <li key={team.id}>
                  <a
                    href={`/teamcard/${team.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      handleTeamClick(team.id);
                    }}
                    className="create-stream_team-hyperlink"
                  >
                    {team.name}
                  </a>
                </li>
              ))}
            </ul>
            <p>Удалите или перепривяжите их перед удалением потока</p>
            <div className="create-stream_delete-confirm-buttons">
              <button
                className="create-stream_delete-confirm-no"
                onClick={() => setShowTeamsWarning(false)}
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteConfirm && (
        <div data-testid="delete-confirm-modal" className="create-stream_delete-confirm-modal">
          <div className="create-stream_delete-confirm-content">
            <h3>Вы уверены, что хотите безвозвратно удалить поток?</h3>
            <div className="create-stream_delete-confirm-buttons">
              <button
                data-testid="delete-confirm-yes"
                className="create-stream_delete-confirm-yes"
                onClick={() => {
                  deleteStream();
                  setShowDeleteConfirm(false);
                }}
              >
                Да
              </button>
              <button
                className="create-stream_delete-confirm-no"
                onClick={() => setShowDeleteConfirm(false)}
              >
                Нет
              </button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="create-stream_error-message" role="alert" ref={errorRef}>
          <div className="create-stream_error-content">
            {error}
            <button id="create-stream_error-close" className="create-stream_error-close" onClick={() => setError(null)}>
              ×
            </button>
          </div>
        </div>
      )}
      <div className="create-stream_cont">
        {!embedded && <button id="create-stream_stream-close" className="create-stream_close" onClick={() => navigate(returnTarget(teamNavigation.returnState, '/streams'), { state: teamNavigation.returnState?.returnState })}>
          ×
        </button>}
        {embedded ? <h2 className="create-stream_title">Данные потока</h2> : <h1 className="create-stream_title">{isEditMode ? "Редактирование потока" : "Создание потока"}</h1>}
        <p className="tm-stream-form-hint">Поля со звёздочкой обязательны</p>
        <div className='create-stream_cont-row'>
          <div className="create-stream_cont-col create-stream_cont-col-left">
            <div className='create-stream_input-cont'>
              <label htmlFor="stream-name">Название потока *</label>
              <input
                className='create-stream_input-cont-input'
                id="stream-name"
                type="text"
                placeholder="Текст названия"
                value={name}
                onChange={handleNameChange}
                maxLength={50}
              />
            </div>
            <fieldset className="tm-stream-date-group">
              <legend>Период потока</legend>
              <div className="tm-stream-dates">
                <label className="create-stream_input-cont">
                  <span>Начало *</span>
                  <input className="create-stream_input-cont-input" type="date" name="startDate" value={startDate} onChange={handleStartDateChange} />
                </label>
                <label className="create-stream_input-cont">
                  <span>Окончание *</span>
                  <input className="create-stream_input-cont-input" type="date" name="endDate" value={endDate} onChange={handleEndDateChange} />
                </label>
              </div>
            </fieldset>
            <fieldset className="tm-stream-date-group">
              <legend>Этапы трекинга</legend>
              {trackingStages === null && (
                <div className="tm-stream-dates">
                  <label className="create-stream_input-cont">
                    <span>Дата начала трекшен-митинга</span>
                    <input className="create-stream_input-cont-input" type="date" value={trackStartDate} onChange={handleTrackStartDateChange} />
                  </label>
                </div>
              )}
              {trackingStages?.map((stage, index) => (
                <fieldset key={stage.id} className="tm-stream-stage">
                  <legend>Этап {index + 1}</legend>
                  <div className="tm-stream-dates">
                    <label className="create-stream_input-cont">
                      <span>Начало этапа</span>
                      <input className="create-stream_input-cont-input" type="date" min={startDate} max={endDate} value={stage.startDate}
                        onChange={event => updateTrackingStage(stage.id, 'startDate', event.target.value)} />
                    </label>
                    <label className="create-stream_input-cont">
                      <span>Окончание этапа</span>
                      <input className="create-stream_input-cont-input" type="date" min={stage.startDate || startDate} max={endDate} value={stage.endDate}
                        onChange={event => updateTrackingStage(stage.id, 'endDate', event.target.value)} />
                    </label>
                  </div>
                  <button type="button" className="tm-button tm-button-secondary"
                    onClick={() => removeTrackingStage(stage.id)}>
                    Удалить этап {index + 1}
                  </button>
                </fieldset>
              ))}
              <button type="button" className="tm-button tm-button-secondary" onClick={addTrackingStage}>
                Добавить этап
              </button>
            </fieldset>
            <div className='create-stream_input-cont'>
              <span className="tm-stream-field-label">Минимум встреч на команду *</span>
              <CustomSelect
                value={meetingsCount}
                onChange={handleMeetingsCountChange}
                options={meetingOptions}
                customValue={customMeetingsCount}
                onCustomChange={handleCustomMeetingsCountChange}
                showCustomInput={showCustomInput}
                setShowCustomInput={setShowCustomInput}
              />
              <small>5, 10, 15, 20 или своё число от 1 до 100. После выполнения плана можно создавать дополнительные встречи.</small>
            </div>
            <StreamCheckboxes
              checkboxesRef={checkboxesRef}
              checkboxesData={checkboxesData2}
              selectedCheckboxes={selectedCheckboxes}
              handleCheckboxChange={handleCheckboxChange}
              handleShowCheckboxes={handleShowCheckboxes2}
              showCheckboxes={showCheckboxes2}
            />
          </div>
          <div className="create-stream_cont-col create-stream_cont-col-right">
            <span className="tm-stream-field-label">Обложка (необязательно)</span>
            <div
              className="create-stream_input-pic"
              onDragOver={event => event.preventDefault()}
              onDrop={event => {
                event.preventDefault();
                if (event.dataTransfer.files.length) handleImageUpload({ target: { files: event.dataTransfer.files, value: '' } });
              }}
              onClick={() => document.getElementById('image-upload').click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  document.getElementById('image-upload').click();
                }
              }}
              tabIndex={0}
              role="button"
              aria-label="Загрузить изображение"
              title="Поддерживаемые форматы: JPEG, PNG"
            >
              {image ? (
                <img src={image} alt="Uploaded" className="create-stream_uploaded-image" />
              ) : (
                <div className="tm-stream-upload-placeholder"><span>Перетащите изображение или выберите файл</span><small>JPEG или PNG до 2 МБ, лучше 16:9</small></div>
              )}
              <input
                type="file"
                id="image-upload"
                accept="image/jpeg, image/png"
                style={{ display: 'none' }}
                onChange={handleImageUpload}
              />
            </div>
            <div className="create-stream_action-button-cont">
              <button
                data-testid="action-button"
                disabled={saving}
                className="create-stream_input-button"
                onClick={() => handleSubmit(isEditMode)}
              >
                {saving ? 'Сохраняем…' : submitLabel}
              </button>
              <button type="button" className="tm-button tm-button-secondary" onClick={() => navigate(returnTarget(teamNavigation.returnState, '/streams'), { state: teamNavigation.returnState?.returnState })}>Отмена</button>
              {isEditMode && !embedded && <button
                data-testid="button-delete"
                className="create-stream_input-button create-stream_input-button-delete"
                onClick={() => handleDeleteClick()}
              >
                X
              </button>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
