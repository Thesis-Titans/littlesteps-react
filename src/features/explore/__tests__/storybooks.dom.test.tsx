// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NON_DIAGNOSTIC_PLAY_DISCLAIMER } from "../../../config/externalLinks";
import { StorybooksSection } from "../components/StorybooksSection";
import * as catalogApi from "../../catalog/api";
import * as aiApi from "../../ai/api";

const mockBooks = [
  {
    id: "OL1",
    title: "The Very Hungry Caterpillar",
    authors: ["Eric Carle"],
    firstPublishYear: 1969,
    coverUrl: "https://covers.openlibrary.org/b/id/1-M.jpg",
    subjects: ["Animals", "Counting"],
    source: "Open Library",
  },
  {
    id: "OL2",
    title: "Goodnight Moon",
    authors: ["Margaret Wise Brown"],
    firstPublishYear: 1947,
    coverUrl: null,
    subjects: ["Bedtime", "Stories in rhyme"],
    source: "Open Library",
  },
];

describe("StorybooksSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  });

  afterEach(() => {
    cleanup();
  });

  it("loads and displays books with attribution credit", async () => {
    vi.spyOn(catalogApi, "fetchBooks").mockResolvedValueOnce({
      subject: "picture_books",
      books: mockBooks,
      source: "Open Library",
      count: 2,
    });

    render(<StorybooksSection />);

    expect(screen.getByRole("heading", { name: "Storybooks", level: 2 })).toBeTruthy();
    expect(screen.getByText(/Recommended picture books and stories from Open Library/i)).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "The Very Hungry Caterpillar", level: 3 })).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Goodnight Moon", level: 3 })).toBeTruthy();
    });

    expect(screen.getByText(/Eric Carle/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Library" })).toBeTruthy();
  });

  it("filters books when selecting different subjects", async () => {
    const fetchSpy = vi.spyOn(catalogApi, "fetchBooks")
      .mockResolvedValueOnce({
        subject: "picture_books",
        books: mockBooks,
        source: "Open Library",
        count: 2,
      })
      .mockResolvedValueOnce({
        subject: "bedtime",
        books: [mockBooks[1]],
        source: "Open Library",
        count: 1,
      });

    render(<StorybooksSection />);

    await waitFor(() => {
      expect(screen.getByText("The Very Hungry Caterpillar")).toBeTruthy();
    });

    const bedtimeChip = screen.getByRole("button", { name: "Bedtime" });
    fireEvent.click(bedtimeChip);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith("bedtime");
      expect(screen.getByText("Goodnight Moon")).toBeTruthy();
    });
  });

  it("displays empty state when no books are returned", async () => {
    vi.spyOn(catalogApi, "fetchBooks").mockResolvedValueOnce({
      subject: "colors",
      books: [],
      source: "Open Library",
      count: 0,
    });

    render(<StorybooksSection />);

    await waitFor(() => {
      expect(
        screen.getByText("No books found for this topic. Try another topic, like animals or bedtime.")
      ).toBeTruthy();
    });
  });

  it("falls back to offline books when network fails", async () => {
    vi.spyOn(catalogApi, "fetchBooks").mockRejectedValueOnce(new TypeError("Failed to fetch"));

    render(<StorybooksSection />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "The Very Hungry Caterpillar", level: 3 })).toBeTruthy();
    });
  });

  it("opens play idea modal and allows adding to today plan", async () => {
    vi.spyOn(catalogApi, "fetchBooks").mockResolvedValueOnce({
      subject: "picture_books",
      books: mockBooks,
      source: "Open Library",
      count: 2,
    });

    vi.spyOn(aiApi, "fetchStoryActivity").mockResolvedValueOnce({
      bookTitle: "The Very Hungry Caterpillar",
      suggestion: {
        title: "Sock Caterpillar Puppet Play",
        domain: "cognitive",
        instructions: "Feed pretend food to a sock caterpillar puppet.",
        safetyNotice: "Always stay close during play and ensure small objects are kept out of reach.",
      },
      provenance: {
        tier: 1,
        source: "Gemini",
        badge: "Suggested by AI",
        disclaimer: "Observational play suggestion only. Not developmental assessment.",
      },
    });

    const onPlanSpy = vi.fn();
    render(<StorybooksSection onPlan={onPlanSpy} ageBand="12-23m" childNickname="Maya" />);

    await waitFor(() => {
      expect(screen.getByText("The Very Hungry Caterpillar")).toBeTruthy();
    });

    const playIdeaBtn = screen.getByRole("button", {
      name: "Get a play idea for The Very Hungry Caterpillar",
    });
    fireEvent.click(playIdeaBtn);

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Play idea for The Very Hungry Caterpillar", level: 2 })
    ).toBeTruthy();
    expect(screen.getByText("Suggested by AI")).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText("Sock Caterpillar Puppet Play")).toBeTruthy();
      expect(screen.getByText(/Always stay close during play/i)).toBeTruthy();
    });

    const borrowLink = screen.getByRole("link", { name: /Read or borrow The Very Hungry Caterpillar on Open Library/i });
    expect(borrowLink).toBeTruthy();
    expect(borrowLink.getAttribute("href")).toBe("https://openlibrary.org/works/OL1");
    expect(borrowLink.getAttribute("target")).toBe("_blank");
    expect(borrowLink.getAttribute("rel")).toBe("noopener noreferrer");

    const addToPlanBtn = screen.getByRole("button", { name: "Add to today's plan" });
    fireEvent.click(addToPlanBtn);

    expect(onPlanSpy).toHaveBeenCalledTimes(1);
    expect(onPlanSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: expect.stringMatching(/^story-[a-z0-9-]+$/),
        title: "Sock Caterpillar Puppet Play",
        type: "story",
        ageBand: "12-23m",
        domain: "cognitive",
      })
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the play idea as a native modal and closes it with Escape", async () => {
    vi.spyOn(catalogApi, "fetchBooks").mockResolvedValueOnce({
      subject: "picture_books", books: mockBooks, source: "Open Library", count: 2,
    });
    render(<StorybooksSection />);
    await screen.findByText("The Very Hungry Caterpillar");
    fireEvent.click(screen.getByRole("button", { name: "Get a play idea for The Very Hungry Caterpillar" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.hasAttribute("open")).toBe(true);
    fireEvent(dialog, new Event("cancel", { bubbles: false, cancelable: true }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("searches books via live Open Library search", async () => {
    vi.spyOn(catalogApi, "fetchBooks").mockResolvedValueOnce({
      subject: "picture_books",
      books: mockBooks,
      source: "Open Library",
      count: 2,
    });

    const searchSpy = vi.spyOn(catalogApi, "searchBooks").mockResolvedValueOnce({
      subject: "picture_books",
      books: [
        {
          id: "OL3",
          title: "Corduroy",
          authors: ["Don Freeman"],
          firstPublishYear: 1968,
          coverUrl: null,
          subjects: ["Bears", "Department stores"],
          source: "Open Library Search",
        },
      ],
      source: "Open Library Search",
      count: 1,
    });

    render(<StorybooksSection />);

    await waitFor(() => {
      expect(screen.getByText("The Very Hungry Caterpillar")).toBeTruthy();
    });

    const searchInput = screen.getByPlaceholderText(/Search picture books for ages 0–5/i);
    fireEvent.change(searchInput, { target: { value: "Corduroy" } });

    const searchBtn = screen.getByRole("button", { name: "Search" });
    fireEvent.click(searchBtn);

    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith("Corduroy", 12, "12-23m");
      expect(screen.getByText("Corduroy")).toBeTruthy();
    });
  });

  it("switches to Philippine nursery rhymes tab and plans rhyme play cleanly", async () => {
    vi.spyOn(catalogApi, "fetchBooks").mockResolvedValueOnce({
      subject: "picture_books",
      books: mockBooks,
      source: "Open Library",
      count: 2,
    });
    vi.spyOn(catalogApi, "fetchCatalogRhymes").mockRejectedValueOnce(new Error("offline"));

    const onPlanSpy = vi.fn();
    render(<StorybooksSection onPlan={onPlanSpy} ageBand="12-23m" childNickname="Maya" />);

    const rhymesTab = screen.getByRole("tab", { name: /Read & Sing Together/i });
    fireEvent.click(rhymesTab);

    expect(screen.getByRole("heading", { name: "Bahay Kubo", level: 3 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Tong.*Pakitong-kitong/i, level: 3 })).toBeTruthy();

    expect(screen.getAllByText(/Traditional Philippine Rhyme/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Traditional Philippine Nursery Rhymes/i)).toBeTruthy();

    const planButtons = screen.getAllByRole("button", { name: "Add to today's plan" });
    fireEvent.click(planButtons[0]);

    expect(onPlanSpy).toHaveBeenCalledTimes(1);
    expect(onPlanSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "rhyme-bahay-kubo",
        title: "Sing: Bahay Kubo",
        type: "rhyme",
        language: "fil",
        domain: "cognitive",
        status: "source_checked",
        limitations: NON_DIAGNOSTIC_PLAY_DISCLAIMER,
      })
    );
  });

  it("plans rhyme activity using onPlanActivity callback alias", async () => {
    vi.spyOn(catalogApi, "fetchBooks").mockResolvedValueOnce({
      subject: "picture_books",
      books: mockBooks,
      source: "Open Library",
      count: 2,
    });
    vi.spyOn(catalogApi, "fetchCatalogRhymes").mockRejectedValueOnce(new Error("offline"));

    const onPlanActivitySpy = vi.fn();
    render(<StorybooksSection onPlanActivity={onPlanActivitySpy} ageBand="12-23m" childNickname="Maya" />);

    const rhymesTab = screen.getByRole("tab", { name: /Read & Sing Together/i });
    fireEvent.click(rhymesTab);

    const planButtons = screen.getAllByRole("button", { name: "Add to today's plan" });
    fireEvent.click(planButtons[0]);

    expect(onPlanActivitySpy).toHaveBeenCalledTimes(1);
    expect(onPlanActivitySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "rhyme-bahay-kubo",
        status: "source_checked",
        limitations: NON_DIAGNOSTIC_PLAY_DISCLAIMER,
      })
    );
  });

  describe("Family Bookshelf", () => {
    it("renders 3 shelf tabs and displays bookshelf empty state", async () => {
      vi.spyOn(catalogApi, "fetchBooks").mockResolvedValueOnce({
        subject: "picture_books",
        books: mockBooks,
        source: "Open Library",
        count: 2,
      });
      vi.spyOn(catalogApi, "fetchSavedBooks").mockResolvedValueOnce({
        books: [],
        totalCount: 0,
      });

      render(<StorybooksSection childId="child-1" childNickname="Maya" />);

      // Verify all 3 tabs are present
      expect(screen.getByRole("tab", { name: "Books from Open Library" })).toBeTruthy();
      expect(screen.getByRole("tab", { name: "Our Bookshelf" })).toBeTruthy();
      expect(screen.getByRole("tab", { name: /Read & Sing Together/i })).toBeTruthy();

      // Click on Our Bookshelf tab
      const shelfTab = screen.getByRole("tab", { name: "Our Bookshelf" });
      fireEvent.click(shelfTab);

      // Verify Maya's bookshelf intro
      expect(screen.getByRole("heading", { name: "Maya's Bookshelf", level: 3 })).toBeTruthy();
      expect(screen.getByText(/Physical storybooks you have at home/i)).toBeTruthy();

      // Verify empty state and search button
      await waitFor(() => {
        expect(screen.getByText("Your bookshelf is empty")).toBeTruthy();
      });

      const searchStorybooksBtn = screen.getByRole("button", { name: "Search storybooks" });
      fireEvent.click(searchStorybooksBtn);

      // Should switch back to books tab
      expect(screen.getByPlaceholderText(/Search picture books for ages 0–5/i)).toBeTruthy();
    });

    it("saves a book to the shelf and removes it", async () => {
      vi.spyOn(catalogApi, "fetchBooks").mockResolvedValueOnce({
        subject: "picture_books",
        books: mockBooks,
        source: "Open Library",
        count: 2,
      });
      vi.spyOn(catalogApi, "fetchSavedBooks").mockResolvedValueOnce({
        books: [],
        totalCount: 0,
      });
      const saveSpy = vi.spyOn(catalogApi, "saveBookToShelf").mockResolvedValueOnce({
        id: "OL1",
        childId: "child-1",
        title: "The Very Hungry Caterpillar",
        authors: ["Eric Carle"],
        coverUrl: "https://covers.openlibrary.org/b/id/1-M.jpg",
        subjects: ["Animals", "Counting"],
        createdAt: "2026-11-17T09:00:00Z",
        updatedAt: "2026-11-17T09:00:00Z",
      });
      const removeSpy = vi.spyOn(catalogApi, "removeBookFromShelf").mockResolvedValueOnce();

      render(<StorybooksSection childId="child-1" childNickname="Maya" />);

      await waitFor(() => {
        expect(screen.getByText("The Very Hungry Caterpillar")).toBeTruthy();
      });

      // Find the Save button on the first book
      const saveBtn = screen.getByRole("button", {
        name: "Save The Very Hungry Caterpillar to your shelf",
      });
      expect(saveBtn).toBeTruthy();

      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(saveSpy).toHaveBeenCalledWith("child-1", {
          id: "OL1",
          title: "The Very Hungry Caterpillar",
          authors: ["Eric Carle"],
          coverUrl: "https://covers.openlibrary.org/b/id/1-M.jpg",
          subjects: ["Animals", "Counting"],
        });
      });

      // Tab updates to show count (1)
      expect(screen.getByRole("tab", { name: "Our Bookshelf (1)" })).toBeTruthy();

      // Now click on Our Bookshelf tab
      const shelfTab = screen.getByRole("tab", { name: "Our Bookshelf (1)" });
      fireEvent.click(shelfTab);

      // Verify book is on the shelf
      expect(screen.getByRole("heading", { name: "The Very Hungry Caterpillar", level: 3 })).toBeTruthy();

      // Click remove button from the shelf
      const removeBtn = screen.getByRole("button", {
        name: "Remove The Very Hungry Caterpillar from bookshelf",
      });
      fireEvent.click(removeBtn);

      await waitFor(() => {
        expect(removeSpy).toHaveBeenCalledWith("child-1", "OL1");
        expect(screen.getByText("Your bookshelf is empty")).toBeTruthy();
      });
    });

    it("opens play companion dialog from saved books on shelf", async () => {
      vi.spyOn(catalogApi, "fetchBooks").mockResolvedValueOnce({
        subject: "picture_books",
        books: mockBooks,
        source: "Open Library",
        count: 2,
      });
      vi.spyOn(catalogApi, "fetchSavedBooks").mockResolvedValueOnce({
        books: [
          {
            id: "OL2",
            childId: "child-1",
            title: "Goodnight Moon",
            authors: ["Margaret Wise Brown"],
            coverUrl: null,
            subjects: ["Bedtime"],
            createdAt: "2026-11-17T09:00:00Z",
            updatedAt: "2026-11-17T09:00:00Z",
          },
        ],
        totalCount: 1,
      });
      vi.spyOn(aiApi, "fetchStoryActivity").mockResolvedValueOnce({
        bookTitle: "Goodnight Moon",
        suggestion: {
          title: "Whisper Goodnight to Toys",
          domain: "language",
          instructions: "Walk around the room saying gentle goodnights.",
          safetyNotice: "Supervise toddler closely.",
        },
        provenance: {
          tier: 1,
          source: "Gemini",
          badge: "Suggested by AI",
          disclaimer: "Observational play suggestion only.",
        },
      });

      const onPlanSpy = vi.fn();
      render(<StorybooksSection childId="child-1" childNickname="Maya" onPlan={onPlanSpy} />);

      await waitFor(() => {
        expect(screen.getByRole("tab", { name: "Our Bookshelf (1)" })).toBeTruthy();
      });

      fireEvent.click(screen.getByRole("tab", { name: "Our Bookshelf (1)" }));

      const playIdeaBtn = screen.getByRole("button", { name: "Get a play idea for Goodnight Moon" });
      fireEvent.click(playIdeaBtn);

      expect(screen.getByRole("dialog")).toBeTruthy();
      expect(screen.getByRole("heading", { name: "Play idea for Goodnight Moon", level: 2 })).toBeTruthy();

      await waitFor(() => {
        expect(screen.getByText("Whisper Goodnight to Toys")).toBeTruthy();
      });

      const addBtn = screen.getByRole("button", { name: "Add to today's plan" });
      fireEvent.click(addBtn);

      expect(onPlanSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Whisper Goodnight to Toys",
          type: "story",
        })
      );
    });

    it("disables Add to today's plan for rhymes and story companions already planned today", async () => {
      vi.spyOn(catalogApi, "fetchBooks").mockResolvedValue({
        subject: "picture_books",
        books: mockBooks,
        source: "Open Library",
        count: 2,
      });
      vi.spyOn(aiApi, "fetchStoryActivity").mockResolvedValueOnce({
        bookTitle: "The Very Hungry Caterpillar",
        suggestion: {
          title: "Whisper Goodnight to Toys",
          domain: "language",
          instructions: "Walk around the room saying gentle goodnights.",
          safetyNotice: "Supervise toddler closely.",
        },
        provenance: {
          tier: 1,
          source: "Gemini",
          badge: "Suggested by AI",
          disclaimer: "Observational play suggestion only.",
        },
      });

      const onPlanSpy = vi.fn();
      const plannedTodayIds = new Set(["rhyme-bahay-kubo", "story-ol1"]);

      render(
        <StorybooksSection
          childId="child-1"
          childNickname="Maya"
          plannedTodayIds={plannedTodayIds}
          onPlan={onPlanSpy}
        />
      );

      await waitFor(() => {
        expect(screen.getByText("The Very Hungry Caterpillar")).toBeTruthy();
      });

      fireEvent.click(screen.getByRole("button", { name: "Get a play idea for The Very Hungry Caterpillar" }));
      const dialogBtn = screen.getByRole("button", { name: "Added to today's plan" }) as HTMLButtonElement;
      expect(dialogBtn.disabled).toBe(true);
      fireEvent.click(dialogBtn);
      expect(onPlanSpy).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Done" }));

      fireEvent.click(screen.getByRole("tab", { name: "Read & Sing Together (Filipino Rhymes)" }));
      const addedRhymeBtn = screen.getByRole("button", { name: "Added to today's plan" }) as HTMLButtonElement;
      expect(addedRhymeBtn.disabled).toBe(true);
      fireEvent.click(addedRhymeBtn);
      expect(onPlanSpy).not.toHaveBeenCalled();
    });
  });
});
