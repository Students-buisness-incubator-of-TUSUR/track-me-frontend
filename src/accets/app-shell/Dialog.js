import { useEffect, useId, useRef } from 'react';

export default function Dialog({ title, onClose, children, className = '', id }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const element = ref.current;
    const trigger = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return <dialog ref={ref} id={id} className={`tm-dialog ${className}`} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === ref.current) onClose(); }}>
    <div className="tm-dialog-surface">
      <div className="tm-dialog-heading"><h2 id={titleId}>{title}</h2>
        <button type="button" aria-label="Закрыть" onClick={onClose}>×</button></div>
      {children}
    </div>
  </dialog>;
}
