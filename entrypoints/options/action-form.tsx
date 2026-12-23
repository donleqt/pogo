import { useState } from "react";
import { Alert, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import {
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Action } from "@/lib/actions";

const findProblems = (
  { label, message }: Action,
  takenLabels: string[]
): { label?: string; message?: string } => ({
  ...(label ? {} : { label: "Enter a name." }),
  ...(takenLabels.includes(label)
    ? { label: "Another action has this name." }
    : {}),
  ...(message ? {} : { message: "Enter a message." }),
});

export const ActionForm = ({
  action,
  onSave,
  takenLabels,
}: {
  action?: Action | undefined;
  onSave: (action: Action) => Promise<void>;
  takenLabels: string[];
}) => {
  const [problems, setProblems] = useState<ReturnType<typeof findProblems>>({});
  const [failed, setFailed] = useState(false);

  return (
    <form
      className="grid gap-4"
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        const edited: Action = {
          appliesTo: action?.appliesTo ?? "pull-request",
          label: String(fields.get("label")).trim(),
          // A blank line at the end is where the user types, so it stays.
          message: String(fields.get("message")).trimStart(),
        };
        const found = findProblems(edited, takenLabels);
        setProblems(found);
        const [firstProblem] = Object.keys(found);
        if (firstProblem) {
          form.querySelector<HTMLElement>(`[name=${firstProblem}]`)?.focus();
          return;
        }
        try {
          await onSave(edited);
        } catch {
          setFailed(true);
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>{action ? "Edit action" : "Add action"}</DialogTitle>
      </DialogHeader>
      {failed ? (
        <Alert variant="destructive">
          <AlertTitle>Your action wasn’t saved. Try again.</AlertTitle>
        </Alert>
      ) : null}
      <FieldGroup>
        <Field data-invalid={Boolean(problems.label)}>
          <FieldLabel htmlFor="label">Name</FieldLabel>
          <Input
            aria-describedby="label-error"
            aria-invalid={Boolean(problems.label)}
            autoComplete="off"
            defaultValue={action?.label}
            id="label"
            name="label"
          />
          <FieldError id="label-error">{problems.label}</FieldError>
        </Field>
        <Field data-invalid={Boolean(problems.message)}>
          <FieldLabel htmlFor="message">Message</FieldLabel>
          <Textarea
            aria-describedby="message-help message-error"
            aria-invalid={Boolean(problems.message)}
            className="max-h-60"
            defaultValue={action?.message}
            id="message"
            name="message"
          />
          <FieldDescription id="message-help">
            {"{url}"} becomes the pull request’s address. {"{file}"},{" "}
            {"{lines}"} and {"{link}"} name the lines you selected, so the
            action shows only when you select some.
          </FieldDescription>
          <FieldError id="message-error">{problems.message}</FieldError>
        </Field>
      </FieldGroup>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit">Save</Button>
      </DialogFooter>
    </form>
  );
};
