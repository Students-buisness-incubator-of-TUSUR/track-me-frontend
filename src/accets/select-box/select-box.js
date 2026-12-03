import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronIcon } from '../app-shell/ControlIcons';
import './select-box.css';

// Keep the native select for labels, form values, validation and existing onChange contracts.
// Pointer/keyboard interaction opens the same styled list on every desktop browser.
export default function SelectBox({ className = '', children, onChange, onKeyDown, onPointerDown,
  onClick, disabled = false, readOnly = false, ...props }) {
  const id = useId();
  const menuId = `select-menu-${id}`;
  const control = useRef(null);
  const menu = useRef(null);
  const wrapper = useRef(null);
  const search = useRef({ value: '', at: 0 });
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState([]);
  const [active, setActive] = useState(-1);
  const [position, setPosition] = useState({});
  const unavailable = disabled || readOnly;

  function readOptions() {
    return Array.from(control.current.options).map(option => ({ value: option.value,
      label: option.label, active: option.dataset.active === 'true', disabled: option.disabled || Boolean(option.closest('optgroup')?.disabled) }));
  }

  function show() {
    if (unavailable) return;
    const items = readOptions();
    setOptions(items);
    const selected = items.findIndex(option => option.value === control.current.value && !option.disabled);
    setActive(selected >= 0 ? selected : items.findIndex(option => !option.disabled));
    setOpen(true);
    control.current.focus({ preventScroll: true });
  }

  function choose(index) {
    if (!options[index] || options[index].disabled) return;
    const element = control.current;
    element.value = options[index].value;
    onChange?.({ target: element, currentTarget: element, type: 'change' });
    setOpen(false);
    element.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = control.current.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const upward = below < 180 && above > below;
      const height = Math.min(300, Math.max(80, upward ? above : below));
      const width = Math.min(Math.max(rect.width, 180), window.innerWidth - 24);
      setPosition({ position: 'fixed', width, maxHeight: height,
        left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
        ...(upward ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }) });
    };
    place();
    window.addEventListener('resize', place);
    const scroll = event => { if (!menu.current?.contains(event.target)) place(); };
    window.addEventListener('scroll', scroll, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', scroll, true); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dismiss = event => {
      if (!wrapper.current?.contains(event.target) && !menu.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const items = readOptions();
    setOptions(items);
    setActive(index => items[index] && !items[index].disabled ? index : items.findIndex(option => !option.disabled));
  }, [children, open]);
  useEffect(() => { if (unavailable) setOpen(false); }, [unavailable]);
  useEffect(() => {
    if (!open || active < 0 || !menu.current) return;
    const option = document.getElementById(`${menuId}-${active}`);
    if (!option) return;
    // Scroll only the list, never the document or its surrounding form.
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < menu.current.scrollTop) menu.current.scrollTop = top;
    else if (bottom > menu.current.scrollTop + menu.current.clientHeight) menu.current.scrollTop = bottom - menu.current.clientHeight;
  }, [open, active, menuId]);

  function moveActive(key) {
    const allowed = options.map((option, index) => option.disabled ? -1 : index).filter(index => index >= 0);
    if (!allowed.length) return;
    if (key === 'Home') { setActive(allowed[0]); return; }
    if (key === 'End') { setActive(allowed.at(-1)); return; }
    const offset = key === 'ArrowDown' ? 1 : -1;
    setActive(allowed[(allowed.indexOf(active) + offset + allowed.length) % allowed.length]);
  }

  function searchOption(event) {
    event.preventDefault();
    const items = open ? options : readOptions();
    if (!open) show();
    const now = Date.now();
    const value = (now - search.current.at > 700 ? '' : search.current.value) + event.key.toLocaleLowerCase();
    search.current = { value, at: now };
    const index = items.findIndex(option => !option.disabled && option.label.toLocaleLowerCase().startsWith(value));
    if (index >= 0) setActive(index);
  }

  function keyDown(event) {
    onKeyDown?.(event);
    if (event.defaultPrevented || disabled) return;
    if (readOnly) {
      preventEditing(event);
      return;
    }
    switch (event.key) {
      case 'Tab': setOpen(false); break;
      case 'Escape':
        if (!open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        break;
      case 'Enter': case ' ':
        event.preventDefault();
        if (open) choose(active); else show();
        break;
      case 'ArrowDown': case 'ArrowUp': case 'Home': case 'End':
        event.preventDefault();
        if (open) moveActive(event.key); else show();
        break;
      default:
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) searchOption(event);
    }
  }

  function preventEditing(event) {
    if (event.key !== 'Tab') event.preventDefault();
  }

  return <div ref={wrapper} className={`select-box_container tm-select ${className}${open ? ' is-open' : ''}`}>
    <select {...props} ref={control} disabled={disabled} readOnly={readOnly} onChange={onChange}
      aria-expanded={open} aria-controls={open ? menuId : undefined} aria-activedescendant={open && active >= 0 ? `${menuId}-${active}` : undefined}
      onPointerDown={event => { onPointerDown?.(event); if (!event.defaultPrevented && !unavailable && event.button !== 2) { event.preventDefault(); if (open) setOpen(false); else show(); } }}
      onMouseDown={event => { if (!unavailable) event.preventDefault(); }}
      onClick={event => { onClick?.(event); event.preventDefault(); if (!unavailable && event.detail === 0 && !open) show(); }}
      onKeyDown={keyDown} onBlur={event => { props.onBlur?.(event); if (!menu.current?.contains(event.relatedTarget)) setOpen(false); }}>
      {children}
    </select>
    <ChevronIcon expanded={open} className="tm-select-chevron" />
    {open && createPortal(<div ref={menu} id={menuId} role="listbox" className="tm-select-popover" style={position}
      aria-label={props['aria-label'] || control.current?.labels?.[0]?.textContent || 'Варианты выбора'}>
      <span id={`${menuId}-active-description`} hidden>Активный поток</span>
      {options.length ? options.map((option, index) => <div key={`${option.value}-${index}`} id={`${menuId}-${index}`} role="option" tabIndex={-1}
        aria-selected={option.value === control.current.value} aria-disabled={option.disabled || undefined}
        aria-describedby={option.active ? `${menuId}-active-description` : undefined}
        className={`tm-select-option${active === index ? ' is-active' : ''}${option.value === control.current.value ? ' is-selected' : ''}${option.disabled ? ' is-disabled' : ''}`}
        onPointerMove={() => { if (!option.disabled) setActive(index); }} onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}
        onKeyDown={event => { if (['Enter', ' '].includes(event.key)) { event.preventDefault(); choose(index); } }}>
        <span className="tm-select-option-label">{option.active && <span className="tm-select-active-dot" aria-hidden="true" />}{option.label}</span>{option.value === control.current.value && <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none"><path d="m4 10 4 4 8-8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </div>) : <div className="tm-select-empty">Нет вариантов</div>}
    </div>, control.current?.closest('dialog') || document.body)}
  </div>;
}
