// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NON_DIAGNOSTIC_PLAY_DISCLAIMER } from "../../../config/externalLinks";
import { ApiError, UnauthorizedError } from "../../../services/api";
import * as weatherService from "../../../services/weather";
import * as api from "../api";
import { IdeaHelper } from "../components/IdeaHelper";
import type { RecommendationResponse } from "../types";

vi.mock("../../../services/firebase", () => ({ auth: {} }));

const aiSuccessResponse: RecommendationResponse = {
  suggestions: [
    {
      activityId: "act-stack-cups",
      title: "Stack the cups",
      whyPicked: "Matches Maya's age band and the cups you have at home.",
      activity: {
        id: "act-stack-cups",
        title: "Stack the cups",
        type: "activity",
        language: "en",
        setting: "indoor",
        ageBand: "12-23m",
        domain: "cognitive",
        durationMinutes: 15,
        durationEstimate: "10–15 mins",
        materials: ["plastic cups", "wooden spoons"],
        instructions: [
          "Set two or three sturdy plastic cups on the floor.",
          "Show how one cup sits inside another or stacks on top.",
          "Let your toddler explore knocking the tower down and rebuilding.",
        ],
        provenanceSource: "Source: early learning guide · still being checked",
        status: "reviewed_approved",
        limitations: "Observational play prompt only. Not developmental assessment.",
      },
    },
  ],
  source: "ai",
  tier: 1,
  provenance: {
    badge: "Suggested by AI",
    label: null,
    disclaimer: "Observational play suggestion only. Not developmental assessment.",
    guidance: "You know your child best. Change it as you like, and stay close while you play.",
    model: "gemini-2.0-flash",
    reviewed: true,
  },
};

describe("IdeaHelper DOM tests", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(cleanup);

  it("renders the initial question form in strict sentence case", () => {
    render(<IdeaHelper ageBand="12-23m" childNickname="Maya" />);

    expect(screen.getByRole("heading", { name: "Idea Helper" })).toBeTruthy();
    expect(screen.getByText("How much time do you have?")).toBeTruthy();
    expect(screen.getByLabelText("Where will you play?")).toBeTruthy();
    expect(screen.getByLabelText("Kind of play")).toBeTruthy();
    expect(screen.getByLabelText("What do you have at home?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Find ideas" })).toBeTruthy();
  });

  it("shows loading state when submitting request", async () => {
    const user = userEvent.setup();
    let resolvePromise: (value: RecommendationResponse) => void;
    const pendingPromise = new Promise<RecommendationResponse>((resolve) => {
      resolvePromise = resolve;
    });

    vi.spyOn(api, "getAiRecommendations").mockReturnValue(pendingPromise);

    render(<IdeaHelper ageBand="12-23m" childNickname="Maya" />);

    const submitBtn = screen.getByRole("button", { name: "Find ideas" });
    await user.click(submitBtn);

    expect(
      screen.getByText("Finding ideas for Maya… This usually takes a few seconds.")
    ).toBeTruthy();

    // Resolve promise to clean up
    resolvePromise!(aiSuccessResponse);
  });

  it("renders AI recommendation with mandatory AI badge, disclaimer, and guidance", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "getAiRecommendations").mockResolvedValue(aiSuccessResponse);

    render(<IdeaHelper ageBand="12-23m" childNickname="Maya" />);

    await user.click(screen.getByRole("button", { name: "Find ideas" }));

    await waitFor(() => {
      expect(screen.getByText("Stack the cups")).toBeTruthy();
    });

    // Mandatory AI badge (NFR-AI-04)
    expect(screen.getByText("Suggested by AI")).toBeTruthy();

    // Why picked explanation
    expect(
      screen.getByText(/Matches Maya's age band and the cups you have at home/)
    ).toBeTruthy();

    // Instructions
    expect(
      screen.getByText("Set two or three sturdy plastic cups on the floor.")
    ).toBeTruthy();

    // Non-diagnostic disclaimer
    expect(
      screen.getByText(NON_DIAGNOSTIC_PLAY_DISCLAIMER)
    ).toBeTruthy();

    // Tier 1 guidance
    expect(
      screen.getByText(
        "You know your child best. Change it as you like, and stay close while you play."
      )
    ).toBeTruthy();
  });

  it("handles 429 rate limit with calm notice and deterministic fallback picks with NO AI badge", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "getAiRecommendations").mockRejectedValue(
      new ApiError(429, "RATE_LIMITED", "Too many requests.")
    );

    render(<IdeaHelper ageBand="12-23m" childNickname="Maya" />);

    await user.click(screen.getByRole("button", { name: "Find ideas" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Let's take a short break. You've asked for many ideas in a row. Please wait a minute, then try again."
        )
      ).toBeTruthy();
    });

    // Fallback picks are displayed
    expect(screen.getByText("Stack the cups")).toBeTruthy();

    // MUST NOT have AI badge on fallback picks
    expect(screen.queryByText("Suggested by AI")).toBeNull();

    // Must still have non-diagnostic disclaimer
    expect(
      screen.getByText(NON_DIAGNOSTIC_PLAY_DISCLAIMER)
    ).toBeTruthy();
  });

  it("handles server or network failure with calm fallback notice and NO AI badge", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "getAiRecommendations").mockRejectedValue(
      new ApiError(500, "INTERNAL_ERROR", "Internal server error")
    );

    render(<IdeaHelper ageBand="12-23m" childNickname="Maya" />);

    await user.click(screen.getByRole("button", { name: "Find ideas" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "The idea helper isn't working right now. Here are a few favorites for Maya's age from our activity list."
        )
      ).toBeTruthy();
    });

    // Fallback activity picks displayed
    expect(screen.getByText("Stack the cups")).toBeTruthy();

    // MUST NOT have AI badge on fallback picks
    expect(screen.queryByText("Suggested by AI")).toBeNull();

    // Non-diagnostic disclaimer
    expect(
      screen.getByText(NON_DIAGNOSTIC_PLAY_DISCLAIMER)
    ).toBeTruthy();
  });

  it("allows switching back to form with Change answers", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "getAiRecommendations").mockResolvedValue(aiSuccessResponse);

    render(<IdeaHelper ageBand="12-23m" childNickname="Maya" />);

    await user.click(screen.getByRole("button", { name: "Find ideas" }));

    await waitFor(() => {
      expect(screen.getByText("Stack the cups")).toBeTruthy();
    });

    const changeBtn = screen.getByRole("button", { name: "Change answers" });
    await user.click(changeBtn);

    expect(screen.getByRole("button", { name: "Find ideas" })).toBeTruthy();
  });

  it("shows Please sign in again to continue with no Retry when unauthorized", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "getAiRecommendations").mockRejectedValue(new UnauthorizedError());

    render(<IdeaHelper ageBand="12-23m" childNickname="Maya" />);
    await user.click(screen.getByRole("button", { name: "Find ideas" }));

    expect(await screen.findByText("Please sign in again to continue")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Another idea" })).toBeNull();
  });

  it("strictly enforces zero AI buzzwords across UI text and fallbacks", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "getAiRecommendations").mockResolvedValue(aiSuccessResponse);

    const { container } = render(<IdeaHelper ageBand="12-23m" childNickname="Maya" />);
    await user.click(screen.getByRole("button", { name: "Find ideas" }));

    await waitFor(() => {
      expect(screen.getByText("Stack the cups")).toBeTruthy();
    });

    const renderedText = container.textContent?.toLowerCase() ?? "";
    const bannedBuzzwords = ["delve", "supercharge", "seamless", "smart", "magic"];
    for (const word of bannedBuzzwords) {
      expect(renderedText.includes(word)).toBe(false);
    }
  });

  it("displays weather recommendation hint and preselects indoor play when rainy", async () => {
    vi.spyOn(weatherService, "useWeather").mockReturnValue({
      cityName: "Iloilo City",
      weather: {
        condition: "rainy",
        rainChance: 85,
        heatFlag: false,
        suggestedSetting: "indoor",
        hint: "Rainy in Iloilo City · Indoor play suggested",
        provenance: { source: "open-meteo", attribution: "Open-Meteo", license: "CC-BY 4.0" },
      },
      updateCity: vi.fn(),
      loading: false,
    });

    render(<IdeaHelper ageBand="12-23m" childNickname="Maya" />);

    expect(screen.getByRole("status", { name: "Weather recommendation" })).toBeTruthy();
    expect(screen.getByText("Rainy in Iloilo City · Indoor play suggested")).toBeTruthy();
    const settingSelect = screen.getByLabelText("Where will you play?") as HTMLSelectElement;
    expect(settingSelect.value).toBe("indoor");
  });

  it("renders Material adaptation badge, material note, and Play Block banner for 30+ min custom AI ideas", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "getAiRecommendations").mockResolvedValue({
      suggestions: [
        {
          activityId: "custom-box-tunnel",
          title: "Cardboard box crawl",
          whyPicked: "Uses the delivery box you listed at home.",
          isCustom: true,
          activity: {
            ...aiSuccessResponse.suggestions[0].activity,
            id: "custom-box-tunnel",
            title: "Cardboard box crawl",
            materials: ["cardboard box"],
          },
        },
        {
          activityId: "custom-sock-toss",
          title: "Clean sock basket toss",
          whyPicked: "Pairs clean socks with soft indoor tossing.",
          isCustom: true,
          activity: {
            ...aiSuccessResponse.suggestions[0].activity,
            id: "custom-sock-toss",
            title: "Clean sock basket toss",
            materials: ["clean sock"],
          },
        },
      ],
      source: "ai_custom",
      tier: 1,
      materialNote: "Adapted safely for your cardboard box and clean sock.",
      provenance: {
        badge: "Suggested by AI",
        label: "Material adaptation",
        disclaimer: NON_DIAGNOSTIC_PLAY_DISCLAIMER,
        model: "gemini-3.5-flash-lite",
        reviewed: false,
      },
    });

    render(<IdeaHelper ageBand="12-23m" childNickname="Maya" />);
    await user.click(screen.getByRole("button", { name: "30 minutes" }));
    await user.selectOptions(screen.getByLabelText("Language"), "fil");
    await user.type(screen.getByLabelText("What do you have at home?"), "cardboard box, clean sock");
    await user.click(screen.getByRole("button", { name: "Find ideas" }));

    expect(await screen.findByText("Cardboard box crawl")).toBeTruthy();
    expect(screen.getAllByText("Material adaptation").length).toBeGreaterThan(0);
    expect(screen.getByText("Adapted safely for your cardboard box and clean sock.")).toBeTruthy();
    expect(screen.getByText("30-minute Play Block")).toBeTruthy();
  });

  it("ignores duplicate submits while IdeaHelper request is loading", async () => {
    let resolveReq!: (value: typeof aiSuccessResponse) => void;
    const recommendSpy = vi.spyOn(api, "getAiRecommendations").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveReq = resolve;
        })
    );

    render(<IdeaHelper ageBand="12-23m" childNickname="Maya" />);
    const submitButton = screen.getByRole("button", { name: "Find ideas" });
    const form = submitButton.closest("form")!;

    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(recommendSpy).toHaveBeenCalledTimes(1);
    resolveReq(aiSuccessResponse);

    expect(await screen.findByText("Stack the cups")).toBeTruthy();
  });

  it("shows disabled Added to today's plan when a suggestion is already in today's plan", async () => {
    vi.spyOn(api, "getAiRecommendations").mockResolvedValueOnce(aiSuccessResponse);
    const onPlanActivity = vi.fn();

    render(
      <IdeaHelper
        ageBand="12-23m"
        childNickname="Maya"
        plannedTodayIds={new Set(["act-stack-cups"])}
        onPlanActivity={onPlanActivity}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Find ideas" }));
    expect(await screen.findByText("Stack the cups")).toBeTruthy();

    const addedBtn = screen.getByRole("button", { name: "Added to today's plan" }) as HTMLButtonElement;
    expect(addedBtn.disabled).toBe(true);
    fireEvent.click(addedBtn);
    expect(onPlanActivity).not.toHaveBeenCalled();
  });
});
