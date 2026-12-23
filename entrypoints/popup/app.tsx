import type { Action } from "../../lib/actions";
import { buildMessage } from "../../lib/actions";
import type { PullRequest } from "../../lib/page-context";
import { sendToThread } from "../../lib/thread-bridge";

export const App = ({
  actions,
  page,
}: {
  actions: Action[];
  page: PullRequest | null;
}) => (
  <main>
    {page && actions.length > 0 ? (
      <>
        <p>
          {page.owner}/{page.repo} #{page.number}
        </p>
        {actions.map((action) => (
          <button
            key={action.label}
            onClick={() => sendToThread(page, buildMessage(action, page))}
            type="button"
          >
            {action.label}
          </button>
        ))}
      </>
    ) : (
      <p>Nothing to do here.</p>
    )}
  </main>
);
