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
    { id: "recent", name: "Длинный поток", startDate: `${year - 2}-01-01`, endDate: `${year + 4}-12-31`, active: true },
    { id: "earlier", name: "Короткий поток", startDate: `${year - 1}-01-01`, endDate: `${year + 3}-06-30`, active: true },
    { id: "third", name: "Третий поток", startDate: `${year - 1}-01-01`, endDate: `${year + 2}-06-30`, active: true },
    { id: "fourth", name: "Четвёртый поток", startDate: `${year - 1}-01-01`, endDate: `${year + 1}-06-30`, active: true },
];
const team = (id, name, averageGrade, stream = streams[0]) => ({
    id, name, averageGrade, enabled: true, passive: false, username: "owner", status: "OK", streams: [stream],
});
const example = [
    { ...team("birch", "Берёза", 0.9), passive: true },
    team("vega", "Вега", 0.9),
    team("alpha", "Alpha", 0.9),
    team("zenit", "Зенит", 0.75),
    team("omega", "Омега", 0.95, streams[1]),
];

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

const response = (body) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

const renderList = (role, getPage, totalPages, route = "/all-team-cards") => {
    const user = { username: "admin", roles: [role] };
    useGetUserInfo.mockReturnValue(user);
    global.fetch = jest.fn((url) => {
        const parsed = new URL(url);
        if (parsed.pathname.endsWith("/admin/team-cards")) {
            return response({
                content: getPage(Number(parsed.searchParams.get("page"))),
                page: { totalPages },
            });
        }
        if (parsed.pathname.endsWith("/admin/streams")) return response({ content: streams });
        if (parsed.pathname.endsWith("/image")) {
            return Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob()) });
        }
        return response({ content: [] });
    });
    return render(<MemoryRouter initialEntries={[route]}>
        <TrackerPage />
    </MemoryRouter>);
};

const renderedIds = () => screen.queryAllByRole("link")
    .map(link => link.getAttribute("href"))
    .filter(href => /^\/teamcard\/[^/?]+$/.test(href) && href !== "/teamcard/create")
    .map(href => href.split("/").at(-1));

const teamRequests = () => global.fetch.mock.calls.filter(([url]) =>
    new URL(url).pathname.endsWith("/admin/team-cards"));

test.each(["ADMIN", "SUPER_ADMIN"])("%s sorts all server pages into three whole streams per page", async role => {
    const cards = [...example, team("third", "Третья", 1, streams[2]), team("fourth", "Четвёртая", 1, streams[3])];
    renderList(role, page => page === 0 ? cards.slice(0, 3) : cards.slice(3), 2);
    await screen.findByText("Всего команд: 6");
    expect(renderedIds()).toEqual(["vega", "alpha", "zenit", "omega", "third"]);
    expect(screen.queryByRole("link", { name: "Берёза" })).not.toBeInTheDocument();
    expect(screen.getByText("Страница 1 из 2")).toBeInTheDocument();
    expect(new Set(teamRequests().map(([input]) => new URL(input).searchParams.get("page")))).toEqual(new Set(["0", "1"]));
    expect(teamRequests().every(([input]) => new URL(input).searchParams.get("size") === "100")).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Показывать отчисленные команды" }));
    await screen.findByText("Всего команд: 7");
    expect(renderedIds()).toEqual(["birch", "vega", "alpha", "zenit", "omega", "third"]);
    fireEvent.click(screen.getByRole("button", { name: "Далее" }));
    await screen.findByRole("link", { name: "Четвёртая" });
    expect(renderedIds()).toEqual(["fourth"]);
    fireEvent.click(screen.getByRole("button", { name: "Назад" }));
    await screen.findByRole("link", { name: "Берёза" });
    expect(renderedIds()).toEqual(["birch", "vega", "alpha", "zenit", "omega", "third"]);
});

test.each(["ADMIN", "SUPER_ADMIN"])("%s keeps refreshed rating order from the server", async (role) => {
    let cards = example;
    renderList(role, () => cards, 1, "/all-team-cards?passive=1");
    await screen.findByText("Берёза");
    expect(renderedIds()).toEqual(["birch", "vega", "alpha", "zenit", "omega"]);

    cards = [{ ...example[3], averageGrade: 0.99 }, ...example.slice(0, 3), example[4]];
    fireEvent(document, new Event("visibilitychange"));

    await waitFor(() => expect(renderedIds())
        .toEqual(["zenit", "birch", "vega", "alpha", "omega"]));
    expect(teamRequests().length).toBeGreaterThan(1);
});

test.each(["ADMIN", "SUPER_ADMIN"])("%s sorts the selected stream by activity and rating before expanding its first five teams", async role => {
    localStorage.setItem("streamId", streams[0].id);
    const cards = [
        { ...team("expelled", "Отчисленная команда", 1), passive: true },
        team("alpha", "Alpha", 0.9), team("zenit", "Зенит", 0.75),
        team("birch", "Берёза", 0.9), team("low", "Низкая", 0.1), team("leader", "Лидер", 0.99),
    ];
    renderList(role, page => page === 0 ? cards.slice(0, 3) : cards.slice(3), 2, "/team-cards?passive=1");
    await screen.findByRole("link", { name: "Лидер" });
    expect(renderedIds()).toEqual(["leader", "birch", "alpha", "zenit", "low"]);
    expect(screen.queryByRole("navigation", { name: "Страницы команд" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Показать ещё 1 команд" }));
    expect(renderedIds()).toEqual(["leader", "birch", "alpha", "zenit", "low", "expelled"]);
    fireEvent.click(screen.getByRole("button", { name: "Свернуть до 5 команд" }));
    expect(renderedIds()).toEqual(["leader", "birch", "alpha", "zenit", "low"]);
    for (const [, request] of teamRequests()) {
        expect(JSON.parse(request.body).filters).toContainEqual({
            fieldName: "streams.name", type: "EQ", value: streams[0].name,
        });
    }
});

test("a legacy team displays the same primary stream used for grouping", async () => {
    const legacy = { ...team("legacy", "Старая карточка", 0.9), streams: [streams[1], streams[0]] };
    renderList("ADMIN", () => [legacy], 1);

    await screen.findByText("Старая карточка");

    expect(screen.getByRole("table", { name: "Команды потока Длинный поток" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Команды потока Короткий поток" })).not.toBeInTheDocument();
});
