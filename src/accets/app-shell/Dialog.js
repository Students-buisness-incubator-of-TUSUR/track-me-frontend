import { useEffect, useId, useRef } from 'react';

export default function Dialog({ title, onClose, children, className = '', id }) {
  const ref = useRef(null);
  const titleId = useId();
  const closeHandler = useRef(onClose);
  useEffect(() => { closeHandler.current = onClose; }, [onClose]);
  useEffect(() => {
    const element = ref.current;
    const trigger = document.activeElement;
    const dismissBackdrop = event => { if (event.target === element) closeHandler.current(); };
    element.addEventListener('click', dismissBackdrop);
    element.showModal();
    return () => {
      element.close();
      element.removeEventListener('click', dismissBackdrop);
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return <dialog ref={ref} id={id} className={`tm-dialog ${className}`} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="tm-dialog-surface">
      <div className="tm-dialog-heading"><h2 id={titleId}>{title}</h2>
        <button type="button" aria-label="Закрыть" onClick={onClose}>×</button></div>
      {children}
    </div>
  </dialog>;
}
