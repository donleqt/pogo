import { useState } from "react";
import icon from "@/assets/icon.svg";
import { Button } from "@/components/ui/button";
import { turnOn } from "@/lib/access";
import { AskBox, AskButton } from "../ask.content/ask-box";

/** A line to try the box on. It drafts nothing, because no pull request is open. */
const Sample = () => {
  const [step, setStep] = useState<"added" | "button" | "drafted" | "question">(
    "button"
  );
  const [question, setQuestion] = useState("");
  const done = () => {
    setQuestion("");
    setStep("button");
  };

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="bg-muted flex min-h-9 items-center gap-3 rounded-lg px-3 text-sm">
        <span className="text-muted-foreground font-mono">42</span>
        <code className="flex-1 text-left font-mono">return null;</code>
        {step === "button" ? (
          <AskButton onClick={() => setStep("question")} />
        ) : null}
      </div>
      {step === "question" ? (
        <AskBox
          lines="line 42"
          onAdd={() => setStep("added")}
          onChange={setQuestion}
          onClose={() => setStep("button")}
          onDone={done}
          onDraft={() => setStep("drafted")}
          question={question}
        />
      ) : null}
      {step === "added" || step === "drafted" ? (
        // The focus goes here and not to the button, which a held Enter would press.
        <div
          className="flex flex-col gap-2 text-left text-sm outline-none"
          ref={(drafted) => drafted?.focus()}
          tabIndex={-1}
        >
          <p className="bg-popover max-h-40 overflow-y-auto rounded-lg border p-3 wrap-anywhere whitespace-pre-wrap opacity-60">
            {question.trim()}
          </p>
          <div className="flex items-center justify-between gap-2 pl-3">
            <span role="status">
              {step === "added"
                ? "On a pull request, Enter again opens this in T3 Code"
                : "On a pull request, this opens in T3 Code"}
            </span>
            <Button onClick={done} size="sm" variant="ghost">
              Done
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export const App = () => (
  <main className="mx-auto flex min-h-screen max-w-sm flex-col items-center justify-center gap-4 px-4 py-10 text-center">
    <img alt="" className="size-14" height={56} src={icon} width={56} />
    <h1 className="text-xl font-semibold">Ask about code where you read it</h1>
    <p className="text-muted-foreground text-sm">Try it on this line:</p>
    <Sample />
    <p className="text-muted-foreground text-sm">
      Turning it on also shows how many reviews are waiting for you on the Pogo
      icon.
    </p>
    <div className="flex flex-col gap-2">
      <Button
        onClick={async () => {
          if (await turnOn()) {
            close();
          }
        }}
        size="lg"
      >
        Turn on
      </Button>
      <Button
        className="text-muted-foreground"
        onClick={() => close()}
        variant="link"
      >
        Skip for now
      </Button>
    </div>
    <p className="text-muted-foreground text-sm">
      You can change this in settings anytime.
    </p>
  </main>
);
