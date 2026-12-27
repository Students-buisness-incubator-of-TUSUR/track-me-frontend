import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import WeeklyTeamReports from "./WeeklyTeamReports";

const xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const lowGrade = "Низкий рейтинг";
const missedMeetings = "Пропущенные встречи";
const chooseReport = name => {
  fireEvent.click(screen.getByRole('button', { name: 'Скачать сводку' }));
  fireEvent.click(screen.getByRole('button', { name }));
};
const originalFetch = global.fetch;
const createObjectURL = URL.createObjectURL;
const revokeObjectURL = URL.revokeObjectURL;

beforeEach(() => {
  global.fetch = jest.fn();
  URL.createObjectURL = jest.fn(() => "blob:weekly-report");
  URL.revokeObjectURL = jest.fn();
});

afterEach(() => {
  global.fetch = originalFetch;
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('keeps downloads in a compact disclosure and dismisses it without downloading', () => {
  render(<WeeklyTeamReports />);
  const trigger = screen.getByRole('button', { name: 'Скачать сводку' });
  expect(screen.queryByRole('button', { name: lowGrade })).not.toBeInTheDocument();
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const option = screen.getByRole('button', { name: lowGrade });
  option.focus();
  fireEvent.keyDown(option, { key: 'Escape' });
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(trigger);
  fireEvent.pointerDown(document.body);
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(global.fetch).not.toHaveBeenCalled();
});

test("requests the current week by default and handles an empty list", async () => {
  global.fetch.mockResolvedValue({ status: 204 });
  render(<WeeklyTeamReports />);

  chooseReport(lowGrade);
  expect(screen.getByText("Формируем отчёт…")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: 'Скачиваем…' })).toBeDisabled();
  expect(screen.queryByRole('group', { name: 'Тип сводки' })).not.toBeInTheDocument();
  expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(/low-grade\?period=CURRENT$/),
    expect.objectContaining({ credentials: "include" }));
  expect(await screen.findByText("За выбранную неделю список пуст.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: 'Скачать сводку' })).toBeEnabled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

test.each([
  [404, "Отчёт за прошлую неделю ещё не сохранён."],
  [502, "Не удалось скачать отчёт. Попробуйте ещё раз."],
])("reports backend status %s when requesting the previous week", async (status, message) => {
  global.fetch.mockResolvedValue({ status, ok: false });
  render(<WeeklyTeamReports />);

  fireEvent.change(screen.getByRole("combobox", { name: "Период" }), { target: { value: "PREVIOUS" } });
  chooseReport(missedMeetings);

  expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(/missed-meetings\?period=PREVIOUS$/),
    expect.any(Object));
  expect(await screen.findByText(message)).toBeInTheDocument();
});

test.each([
  [lowGrade, "Сводка низкий рейтинг — прошлая неделя.xlsx"],
  [missedMeetings, "Сводка пропущенные встречи — прошлая неделя.xlsx"],
])("downloads the XLSX for %s and releases its URL", async (report, filename) => {
  jest.useFakeTimers();
  const file = new Blob([new Uint8Array([0x50, 0x4b, 3, 4])], { type: xlsx });
  global.fetch.mockResolvedValue({
    status: 200,
    ok: true,
    headers: new Headers({ "Content-Type": xlsx }),
    blob: async () => file,
  });
  const onDownload = jest.fn();
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
    onDownload(this.download, this.getAttribute("href"));
  });
  render(<WeeklyTeamReports />);

  fireEvent.change(screen.getByRole("combobox", { name: "Период" }), { target: { value: "PREVIOUS" } });
  chooseReport(report);

  await waitFor(() => expect(onDownload).toHaveBeenCalledWith(filename, "blob:weekly-report"));
  expect(URL.createObjectURL).toHaveBeenCalledWith(file);
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  jest.advanceTimersByTime(1000);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:weekly-report");
});

test("does not download an XLSX with no bytes", async () => {
  global.fetch.mockResolvedValue({
    status: 200,
    ok: true,
    headers: new Headers({ "Content-Type": xlsx }),
    blob: async () => new Blob(),
  });
  render(<WeeklyTeamReports />);
  chooseReport(lowGrade);

  expect(await screen.findByText("За выбранную неделю список пуст.")).toBeInTheDocument();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

test("shows an error on a failed request and lets the user retry", async () => {
  global.fetch.mockRejectedValue(new Error("offline"));
  render(<WeeklyTeamReports />);
  chooseReport(lowGrade);

  expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось скачать отчёт");
  expect(screen.getByRole("button", { name: 'Скачать сводку' })).toBeEnabled();
});

test("does not download an HTML response from the login page", async () => {
  global.fetch.mockResolvedValue({
    status: 200,
    ok: true,
    headers: new Headers({ "Content-Type": "text/html" }),
  });
  render(<WeeklyTeamReports />);
  chooseReport(lowGrade);

  expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось скачать отчёт");
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
