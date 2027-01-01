import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { IncomingMessage } from "node:http";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";
import { WebSocketServer } from "ws";

const THREAD = "0a1b2c3d-0000-4000-8000-000000000001";

const nameRun = (count: number) => `run:thread:${THREAD}:ordinal:${count}`;

/** An entry of a thread, as T3 Code 0.1.17 sends it, without what Pogo does not read. */
const buildItem = (item: object, position: number) => ({
  item: { status: "completed", threadId: THREAD, ...item },
  position,
  sourceThreadId: THREAD,
  visibility: "local",
});

/**
 * Starts a stand-in for T3 Code 0.1.17, with one thread in use for a pull
 * request. Its answers have the shape of recorded ones, with made-up content.
 */
export const startT3Code = async () => {
  const runs: { id: string; status: string }[] = [];
  const items: object[] = [];
  const tokens = new Set<string>();
  const row = {
    archivedAt: null,
    id: THREAD,
    latestRunCompletedAt: null as string | null,
    latestRunId: null as string | null,
    latestRunRequestedAt: null as string | null,
    latestRunStartedAt: null as string | null,
    latestUserMessageAt: null as string | null,
    pendingBackgroundTasks: [] as object[],
    pendingRuntimeRequest: null as object | null,
    status: "idle",
    title: "Speed up the cart",
    updatedAt: new Date().toISOString(),
  };
  const t3Code = {
    /** The codes that can still be used. */
    codes: new Set(["ABCDEFGH2345"]),
    /** Whether it answers at all. */
    isOpen: true as boolean,
    /** Whether another program has its port, which refuses every request. */
    isOther: false as boolean,
    pullRequest: "octo-org/hello-world#123",
    protocol: 2,
    /** Everything it was asked, by address or by query, also while it does not answer. */
    requests: [] as string[],
    /** What it gives, whatever was asked for. */
    scope: "orchestration:read",
    /** How long a token lasts, in seconds. */
    tokenLife: 3600,
    /** What it waits for before it gives a token or a ticket. */
    wait: undefined as Promise<unknown> | undefined,
  };

  const setStatus = (status: string, changes: Partial<typeof row> = {}) => {
    Object.assign(row, {
      latestRunCompletedAt:
        status === "running" ? null : new Date().toISOString(),
      latestRunId: runs.at(-1)?.id,
      pendingBackgroundTasks: [],
      pendingRuntimeRequest: null,
      status,
      updatedAt: new Date().toISOString(),
      ...changes,
    });
    Object.assign(runs.at(-1) ?? {}, { status });
  };
  const add = (item: object) => {
    items.push(buildItem({ runId: runs.at(-1)?.id, ...item }, items.length));
  };

  const isAllowed = ({ headers }: IncomingMessage) =>
    Boolean(headers.dpop) &&
    tokens.has(headers.authorization?.replace("DPoP ", "") ?? "");

  const answers = new Map<
    string,
    (request: IncomingMessage) => Promise<[number, object]> | [number, object]
  >([
    [
      "GET /.well-known/t3/environment",
      () => [
        200,
        {
          environmentId: "0a1b2c3d-0000-4000-8000-000000000000",
          orchestrationProtocolVersion: t3Code.protocol,
          serverVersion: "0.1.17",
        },
      ],
    ],
    [
      `GET /api/orchestration/threads/${THREAD}/transcript`,
      (request) =>
        isAllowed(request)
          ? [200, { items, threadId: THREAD, updatedAt: row.updatedAt }]
          : [401, {}],
    ],
    [
      `GET /api/orchestration/threads/${THREAD}/bounded`,
      (request) =>
        isAllowed(request)
          ? [
              200,
              {
                hasMoreHistory: false,
                historyCursor: null,
                projection: { visibleTurnItems: items },
              },
            ]
          : [401, {}],
    ],
    [
      "POST /api/auth/websocket-ticket/rpc",
      async (request) => {
        await t3Code.wait;
        return isAllowed(request) ? [200, { ticket: "one-time" }] : [401, {}];
      },
    ],
    [
      "POST /oauth/token",
      async (request) => {
        const subject =
          new URLSearchParams(await text(request)).get("subject_token") ?? "";
        if (!(t3Code.codes.delete(subject) || tokens.delete(subject))) {
          return [401, { code: "auth_invalid", reason: "invalid_credential" }];
        }
        await t3Code.wait;
        const token = `secret-${randomUUID()}`;
        tokens.add(token);
        return [
          200,
          {
            access_token: token,
            expires_in: t3Code.tokenLife,
            scope: t3Code.scope,
            token_type: "DPoP",
          },
        ];
      },
    ],
  ]);
  const queries = new Map<string, (payload: never) => object>([
    ["orchestration.getThreadFamily", () => ({ threads: [row] })],
    ["orchestration.getThreadProjection", () => ({ runs })],
    [
      "pullRequests.linkedThreads",
      ({ number, repository }: { number: number; repository: string }) => ({
        threads:
          `${repository}#${number}` === t3Code.pullRequest
            ? [
                // The last changed one that is not put away is the one a link opens.
                { archivedAt: new Date().toISOString(), id: randomUUID() },
                { archivedAt: null, id: THREAD },
                { archivedAt: null, id: randomUUID() },
              ]
            : [],
      }),
    ],
  ]);

  const server = createServer(async (request, response) => {
    const name = `${request.method} ${request.url}`;
    if (request.method !== "OPTIONS") {
      t3Code.requests.push(name);
    }
    if (!t3Code.isOpen) {
      request.destroy();
      return;
    }
    response.setHeader("access-control-allow-origin", "*");
    if (request.method === "OPTIONS") {
      response.setHeader(
        "access-control-allow-headers",
        "authorization,content-type,dpop,x-t3-orchestration-protocol"
      );
      response.writeHead(204).end();
      return;
    }
    if (t3Code.isOther) {
      response.writeHead(401).end("{}");
      return;
    }
    const answer = answers.get(name);
    const [status, body] =
      typeof answer === "function" ? await answer(request) : [404, {}];
    response.setHeader("content-type", "application/json");
    response.writeHead(status).end(JSON.stringify(body));
  });
  new WebSocketServer({ server }).on("connection", (socket) => {
    socket.on("message", (data) => {
      const { id, payload, tag } = JSON.parse(String(data));
      const query = queries.get(tag);
      t3Code.requests.push(tag);
      socket.send(
        JSON.stringify({
          _tag: "Exit",
          exit:
            typeof query === "function"
              ? { _tag: "Success", value: query(payload as never) }
              : { _tag: "Failure" },
          requestId: id,
        })
      );
    });
  });
  /** Starts a run for a message, which the agent begins to answer. */
  const start = (message: string, startedAt: string, createdBy = "user") => {
    runs.push({ id: nameRun(runs.length + 1), status: "running" });
    add({ createdBy, startedAt, text: message, type: "user_message" });
    add({ text: "Let me look.", type: "assistant_message" });
    setStatus("running", {
      latestRunRequestedAt: startedAt,
      latestRunStartedAt: startedAt,
      latestUserMessageAt: startedAt,
    });
  };

  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  return Object.assign(t3Code, {
    /** The agent asks the user something, and waits. */
    askUser: () =>
      setStatus("running", {
        pendingRuntimeRequest: { blocking: true, kind: "user_input" },
      }),
    close: () => {
      server.closeAllConnections();
      server.close();
    },
    /** Ends every connection, as the user can in T3 Code. */
    endConnections: () => tokens.clear(),
    /** The run ends with this reply, maybe with something still to wait for. */
    finish: (reply: string, pending: Partial<typeof row> = {}) => {
      add({ text: reply, type: "assistant_message" });
      setStatus("completed", pending);
    },
    /** Moves the last run this many minutes to the past. */
    goBack: (minutes: number) => {
      const time = new Date(Date.now() - minutes * 60_000).toISOString();
      Object.assign(row, {
        latestRunCompletedAt: row.latestRunCompletedAt && time,
        latestRunRequestedAt: time,
        latestRunStartedAt: time,
      });
    },
    port: (server.address() as AddressInfo).port,
    /** Another agent sends a message, and the agent starts. */
    relay: (message: string) =>
      start(message, new Date().toISOString(), "agent"),
    /** The user sends a message, and the agent starts. */
    send: (message: string) => start(message, new Date().toISOString()),
    /** The user sends a message while the agent works, so it waits, and is not in the thread yet. Returns what starts it. */
    queue: (message: string) => {
      const latestUserMessageAt = new Date().toISOString();
      setStatus("running", { latestUserMessageAt });
      return () => start(message, latestUserMessageAt);
    },
    /** The user stops the run. */
    stop: () => setStatus("interrupted"),
    /** T3 Code wakes the agent in a run of its own, as when a background task ends. */
    wake: () => {
      runs.push({ id: nameRun(runs.length + 1), status: "running" });
      add({
        outcome: "completed",
        source: { kind: "command" },
        summary: "Command finished",
        type: "notification",
      });
      const time = new Date().toISOString();
      setStatus("running", {
        latestRunRequestedAt: time,
        latestRunStartedAt: time,
        latestUserMessageAt: time,
      });
    },
  });
};
