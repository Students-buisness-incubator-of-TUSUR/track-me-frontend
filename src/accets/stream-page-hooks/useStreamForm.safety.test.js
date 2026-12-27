import { renderHook, act, waitFor } from '@testing-library/react';
import { useStreamForm } from './useStreamForm';

const response = data => ({ ok: true, json: async () => data });
const saved = { id: 'saved', name: 'Осень', startDate: '2099-09-01', endDate: '2099-12-31' };

beforeEach(() => {
  jest.spyOn(window, 'alert').mockImplementation(() => {});
  jest.spyOn(global, 'fetch').mockImplementation(async () => response([]));
});
afterEach(() => jest.restoreAllMocks());

function fill(result) {
  act(() => {
    result.current.handleNameChange({ target: { value: 'Осень' } });
    result.current.handleStartDateChange({ target: { value: '2099-09-01' } });
    result.current.handleEndDateChange({ target: { value: '2099-12-31' } });
    result.current.handleTrackStartDateChange({ target: { value: '2099-09-02' } });
    result.current.handleMeetingsCountChange({ target: { value: '5' } });
    result.current.handleCheckboxChange('market');
  });
}

test('rejects GIF stream covers and keeps the previous image', () => {
  const { result } = renderHook(() => useStreamForm(null, jest.fn()));
  act(() => result.current.handleImageUpload({ target: { files: [new File(['gif'], 'cover.gif', { type: 'image/gif' })] } }));
  expect(result.current.error).toBe('Пожалуйста, выберите файл изображения (JPEG, PNG)');
  expect(result.current.image).toBeNull();
});

test('new admin flow opens the saved stream without uploading a fake default cover', async () => {
  const navigate = jest.fn();
  global.fetch.mockImplementation(async (url, options) => response(options?.method === 'POST' ? saved : []));
  const { result } = renderHook(() => useStreamForm(null, navigate, true));
  fill(result);
  await act(async () => { await result.current.handleSubmit(); });
  expect(navigate).toHaveBeenCalledWith('/streams/saved');
  expect(global.fetch.mock.calls.some(([url]) => String(url).includes('rabbit.png'))).toBe(false);
  expect(JSON.parse(global.fetch.mock.calls.find(([, options]) => options?.method === 'POST')[1].body).description).toBe('');
});

test('retries an image upload against the same stream rather than creating a duplicate', async () => {
  const navigate = jest.fn();
  let failImage = true;
  global.fetch.mockImplementation(async (url, options) => {
    if (String(url).endsWith('/image')) return { ok: !failImage };
    return response(options?.method ? saved : []);
  });
  const { result } = renderHook(() => useStreamForm(null, navigate, true));
  fill(result);
  act(() => result.current.handleImageUpload({ target: { files: [new File(['png'], 'cover.png', { type: 'image/png' })] } }));
  await act(async () => { await result.current.handleSubmit(); });
  expect(result.current.error).toContain('Поток уже создан');
  expect(navigate).not.toHaveBeenCalled();
  failImage = false;
  await act(async () => { await result.current.handleSubmit(); });
  const writes = global.fetch.mock.calls.filter(([url]) => String(url).includes('/admin/stream'));
  expect(writes.map(([, options]) => options.method)).toEqual(['POST', 'PATCH']);
  expect(writes[1][0]).toContain('/admin/stream/saved');
  expect(navigate).toHaveBeenCalledWith('/streams/saved');
});

test('workspace create retries with the same request id and keeps outside selection untouched', async () => {
  const previousEnv = window._env_;
  window._env_ = { REACT_APP_BACKEND_URI: 'http://localhost:8081' };
  window.history.replaceState({}, '', '/organizations/org-one/workspace/streams');
  localStorage.setItem('streamId', 'outside-selection');
  let attempts = 0;
  global.fetch.mockImplementation(async (url, options) => {
    if (options?.method === 'POST') {
      attempts += 1;
      if (attempts === 1) return { ok: false, status: 503, json: async () => ({}) };
      return { ok: true, status: 200, headers: new Headers({ 'Content-Type': 'application/json' }),
        json: async () => ({ ...saved, organizationId: 'org-one' }) };
    }
    return response([]);
  });
  const navigate = jest.fn();
  try {
    const { result } = renderHook(() => useStreamForm(null, navigate, true));
    fill(result);
    await act(async () => { await result.current.handleSubmit(); });
    expect(attempts).toBe(1);
    await act(async () => { await result.current.handleSubmit(); });
    const posts = global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST');
    expect(posts).toHaveLength(2);
    const bodies = posts.map(([, options]) => JSON.parse(options.body));
    expect(bodies[0].requestId).toEqual(expect.any(String));
    expect(bodies[1].requestId).toBe(bodies[0].requestId);
    expect(bodies[1].organizationId).toBe('org-one');
    expect(localStorage.getItem('streamId')).toBe('outside-selection');
    expect(navigate).toHaveBeenCalledWith('/streams/saved');
  } finally {
    window.history.replaceState({}, '', '/');
    localStorage.clear();
    window._env_ = previousEnv;
  }
});

test('workspace retry with changed fields reports a conflict instead of silently ignoring edits', async () => {
  const previousEnv = window._env_;
  window._env_ = { REACT_APP_BACKEND_URI: 'http://localhost:8081' };
  window.history.replaceState({}, '', '/organizations/org-one/workspace/streams');
  let attempts = 0;
  global.fetch.mockImplementation(async (url, options) => {
    if (options?.method === 'POST') {
      attempts += 1;
      if (attempts === 1) return { ok: false, status: 503, json: async () => ({}) };
      return { ok: false, status: 409, headers: new Headers({ 'Content-Type': 'application/json' }),
        json: async () => ({ code: '409 CONFLICT', message: 'Поток с этим идентификатором запроса уже создан с другими данными.' }) };
    }
    return response([]);
  });
  const navigate = jest.fn();
  try {
    const { result } = renderHook(() => useStreamForm(null, navigate, true));
    fill(result);
    await act(async () => { await result.current.handleSubmit(); });
    act(() => result.current.handleNameChange({ target: { value: 'Осень (исправлено)' } }));
    await act(async () => { await result.current.handleSubmit(); });
    const posts = global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST');
    expect(posts).toHaveLength(2);
    const bodies = posts.map(([, options]) => JSON.parse(options.body));
    expect(bodies[1].name).toBe('Осень (исправлено)');
    expect(bodies[1].requestId).toBe(bodies[0].requestId);
    expect(result.current.error).toContain('уже был создан с прежними данными');
    expect(window.alert).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(result.current.saving).toBe(false);
  } finally {
    window.history.replaceState({}, '', '/');
    localStorage.clear();
    window._env_ = previousEnv;
  }
});

test('blocks a repeated submit until the first save completes', async () => {
  let finish;
  global.fetch.mockImplementation((url, options) => options?.method === 'POST' ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(response([])));
  const { result } = renderHook(() => useStreamForm(null, jest.fn(), true));
  fill(result);
  let pending;
  act(() => { pending = result.current.handleSubmit(); });
  expect(result.current.saving).toBe(true);
  await act(async () => { await result.current.handleSubmit(); });
  expect(global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
  await act(async () => { finish(response(saved)); await pending; });
  await waitFor(() => expect(result.current.saving).toBe(false));
});
