import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { browser } from "wxt/browser";
import type { ContentScriptContext } from "wxt/utils/content-script-context";
import type { PageRequest, WorkerRequest } from "@/lib/ask";
import type {
  ExactLines,
  KnownLines,
  Place,
  PullRequest,
} from "@/lib/page-context";
import {
  createDrawnReader,
  createFileReader,
  findPlace,
  readDiffPage,
  readLinesAgain,
} from "@/lib/page-context";
import type {
  Question,
  QuestionChange,
  QuestionList,
} from "@/lib/question-list";
import { getLeftover, NO_QUESTIONS } from "@/lib/question-list";
import { useNote } from "./use-note";

/** How long a draft waits for exact commits, in milliseconds. */
const MAX_WAIT = 3000;

/** The search for the commit of some lines, and what the page showed when it started. */
export interface Lookup {
  found: Promise<ExactLines[] | null>;
  shown: KnownLines[];
}

/** Follows the list of questions about a pull request, and where on the page each one belongs. */
export const useQuestions = (ctx: ContentScriptContext, page: PullRequest) => {
  const [list, setList] = useState(NO_QUESTIONS);
  const [isFailed, setIsFailed] = useState(false);
  /** By question. Null while the page shows no diff of this pull request. */
  const [places, setPlaces] = useState<Record<string, Place> | null>(null);
  const [readFile] = useState(() => createFileReader(ctx.signal));
  const isDrafting = useRef<boolean>(false);
  /** The code of each question's lines, only here in the page. Null when GitHub does not give it. */
  const known = useRef(new Map<string, KnownLines[] | null | "reading">());
  const lookups = useRef(new Map<string, Promise<void>>());

  const send = async (request: WorkerRequest): Promise<QuestionList | null> => {
    try {
      const next = await browser.runtime.sendMessage(request);
      if (next) {
        setList(next);
      }
      return next;
    } catch {
      return null;
    }
  };

  const change = (next: QuestionChange) => {
    setIsFailed(false);
    return send({ change: next, page, type: "change" });
  };
  const note = useNote(list.note ?? "", change);

  /** Finds the place of every question again. After a reload, it first reads their code. */
  const check = useEffectEvent(() => {
    const readDrawn = createDrawnReader();
    const next =
      readDiffPage(location.href)?.url === page.url
        ? Object.fromEntries(
            list.questions.map(({ about, exact, id }) => {
              const lines = known.current.get(id);
              const place = findPlace(
                about,
                lines === "reading" ? null : lines,
                readDrawn
              );
              if (lines === undefined && exact && place !== "gone") {
                known.current.set(id, "reading");
                readLinesAgain(about, exact, readFile).then((code) => {
                  known.current.set(id, code);
                  check();
                });
              }
              return [
                id,
                known.current.get(id) === "reading" ? "gone" : place,
              ] as const;
            })
          )
        : null;
    if (JSON.stringify(next) !== JSON.stringify(places)) {
      setPlaces(next);
    }
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new list has new questions to place
  useLayoutEffect(() => check(), [list]);

  const read = useEffectEvent(() => {
    send({ page, type: "read" });
  });
  useEffect(() => {
    const follow = (request: PageRequest) => {
      if (request === "changed") {
        read();
      }
    };
    browser.runtime.onMessage.addListener(follow);
    const controller = new AbortController();
    // A page the user goes back to was asleep, and missed what changed.
    addEventListener("pageshow", ({ persisted }) => persisted && read(), {
      signal: controller.signal,
    });
    read();
    return () => {
      browser.runtime.onMessage?.removeListener(follow);
      controller.abort();
    };
  }, []);

  return {
    change,
    check,
    /** Drafts all waiting questions once their commits are found, or without. */
    draft: async () => {
      // A double click would draft them twice.
      if (isDrafting.current) {
        return;
      }
      isDrafting.current = true;
      try {
        await Promise.race([
          Promise.all(lookups.current.values()),
          new Promise((done) => {
            setTimeout(done, MAX_WAIT);
          }),
        ]);
        // Pogo can be turned off while it waits.
        if (ctx.isValid) {
          const next =
            (await note.saveNote()) &&
            ctx.isValid &&
            (await send({ page, type: "draftList" }));
          setIsFailed(!next);
          if (next) {
            // The next draft does not wait for these.
            lookups.current.clear();
          }
        }
      } finally {
        isDrafting.current = false;
      }
    },
    isFailed,
    list,
    places,
    ...note,
    /** Adds a question or changes a listed one. Says whether it is on the list now. */
    put: async (type: "add" | "edit", question: Question, lookup?: Lookup) => {
      if (lookup) {
        known.current.set(question.id, lookup.shown);
      }
      const before = note.note;
      const startsOver = type === "add" && list.isDrafted;
      if (startsOver) {
        // The new list goes on with what is not in the draft.
        note.setNote(getLeftover({ ...list, note: before }) || null);
      }
      const added = change({ question, type });
      if (lookup) {
        lookups.current.set(
          question.id,
          Promise.all([lookup.found, added]).then(async ([found]) => {
            // GitHub can draw more lines after the search started, and from an older commit.
            if (found && findPlace(question.about, found) !== "changed") {
              known.current.set(question.id, found);
              await send({
                change: {
                  // The code stays here.
                  exact: found.map(({ file, lines, link }) => ({
                    file,
                    lines,
                    link,
                  })),
                  id: question.id,
                  type: "prove",
                },
                page,
                type: "change",
              });
            }
          })
        );
      }
      const isAdded = Boolean(
        (await added)?.questions.some(
          ({ id, text }) => id === question.id && text === question.text.trim()
        )
      );
      if (startsOver && !isAdded) {
        note.setNote(before || null);
      }
      return isAdded;
    },
  };
};
