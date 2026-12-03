import React, { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { meetingEntryState } from '../../utils/team-navigation';
import "./meeting-card.css";
import './MeetingCreate.css';
import { getCsrfConfigForFetch } from "../../utils/csrf-utils";
import { toLocalDateTimeInput, validateMeetingWeekLimit } from "../../utils/date-utils";
import Dialog from '../app-shell/Dialog';
import CustomDateTimePicker from './CustomDateTimePicker';
import { adminRoleName, superadminRoleName } from "../../services/constants";
import { getBackendUri } from "../../utils/runtime-env";
const backendHost = (getBackendUri() || 'http://localhost:8080') + '/meeting';
const API_HOST = (getBackendUri() || 'http://localhost:8080') + '/backend';

const MeetingCreate = ({ onClose, teamId, userRole, team, showSuccess = false }) => {
    const navigate = useNavigate();
    const location = useLocation();
    const query = new URLSearchParams(location.search);
    const userId = query.get("userId");
    const [error, setError] = useState(null);
    const [loadError, setLoadError] = useState(false);
    const [saving, setSaving] = useState(false);
    const [created, setCreated] = useState(null);
    const savingRef = useRef(false);
    const [meetingLimit, setMeetingLimit] = useState(null);
    const [meetingData, setMeetingData] = useState({
        number: "1",
        startDate: toLocalDateTimeInput(Date.now() + 60 * 60 * 1000),
    });
    const [meetings, setMeetings] = useState([]);
    const [streamEndDate, setStreamEndDate] = useState(null);
    const [streamName, setStreamName] = useState(null);
    const [isStreamActive, setIsStreamActive] = useState(true);
    const [isLoading, setIsLoading] = useState(true);
    const popupRef = useRef(null);

    useEffect(() => {
        const fetchTeamData = async () => {
            try {
                let data;
                if (team) {
                    data = { content: [team] };
                } else {
                const teamUrl = new URL(`${API_HOST}/api/v1/${userRole === adminRoleName || userRole === superadminRoleName ? "admin/" : ""}team-cards`);
                teamUrl.searchParams.append('page', 0);
                teamUrl.searchParams.append('size', 1000);
                
                const response = await fetch(teamUrl, {
                    method: 'POST',
                    headers: { 
                        "Content-Type": "application/json",
                        "Accept": "application/json",
                        ...getCsrfConfigForFetch()
                    },
                    credentials: 'include',
                    body: JSON.stringify({ filters: [] })
                });

                if (!response.ok) {
                    throw new Error(`Ошибка загрузки данных команды: ${response.status}`);
                }

                data = await response.json();
                }
                if (!data.content?.some(card => card.id === teamId)) throw new Error('Команда не найдена.');
                
                if (data.content && data.content.length > 0) {
                    const teamCard = data.content.find(card => card.id === teamId);
                    
                    if (teamCard) {
                        if (teamCard.passive && ![adminRoleName, superadminRoleName].includes(userRole)) throw new Error('Команда отчислена. Планирование недоступно.');
                        // streams - это МАССИВ, берем первый элемент
                        if (teamCard.streams && teamCard.streams.length > 0) {
                            const stream = teamCard.streams[0];
                            setMeetingLimit(stream.meetingsCount ?? null);
                            
                            if (stream.endDate) {
                                setStreamEndDate(stream.endDate);
                                setStreamName(stream.name || 'Неизвестный поток');
                                setIsStreamActive(stream.active === true);
                                
                            }
                        } else {
                            console.warn('У карточки нет данных о потоке');
                        }
                    }
                }

                await fetchMeetings();
            } catch (err) {
                setLoadError(true);
                console.error("Ошибка при загрузке данных команды:", err);
                setError(`Не удалось загрузить данные команды: ${err.message}`);
            } finally {
                setIsLoading(false);
            }
        };

        const fetchMeetings = async () => {
            try {
                const allMeetings = [];
                let page = 0;
                let totalPages = 1;
                while (page < totalPages) {
                const url = new URL(`${backendHost}/api/v1/meetings`);
                url.searchParams.append('teamCardId', teamId);
                url.searchParams.append('page', page);
                url.searchParams.append('size', 100);
                const response = await fetch(url, {
                    method: 'GET',
                    headers: { "Content-Type": "application/json" },
                    credentials: 'include',
                });

                if (!response.ok) {
                    const errorData = await response.json();
                    throw new Error(errorData.message || 'Ошибка загрузки встреч');
                }

                const data = await response.json();
                allMeetings.push(...(data.content || []));
                totalPages = data.page?.totalPages || 1;
                page += 1;
                }
                const meetingsList = allMeetings;
                setMeetings(meetingsList);

                let maxNumber = 0;
                meetingsList.forEach(meeting => {
                    const num = parseInt(meeting.number);
                    if (!isNaN(num) && num > maxNumber) {
                        maxNumber = num;
                    }
                });

                setMeetingData(prev => ({
                    ...prev,
                    number: (maxNumber + 1).toString()
                }));
            } catch (err) {
                console.error("Ошибка при загрузке встреч:", err);
                throw err;
            }
        };

        fetchTeamData();
    }, [teamId, userRole, team]);

    const validateMeetingData = () => {
        const selectedDate = new Date(meetingData.startDate);
        if (loadError) throw new Error('Не удалось проверить данные команды и лимиты. Откройте планирование ещё раз.');
        if (Number.isNaN(selectedDate.getTime()) || selectedDate <= new Date()) throw new Error('Выберите дату и время в будущем.');
        if (meetingLimit != null && meetings.length >= meetingLimit) throw new Error('Лимит встреч в потоке исчерпан.');
        
        // Проверка 1: Поток активен
        if (!isStreamActive) {
            throw new Error(`Поток "${streamName}" не активен. Создание встреч запрещено.`);
        }
        
        // Проверка 2: Поток еще не завершен по дате
        if (streamEndDate) {
            const endDate = new Date(streamEndDate);
            endDate.setHours(23, 59, 59, 999);
            
            if (selectedDate > endDate) {
                throw new Error(`Поток "${streamName}" завершен ${endDate.toLocaleDateString()}. Дата встречи не может быть позже даты окончания потока.`);
            }
            
            // Дополнительная проверка: если поток завершен (дата в прошлом)
            const today = new Date();
            if (today > endDate) {
                throw new Error(`Поток "${streamName}" завершен ${endDate.toLocaleDateString()}. Создание новых встреч в завершенном потоке запрещено.`);
            }
        }

        // Проверка 3: Ограничение на количество встреч в неделю
        const validation = validateMeetingWeekLimit(
            meetings,
            selectedDate,
            true
        );
        
        if (!validation.isValid) {
            throw new Error(validation.errorMessage);
        }
    };

    const handleCreate = async () => {
        if (savingRef.current) return;
        try {
            validateMeetingData();
            savingRef.current = true;
            setSaving(true);

            const requestData = {
                number: meetingData.number,
                startDate: new Date(meetingData.startDate).toISOString(),
            };

            const response = await fetch(`${backendHost}/api/v1/create-meeting?teamCardId=${teamId}`, {
                method: "POST",
                headers: { 
                    "Content-Type": "application/json",
                    "Accept": "application/json", 
                    ...getCsrfConfigForFetch()
                },
                credentials: 'include',
                body: JSON.stringify(requestData),
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.message || "Ошибка при создании встречи");
            }

            const result = await response.json();
            if (!result?.id) {
                setLoadError(true);
                throw new Error('Запрос отправлен, но получить номер встречи не удалось. Закройте окно и обновите список встреч перед повтором.');
            }
            if (showSuccess) { setCreated(result); return; }
            onClose();
            const params = new URLSearchParams({ teamId });
            if (userId) params.set('username', userId);
            navigate(`/meeting/${result.id}?${params}`, { state: meetingEntryState(location) });
        } catch (error) {
            console.error("Ошибка при создании:", error);
            setError(error.message || "Произошла ошибка при создании встречи");
        } finally {
            savingRef.current = false;
            setSaving(false);
        }
    };

    const getMaxDate = () => {
        if (!streamEndDate) return null;
        
        const endDate = new Date(streamEndDate);
        endDate.setHours(23, 59, 59, 999);
        return toLocalDateTimeInput(endDate);
    };

    const getMinDate = () => {
        const now = new Date();
        return toLocalDateTimeInput(now);
    };

    // Проверяем, завершен ли поток
    const isStreamFinished = () => {
        if (!streamEndDate) return false;
        
        const endDate = new Date(streamEndDate);
        endDate.setHours(23, 59, 59, 999);
        const today = new Date();
        
        return today > endDate;
    };

    if (isLoading) {
        return (
            <Dialog title="Запланировать встречу" onClose={onClose}>
                <div className="popup-content">
                    <p>Загрузка данных команды...</p>
                </div>
            </Dialog>
        );
    }

    const streamFinished = isStreamFinished();

    if (created) return <Dialog title="Встреча запланирована" onClose={onClose}>
        <div className="tm-scheduler-success"><p>Встреча {meetingData.number}{meetingLimit ? ` из ${meetingLimit}` : ''}</p>
            <strong>{new Date(meetingData.startDate).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</strong>
            {streamName && <p>Поток «{streamName}»</p>}
            <div><button type="button" className="tm-button tm-button-secondary" onClick={onClose}>Готово</button>
                <button type="button" className="tm-button tm-button-primary" onClick={() => {
                    const params = new URLSearchParams({ teamId });
                    if (userId) params.set('username', userId);
                    onClose();
                    navigate(`/meeting/${created.id}?${params}`, { state: meetingEntryState(location) });
                }}>Открыть встречу</button></div>
        </div>
    </Dialog>;

    return (
        <Dialog title={`Запланировать встречу ${meetingData.number}${meetingLimit ? ` из ${meetingLimit}` : ''}`} onClose={() => { if (!savingRef.current) onClose(); }}>
          <div className="tm-scheduler" ref={popupRef}>
            <div className="popup-content">
                
                {streamName && streamEndDate && (
                    <div className={`stream-info ${!isStreamActive || streamFinished ? 'error' : ''}`}>
                        <p className="stream-info-text">
                            Поток: <strong>{streamName}</strong><br />
                            Дата окончания: <strong>{new Date(streamEndDate).toLocaleDateString()}</strong><br />
                            Статус: <strong>{isStreamActive ? 'Активен' : 'Неактивен'}</strong>
                        </p>
                        {(!isStreamActive || streamFinished) && (
                            <p className="stream-warning-text">
                                {!isStreamActive ? 'Поток не активен' : 'Поток завершен'}. Создание встреч невозможно.
                            </p>
                        )}
                    </div>
                )}
                
                {error && (
                    <div className="error-message" role="alert">
                        {error}
                        <button className="error-close" onClick={() => setError(null)}>×</button>
                    </div>
                )}
                {meetingLimit != null && meetings.length >= meetingLimit && <section className="tm-scheduler-limit" role="status"><h3>Лимит встреч исчерпан</h3><p>В потоке запланировано {meetings.length} из {meetingLimit} встреч. Откройте уже существующую встречу в карточке команды.</p></section>}
                
                <div className="date-selection">
                    <span className="date-label">Дата и время:</span>
                    <CustomDateTimePicker
                        inline
                        isDateDisabled={date => !validateMeetingWeekLimit(meetings, `${date}T12:00`, true).isValid}
                        value={meetingData.startDate.slice(0, 16)}
                        onChange={(newValue) => {
                            setMeetingData(prev => ({ 
                                ...prev, 
                                startDate: newValue 
                            }));
                            if (error) setError(null);
                        }}
                        min={getMinDate()}
                        max={getMaxDate()}
                        disabled={loadError || saving || !isStreamActive || streamFinished || !streamEndDate || (meetingLimit != null && meetings.length >= meetingLimit)}
                    />
                    <p className="tm-scheduler-hint">Серые — прошедшие дни. Зачёркнутые — на неделе уже 2 встречи. После окончания потока планирование недоступно.</p>
                </div>
                
                <button 
                    onClick={handleCreate} 
                    className="create-button"
                    disabled={loadError || saving || !isStreamActive || streamFinished || !streamEndDate || (meetingLimit != null && meetings.length >= meetingLimit)}
                >
                    {saving ? 'Создаём…' : meetingLimit != null && meetings.length >= meetingLimit ? 'Лимит встреч исчерпан' : (!isStreamActive || streamFinished) ?
                        "Создание запрещено" : 
                        streamEndDate ? "Создать" : "Дождитесь загрузки данных"}
                </button>
                <button type="button" className="tm-scheduler-cancel" disabled={saving} onClick={onClose}>Отмена</button>
            </div>
          </div>
        </Dialog>
    );
};

export default MeetingCreate;
