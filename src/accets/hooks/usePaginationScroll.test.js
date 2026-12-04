import { render, screen } from '@testing-library/react';
import usePaginationScroll from './usePaginationScroll';

function List({ page, ready, extra = '' }) {
  const start = usePaginationScroll(page, ready);
  return <div style={{ overflowY: 'auto', height: 200 }}>
    {ready && <section ref={start} aria-label="List">Page {page}{extra}</section>}
  </div>;
}

test('scrolls the rendered list on forward, back and page jumps, never on mount or same-page changes', () => {
  const scroll = jest.fn();
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = scroll;
  try {
    const view = render(<List page={2} ready={false} />);
    view.rerender(<List page={2} ready />);
    expect(scroll).not.toHaveBeenCalled();
    view.rerender(<List page={3} ready={false} />);
    expect(scroll).not.toHaveBeenCalled();
    view.rerender(<List page={3} ready />);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.instances[0]).toBe(screen.getByRole('region', { name: 'List' }));
    expect(scroll).toHaveBeenLastCalledWith({ block: 'start', inline: 'nearest', behavior: 'instant' });
    view.rerender(<List page={3} ready extra="modal or refreshed data" />);
    view.rerender(<List page={3} ready={false} />);
    view.rerender(<List page={3} ready />);
    expect(scroll).toHaveBeenCalledTimes(1);
    view.rerender(<List page={2} ready />);
    view.rerender(<List page={7} ready />);
    expect(scroll).toHaveBeenCalledTimes(3);
  } finally {
    Element.prototype.scrollIntoView = original;
  }
});
