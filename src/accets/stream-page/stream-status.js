const STATUSES = {
    planned: { key: 'planned', label: 'Планируется' },
    active: { key: 'active', label: 'Активно' },
    completed: { key: 'completed', label: 'Завершён' },
};

// Stream dates are calendar dates (LocalDate), not UTC instants.
export function getStreamLifecycle(stream, now = new Date()) {
    const status = getStreamStatus(stream.startDate, stream.endDate, now);
    // The API also returns active=false before the start date.
    return status.key === 'active' && stream.active === false ? STATUSES.completed : status;
}

export function canManageStream(stream, role) {
    return role === 'SUPER_ADMIN' || getStreamLifecycle(stream).key !== 'completed';
}

export function getStreamStatus(startDate, endDate, now = new Date()) {
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (startDate && startDate > today) return STATUSES.planned;
    if (endDate && endDate < today) return STATUSES.completed;
    return STATUSES.active;
}
