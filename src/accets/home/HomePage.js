import React from "react";
import "./HomePage.css";

import {useLocation } from 'react-router-dom';
import { getBackendUri } from "../../utils/runtime-env";

const HomePage = () => {
    const clientGatewayUri = getBackendUri() || "http://localhost:8081";
    
    const location = useLocation();
    const queryParams = new URLSearchParams(location.search);
    const sessionExpired = queryParams.get('sessionExpired') === 'true';
    const handleSSOLogin = () => {

        window.location.href = `${clientGatewayUri}/oauth2/authorization/track-me-client?redirect_uri=${encodeURIComponent(window.location.origin + '/after-login')}`;
    };


    const handleYandexLogin = () => {
        window.location.href = `${clientGatewayUri}/oauth2/authorization/yandex?redirect_uri=${encodeURIComponent(window.location.origin + '/after-login')}`;
    };

    const handleGoogleLogin = () => {
        window.location.href = `${clientGatewayUri}/oauth2/authorization/google?redirect_uri=${encodeURIComponent(window.location.origin + '/after-login')}`;
    };

    return (
        <main className="home-container">
            <div className="home-content">
                <div className="home-brand"><img src="/icons/trackme-mark.svg" width="28" height="32" alt="" />TrackMe</div>
            <div className="home-box">
                {sessionExpired && (
                <div className="session-expired">
                    Ваша сессия истекла. Пожалуйста, авторизируйтесь заново.
                </div>
            )}
                <h1 className="home-title">Вход в TrackMe</h1>
                <div className="home-provider-buttons">
                    <button className="home-provider-button" onClick={handleYandexLogin}>
                        <img src="/icons/yandex-logo-rus.svg" alt="Yandex"/>Войти через Яндекс
                    </button>
                    <button className="home-provider-button" onClick={handleGoogleLogin}>
                        <img src="/icons/google-logo.svg" alt="Google"/>Войти через Google
                    </button>
                </div>
                <div className="home-divider">или по имени пользователя</div>
                <button className="home-sso-button" onClick={handleSSOLogin}>
                    Войти по имени пользователя
                </button>
            </div>
            </div>
        </main>
    );
};

export default HomePage;
