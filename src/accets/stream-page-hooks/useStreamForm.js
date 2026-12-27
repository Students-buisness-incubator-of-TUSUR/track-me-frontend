const { useCallback, useEffect, useRef, useState, useMemo } = require('react');
const { workspaceFetch: fetch, selectedWorkspaceOrganization } = require('../../services/organization-workspace-fetch');
const { getCsrfConfigForFetch } = require('../../utils/csrf-utils');
const { getBackendUri } = require('../../utils/runtime-env');
let fallbackRequestCounter = 0;
const createRequestId = () => {
  const source = typeof window !== 'undefined' ? window.crypto : undefined;
  if (source && typeof source.randomUUID === 'function') return source.randomUUID();
  if (source && typeof source.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    source.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  fallbackRequestCounter += 1;
  return `create-${Date.now().toString(36)}-${fallbackRequestCounter}`;
};

const getSubmitErrorMessage = (error, { isEditMode, hasSavedStream, openStreamDetails }) => {
  if (!isEditMode && !hasSavedStream && error?.status === 409) {
    return 'Поток уже был создан с прежними данными, поэтому изменения не сохранены. Обновите страницу и отредактируйте существующий поток.';
  }
  if (!isEditMode && hasSavedStream && openStreamDetails) {
    return 'Поток уже создан, но сохранение данных или обложки не завершено. Повторная попытка обновит этот поток.';
  }
  return isEditMode
    ? 'Не удалось обновить поток или загрузить изображение.'
    : 'Не удалось создать поток или загрузить изображение.';
};

const buildStreamRequestData = ({
  name, description, startDate, endDate, trackStartDate, trackingStages,
  meetingsCount, selectedCheckboxes, isEditMode, getCreateRequestId,
}) => ({
  name,
  description,
  startDate,
  endDate,
  ...(trackingStages === null
    ? { trackStartDate }
    : { trackingStages: trackingStages.map(({ startDate, endDate }) => ({ startDate, endDate })) }),
  meetingsCount,
  ntiMarketIds: selectedCheckboxes,
  ...(selectedWorkspaceOrganization() && !isEditMode ? { requestId: getCreateRequestId() } : {}),
});

const getMeetingsCountError = (meetingsCount, customMeetingsCount) => {
  if (meetingsCount !== 'custom') return null;
  if (!customMeetingsCount) return 'Пожалуйста, заполните количество встреч.';
  const count = Number(customMeetingsCount);
  return count < 1 || count > 100 ? 'Количество встреч должно быть от 1 до 100.' : null;
};

const getTrackingStagesError = (stages, startDate, endDate) => {
  const sortedStages = [...stages].sort((a, b) => a.startDate.localeCompare(b.startDate));
  if (sortedStages.some(stage => !stage.startDate || !stage.endDate
    || stage.startDate < startDate || stage.endDate > endDate || stage.startDate > stage.endDate)) {
    return 'Даты этапа трекинга должны быть в пределах периода потока.';
  }
  if (sortedStages.some((stage, index) => index > 0 && stage.startDate <= sortedStages[index - 1].endDate)) {
    return 'Этапы трекинга не должны пересекаться.';
  }
  return null;
};

const useStreamForm = (streamId = null, navigate = () => {}, openStreamDetails = false) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const savedStreamRef = useRef(null);
  const createRequestIdRef = useRef(null);
  const getCreateRequestId = () => {
    if (!createRequestIdRef.current) {
      createRequestIdRef.current = createRequestId();
    }
    return createRequestIdRef.current;
  };
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showCheckboxes2, setShowCheckboxes2] = useState(false);
  const [error, setError] = useState(null);
  const [checkboxesData2, setCheckboxesData2] = useState([]);
  const [selectedCheckboxes, setSelectedCheckboxes] = useState([]);
  const [image, setImage] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const backendHost = (getBackendUri() || 'http://localhost:8080') + '/backend';
  const checkboxesRef = useRef(null);
  const errorRef = useRef(null);
  const [trackStartDate, setTrackStartDate] = useState('');
  const [trackingStages, setTrackingStages] = useState([]);
  const nextStageId = useRef(0);

  const addTrackingStage = () => {
    const stage = { id: nextStageId.current++, startDate: '', endDate: '' };
    setTrackingStages(stages => [...(stages ?? []), stage]);
  };
  const updateTrackingStage = (id, field, value) => {
    setTrackingStages(stages => stages.map(stage =>
      stage.id === id ? { ...stage, [field]: value } : stage
    ));
  };
  const removeTrackingStage = (id) => {
    setTrackingStages(stages => stages.filter(stage => stage.id !== id));
  };

const [meetingsCount, setMeetingsCount] = useState('');
const [customMeetingsCount, setCustomMeetingsCount] = useState('');
const [showCustomInput, setShowCustomInput] = useState(false);

// Добавьте в начало хука useStreamForm
const meetingOptions = useMemo(() => [5, 10, 15, 20], []);
const handleCustomMeetingsCountChange = (e) => {
  const value = e.target.value;
  if (value === '' || (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 100)) {
    setCustomMeetingsCount(value);
  }
};

const formatDate = (dateStr) => {
  return dateStr.split('T')[0]
}

  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [error]);

  const fetchCheckboxesData = useCallback(async () => {
    try {
      const response = await fetch(`${backendHost}/api/v1/streams/nti-markets`, {
        credentials: 'include',
      });
      if (!response.ok) throw new Error('Network error');
      const data = await response.json();
      setCheckboxesData2(data);
    } catch {
      // Show a catalog-specific error without exposing transport/server details.
      setError('Не удалось загрузить данные для чекбоксов.');
    }
  }, [backendHost]);

  const fetchStreamImage = useCallback(async (id) => {
    try {
      const response = await fetch(`${backendHost}/api/v1/streams/${id}/image`, {
        credentials: 'include',
      });
      if (!response.ok) return null;
      const blob = await response.blob();
      return URL.createObjectURL(blob);
    } catch {
      // An unavailable optional cover falls back to the stream placeholder.
      return null;
    }
  }, [backendHost]);

  const fetchStreamData = useCallback(async () => {
  if (!streamId) return;
  try {
    const response = await fetch(`${backendHost}/api/v1/admin/stream/${streamId}`, {
      credentials: 'include',
    });
    if (!response.ok) throw new Error('Network error');
    const result = await response.json();
    setName(result.name);
    setDescription(result.description || '');
    setStartDate(formatDate(result.startDate));
    setEndDate(formatDate(result.endDate));
    setTrackStartDate(result.trackStartDate ? formatDate(result.trackStartDate) : '');
    setTrackingStages(result.trackingStages?.map(stage => ({
      ...stage,
      id: nextStageId.current++,
    })) ?? (result.trackStartDate ? null : []));
    
    // Исправляем установку meetingsCount
    if (result.meetingsCount) {
      const meetingsCountValue = String(result.meetingsCount);
      // Проверяем, есть ли значение в предопределенных опциях
      if (meetingOptions.includes(Number(meetingsCountValue))) {
        setMeetingsCount(meetingsCountValue);
      } else {
        // Если значения нет в опциях, устанавливаем "custom" и заполняем customMeetingsCount
        setMeetingsCount('custom');
        setCustomMeetingsCount(meetingsCountValue);
        setShowCustomInput(true);
      }
    } else {
      setMeetingsCount('');
    }
    
    if (result.ntiMarkets && result.ntiMarkets.length > 0) {
      const selectedMarketIds = result.ntiMarkets.map((market) => market.id);
      setSelectedCheckboxes(selectedMarketIds);
    }
    const imageUrl = await fetchStreamImage(streamId);
    if (imageUrl) setImage(imageUrl);
  } catch {
    // Keep the editor available with a stable, retryable load error.
    setError('Не удалось загрузить данные потока.');
  }
}, [backendHost, streamId, fetchStreamImage, meetingOptions]);
const handleTrackStartDateChange = (e) => {
  setTrackingStages(null);
  setTrackStartDate(formatDate(e.target.value));
}
const handleMeetingsCountChange = (e) => {
  const value = e.target.value;
  setMeetingsCount(value);
  
  if (value === 'custom') {
    setShowCustomInput(true);
    setCustomMeetingsCount('');
  } else {
    setShowCustomInput(false);
    setCustomMeetingsCount('');
  }
};

  useEffect(() => {
    fetchCheckboxesData();
    if (streamId) fetchStreamData();
  }, [fetchCheckboxesData, fetchStreamData, streamId]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (checkboxesRef.current && !checkboxesRef.current.contains(event.target)) {
        setShowCheckboxes2(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);
// В хуке добавьте автофокус при появлении поля ввода
useEffect(() => {
  if (showCustomInput) {
    // Автофокус на поле ввода при его появлении
    const input = document.querySelector('.create-stream-custom-input');
    if (input) {
      input.focus();
    }
  }
}, [showCustomInput]);
  const handleShowCheckboxes2 = () => setShowCheckboxes2(!showCheckboxes2);

  const handleCheckboxChange = (id) => {
    if (selectedCheckboxes.includes(id)) {
      setSelectedCheckboxes(selectedCheckboxes.filter((checkboxId) => checkboxId !== id));
    } else if (selectedCheckboxes.length < 3) {
      setSelectedCheckboxes([...selectedCheckboxes, id]);
    } else {
      alert('Можно выбрать не более трёх чекбоксов.');
    }
  };

  const handleNameChange = (e) => setName(e.target.value.slice(0, 50));

  const handleStartDateChange = (e) => {
    let value = formatDate(e.target.value);
    setStartDate(value);
  };

  const handleEndDateChange = (e) => {
    let value = formatDate(e.target.value);
    setEndDate(value);
  };

 const isValidDate = (date) => {
  if (!date) return true; // Пустая дата допустима для trackStartDate
  const [year, month, day] = date.split('-').map(Number);
  if (isNaN(day) || isNaN(month) || isNaN(year)) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const daysInMonth = new Date(year, month, 0).getDate();
  if (day > daysInMonth) return false;
  return true;
};

  const MAX_IMAGE_SIZE_MB = 2;
  const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024;

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (!['image/jpeg', 'image/png'].includes(file.type)) {
        setError('Пожалуйста, выберите файл изображения (JPEG, PNG)');
        return;
      }
      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        setError(`Размер изображения не должен превышать ${MAX_IMAGE_SIZE_MB} мб`);
        e.target.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => setImage(reader.result);
      reader.readAsDataURL(file);
      setImageFile(file);
    }
  };
const deleteStream = async () => {
  try {
    const response = await fetch(`${backendHost}/api/v1/admin/stream/${streamId}`, {
      method: 'DELETE',
      headers: getCsrfConfigForFetch(),
      credentials: 'include',
    });
    
    if (!response.ok) throw new Error('Network error');
    
    alert('Поток успешно удален!');
    navigate('/streams');
  } catch {
    // Keep the editor open with an operation-specific message so deletion can be retried.
    setError('Не удалось удалить поток.');
  }
};
  const validateForm = () => {
  if (!name || !startDate || !endDate || (trackingStages === null && !trackStartDate) || !meetingsCount) {
    setError('Пожалуйста, заполните все обязательные поля.');
    return false;
  }
  if (selectedCheckboxes.length === 0) {
    setError('Пожалуйста, укажите хотя бы один рынок НТИ.');
    return false;
  }
  if (!isValidDate(startDate)) {
    setError('Некорректная дата начала потока');
    return false;
  }
  if (!isValidDate(endDate)) {
    setError('Некорректная дата конца потока');
    return false;
  }
  if (trackingStages === null && !isValidDate(trackStartDate)) {
    setError('Некорректная дата начала трекшен-митинга');
    return false;
  }
  const todayDateObj = new Date(new Date().toISOString().split('T')[0]);
  const startDateObj = new Date(startDate);
  const endDateObj = new Date(endDate);
  const trackStartDateObj = new Date(trackStartDate);
  if (todayDateObj >= endDateObj) {
    setError('Дата конца потока должна быть в будущем.');
    return false;
  }
  if (startDateObj > endDateObj) {
    setError('Дата начала должна быть раньше даты конца.');
    return false;
  }
  if (trackingStages === null && (trackStartDateObj < startDateObj || trackStartDateObj > endDateObj)) {
    setError('Дата начала трекшен-митинга должна быть между датой начала и конца потока.');
    return false;
  }
  const stagesError = getTrackingStagesError(trackingStages ?? [], startDate, endDate);
  if (stagesError) {
    setError(stagesError);
    return false;
  }
  const meetingsCountError = getMeetingsCountError(meetingsCount, customMeetingsCount);
  if (meetingsCountError) {
    setError(meetingsCountError);
    return false;
  }
  return true;
};

  async function uploadStreamCover(isEditMode, streamResult) {
    if (imageFile) {
      const formData = new FormData();
      formData.append('file', imageFile);
      const imageResponse = await fetch(
        `${backendHost}/api/v1/streams/${savedStreamRef.current.id}/image`,
        {
          method: 'POST',
          headers: { ...getCsrfConfigForFetch() },
          credentials: 'include',
          body: formData,
        }
      );
      if (!imageResponse.ok) throw new Error('Image upload failed');
    } else if (!isEditMode && !openStreamDetails) {
      const defaultImageResponse = await fetch('rabbit.png');
      if (!defaultImageResponse.ok) throw new Error('Default image fetch failed');
      const defaultImageBlob = await defaultImageResponse.blob();
      const formData = new FormData();
      formData.append('file', defaultImageBlob, 'rabbit.png');
      const imageResponse = await fetch(
        `${backendHost}/api/v1/streams/${streamResult.id}/image`,
        {
          method: 'POST',
          headers: { ...getCsrfConfigForFetch() },
          credentials: 'include',
          body: formData,
        }
      );
      if (!imageResponse.ok) throw new Error('Image upload failed');
    }
  }

  async function saveStream(requestData, isEditMode) {
    const savedId = isEditMode ? streamId : savedStreamRef.current?.id;
    const url = savedId != null
      ? `${backendHost}/api/v1/admin/stream/${savedId}`
      : `${backendHost}/api/v1/admin/stream`;
    const method = savedId != null ? 'PATCH' : 'POST';

    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', ...getCsrfConfigForFetch() },
      credentials: 'include',
      body: JSON.stringify(requestData),
    });
    if (!response.ok) {
      const error = new Error('Network error');
      error.status = response.status;
      throw error;
    }
    const streamResult = await response.json();
    savedStreamRef.current = { ...streamResult, id: savedId ?? streamResult.id };
    return streamResult;
  }

  const handleSubmit = async (isEditMode = false) => {
  if (savingRef.current) return;
  setError('');
  if (!validateForm()) return;
  savingRef.current = true;
  setSaving(true);

  const finalMeetingsCount = meetingsCount === 'custom' ? Number(customMeetingsCount) : Number(meetingsCount);
  const requestData = buildStreamRequestData({
    name,
    description,
    startDate,
    endDate,
    trackStartDate,
    trackingStages,
    meetingsCount: finalMeetingsCount,
    selectedCheckboxes,
    isEditMode,
    getCreateRequestId,
  });

  try {
    const streamResult = await saveStream(requestData, isEditMode);
    await uploadStreamCover(isEditMode, streamResult);

    alert(isEditMode ? 'Поток успешно обновлен!' : 'Поток успешно создан!');
    if (!selectedWorkspaceOrganization()) {
      localStorage.setItem("streamName", streamResult.name)
      localStorage.setItem("streamId", savedStreamRef.current.id)
      localStorage.setItem("streamSDate", streamResult.startDate)
      localStorage.setItem("streamEDate", streamResult.endDate)
    }
    navigate(openStreamDetails ? `/streams/${encodeURIComponent(savedStreamRef.current.id)}` : '/team-cards');
  } catch (error) {
    // Preserve the saved identity for safe retries and show the appropriate operation error.
    setError(getSubmitErrorMessage(error, {
      isEditMode,
      hasSavedStream: Boolean(savedStreamRef.current),
      openStreamDetails,
    }));
  } finally {
    savingRef.current = false;
    setSaving(false);
  }
};

  return {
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
  showCustomInput,
  setShowCustomInput, // Добавляем в возвращаемые значения
  handleMeetingsCountChange,
  handleCustomMeetingsCountChange,
  showCheckboxes2,
  error,
  checkboxesData2,
  selectedCheckboxes,
  image,
  checkboxesRef,
  errorRef,
  handleNameChange,
  handleStartDateChange,
  handleEndDateChange,
  handleTrackStartDateChange,
  handleShowCheckboxes2,
  handleCheckboxChange,
  handleImageUpload,
  handleSubmit,
  deleteStream,
  setError
};
};

export { useStreamForm };
