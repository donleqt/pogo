import { XIcon } from "lucide-react";
import type { MouseEvent } from "react";
import { Button } from "@/components/ui/button";

/** Keeps the second click of two from pressing a button or taking the focus, because the first was on what was here before. */
export const ignoreSecondClick = (event: MouseEvent) => {
  if (event.detail > 1) {
    event.preventDefault();
  }
};

/** Removes one question, also on a double click, when the next one is under the pointer by then. */
export const RemoveButton = ({
  label,
  onRemove,
}: {
  label: string;
  onRemove: () => void;
}) => (
  <Button
    aria-label={label}
    className="text-muted-foreground"
    onClick={({ detail }) => {
      if (detail < 2) {
        onRemove();
      }
    }}
    onMouseDown={ignoreSecondClick}
    size="icon-xs"
    title="Remove question"
    variant="ghost"
  >
    <XIcon />
  </Button>
);
