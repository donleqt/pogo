import icon from "@/assets/icon.svg";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { turnOnReviewCount } from "@/lib/review-count";

export const App = () => (
  <main className="mx-auto flex min-h-screen max-w-sm flex-col items-center justify-center gap-4 px-4 py-10 text-center">
    <div aria-hidden className="relative">
      <img alt="" className="size-14" height={56} src={icon} width={56} />
      <Badge className="absolute -right-2 -bottom-1.5 rounded-md bg-red-600 px-1.5 text-white">
        3
      </Badge>
    </div>
    <h1 className="text-xl font-semibold">See review requests at a glance</h1>
    <p className="text-muted-foreground text-sm">
      Pogo can show how many pull requests are waiting on your review, right on
      its icon. It needs your OK to read GitHub.
    </p>
    <div className="flex flex-col gap-2">
      <Button
        onClick={async () => {
          if (await turnOnReviewCount()) {
            close();
          }
        }}
        size="lg"
      >
        Show review count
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
