import type { PullRequest } from "./page-context";
import type { QuestionList } from "./question-list";
import { NO_QUESTIONS } from "./question-list";

/** The version of T3 Code's API that Pogo can read. */
const PROTOCOL = 2;
/** All that Pogo asks for, and all it accepts. */
const SCOPE = "orchestration:read";
const HOSTS = ["127.0.0.1", "localhost"];
/** Where T3 Code runs unless the user chose another port. */
const USUAL_ORIGIN = "http://127.0.0.1:3773";
const CODE = /^[A-Z\d]{12}$/u;
const TOKEN_TYPES = "urn:ietf:params:oauth:token-type";
/** How long T3 Code gets to answer, in milliseconds. */
const TIMEOUT = 5000;
/** How long before its end a token is replaced, in milliseconds. */
const RENEW_BEFORE = 5 * 60_000;

/**
 * What the agent does with the questions. `unsent` also stands for a T3 Code
 * that does not answer, because neither has anything to show.
 */
export type AgentStatus =
  "done" | "needsYou" | "stopped" | "unsent" | "waiting" | "working";

export interface Answer {
  /** Whether no later run can add to it, because the user wrote again. */
  isFinal?: boolean | undefined;
  /** The agent's whole reply, once its turn is over. Text from outside, so never trust it. */
  reply?: string | undefined;
  status: AgentStatus;
}

/** What the agent does in the thread of a pull request. */
export interface Agent {
  /** The last run in the thread. */
  runId: string;
  /** When that started, or when it ended, in milliseconds since 1970. T3 Code does not always say. */
  since?: number | undefined;
  status: Exclude<AgentStatus, "unsent">;
  title: string;
}

/** All that Pogo shows about a pull request's thread. */
export interface Look {
  /** Null without a thread, or when T3 Code does not answer. */
  agent: Agent | null;
  /** What became of the drafted questions. Null without any. */
  answer: Answer | null;
  /** The draft that the answer is to. */
  draftedAt?: number | undefined;
}

export type ConnectResult =
  | "connected"
  | "expired"
  | "refused"
  | "unreachable"
  | "unsupported"
  | "wrongCode"
  | "wrongComputer";

/** How the connection is now. `ended` means that T3 Code no longer takes it. */
export type ConnectionState =
  "connected" | "ended" | "none" | "unreachable" | "unsupported";

interface Token {
  /** In milliseconds since 1970. */
  expiresAt: number;
  token: string;
}

interface Connection extends Token {
  environmentId: string;
  /** Stays the same when the token is replaced. */
  id: string;
  /** The private key cannot be exported, and the token is worth nothing without it. */
  keys: CryptoKeyPair;
  origin: string;
}

class ConnectionError extends Error {
  readonly result: Exclude<
    ConnectResult,
    "connected" | "wrongCode" | "wrongComputer"
  >;

  constructor(result: ConnectionError["result"]) {
    // Never the cause, which can hold an address or a code.
    super(result);
    this.result = result;
  }
}

const getResult = (error: unknown) =>
  error instanceof ConnectionError ? error.result : "unreachable";

/**
 * Reads what T3 Code made to connect: a code, or a link with one. T3 Code shows
 * only the code while no other device can reach it. Anything else is a problem,
 * and so is a link to another computer.
 */
export const readInvite = (text: string) => {
  const invite = text.trim();
  if (CODE.test(invite)) {
    return { code: invite, origin: USUAL_ORIGIN };
  }
  const url = URL.parse(invite);
  const code =
    url &&
    (new URLSearchParams(url.hash.slice(1)).get("token") ??
      url.searchParams.get("token"));
  if (!(url && code)) {
    return "wrongCode";
  }
  return url.protocol === "http:" &&
    HOSTS.includes(url.hostname) &&
    url.pathname === "/pair"
    ? { code, origin: url.origin }
    : "wrongComputer";
};

/**
 * Works on the one stored connection. It is in the extension's own database,
 * because the scripts Pogo runs on pages can read `chrome.storage`, and because
 * only a database can hold a key that cannot be exported.
 */
const withStore = async <Result>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<Result>
) => {
  const database = await new Promise<IDBDatabase>((done, fail) => {
    const opening = indexedDB.open("t3-code", 1);
    opening.onupgradeneeded = () =>
      opening.result.createObjectStore("connection");
    opening.onsuccess = () => done(opening.result);
    opening.onerror = () => fail(opening.error);
  });
  try {
    return await new Promise<Result>((done, fail) => {
      const transaction = database.transaction("connection", mode);
      const request = run(transaction.objectStore("connection"));
      transaction.oncomplete = () => done(request.result);
      transaction.onabort = () => fail(transaction.error);
    });
  } finally {
    database.close();
  }
};

const readConnection = () =>
  withStore<Connection | undefined>("readonly", (store) =>
    store.get("current")
  );

export const isConnected = async () => Boolean(await readConnection());

const encode = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

const toBytes = (text: string) => new TextEncoder().encode(text);

/** Signs one request, so that whoever sees a token cannot use it. */
const sign = async (
  { privateKey, publicKey }: CryptoKeyPair,
  method: string,
  url: string,
  secret?: string
) => {
  const { crv, kty, x, y } = await crypto.subtle.exportKey("jwk", publicKey);
  const parts = [
    { alg: "ES256", jwk: { crv, kty, x, y }, typ: "dpop+jwt" },
    {
      htm: method,
      htu: url,
      iat: Math.floor(Date.now() / 1000),
      jti: crypto.randomUUID(),
      ...(secret && {
        ath: encode(await crypto.subtle.digest("SHA-256", toBytes(secret))),
      }),
    },
  ];
  const input = parts
    .map((part) => encode(toBytes(JSON.stringify(part))))
    .join(".");
  return `${input}.${encode(
    await crypto.subtle.sign(
      { hash: "SHA-256", name: "ECDSA" },
      privateKey,
      toBytes(input)
    )
  )}`;
};

/** Every request to T3 Code goes through here. It follows no redirect, because that could lead to another host. */
const request = async (url: string, init: RequestInit = {}) => {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (response.status === 401) {
    throw new ConnectionError("expired");
  }
  if (response.status === 400) {
    throw new ConnectionError("refused");
  }
  if (!response.ok) {
    throw new ConnectionError("unreachable");
  }
  return response.json();
};

/** Finds out which T3 Code answers there, before it gets to see a code or a token. */
const readEnvironment = async (origin: string): Promise<string> => {
  const { environmentId, orchestrationProtocolVersion } = await request(
    `${origin}/.well-known/t3/environment`
  ).catch(() => {
    // Whatever answers here can be another program, which must not end a connection.
    throw new ConnectionError("unreachable");
  });
  if (typeof environmentId !== "string") {
    throw new ConnectionError("unreachable");
  }
  if (orchestrationProtocolVersion !== PROTOCOL) {
    throw new ConnectionError("unsupported");
  }
  return environmentId;
};

/** Trades a code or an old token for a new token, bound to the key. Takes nothing but read access. */
const getToken = async (
  origin: string,
  keys: CryptoKeyPair,
  subject: Record<string, string>
): Promise<Token> => {
  const url = `${origin}/oauth/token`;
  const {
    access_token: token,
    expires_in: seconds,
    scope,
    token_type: type,
  } = await request(url, {
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      requested_token_type: `${TOKEN_TYPES}:access_token`,
      ...subject,
    }),
    headers: { dpop: await sign(keys, "POST", url) },
    method: "POST",
  });
  if (scope !== SCOPE || type !== "DPoP") {
    throw new ConnectionError("refused");
  }
  return { expiresAt: Date.now() + seconds * 1000, token };
};

/** The tries to connect that are not over yet. */
const connecting = new Set<AbortController>();

/** Connects with a code or link from T3 Code. Keeps nothing unless that gives read access and no more. */
export const connect = async (text: string): Promise<ConnectResult> => {
  const invite = readInvite(text);
  if (typeof invite === "string") {
    return invite;
  }
  const { code, origin } = invite;
  const controller = new AbortController();
  connecting.add(controller);
  try {
    const environmentId = await readEnvironment(origin);
    controller.signal.throwIfAborted();
    const keys = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign", "verify"]
    );
    const connection: Connection = {
      ...(await getToken(origin, keys, {
        client_device_type: "unknown",
        client_label: "Pogo",
        scope: SCOPE,
        subject_token: code,
        subject_token_type:
          "urn:t3:params:oauth:token-type:environment-bootstrap",
      })),
      environmentId,
      id: crypto.randomUUID(),
      keys,
      origin,
    };
    await withStore("readwrite", (store) => {
      // The user can turn it off before T3 Code answers.
      controller.signal.throwIfAborted();
      return store.put(connection, "current");
    });
    return "connected";
  } catch (error) {
    return getResult(error);
  } finally {
    connecting.delete(controller);
  }
};

interface Message {
  item: {
    createdBy?: string;
    runId: string | null;
    startedAt: string | null;
    text?: string;
    /** `notification` is what T3 Code itself tells the agent, as when it wakes it. */
    type: string;
  };
}

/** What the thread did with the questions. */
interface Found {
  askedAt: string;
  /** Whether the user wrote another message after them. */
  isMovedOn: boolean;
  /** The run the answer is in by now: theirs, or the last one T3 Code woke the agent for. */
  lastRunId: string;
  /** The runs after theirs that a message started. None of their work is part of the answer. */
  others: string[];
  reply: string | undefined;
  runId: string;
}

/** The messages read so far, by thread and draft. Only in memory, because they are the user's. */
const read = new Map<
  string,
  Pick<Thread, "latestUserMessageAt" | "updatedAt"> & {
    /** The last run in the thread when they were read. */
    latest: string;
    /** The last run in the thread when they were read after the run with the questions ended. */
    endedBefore?: string;
    found: Found | null;
  }
>();

/** Forgets the key and the token at once, and stops a try to connect. T3 Code lets no client with read access end its own entry in its list. */
export const disconnect = async () => {
  for (const controller of connecting) {
    controller.abort();
  }
  await withStore("readwrite", (store) => store.delete("current"));
  read.clear();
};

/** Stores a new token, unless the user disconnected or connected again meanwhile. */
const replaceToken = async (old: Connection, next: Token) => {
  const cursor = await withStore("readwrite", (store) => {
    const finding = store.openCursor("current");
    finding.onsuccess = () => {
      if (finding.result?.value.token === old.token) {
        finding.result.update({ ...old, ...next });
      }
    };
    return finding;
  });
  return cursor?.value.token === old.token ? { ...old, ...next } : undefined;
};

/** Gets the connection ready for use, or nothing when there is none. */
const openConnection = () =>
  // One at a time, because two tabs would both replace the token.
  navigator.locks.request("t3-code", async () => {
    const connection = await readConnection();
    if (!connection) {
      return;
    }
    const { environmentId, expiresAt, keys, origin, token } = connection;
    // Another program can have the port by now.
    if ((await readEnvironment(origin)) !== environmentId) {
      throw new ConnectionError("unreachable");
    }
    return expiresAt - Date.now() > RENEW_BEFORE
      ? connection
      : replaceToken(
          connection,
          await getToken(origin, keys, {
            subject_token: token,
            subject_token_type: `${TOKEN_TYPES}:access_token`,
          })
        );
  });

const callApi = async (
  { keys, origin, token }: Connection,
  method: "GET" | "POST",
  path: string,
  headers?: Record<string, string>
) => {
  const url = `${origin}${path}`;
  return request(url, {
    headers: {
      ...headers,
      authorization: `DPoP ${token}`,
      dpop: await sign(keys, method, url, token),
    },
    method,
  });
};

const readApi = (connection: Connection, path: string) =>
  callApi(connection, "GET", path, {
    "x-t3-orchestration-protocol": String(PROTOCOL),
  });

/** Gets a pass for one socket. */
const getTicket = async (connection: Connection): Promise<string> =>
  (await callApi(connection, "POST", "/api/auth/websocket-ticket/rpc")).ticket;

/** What Pogo may ask over the socket. All of it only reads. */
type Query =
  | "orchestration.getThreadFamily"
  | "orchestration.getThreadProjection"
  | "pullRequests.linkedThreads";

type Ask = <Result>(query: Query, payload: object) => Promise<Result>;

/** Opens a socket for a few questions to T3 Code, and closes it after. */
const withSocket = async <Result>(
  connection: Connection,
  run: (ask: Ask) => Promise<Result>
) => {
  const { host, origin } = new URL(connection.origin);
  const ticket = await getTicket(connection);
  const socket = new WebSocket(
    `ws://${host}/ws?${new URLSearchParams({
      // A socket takes no headers, so the proof goes here.
      dpop: await sign(connection.keys, "GET", `${origin}/ws`, ticket),
      orchestrationProtocol: String(PROTOCOL),
      wsTicket: ticket,
    })}`
  );
  const waiting: ((exit: { _tag: string; value: unknown }) => void)[] = [];
  const closed = new Promise<never>((_, fail) => {
    const stop = () => fail(new ConnectionError("unreachable"));
    socket.onclose = stop;
    AbortSignal.timeout(TIMEOUT).onabort = stop;
  });
  socket.onmessage = ({ data }) => {
    for (const { _tag, exit, requestId } of [JSON.parse(data)].flat()) {
      if (_tag === "Exit") {
        waiting[Number(requestId)]?.(exit);
      }
    }
  };
  try {
    await Promise.race([
      new Promise((done) => {
        socket.onopen = done;
      }),
      closed,
    ]);
    return await run(async (query, payload) => {
      const answered = new Promise<{ _tag: string; value: unknown }>((done) => {
        socket.send(
          JSON.stringify({
            _tag: "Request",
            headers: [],
            id: String(waiting.push(done) - 1),
            payload,
            tag: query,
          })
        );
      });
      const exit = await Promise.race([answered, closed]);
      if (exit._tag !== "Success") {
        throw new ConnectionError("unreachable");
      }
      return exit.value as never;
    });
  } finally {
    socket.close();
  }
};

/** Uses the connection once, to see how it is. */
const tryConnection = async (): Promise<ConnectionState> => {
  try {
    const connection = await openConnection();
    if (connection) {
      await getTicket(connection);
    }
    return "connected";
  } catch (error) {
    const result = getResult(error);
    return result === "expired" || result === "refused" ? "ended" : result;
  }
};

/** Checks the connection for the settings. One that T3 Code ended is forgotten. */
export const checkConnection = async (): Promise<ConnectionState> => {
  const before = await readConnection();
  const state = before ? await tryConnection() : "none";
  const now = await readConnection();
  if (now?.id !== before?.id) {
    // The user disconnected or connected again meanwhile, so this says nothing about the connection there is now.
    return now ? checkConnection() : "none";
  }
  if (state === "ended") {
    await disconnect();
  }
  return state;
};

/** A thread, cut down to what Pogo reads. */
interface Thread {
  id: string;
  latestRunCompletedAt?: string | null;
  latestRunId: string | null;
  latestRunRequestedAt?: string | null;
  latestRunStartedAt?: string | null;
  latestUserMessageAt: string | null;
  /** What still runs after a turn. Older versions of T3 Code do not send it. */
  pendingBackgroundTasks?: {
    awaited?: boolean;
    kind: string;
    needsUserAction?: boolean;
    runId?: string;
  }[];
  pendingRuntimeRequest: { blocking?: boolean; kind?: string } | null;
  status: string;
  title: string;
  updatedAt: string;
}

const ACTIVE = ["preparing", "queued", "starting", "running", "waiting"];

/** Names what a run does. Only `thread` knows whether the agent waits for the user, or for its own work. */
export const getStatus = (
  run: string | undefined,
  {
    pendingBackgroundTasks: tasks = [],
    pendingRuntimeRequest: pending,
  }: Pick<Thread, "pendingBackgroundTasks" | "pendingRuntimeRequest">
): Agent["status"] => {
  if (run && ACTIVE.includes(run)) {
    // The agent works on past a question that does not block it.
    return pending && pending.blocking !== false ? "needsYou" : "working";
  }
  if (run !== "completed") {
    return "stopped";
  }
  // The same rules as T3 Code's own list of threads.
  if (
    (pending && pending.kind !== "auth_refresh") ||
    tasks.some(({ needsUserAction }) => needsUserAction)
  ) {
    return "needsYou";
  }
  // A command or a monitor can be a dev server, so it counts only when the agent waits for it.
  return tasks.some(
    ({ awaited, kind }) =>
      awaited || kind === "subagent" || kind === "background_task"
  )
    ? "waiting"
    : "done";
};

/** The addresses of the lines in a list of questions. The message has one or the other kind. */
const getLinks = ({ questions }: QuestionList) =>
  questions.flatMap(({ about, exact }) =>
    [about, ...(exact ?? [])].map(({ link }) => link)
  );

const LINK_GOES_ON = /^[\w-]/u;

/** Whether a message has a link, and not only the start of a longer one, as line 1 is of line 10. */
const hasLink = (text: string, link: string) =>
  text
    .split(link)
    .slice(1)
    .some((rest) => !LINK_GOES_ON.test(rest));

/** Finds the last thing the agent says in any of these runs. */
const findReply = (messages: Message[], runs: (string | null)[]) =>
  messages.findLast(
    ({ item: { runId, text, type } }) =>
      type === "assistant_message" && runs.includes(runId) && text
  )?.item.text;

/**
 * Finds the newest message of the user since the draft that asks about any of
 * its lines, because the user can change the draft before sending it. The reply
 * is the last thing the agent says in the same run, or in a run T3 Code woke it
 * for, up to the user's next message. A run that a message started is not one.
 */
export const findQuestions = (
  messages: Message[],
  list: QuestionList
): Found | null => {
  const links = getLinks(list);
  const index = messages.findLastIndex(
    ({ item: { createdBy, startedAt, text = "", type } }) =>
      type === "user_message" &&
      createdBy === "user" &&
      Date.parse(startedAt ?? "") >= (list.draftedAt ?? 0) &&
      links.some((link) => hasLink(text, link))
  );
  const asked = messages[index]?.item;
  if (!(asked?.runId && asked.startedAt)) {
    return null;
  }
  const after = messages.slice(index);
  const next = after.findIndex(
    ({ item: { createdBy, runId, type } }) =>
      type === "user_message" && createdBy === "user" && runId !== asked.runId
  );
  const until = next === -1 ? after : after.slice(0, next);
  const sent = new Set(
    messages
      .filter(({ item: { type } }) => type === "user_message")
      .map(({ item: { runId } }) => runId)
  );
  const runs = [
    asked.runId,
    ...until.flatMap(({ item: { runId, type } }) =>
      type === "notification" && runId && !sent.has(runId) ? [runId] : []
    ),
  ];
  return {
    askedAt: asked.startedAt,
    isMovedOn: next !== -1,
    lastRunId: runs.at(-1) ?? asked.runId,
    others: after.flatMap(({ item: { runId, type } }) =>
      type === "user_message" && runId && runId !== asked.runId ? [runId] : []
    ),
    reply: findReply(until, runs),
    runId: asked.runId,
  };
};

/** Lists the threads linked to a pull request, the last changed one first. */
const findThreads = async (ask: Ask, { number, owner, repo }: PullRequest) =>
  (
    await ask<{ threads: { archivedAt: string | null; id: string }[] }>(
      "pullRequests.linkedThreads",
      {
        host: "github.com",
        number,
        // Required, but only looked up without a host.
        projectId: "any",
        repository: `${owner}/${repo}`,
      }
    )
  ).threads;

const readThread = async (ask: Ask, threadId: string) =>
  (
    await ask<{ threads: Thread[] }>("orchestration.getThreadFamily", {
      threadId,
    })
  ).threads.find(({ id }) => id === threadId);

/** Tells the last run of a thread apart, also from itself before it started. */
const nameLatest = ({ latestRunId, latestRunStartedAt }: Thread) =>
  `${latestRunId} ${latestRunStartedAt}`;

/** Reads a thread's messages, and finds the drafted questions there. */
const loadQuestions = async (
  connection: Connection,
  thread: Thread,
  list: QuestionList
) => {
  const { id, latestUserMessageAt, updatedAt } = thread;
  const { items }: { items: Message[] } = await readApi(
    connection,
    `/api/orchestration/threads/${encodeURIComponent(id)}/transcript`
  );
  const found = findQuestions(items, list);
  read.set(`${id} ${list.draftedAt}`, {
    found,
    latest: nameLatest(thread),
    latestUserMessageAt,
    updatedAt,
  });
  return found;
};

/** Finds the thread the user sent the questions to. Loads messages only when the user wrote one since the draft, and the thread changed. */
const findAsked = async (
  connection: Connection,
  threads: Thread[],
  list: QuestionList
) => {
  const asked = await Promise.all(
    threads.map(async (thread) => {
      if (
        !thread.latestUserMessageAt ||
        Date.parse(thread.latestUserMessageAt) < (list.draftedAt ?? 0)
      ) {
        return [];
      }
      const last = read.get(`${thread.id} ${list.draftedAt}`);
      const isRead = last?.found
        ? last.latestUserMessageAt === thread.latestUserMessageAt
        : // A message that waits for its turn is not among the messages yet.
          last?.updatedAt === thread.updatedAt;
      const found = isRead
        ? last?.found
        : await loadQuestions(connection, thread, list);
      return found ? [{ found, thread }] : [];
    })
  );
  return asked
    .flat()
    .sort((a, b) => Date.parse(b.found.askedAt) - Date.parse(a.found.askedAt))
    .at(0);
};

/** Reads what the agent did with the questions. */
const readRun = async (
  connection: Connection,
  ask: Ask,
  { found, thread }: { found: Found; thread: Thread },
  list: QuestionList
): Promise<Answer> => {
  const key = `${thread.id} ${list.draftedAt}`;
  // Only a new run can be T3 Code waking the agent. A waiting one gets its message as it starts.
  const latest = nameLatest(thread);
  const current =
    read.get(key)?.latest === latest
      ? found
      : await loadQuestions(connection, thread, list);
  if (current && current.runId !== found.runId) {
    // The questions were sent again meanwhile. The next look reads the new run.
    return { status: "working" };
  }
  const { isMovedOn, lastRunId, others } = current ?? found;
  const status = getStatus(
    // The user can go on in the thread before the page is seen again.
    lastRunId === thread.latestRunId
      ? thread.status
      : (
          await ask<{ runs: { id: string; status: string }[] }>(
            "orchestration.getThreadProjection",
            { fields: ["runs"], threadId: thread.id }
          )
        ).runs.find(({ id }) => id === lastRunId)?.status,
    // What the thread waits for now is not about an answer the user went on from, or about another run.
    isMovedOn
      ? { pendingRuntimeRequest: null }
      : {
          pendingBackgroundTasks: thread.pendingBackgroundTasks?.filter(
            ({ runId }) => !(runId && others.includes(runId))
          ),
          pendingRuntimeRequest: others.includes(thread.latestRunId ?? "")
            ? null
            : thread.pendingRuntimeRequest,
        }
  );
  if (status === "working" || status === "needsYou") {
    return { status };
  }
  const before = read.get(key);
  const last =
    before?.updatedAt === thread.updatedAt || before?.endedBefore === latest
      ? current
      : await loadQuestions(connection, thread, list);
  if (last && (last.runId !== found.runId || last.lastRunId !== lastRunId)) {
    return { status: "working" };
  }
  Object.assign(read.get(key) ?? {}, { endedBefore: latest });
  if (status === "waiting") {
    return { reply: last?.reply, status };
  }
  return status === "done" && last?.reply
    ? { isFinal: isMovedOn, reply: last.reply, status }
    : { status: "stopped" };
};

/** Reads what became of the drafted questions. */
const readAnswer = async (
  connection: Connection,
  ask: Ask,
  threads: Thread[],
  list: QuestionList
): Promise<Answer> => {
  const asked = await findAsked(connection, threads, list);
  return asked ? readRun(connection, ask, asked, list) : { status: "unsent" };
};

const describeThread = (thread: Thread, runId: string): Agent => {
  const status = getStatus(thread.status, thread);
  const since =
    status === "working" || status === "needsYou"
      ? (thread.latestRunStartedAt ?? thread.latestRunRequestedAt)
      : thread.latestRunCompletedAt;
  return {
    runId,
    since: since ? Date.parse(since) : undefined,
    status,
    title: thread.title,
  };
};

/** Finds the thread that a link to the pull request opens. */
const findCurrent = (threads: Awaited<ReturnType<typeof findThreads>>) =>
  threads.find(({ archivedAt }) => !archivedAt);

/** Reads what the agent does in the thread of a pull request, and with the questions drafted about it. Null when Pogo is not connected. */
export const readAgent = async (
  page: PullRequest,
  list = NO_QUESTIONS
): Promise<Look | null> => {
  const { draftedAt, isDrafted } = list;
  // Pogo did not always keep when a list was drafted, and an older message can have the same lines.
  const isAsked = isDrafted && draftedAt !== undefined;
  if (!(await isConnected())) {
    return null;
  }
  try {
    const connection = await openConnection();
    const look =
      connection &&
      (await withSocket(connection, async (ask): Promise<Look> => {
        const linked = await findThreads(ask, page);
        const current = findCurrent(linked);
        const threads = (
          await Promise.all(
            linked
              .filter((link) => isAsked || link === current)
              .map(({ id }) => readThread(ask, id))
          )
        ).filter((row) => row !== undefined);
        const thread = threads.find(({ id }) => id === current?.id);
        return {
          agent: thread?.latestRunId
            ? describeThread(thread, thread.latestRunId)
            : null,
          answer: isAsked
            ? await readAnswer(connection, ask, threads, list)
            : null,
          draftedAt,
        };
      }));
    if (look && (await isConnected())) {
      return look;
    }
    // The user disconnected meanwhile, so nothing of it stays.
    read.clear();
    return null;
  } catch {
    return {
      agent: null,
      answer: isAsked ? { status: "unsent" } : null,
      draftedAt,
    };
  }
};

/** Reads the last thing the agent said in a run of a pull request's thread. Not all of a long thread, so this is fast. Null when there is nothing to show. */
export const readReply = async (page: PullRequest, runId: string) => {
  const connection = await openConnection();
  if (!connection) {
    return null;
  }
  const thread = await withSocket(connection, async (ask) =>
    findCurrent(await findThreads(ask, page))
  );
  if (!thread) {
    return null;
  }
  const { projection }: { projection: { visibleTurnItems: Message[] } } =
    await readApi(
      connection,
      `/api/orchestration/threads/${encodeURIComponent(thread.id)}/bounded`
    );
  return (await isConnected())
    ? (findReply(projection.visibleTurnItems, [runId]) ?? null)
    : null;
};
