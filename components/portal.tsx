"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ReceiptText } from "lucide-react";
import { Button } from "./ui/button";
import { Workspace } from "./workspace";
import type { Send, SessionState } from "@/lib/portal";

const send: Send = async (command, payload = {}) => {
  const response = await fetch("/api/desk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, command }),
  });
  if (response.status === 403)
    throw new Error("Open ClaimDesk on its configured site address and try again.");
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
};

export function Account() {
  const [state, setState] = useState<SessionState>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [signup, setSignup] = useState(false);
  const [create, setCreate] = useState(false);
  const latestRequest = useRef(0);
  async function load() {
    const request = ++latestRequest.current;
    await send<SessionState>("load").then(
      (result) => {
        if (request !== latestRequest.current) return;
        setState(result);
        setError("");
      },
      (err: Error) => {
        if (request === latestRequest.current) setError(err.message);
      },
    );
  }
  useEffect(() => {
    void load();
  }, []);
  const onboard = state?.state === "onboard";
  async function signout() {
    try {
      await send("signout");
      latestRequest.current++;
      setState({ state: "guest" });
      setError("");
      setMessage("");
      setSignup(false);
    } catch (err) {
      setError((err as Error).message);
    }
  }
  async function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget));
      const result = await send<{ confirm?: boolean }>(
        onboard ? "enroll" : signup ? "signup" : "signin",
        data,
      );
      if (result.confirm) {
        setMessage("Check your email to confirm your account, then sign in.");
        setSignup(false);
      } else await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (state?.state === "ready") {
    const { portal } = state;
    return (
      <>
        {error && (
          <div className="error-banner" role="alert">
            {error}{" "}
            <Button variant="outline" onClick={load}>
              Reload
            </Button>
          </div>
        )}
        <Workspace
          key={portal.me.id + portal.me.role}
          portal={portal}
          refresh={load}
          signout={signout}
          send={(command, payload) => send(command, { ...payload, revision: portal.revision })}
        />
      </>
    );
  }
  return (
    <main className="account">
      <section className="panel block-panel">
        <div className="brand">
          <span className="brand-mark">
            <ReceiptText size={20} />
          </span>
          ClaimDesk
        </div>
        <h1>
          {!state
            ? "Opening workspace"
            : onboard
              ? create
                ? "Create organization"
                : "Join organization"
              : signup
                ? "Create account"
                : "Sign in"}
        </h1>
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
        {message && <p role="status">{message}</p>}
        {!state ? (
          error && <Button onClick={load}>Retry</Button>
        ) : (
          <form onSubmit={enter}>
            {onboard ? (
              <>
                <label>
                  Display name
                  <input name="person" required maxLength={100} autoComplete="name" />
                </label>
                {create ? (
                  <label>
                    Organization name
                    <input required name="name" maxLength={120} />
                  </label>
                ) : (
                  <label>
                    Invitation code
                    <input required name="code" placeholder="From your organization admin" />
                  </label>
                )}
              </>
            ) : (
              <>
                <label>
                  Email
                  <input name="email" type="email" required autoComplete="email" />
                </label>
                <label>
                  Password
                  <input
                    name="password"
                    required
                    minLength={8}
                    maxLength={200}
                    type="password"
                    autoComplete={signup ? "new-password" : "current-password"}
                  />
                </label>
              </>
            )}
            <Button disabled={busy}>
              {busy
                ? "Please wait…"
                : onboard
                  ? create
                    ? "Create organization"
                    : "Join organization"
                  : signup
                    ? "Create account"
                    : "Sign in"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setError("");
                setMessage("");
                if (onboard) setCreate(!create);
                else setSignup(!signup);
              }}
            >
              {onboard
                ? create
                  ? "Join with an invitation"
                  : "Create a new organization"
                : signup
                  ? "Already registered? Sign in"
                  : "Create an account"}
            </Button>
          </form>
        )}
        {onboard && (
          <Button variant="outline" onClick={signout}>
            Sign out
          </Button>
        )}
        <a href="/demo">Explore sample claims</a>
      </section>
    </main>
  );
}
