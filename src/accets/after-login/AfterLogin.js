import {useEffect, useRef, useState} from "react";
import loginService from "../../services/login-service";
import {useNavigate} from "react-router-dom";
import axios from "axios";
import { getBackendUri } from "../../utils/runtime-env";
import { getStartPage } from "../../utils/user-role";

const backendHost = (getBackendUri() || 'http://localhost:8080');

function AfterLogin() {
    const service = loginService();
    const serviceRef = useRef(service);
    serviceRef.current = service;
    const [error, setError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const navigate = useNavigate();


    useEffect(() => {
        let active = true;
        setError(false);
        // Сначала получаем CSRF-токен
        const fetchCsrfToken = async () => {
            try {
                const response = await axios.get(backendHost + '/csrf', {
                    withCredentials: true
                });

                const { token, headerName } = response.data || {};
                if (typeof token !== 'string' || !/^[A-Za-z0-9_+/=-]{1,4096}$/.test(token)
                        || !['X-CSRF-TOKEN', 'X-XSRF-TOKEN'].includes(headerName)) {
                    throw new Error('Invalid CSRF response');
                }
                localStorage.setItem('csrfToken', token);
                // Never allow a response to select an arbitrary request header.
                localStorage.setItem('csrfHeaderName', headerName === 'X-XSRF-TOKEN'
                    ? 'X-XSRF-TOKEN' : 'X-CSRF-TOKEN');

                // После получения токена запрашиваем информацию о пользователе
                return serviceRef.current.getUserInfo();
            } catch (error) {
                console.error("Error fetching CSRF token:", error);
                throw error;
            }
        };

        fetchCsrfToken()
            .then((data) => {
                if (!active) return;
                // Legacy list restoration belongs to one identity/organization, not the browser.
                const scope = JSON.stringify([data.username || '', data.organizationId || '', [...(data.roles || [])].sort()]);
                try {
                    if (sessionStorage.getItem('trackme.navigationScope') !== scope) {
                        ['trackerPageState', 'trackme.teamGroups.collapsed'].forEach(key => sessionStorage.removeItem(key));
                        ['streamId', 'streamName', 'streamSDate', 'streamEDate'].forEach(key => localStorage.removeItem(key));
                    }
                    sessionStorage.setItem('trackme.navigationScope', scope);
                } catch { /* Optional browser storage must not block authentication. */ }
                localStorage.removeItem('trackme.lastUserActivity');
                navigate(getStartPage(data.roles));
            })
            .catch(error => {
                console.error("Error during login:", error);
                if (active) setError(true);
            });
        return () => { active = false; };
    }, [navigate, attempt]);

    return error ? <div role="alert">
        <p>Не удалось завершить вход. Попробуйте ещё раз.</p>
        <button type="button" onClick={() => setAttempt(value => value + 1)}>Повторить</button>
    </div> : <p role="status">Завершаем вход…</p>;
}

export default AfterLogin;
