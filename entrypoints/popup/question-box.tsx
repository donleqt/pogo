import { useId } from "react";
import { Badge } from "@/components/ui/badge";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { Action } from "@/lib/actions";
import { buildMessage, namesSelection } from "@/lib/actions";
import type { PullRequest } from "@/lib/page-context";
import { MAX_MESSAGE_LENGTH, sendToThread } from "@/lib/thread-bridge";

/** Takes the question for an action and runs it on Enter. */
export const QuestionBox = ({
  action,
  focused,
  labelled,
  page,
}: {
  action: Action;
  focused: boolean;
  labelled: boolean;
  page: PullRequest;
}) => {
  const id = useId();

  return (
    <Field className="mb-1">
      <FieldLabel
        className={labelled ? "wrap-anywhere" : "sr-only"}
        htmlFor={id}
      >
        {action.label}
      </FieldLabel>
      {page.selection && namesSelection(action) ? (
        <Badge
          className="w-fit! max-w-full gap-0 whitespace-pre"
          title={`${page.selection.file} · ${page.selection.lines}`}
          variant="secondary"
        >
          {/* Right to left, so a long path loses its start. */}
          <span className="min-w-0 truncate [direction:rtl]">
            <bdi>{page.selection.file}</bdi>
          </span>
          <span className="shrink-0"> · {page.selection.lines}</span>
        </Badge>
      ) : null}
      <Textarea
        aria-describedby={`${id}-help`}
        autoFocus={focused}
        className="max-h-40 resize-none text-sm"
        id={id}
        maxLength={Math.max(
          0,
          Math.floor(
            (MAX_MESSAGE_LENGTH - buildMessage(action, page).length) /
              (action.message.split("{question}").length - 1)
          )
        )}
        onKeyDown={async (event) => {
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            // Enter also picks a word in an input method, such as one for Japanese.
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            await sendToThread(
              page,
              buildMessage(action, page, event.currentTarget.value.trim())
            );
            close();
          }
        }}
        placeholder={labelled ? undefined : action.label}
      />
      <FieldDescription className="text-xs" id={`${id}-help`}>
        Enter to draft, Shift+Enter for a new line
      </FieldDescription>
    </Field>
  );
};
