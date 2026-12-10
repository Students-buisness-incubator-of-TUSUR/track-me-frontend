import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import '@testing-library/jest-dom';
import SelectBox from "./select-box";

describe("SelectBox", () => {
  it('scrolls only its options list and preserves the page position when opening', () => {
    render(<SelectBox><option value="a">Alpha</option><option value="b">Beta</option></SelectBox>);
    const select = screen.getByRole('combobox');
    const focus = jest.spyOn(select, 'focus');
    const pageScroll = jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
    fireEvent.keyDown(select, { key: 'Enter' });
    const list = screen.getByRole('listbox');
    const beta = within(list).getByRole('option', { name: 'Beta' });
    Object.defineProperty(list, 'clientHeight', { value: 40 });
    Object.defineProperty(beta, 'offsetTop', { value: 80 });
    Object.defineProperty(beta, 'offsetHeight', { value: 20 });
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    expect(list.scrollTop).toBe(60);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(pageScroll).not.toHaveBeenCalled();
    focus.mockRestore();
    pageScroll.mockRestore();
  });
  it('selects a styled menu option without submitting the surrounding form', () => {
    const change = jest.fn();
    const submit = jest.fn(event => event.preventDefault());
    render(<form onSubmit={submit}><SelectBox name="status" aria-label="Status" defaultValue="a" onChange={change}><option value="a">Alpha</option><option value="b">Beta</option></SelectBox></form>);
    const select = screen.getByRole('combobox');
    fireEvent.pointerDown(select, { button: 0 });
    const menu = screen.getByRole('listbox');
    fireEvent.click(within(menu).getByRole('option', { name: 'Beta' }));
    expect(select).toHaveValue('b');
    expect(change).toHaveBeenCalledWith(expect.objectContaining({ target: select }));
    expect(new FormData(select.form).get('status')).toBe('b');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
  });

  it('supports keyboard selection, disabled options, typeahead and Escape', () => {
    render(<SelectBox defaultValue="a"><option value="a">Alpha</option><option value="b" disabled>Beta</option><option value="c">Charlie</option></SelectBox>);
    const select = screen.getByRole('combobox');
    fireEvent.keyDown(select, { key: 'c' });
    expect(select).toHaveAttribute('aria-activedescendant', within(screen.getByRole('listbox')).getByRole('option', { name: 'Charlie' }).id);
    fireEvent.keyDown(select, { key: 'Enter' });
    expect(select).toHaveValue('c');
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    fireEvent.keyDown(select, { key: 'Home' });
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    fireEvent.keyDown(select, { key: 'Enter' });
    expect(select).toHaveValue('c');
    fireEvent.keyDown(select, { key: 'Enter' });
    fireEvent.keyDown(select, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(select).toHaveFocus();
  });

  it('closes on outside interaction and does not open read-only controls', () => {
    const { rerender } = render(<SelectBox><option>A</option></SelectBox>);
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    rerender(<SelectBox readOnly><option>A</option></SelectBox>);
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
  it('preserves active-stream metadata in the styled menu without changing option names or values', () => {
    render(<SelectBox defaultValue=""><option value="">Все потоки</option><option value="active" data-active="true">Осень</option><option value="old">Архив</option></SelectBox>);
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    const menu = screen.getByRole('listbox');
    const active = within(menu).getByRole('option', { name: 'Осень' });
    expect(active).toHaveAccessibleDescription('Активный поток');
    expect(within(menu).getByRole('option', { name: 'Архив' })).not.toHaveAttribute('aria-describedby');
    fireEvent.click(active);
    expect(screen.getByRole('combobox')).toHaveValue('active');
  });

  it("renders a select element", () => {
    render(<SelectBox />);
    expect(screen.getByRole("combobox")).toBeInTheDocument();
  });

  it("applies custom className", () => {
    const { container } = render(<SelectBox className="custom" />);
    // Wrapper styling is the public contract being checked here.
    // eslint-disable-next-line testing-library/no-node-access
    expect(container.firstChild).toHaveClass("select-box_container", "custom");
  });

  it("renders children as options", () => {
    render(
      <SelectBox>
        <option value="a">A</option>
        <option value="b">B</option>
      </SelectBox>
    );
    expect(screen.getByRole("option", { name: "A" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "B" })).toBeInTheDocument();
  });

  it("passes additional props to select", () => {
    render(<SelectBox data-testid="sel" disabled />);
    const select = screen.getByTestId("sel");
    expect(select).toBeDisabled();
  });
});
