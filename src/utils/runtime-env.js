// Адрес gateway берётся в рантайме: в Docker-образе entrypoint пишет env-config.js
// (window._env_) из переменной окружения контейнера, поэтому один и тот же образ работает
// на dev и prod. При `npm start` / в тестах — fallback на process.env (сборочное значение CRA).
export const getBackendUri = () => {
    const runtime = typeof window !== 'undefined' && window._env_?.REACT_APP_BACKEND_URI;
    if (runtime) return runtime;
    const configured = process.env.REACT_APP_BACKEND_URI;
    // У тестового стенда OAuth callback и host-only cookie теперь на домене сайта.
    if (process.env.NODE_ENV === 'development' &&
        configured?.replace(/\/$/, '') === 'https://api.trackme.test.startup-poligon.com') {
        return 'https://trackme.test.startup-poligon.com';
    }
    return configured;
};
