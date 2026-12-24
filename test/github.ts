import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:https";
import type { AddressInfo } from "node:net";

/** GitHub's answer to a pull request search, cut down to what Pogo reads. */
export const buildAnswer = (route: object) => ({
  payload: {
    blackbirdSearchRoute: {
      errors: [],
      logged_in: true,
      protected_org_logins: [],
      result_count: 3,
      warn_limited_results: false,
      ...route,
    },
  },
});

/** Being signed in, as a cookie the browser keeps to GitHub's own pages. */
export const SESSION = {
  domain: "github.com",
  // Without a date the browser drops it on a restart.
  expires: Date.now() / 1000 + 3600,
  httpOnly: true,
  name: "session",
  path: "/",
  sameSite: "Strict" as const,
  secure: true,
  value: "octocat",
};

/** Starts a stand-in for github.com that counts reviews for whoever sends the session cookie. */
export const startGitHub = async () => {
  const pem = execFileSync(
    "openssl",
    "req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=github.com -keyout - -out -".split(
      " "
    ),
    { stdio: "pipe" }
  );
  const github = { count: 3, requests: [] as string[] };
  const server = createServer(
    { cert: pem, key: pem },
    ({ headers, method, url }, response) => {
      const signedIn = headers.cookie === "session=octocat";
      github.requests.push(`${method} ${url}`);
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify(
          buildAnswer({
            logged_in: signedIn,
            result_count: signedIn ? github.count : 0,
          })
        )
      );
    }
  ).listen(0, "127.0.0.1");
  await once(server, "listening");
  return Object.assign(github, {
    close: () => server.close(),
    port: (server.address() as AddressInfo).port,
  });
};
