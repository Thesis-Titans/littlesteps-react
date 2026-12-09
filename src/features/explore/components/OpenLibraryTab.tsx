import type { FormEvent } from "react";
import { Button, Card, EmptyState, FilterChips, InlineAlert, Skeleton } from "../../../components/common";
import { EXTERNAL_LINKS } from "../../../config/externalLinks";
import {
  BOOK_SUBJECTS,
  BOOK_SUBJECT_LABELS,
  type BookItem,
  type BookSubject,
} from "../../catalog/types";
import { StorybookCard } from "./StorybookCard";

const SUBJECT_OPTIONS: { id: BookSubject; label: string }[] = BOOK_SUBJECTS.map((subject) => ({
  id: subject,
  label: BOOK_SUBJECT_LABELS[subject],
}));

export interface OpenLibraryTabProps {
  books: BookItem[];
  status: "loading" | "ready" | "empty" | "error" | "offline";
  errorMessage: string | null;
  filteredNotice?: string | null;
  savedActionError: string | null;
  searchQuery: string;
  activeSearch: string | null;
  selectedSubject: BookSubject;
  canSave: boolean;
  isBookSaved: (bookId: string) => boolean;
  onSearchQueryChange: (value: string) => void;
  onSearchSubmit: (event: FormEvent) => void;
  onClearSearch: () => void;
  onSelectSubject: (subject: BookSubject) => void;
  onShowAnimalStories: () => void;
  onOpenPlayIdea: (book: BookItem) => void;
  onToggleSave: (book: BookItem) => void;
}

/**
 * Open Library browse and search tab with topic filter chips and saved bookshelf actions.
 */
export function OpenLibraryTab({
  books,
  status,
  errorMessage,
  filteredNotice,
  savedActionError,
  searchQuery,
  activeSearch,
  selectedSubject,
  canSave,
  isBookSaved,
  onSearchQueryChange,
  onSearchSubmit,
  onClearSearch,
  onSelectSubject,
  onShowAnimalStories,
  onOpenPlayIdea,
  onToggleSave,
}: OpenLibraryTabProps) {
  return (
    <>
      <div className="storybooks-search">
        <form onSubmit={onSearchSubmit} className="storybooks-search-form">
          <input
            type="search"
            className="ls-control storybooks-search-input"
            placeholder="Search picture books for ages 0–5..."
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            aria-label="Search children's storybooks by title or author"
          />
          <Button type="submit" variant="secondary">
            Search
          </Button>
          {activeSearch && (
            <Button type="button" variant="text" onClick={onClearSearch}>
              Clear
            </Button>
          )}
        </form>

        {!activeSearch && (
          <FilterChips
            ariaLabel="Book subjects"
            options={SUBJECT_OPTIONS}
            selected={selectedSubject}
            onToggle={onSelectSubject}
            className="storybooks-subjects"
          />
        )}
      </div>

      {savedActionError && (
        <InlineAlert kind="caution" title="Bookshelf update">
          <p>{savedActionError}</p>
        </InlineAlert>
      )}

      {status === "offline" && (
        <InlineAlert kind="offline" title="Offline mode">
          <p>You are viewing cached and offline fallback storybooks.</p>
        </InlineAlert>
      )}

      {status === "error" && errorMessage && (
        <InlineAlert kind="caution" title="Connection error">
          <p>{errorMessage}</p>
        </InlineAlert>
      )}

      {status === "loading" && (
        <div className="storybooks-grid" aria-busy="true" aria-label="Loading storybooks">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Card key={idx} as="div" className="storybook-card">
              <Skeleton kind="card" label="Loading storybooks…" />
            </Card>
          ))}
        </div>
      )}

      {status === "empty" && (
        <EmptyState
          title={
            filteredNotice
              ? "Only children's books are shown here."
              : activeSearch
                ? `No children's books matched "${activeSearch}".`
                : "No books found for this topic. Try another topic, like animals or bedtime."
          }
          action={
            <Button variant="secondary" onClick={onShowAnimalStories}>
              View animal stories
            </Button>
          }
        >
          {filteredNotice && <p>{filteredNotice}</p>}
        </EmptyState>
      )}

      {(status === "ready" || status === "offline") && books.length > 0 && (
        <div className="storybooks-grid">
          {books.map((book) => (
            <StorybookCard
              key={book.id}
              book={book}
              idPrefix="book"
              isSaved={isBookSaved(book.id)}
              canSave={canSave}
              onOpenPlayIdea={() => onOpenPlayIdea(book)}
              onToggleSave={() => onToggleSave(book)}
            />
          ))}
        </div>
      )}

      <footer className="storybooks-credit">
        <p>
          Books from{" "}
          <a
            href={EXTERNAL_LINKS.openLibrary}
            target="_blank"
            rel="noopener noreferrer"
            className="storybooks-credit-link"
          >
            Open Library
          </a>
          . Everyday play companion suggestions only.
        </p>
      </footer>
    </>
  );
}
