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

export const ActionForm = ({
  action,
  onSave,
  takenLabels,
}: {
  action?: Action | undefined;
  onSave: (action: Action) => Promise<void>;
  takenLabels: string[];
}) => {
  const [problem, setProblem] = useState<string>();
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
        if (!edited.label || takenLabels.includes(edited.label)) {
          setProblem(
            edited.label ? "Another action has this name." : "Enter a name."
          );
          form.querySelector<HTMLElement>("[name=label]")?.focus();
          return;
        }
        setProblem(undefined);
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
        <Field data-invalid={Boolean(problem)}>
          <FieldLabel htmlFor="label">Name</FieldLabel>
          <Input
            aria-describedby="label-error"
            aria-invalid={Boolean(problem)}
            autoComplete="off"
            defaultValue={action?.label}
            id="label"
            name="label"
            onChange={() => setProblem(undefined)}
          />
          <FieldError id="label-error">{problem}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor="message">Message</FieldLabel>
          <Textarea
            aria-describedby="message-help"
            className="max-h-60"
            defaultValue={action?.message}
            id="message"
            name="message"
          />
          <FieldDescription id="message-help">
            {"{url}"} becomes the pull request’s address. {"{file}"},{" "}
            {"{lines}"} and {"{link}"} name the lines you selected, so the
            action shows only when you select some. {"{question}"} becomes what
            you type in the popup. Leave the message empty to just open the
            thread.
          </FieldDescription>
        </Field>
      </FieldGroup>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit">Save</Button>
      </DialogFooter>
    </form>
  );
};
