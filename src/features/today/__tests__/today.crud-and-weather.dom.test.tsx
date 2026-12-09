// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isHeatWeather, isRainyWeather, isSevereWeather, type WeatherData } from "../../../services/weather";
import { ChildContext } from "../../children/context";
import type { Child, ChildState } from "../../children/types";
import * as api from "../api";
import { TodayWeatherBanner } from "../components/TodayWeatherBanner";
import { localDate } from "../logic";
import type { Plan } from "../types";
import { TodayScreen } from "../index";

vi.mock("../../../services/firebase", () => ({ auth: {} }));
vi.mock("../api");
vi.mock("../../catalog/api", () => ({ fetchCatalogActivities: vi.fn().mockRejectedValue(new Error("down")) }));

const maya: Child = { id: "c1", nickname: "Maya", ageBand: "12-23m", createdAt: "2026-10-01", updatedAt: "2026-10-01" };
const today = localDate();
const makePlan = (over: Partial<Plan> = {}): Plan => ({
  id: "p1",
  childId: "c1",
  activityId: "act-tummy-mirror",
  scheduledDate: today,
  status: "planned",
  createdAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
  ...over,
});

const childState = (): ChildState => ({
  children: [maya],
  activeChild: maya,
  status: "ready",
  error: null,
  setActiveChild: vi.fn(),
  refresh: vi.fn(),
  addChild: vi.fn(),
  editChild: vi.fn(),
});

const renderToday = () =>
  render(
    <ChildContext.Provider value={childState()}>
      <MemoryRouter>
        <TodayScreen />
      </MemoryRouter>
    </ChildContext.Provider>
  );

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});
afterEach(cleanup);

describe("Today plan cancel, reschedule, and weather helpers", () => {
  it("cancels a planned activity via DELETE and restores it via Undo POST", async () => {
    const p = makePlan();
    vi.mocked(api.listPlans).mockImplementation(async (_id, q) => (q?.date ? [p] : []));
    vi.mocked(api.deletePlan).mockResolvedValueOnce(undefined);
    vi.mocked(api.createPlan).mockResolvedValueOnce(makePlan({ id: "p-restored" }));

    const user = userEvent.setup();
    renderToday();
    expect(await screen.findByText("Tummy time mirror play")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Cancel for Tummy time mirror play" }));
    await waitFor(() => expect(screen.queryByText("Tummy time mirror play")).toBeNull());
    expect(api.deletePlan).toHaveBeenCalledWith("c1", "p1");
    expect(screen.getByText(/Removed Tummy time mirror play/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText("Tummy time mirror play")).toBeTruthy();
    expect(api.createPlan).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ activityId: "act-tummy-mirror", scheduledDate: today })
    );
  });

  it("reschedules a planned activity to another date via PATCH", async () => {
    const p = makePlan();
    vi.mocked(api.listPlans).mockImplementation(async (_id, q) => (q?.date ? [p] : []));
    vi.mocked(api.updatePlan).mockResolvedValueOnce(makePlan({ scheduledDate: "2026-12-10" }));

    const user = userEvent.setup();
    renderToday();
    await screen.findByText("Tummy time mirror play");

    await user.click(screen.getByRole("button", { name: "Reschedule for Tummy time mirror play" }));
    expect(screen.getByRole("dialog", { name: "Move activity to another day" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Move activity" }));
    await waitFor(() => expect(screen.queryByText("Tummy time mirror play")).toBeNull());
    expect(api.updatePlan).toHaveBeenCalledWith(
      "c1",
      "p1",
      expect.objectContaining({ scheduledDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })
    );
  });

  it("distinguishes high heat from rain and identifies severe warnings accurately", () => {
    const heatWeather: WeatherData = {
      condition: "clear",
      rainChance: 5,
      heatFlag: true,
      apparentTempC: 43.0,
      advisoryLevel: "warning",
      advisoryReason: "heat",
      suggestedSetting: "indoor",
      hint: "Extreme heat today · Stay indoors",
      provenance: { source: "Open-Meteo", attribution: "Weather data by Open-Meteo.com", license: "CC BY 4.0" },
    };

    expect(isHeatWeather(heatWeather)).toBe(true);
    expect(isRainyWeather(heatWeather)).toBe(false);
    expect(isSevereWeather(heatWeather)).toBe(true);

    const onFind = vi.fn();
    render(<TodayWeatherBanner weather={heatWeather} onFindIdeas={onFind} />);
    expect(screen.getByText("Extreme heat today · Stay indoors")).toBeTruthy();
    expect(screen.queryByText(/Rain likely/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Find indoor ideas" })).toBeTruthy();
  });
});
