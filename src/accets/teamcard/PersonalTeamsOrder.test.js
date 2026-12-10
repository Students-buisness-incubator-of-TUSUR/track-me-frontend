import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useGetUserInfo } from "../../services/util";
import { fetchStreams, fetchTrackers } from "../../services/requests";
import TrackerPage from "./TrackerPage";

jest.mock("../app-shell/AppShell", () => function Shell({ children }) { return <main>{children}</main>; });
jest.mock("../../services/util", () => ({ useGetUserInfo: jest.fn() }));
jest.mock("../../services/requests", () => ({ fetchStreams: jest.fn(), fetchTrackers: jest.fn() }));
jest.mock("../../utils/csrf-utils", () => ({ getCsrfConfigForFetch: () => ({}) }));

const year = new Date().getFullYear();
const streams = [
  { id: "late", name: "Поздний поток", startDate: `${year - 2}-01-01`, endDate: `${year + 2}-12-31` },
  { id: "early", name: "Ранний поток", startDate: `${year - 1}-01-01`, endDate: `${year + 1}-06-30` },
  { id: "old", name: "Архивный поток", startDate: `${year - 4}-01-01`, endDate: `${year - 3}-12-31` },
];
const roles = ["TRACKER", "ADMIN", "SUPER_ADMIN"];
const team = (id, name, averageGrade, stream = streams[0], passive = false) => ({
  id, name, averageGrade, passive, streams: [stream],
  enabled: true, description: "", username: "owner",
});
const response = body => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  fetchStreams.mockResolvedValue({ ok: true, json: async () => ({ content: streams }) });
  fetchTrackers.mockResolvedValue({ ok: true, json: async () => ({ content: [] }) });
  window.scrollTo = jest.fn();
  window.HTMLElement.prototype.scrollIntoView = jest.fn();
  URL.createObjectURL = jest.fn(() => "blob:stream");
  URL.revokeObjectURL = jest.fn();
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});

const renderPersonalList = (role, getPage, totalPages = 1, passive = false) => {
  useGetUserInfo.mockReturnValue({ username: role === "TRACKER" ? "owner" : "admin", roles: [role] });
  global.fetch = jest.fn((url, options) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/team-cards")) {
      const filters = JSON.parse(options.body).filters;
      expect(filters).toContainEqual({ fieldName: "username", type: "EQ", value: "owner" });
      expect(filters.some(filter => filter.fieldName === "streams.name")).toBe(false);
      const cutoff = filters.find(filter => filter.fieldName === "streams.endDate" && filter.type === "GTE")?.value;
      return response({ content: getPage(Number(parsed.searchParams.get("page")))
        .filter(card => !cutoff || card.streams.some(stream => stream.endDate >= cutoff)), page: { totalPages } });
    }
    if (parsed.pathname.endsWith("/streams")) return response({ content: streams });
    if (parsed.pathname.endsWith("/image")) {
      return Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob()) });
    }
    return response({ content: [] });
  });
  const route = role === "TRACKER" ? "/team-cards" : "/all-team-cards?username=owner";
  return render(<MemoryRouter initialEntries={[`${route}${passive ? `${route.includes('?') ? '&' : '?'}passive=1` : ''}`]}>
    <TrackerPage />
  </MemoryRouter>);
};

const renderedIds = () => screen.queryAllByRole("link")
  .map(link => link.getAttribute("href"))
  .filter(href => /^\/teamcard\/[^/?]+$/.test(href) && href !== "/teamcard/create")
  .map(href => href.split("/").at(-1));

test.each(roles)("%s keeps personal streams intact and puts expelled teams last within each active stream", async role => {
  const cards = [
    team("expelled-early", "Отчисленный лидер", 1, streams[1], true),
    team("beta", "Beta", 0.9, streams[0], true),
    team("early", "Обычная ранняя", 0.99, streams[1]),
    team("fir", "Ёлка", 0.9, streams[0], true),
    team("late", "Обычная поздняя", 0.1),
    team("alpha", "Alpha", 0.9, streams[0], true),
    team("birch", "Берёза", 0.9, streams[0], true),
    team("low", "Альфа", 0.5, streams[0], true),
    team("archive", "Архивная", 1, streams[2]),
  ];
  const expected = ["late", "birch", "fir", "alpha", "beta", "low", "early", "expelled-early"];
  renderPersonalList(role, () => cards);

  await screen.findByText("Обычная ранняя");
  expect(renderedIds()).toEqual(["late", "early"]);
  expect(screen.queryByText("Архивная")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("checkbox", { name: "Показывать отчисленные команды" }));
  await screen.findByText("Всего команд: 8");
  expect(renderedIds()).toEqual(["late", "birch", "fir", "alpha", "beta", "early", "expelled-early"]);
  fireEvent.click(screen.getByRole("button", { name: "Показать ещё 1 команд" }));
  expect(renderedIds()).toEqual(expected);
  fireEvent.click(screen.getByRole("checkbox", { name: "Показывать завершённые потоки" }));
  await screen.findByRole("link", { name: "Архивная" });
  expect(renderedIds()).toEqual([...expected, "archive"]);
  const requests = global.fetch.mock.calls.filter(([input]) => new URL(input).pathname.endsWith("/team-cards"));
  expect(requests.every(([input]) => new URL(input).pathname.endsWith(role === "TRACKER" ? "/api/v1/team-cards" : "/api/v1/admin/team-cards"))).toBe(true);
});

test.each(roles)("%s reorders teams after expulsion, restoration and rating refresh", async role => {
  let cards = [team("first", "Первая", 0.9), team("second", "Вторая", 0.4),
    team("early", "Ранний лидер", 1, streams[1])];
  renderPersonalList(role, () => cards, 1, true);
  await screen.findByText("Ранний лидер");
  expect(renderedIds()).toEqual(["first", "second", "early"]);

  cards = cards.map(card => card.id === "first" ? { ...card, passive: true } : card);
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(renderedIds()).toEqual(["second", "first", "early"]));

  cards = cards.map(card => card.id === "first" ? { ...card, passive: false } : card);
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(renderedIds()).toEqual(["first", "second", "early"]));
  cards = cards.map(card => card.id === "first" ? { ...card, averageGrade: 0.1 } : card);
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(renderedIds()).toEqual(["second", "first", "early"]));
});

test.each(roles)("%s sorts all backend pages before limiting a large personal stream to five rows", async role => {
  const eligible = Array.from({ length: 99 }, (_, index) =>
    team(`eligible-${index}`, `Команда ${index}`, 0.8 - index / 1000));
  const expelled = team("expelled", "Отчисленная", 1, streams[0], true);
  const lastBackendTeam = team("last-backend", "Последняя серверная", 0.9);
  const pages = [[expelled, ...eligible], [lastBackendTeam]];
  const expected = [lastBackendTeam.id, ...eligible.map(card => card.id), expelled.id];
  renderPersonalList(role, page => pages[page], 2, true);
  await screen.findByRole("link", { name: "Последняя серверная" });
  expect(renderedIds()).toEqual(expected.slice(0, 5));
  expect(screen.getByText("Всего команд: 101")).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Страницы команд" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Показать ещё 96 команд" }));
  expect(renderedIds()).toEqual(expected);
  fireEvent.click(screen.getByRole("button", { name: "Свернуть до 5 команд" }));
  expect(renderedIds()).toEqual(expected.slice(0, 5));
  const requests = global.fetch.mock.calls.filter(([url]) => new URL(url).pathname.endsWith("/team-cards"));
  expect(requests.some(([url]) => new URL(url).searchParams.get("page") === "1")).toBe(true);
  expect(requests.every(([url]) => new URL(url).searchParams.get("size") === "100")).toBe(true);
});

test("a legacy personal card displays the active stream used for its ordering", async () => {
  const legacy = { ...team("legacy", "Старая карточка", 0.9), streams: [streams[2], streams[0]] };
  renderPersonalList("TRACKER", () => [legacy]);

  await screen.findByText("Старая карточка");
  expect(screen.getByRole("table", { name: "Команды потока Поздний поток" })).toBeInTheDocument();
  expect(screen.queryByRole("table", { name: "Команды потока Архивный поток" })).not.toBeInTheDocument();
});
