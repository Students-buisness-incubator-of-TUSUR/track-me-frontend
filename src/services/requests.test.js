import { fetchReports, fetchAdministrators, fetchTrackers, fetchStreams, fetchTeams, fetchUserInfo, fetchUserPhoto, updateUserInfo, updateUserPhoto, fetchMeetingReportExcel, fetchMeetingReport, fetchMyTrackerMeetingReport, fetchMyTrackerMeetingReportExcel, fetchUserTeams, fetchReportExcel } from './requests';

// Mock global fetch
global.fetch = jest.fn();

test('uses the existing administrators API with pagination and filters', async () => {
  fetch.mockResolvedValue({ ok: true });
  const filters = [{ fieldName: 'accountNonLocked', type: 'EQ', value: false }];
  await fetchAdministrators({ page: 2, size: 16, sort: ['fullName,asc'], filters });
  expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining('/api/v1/users/administrators?page=2&size=16&sort=fullName,asc'), expect.objectContaining({
    method: 'POST', credentials: 'include', body: JSON.stringify({ filters }),
  }));
});

describe('fetchMeetingReport', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should construct correct URL with page, size and array of sort', async () => {
    fetch.mockResolvedValue({ ok: true });
    const params = {
      streamId: 'uuid-123',
      filters: [{ fieldName: 'team', type: 'EQ', value: 'Alpha' }],
      page: 0,
      size: 10,
      sort: ['name,asc', 'date,desc']
    };

    await fetchMeetingReport(params);

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('api/v1/meetings/reports?streamId=uuid-123&page=0&size=10&sort=name,asc&sort=date,desc'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ filters: params.filters })
      })
    );
  });

  it('should handle single sort string and undefined page/size', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchMeetingReport({ streamId: '1', sort: 'name,asc' });

    const callUrl = fetch.mock.calls[0][0];
    expect(callUrl).toContain('sort=name,asc');
    expect(callUrl).not.toContain('page=');
    expect(callUrl).not.toContain('size=');
    
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ filters: [] });
  });
});

describe('fetchMyTrackerMeetingReport', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('posts filters to the current tracker report endpoint', async () => {
    fetch.mockResolvedValue({ ok: true });
    const filters = [{ fieldName: 'teamName', type: 'EQ', value: 'Команда А' }];

    await fetchMyTrackerMeetingReport({
      filters,
      page: 0,
      size: 20,
      sort: ['teamName,asc', 'startDate,desc'],
    });

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('api/v1/tracker/meetings/reports/my?page=0&size=20&includeInactiveStreams=false&sort=teamName,asc&sort=startDate,desc'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ filters }),
      })
    );
    expect(fetch.mock.calls[0][0]).toContain('includeInactiveStreams=false');
  });

  it('sends selected stream and inactive visibility to both tracker report endpoints', async () => {
    fetch.mockResolvedValue({ ok: true });
    const options = { filters: [], page: 0, size: 20, streamId: 'stream/1', includeInactiveStreams: true };

    await fetchMyTrackerMeetingReport(options);
    await fetchMyTrackerMeetingReportExcel(options);

    expect(fetch.mock.calls[0][0]).toContain('streamId=stream%2F1&includeInactiveStreams=true');
    expect(fetch.mock.calls[1][0]).toContain('streamId=stream%2F1&includeInactiveStreams=true');
  });

  it('exports the tracker report with filters and sort', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchMyTrackerMeetingReportExcel({
      filters: [],
      sort: 'startDate,desc',
    });

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('api/v1/tracker/meetings/reports/my/excel?includeInactiveStreams=false&sort=startDate%2Cdesc'),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
        body: JSON.stringify({ filters: [] }),
      })
    );
  });
});

describe('fetchMeetingReportExcel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should set correct headers and handle sort array', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchMeetingReportExcel({ 
      streamId: '456', 
      sort: ['team,asc', 'status,desc'],
      filters: null 
    });

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('reports/excel?streamId=456&sort=team,asc&sort=status,desc'),
      expect.objectContaining({
        headers: expect.objectContaining({
          'Accept': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        })
      })
    );
  });

  it('should handle single sort string', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchMeetingReportExcel({ streamId: '456', sort: 'single,asc' });

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('sort=single,asc'),
      expect.any(Object)
    );
  });
});


describe('fetchReports', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should use correct URL for different page/size', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchReports({ page: 2, size: 20 });

    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('page=2&size=20'),
      expect.any(Object)
    );
  });
});


describe('fetchTrackers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should use correct URL for different page/size', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchTrackers({ page: 2, size: 20 });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('page=2&size=20&sort=username,asc'),
      expect.any(Object)
    );
  });
  it('should use correct URL for different page/size and sort', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchTrackers({ page: 2, size: 20, sort: ["username,desc"] });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('page=2&size=20&sort=username,desc'),
      expect.any(Object)
    );
  });

  
});


describe('fetchStreams', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('selects the admin endpoint and preserves explicit filters', async () => {
    fetch.mockResolvedValue({ ok: true });
    const filters = [{ fieldName: 'name', type: 'LIKE', value: 'Autumn' }];
    await fetchStreams({ admin: true, page: 0, size: 100, filters });
    const [url, options] = fetch.mock.calls[0];
    expect(url).toContain('/api/v1/admin/streams?');
    expect(options.credentials).toBe('include');
    expect(JSON.parse(options.body)).toEqual({ filters });
  });

  it('should use correct URL for different page/size', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchStreams({ page: 2, size: 20 });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('page=2&size=20&sort=name,asc'),
      expect.any(Object)
    );
  });
  it('should use correct URL for different page/size and sort', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchStreams({ page: 2, size: 20, sort: ["name,desc"] });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('page=2&size=20&sort=name,desc'),
      expect.any(Object)
    );
  });
});


describe('fetchTeams', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should use correct URL for different page/size (non-admin)', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchTeams({ page: 2, size: 20, admin: false });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('v1/team-cards?page=2&size=20'),
      expect.any(Object)
    );
  });

  it('should use admin URL when admin=true', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchTeams({ page: 1, size: 10, admin: true });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('v1/admin/team-cards?page=1&size=10'),
      expect.any(Object)
    );
  });
});

describe('fetchUserInfo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should use current user endpoint when username is null', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchUserInfo({});

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('account/info'),
      expect.any(Object)
    );
  });

  it('should use specific user endpoint when username provided', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchUserInfo({ username: 'testuser' });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('users/testuser/info'),
      expect.any(Object)
    );
  });
});

describe('fetchUserPhoto', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should use current user photo endpoint when username is null', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchUserPhoto({});

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('account/photo'),
      expect.any(Object)
    );
  });

  it('should use specific user photo endpoint when username provided', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchUserPhoto({ username: 'testuser' });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('users/testuser/photo'),
      expect.any(Object)
    );
  });
});

describe('updateUserInfo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should send POST with user data to update endpoint', async () => {
    fetch.mockResolvedValue({ ok: true });
    const newUserData = { name: 'New Name', email: 'new@example.com' };

    await updateUserInfo({ newUserData });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('account/update'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(newUserData)
      })
    );
  });
});

describe('updateUserPhoto', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should send FormData with photo file to update endpoint', async () => {
    fetch.mockResolvedValue({ ok: true });
    const mockFile = new File(['content'], 'photo.jpg', { type: 'image/jpeg' });

    await updateUserPhoto({ newUserPhotoFile: mockFile });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('account/photo'),
      expect.objectContaining({
        method: 'POST',
        body: expect.any(FormData)
      })
    );
  });
});

describe('fetchUserTeams', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should call correct endpoint with username', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchUserTeams('testuser');

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('admin/team-cards/by-user?username=testuser'),
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          'Accept': 'application/json'
        })
      })
    );
  });

  it('encodes Cyrillic, spaces and special characters in username', async () => {
    fetch.mockResolvedValue({ ok: true });
    const username = 'Иван Иванов&?';

    await fetchUserTeams(username);

    const requestUrl = fetch.mock.calls[0][0];
    expect(new URL(requestUrl).searchParams.get('username')).toBe(username);
    expect(requestUrl).not.toContain(username);
  });
});

describe('fetchReportExcel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should call correct endpoint for excel report', async () => {
    fetch.mockResolvedValue({ ok: true });

    await fetchReportExcel({ filters: [{ fieldName: 'status', type: 'EQ', value: 'OK' }] });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('team-cards/reports/excel'),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Accept': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        })
      })
    );
  });
});
