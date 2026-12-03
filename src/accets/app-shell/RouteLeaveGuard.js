import { useContext } from 'react';
import { UNSAFE_DataRouterContext, useBlocker } from 'react-router-dom';
import Dialog from './Dialog';

function DataRouterGuard({ when }) {
  const blocker = useBlocker(() => typeof when === 'function' ? when() : when);
  if (blocker.state !== 'blocked') return null;
  return <Dialog title="Сохранить изменения?" onClose={() => blocker.reset()}>
    <p>Есть несохранённые изменения. Если уйти сейчас, они пропадут.</p>
    <div className="tm-leave-guard-actions"><button type="button" className="tm-button tm-button-primary" onClick={() => blocker.reset()}>Остаться на странице</button>
      <button type="button" className="tm-button tm-button-secondary" onClick={() => blocker.proceed()}>Уйти без сохранения</button></div>
  </Dialog>;
}

// Legacy isolated components can still be mounted in MemoryRouter for focused tests.
// The application data router covers PUSH, REPLACE and browser Back/Forward (POP).
export default function RouteLeaveGuard({ when }) {
  const router = useContext(UNSAFE_DataRouterContext);
  return router ? <DataRouterGuard when={when} /> : null;
}
