import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { GripVerticalIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { browser } from "wxt/browser";
import icon from "@/assets/icon.svg";
import {
  Sortable,
  SortableItem,
  SortableItemHandle,
} from "@/components/reui/sortable";
import {
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DialogContent, DialogTrigger } from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import type { Action } from "@/lib/actions";
import { storedActions } from "@/lib/actions";
import {
  isReviewCountOn,
  turnOffReviewCount,
  turnOnReviewCount,
} from "@/lib/review-count";
import type { OpenIn } from "@/lib/thread-bridge";
import { storedOpenIn } from "@/lib/thread-bridge";
import { ActionForm } from "./action-form";

/** Opens with the action to edit, or with nothing to add one. */
const formDialog = DialogPrimitive.createHandle<Action | undefined>();
/** Opens with the action to remove, or with nothing to restore the defaults. */
const confirmDialog = AlertDialogPrimitive.createHandle<Action | undefined>();

const showFailure = () =>
  toast.add({ title: "Your change wasn’t saved. Try again.", type: "error" });

export const App = ({
  savedActions,
  savedCounting,
  savedOpenIn,
}: {
  savedActions: Action[];
  savedCounting: boolean;
  savedOpenIn: OpenIn;
}) => {
  const [actions, setActions] = useState(savedActions);
  const [counting, setCounting] = useState(savedCounting);
  const [openIn, setOpenIn] = useState(savedOpenIn);
  // The switch moves when Chrome gives or removes the access, here or in its own settings.
  useEffect(() => {
    const update = async () => setCounting(await isReviewCountOn());
    browser.permissions.onAdded.addListener(update);
    browser.permissions.onRemoved.addListener(update);
    return () => {
      browser.permissions.onAdded.removeListener(update);
      browser.permissions.onRemoved.removeListener(update);
    };
  }, []);
  const addButton = useRef<HTMLButtonElement>(null);

  const save = async (next: Action[]) => {
    await storedActions.setValue(next);
    setActions(next);
  };

  /** A dialog returns focus to the button that opened it, unless that button's row is gone. */
  const getFocusTarget = (opened?: Action) =>
    !opened ||
    actions.some(({ label }) => label === opened.label) ||
    addButton.current;

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-10">
      <header className="flex flex-wrap items-center gap-2">
        <img alt="" className="size-8" height={32} src={icon} width={32} />
        <h1 className="flex-1 text-xl font-semibold">Actions</h1>
        <AlertDialogTrigger
          handle={confirmDialog}
          render={<Button variant="ghost" />}
        >
          Restore defaults
        </AlertDialogTrigger>
        <DialogTrigger handle={formDialog} ref={addButton} render={<Button />}>
          Add action
        </DialogTrigger>
      </header>

      {actions.length > 0 ? (
        <>
          <p className="text-muted-foreground text-sm">
            The keyboard shortcut runs the first one the popup shows.
          </p>
          <p className="sr-only" id="reorder-help">
            Press Space, then the arrow keys to move it, then Space to drop it.
          </p>
          <Sortable
            className="flex flex-col gap-2"
            getItemValue={({ label }) => label}
            onValueChange={async (next) => {
              // Shown before it is saved, so the row does not jump back when dropped.
              setActions(next);
              try {
                await storedActions.setValue(next);
              } catch {
                setActions(actions);
                showFailure();
              }
            }}
            value={actions}
          >
            {actions.map((action) => (
              <SortableItem
                key={action.label}
                render={
                  <Item
                    className="bg-background flex-nowrap data-[dragging=true]:shadow-lg"
                    variant="outline"
                  />
                }
                role="group"
                tabIndex={-1}
                value={action.label}
              >
                <SortableItemHandle
                  aria-describedby="reorder-help"
                  aria-label={`Reorder ${action.label}`}
                  className="text-muted-foreground"
                  render={<Button size="icon-sm" variant="ghost" />}
                >
                  <GripVerticalIcon />
                </SortableItemHandle>
                <ItemContent className="min-w-0">
                  <ItemTitle className="wrap-anywhere">
                    {action.label}
                  </ItemTitle>
                  <ItemDescription className="wrap-anywhere">
                    {action.message || "Opens the thread without a message."}
                  </ItemDescription>
                </ItemContent>
                <ItemActions className="gap-1">
                  <DialogTrigger
                    aria-label={`Edit ${action.label}`}
                    handle={formDialog}
                    payload={action}
                    render={<Button size="icon-sm" variant="ghost" />}
                  >
                    <PencilIcon />
                  </DialogTrigger>
                  <AlertDialogTrigger
                    aria-label={`Remove ${action.label}`}
                    handle={confirmDialog}
                    payload={action}
                    render={<Button size="icon-sm" variant="ghost" />}
                  >
                    <Trash2Icon />
                  </AlertDialogTrigger>
                </ItemActions>
              </SortableItem>
            ))}
          </Sortable>
        </>
      ) : (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No actions</EmptyTitle>
            <EmptyDescription>
              Add your own, or restore the defaults.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      <FieldSet>
        <FieldLegend id="open-in">Open in</FieldLegend>
        <RadioGroup
          aria-describedby="open-in-help"
          aria-labelledby="open-in"
          onValueChange={async (next: OpenIn) => {
            setOpenIn(next);
            try {
              await storedOpenIn.setValue(next);
            } catch {
              setOpenIn(openIn);
              showFailure();
            }
          }}
          value={openIn}
        >
          <Field orientation="horizontal">
            <RadioGroupItem id="open-in-browser" value="browser" />
            <FieldLabel htmlFor="open-in-browser">
              T3 Code in the browser
            </FieldLabel>
          </Field>
          <Field orientation="horizontal">
            <RadioGroupItem id="open-in-desktop" value="desktop" />
            <FieldLabel htmlFor="open-in-desktop">
              T3 Code desktop app
            </FieldLabel>
          </Field>
        </RadioGroup>
        <FieldDescription id="open-in-help">
          The desktop app must be installed. Chrome asks before opening it and
          can remember your answer.
        </FieldDescription>
      </FieldSet>

      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel className="text-base" htmlFor="review-count">
            Show review count
          </FieldLabel>
          <FieldDescription id="review-count-help">
            A number on the Pogo icon for pull requests waiting on your review.
          </FieldDescription>
        </FieldContent>
        <Switch
          aria-describedby="review-count-help"
          checked={counting}
          id="review-count"
          onCheckedChange={async (on) => {
            try {
              await (on ? turnOnReviewCount() : turnOffReviewCount());
            } catch {
              showFailure();
            }
          }}
        />
      </Field>

      <DialogPrimitive.Root disablePointerDismissal handle={formDialog}>
        {({ payload: action }) => (
          <DialogContent
            className="sm:max-w-md"
            finalFocus={() => getFocusTarget(action)}
          >
            <ActionForm
              action={action}
              onSave={async (edited) => {
                await save(
                  action
                    ? actions.map((other) =>
                        other === action ? edited : other
                      )
                    : [...actions, edited]
                );
                formDialog.close();
              }}
              takenLabels={actions
                .filter((other) => other !== action)
                .map(({ label }) => label)}
            />
          </DialogContent>
        )}
      </DialogPrimitive.Root>

      <AlertDialogPrimitive.Root handle={confirmDialog}>
        {({ payload: action }) => (
          <AlertDialogContent finalFocus={() => getFocusTarget(action)}>
            <AlertDialogHeader>
              <AlertDialogTitle className="wrap-anywhere">
                {action ? `Remove “${action.label}”?` : "Restore the defaults?"}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {action
                  ? "You can’t undo this."
                  : "This replaces your actions. You can’t undo it."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogPrimitive.Close
                onClick={async () => {
                  try {
                    if (action) {
                      await save(actions.filter((other) => other !== action));
                    } else {
                      await storedActions.removeValue();
                      setActions(await storedActions.getValue());
                    }
                  } catch {
                    showFailure();
                  }
                }}
                render={<Button variant="destructive" />}
              >
                {action ? "Remove" : "Restore"}
              </AlertDialogPrimitive.Close>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialogPrimitive.Root>
    </main>
  );
};
