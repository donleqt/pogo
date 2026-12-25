import { useEffect, useEffectEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { browser } from "wxt/browser";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { OwnRequest } from "@/lib/ask";
import type { ConnectionState, ConnectResult } from "@/lib/t3-code";

const PROBLEMS = {
  ended: "T3 Code ended this connection. Create a new code and paste it here.",
  expired: "This code has expired. Create a new one and paste it here.",
  refused:
    "This code didn’t connect. Create one with Read only and paste it here.",
  unreachable:
    "T3 Code isn’t answering. Open it and try again. If it runs on another port, paste http://127.0.0.1:PORT/pair#token=CODE.",
  unsupported: "Pogo doesn’t work with this version of T3 Code yet.",
  wrongCode: "This isn’t a code from T3 Code. Create one and paste it here.",
  wrongComputer:
    "This link is for other devices. Copy the code instead and paste it here.",
} satisfies Record<Exclude<ConnectResult, "connected"> | "ended", string>;

const ask = <Result,>(request: OwnRequest): Promise<Result | null> =>
  browser.runtime.sendMessage(request).catch(() => null);

/** Connects Pogo to T3 Code, so the pull request can show what the agent does. On without a connection, it shows how to get one. */
export const Answers = ({
  isAskOn,
  onFailure,
  savedConnected,
}: {
  /** Whether Pogo is on GitHub's pages, where the answers show. */
  isAskOn: boolean;
  onFailure: () => void;
  savedConnected: boolean;
}) => {
  const [isOn, setIsOn] = useState(savedConnected);
  const [state, setState] = useState<ConnectionState>(
    savedConnected ? "connected" : "none"
  );
  const [problem, setProblem] = useState<keyof typeof PROBLEMS>();
  const [isConnecting, setIsConnecting] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const toggle = useRef<HTMLElement>(null);
  /** How often the user turned it off. A look at the connection from before that is too old to show. */
  const timesOff = useRef<number>(0);
  const isConnected = state !== "none" && state !== "ended";

  /** Shows the connection as it is. The user can change it in another tab too. */
  const show = useEffectEvent((next: ConnectionState) => {
    if (next !== "none") {
      setIsOn(true);
      setState(next);
      setProblem(next === "ended" ? next : undefined);
    } else if (isConnected) {
      setIsOn(false);
      setState(next);
    }
  });
  useEffect(() => {
    const check = async () => {
      const before = timesOff.current;
      const next = await ask<ConnectionState>({ type: "checkConnection" });
      if (next && timesOff.current === before) {
        show(next);
      }
    };
    check();
    // The user comes back from T3 Code, and may have opened it.
    addEventListener("focus", check);
    return () => removeEventListener("focus", check);
  }, []);

  /** Changes the steps, and brings all of them into view. They are the last thing on the page. */
  const showSteps = (change: () => void) => {
    flushSync(change);
    form.current?.scrollIntoView({ block: "nearest" });
  };

  const turnOff = async () => {
    timesOff.current += 1;
    setIsOn(false);
    setIsConnecting(false);
    toggle.current?.focus();
    // Also without a connection, because there can be one soon, or in another tab.
    if (await ask({ type: "disconnect" })) {
      setState("none");
      setProblem(undefined);
    } else {
      setIsOn(true);
      onFailure();
    }
  };

  return (
    <section className="flex flex-col gap-4">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel className="text-base" htmlFor="answers">
            Answers from T3 Code
          </FieldLabel>
          <FieldDescription id="answers-help">
            See what your agent is doing and read its answer on the pull
            request.
          </FieldDescription>
        </FieldContent>
        <Switch
          aria-describedby="answers-help"
          checked={isOn}
          id="answers"
          onCheckedChange={(next) =>
            next ? showSteps(() => setIsOn(true)) : turnOff()
          }
          ref={toggle}
        />
      </Field>
      {isOn && isConnected ? (
        <div className="flex items-center gap-2 text-sm">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p
              className="flex items-center gap-2 outline-none"
              ref={status}
              role="status"
              tabIndex={-1}
            >
              <span
                className={
                  state === "connected"
                    ? "bg-success size-2 rounded-full"
                    : "bg-warning size-2 rounded-full"
                }
              />
              {state === "connected" ? "Connected" : "No answer from T3 Code"}
            </p>
            {state === "unreachable" ? (
              <p className="text-muted-foreground">
                Open T3 Code. If that doesn’t help, disconnect and use a new
                code.
              </p>
            ) : null}
            {state === "unsupported" ? (
              <p className="text-muted-foreground">{PROBLEMS.unsupported}</p>
            ) : null}
            {state === "connected" && !isAskOn ? (
              <p className="text-muted-foreground">
                Turn on “Ask agent and review count” too, to see answers on the
                pull request.
              </p>
            ) : null}
          </div>
          <Button onClick={turnOff} variant="ghost">
            Disconnect
          </Button>
        </div>
      ) : null}
      {isOn && !isConnected ? (
        <form
          className="flex flex-col gap-3 text-sm"
          noValidate
          onSubmit={async (event) => {
            event.preventDefault();
            const { currentTarget } = event;
            const field = currentTarget.querySelector("input");
            setIsConnecting(true);
            const result =
              (await ask<ConnectResult>({
                invite: field?.value ?? "",
                type: "connect",
              })) ?? "unreachable";
            if (form.current !== currentTarget) {
              // The user turned it off meanwhile.
              return;
            }
            setIsConnecting(false);
            if (result === "connected") {
              flushSync(() => {
                setState("connected");
                setProblem(undefined);
              });
              // The field is gone, and the focus with it.
              status.current?.focus();
            } else {
              field?.focus();
              showSteps(() => setProblem(result));
            }
          }}
          ref={form}
        >
          <ol className="flex list-decimal flex-col gap-1 pl-5">
            <li>
              In T3 Code, open <strong>Settings → Sharing &amp; access</strong>.
            </li>
            <li>
              Press <strong>Create link</strong>, choose{" "}
              <strong>Read only</strong>, then create it.
            </li>
            <li>Copy the code and paste it here.</li>
          </ol>
          <Field data-invalid={Boolean(problem)}>
            <div className="flex gap-2">
              <Input
                aria-describedby="code-error code-note"
                aria-invalid={Boolean(problem)}
                aria-label="Code from T3 Code"
                autoComplete="off"
                name="code"
                onChange={() => setProblem(undefined)}
                placeholder="Paste the code"
                spellCheck={false}
              />
              <Button disabled={isConnecting} type="submit">
                Connect
              </Button>
            </div>
            <FieldError id="code-error">
              {problem ? PROBLEMS[problem] : null}
            </FieldError>
          </Field>
          <p className="text-muted-foreground" id="code-note">
            Pogo can’t send or change anything. The code gives it read access to
            all your threads; it only opens the ones for the pull request you’re
            on.
          </p>
        </form>
      ) : null}
    </section>
  );
};
