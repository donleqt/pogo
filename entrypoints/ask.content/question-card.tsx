import { cn } from "cn";
import { PencilIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Place } from "@/lib/page-context";
import type { Question } from "@/lib/question-list";

/** Shows a listed question. Away from its lines, it names them. */
export const QuestionCard = ({
  isDrafted,
  onEdit,
  onRemove,
  place,
  question: { about, exact, text },
}: {
  isDrafted: boolean;
  onEdit: () => void;
  onRemove: () => void;
  place: Place;
  question: Question;
}) => (
  <div className="p-2">
    {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields */}
    <div
      aria-label={`Question about ${about.lines}`}
      className={cn(
        "bg-popover text-popover-foreground focus-visible:ring-ring/50 flex items-start gap-1 rounded-lg border p-3 text-left text-sm whitespace-normal outline-none focus-visible:ring-3",
        isDrafted && "opacity-60"
      )}
      role="group"
      tabIndex={-1}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {place === "here" ? null : (
          <p className="text-muted-foreground flex flex-wrap gap-x-2 text-xs">
            {place === "changed"
              ? `Asked on an earlier version, ${about.lines}`
              : `Asked about ${about.lines}`}
            {exact ? (
              <a
                className="text-foreground underline underline-offset-2"
                href={exact.at(-1)?.link}
                rel="noreferrer"
                target="_blank"
              >
                See the code
              </a>
            ) : null}
          </p>
        )}
        <p className="max-h-40 overflow-y-auto wrap-anywhere whitespace-pre-wrap">
          {text}
        </p>
      </div>
      {isDrafted ? null : (
        <>
          <Button
            aria-label="Edit question"
            className="text-muted-foreground"
            onClick={onEdit}
            size="icon-xs"
            title="Edit question"
            variant="ghost"
          >
            <PencilIcon />
          </Button>
          <Button
            aria-label="Remove question"
            className="text-muted-foreground"
            onClick={onRemove}
            size="icon-xs"
            title="Remove question"
            variant="ghost"
          >
            <XIcon />
          </Button>
        </>
      )}
    </div>
  </div>
);
