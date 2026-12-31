import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import type { Backend, CloudBackend, LocalBackend } from "./data/backend.ts";
import type { Repo } from "./data/repo.ts";
import type { AttentionReason, WorkspaceSummary } from "./data/types.ts";
import { getPlan } from "../../src/shared/plans.ts";
import { Inbox } from "./components/Inbox.tsx";
import type { TodayFilter } from "./components/Inbox.tsx";
import { NewLead } from "./components/NewLead.tsx";
import { LeadDetail } from "./components/LeadDetail.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { Help } from "./components/Help.tsx";
import { onScreen, reportFrom } from "./data/problems.ts";
import { Insight } from "./components/Insight.tsx";
import { Report } from "./components/Report.tsx";
import { Cars } from "./components/Cars.tsx";
import { Templates } from "./components/Templates.tsx";
import { BusinessData } from "./components/BusinessData.tsx";
import { Invitations, Team } from "./components/Team.tsx";
import { CloudSignIn, BusinessSetup } from "./components/Auth.tsx";
import {
  Brand, Entrance, ErrorBox, Loading, errorText, useAction, useLoad,
} from "./components/UI.tsx";

// Loaded only when opened. The code is public; the figures aren't: the database refuses everyone but the owner.
const OwnerGate = lazy(() => import("./components/OwnerGate.tsx"));
const OwnerDashboard = lazy(() => import("./components/OwnerDashboard.tsx"));

const SESSION_KEY = "leadrevive.demo.user";

function rememberedUser(backend: LocalBackend): Repo | null {
  try {
    const id = sessionStorage.getItem(SESSION_KEY);
    if (id && backend.demoUsers.some(user => user.id === id)) {
      return backend.signIn(id);
    }
  } catch {
    return null;
  }
  return null;
}

function SignIn({ backend, onSignIn }: {
  backend: LocalBackend;
  onSignIn: (repo: Repo) => void;
}) {
  const [error, setError] = useState("");
  const [resetting, setResetting] = useState(false);

  function choose(id: string) {
    try {
      const repo = backend.signIn(id);
      try {
        sessionStorage.setItem(SESSION_KEY, id);
      } catch {
        // The demo remains usable when browser storage is restricted.
      }
      onSignIn(repo);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function reset() {
    if (!window.confirm(
      "Reset all demo workspaces in this browser? Your demo changes will be permanently deleted."
    )) return;

    setResetting(true);
    setError("");
    try {
      await backend.resetDemo();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setResetting(false);
    }
  }

  return (
    <Entrance demo>
      <section className="panel stack">
        <div>
          <p className="eyebrow">Fictional workspace</p>
          <h1>Explore Drive</h1>
          <p>Choose Sam for the guided tour or Alex for the sales team’s view.</p>
        </div>
        <div className="notice">
          This demo saves changes in this browser. No emails are sent.
        </div>
        {error && <ErrorBox message={error} />}
        {backend.demoUsers.map(user => (
          <button className="user-choice" key={user.id}
            disabled={resetting} onClick={() => choose(user.id)}>
            <span className="avatar" aria-hidden="true">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <span>
              <strong>{user.name}</strong>
              <small>{user.description}</small>
            </span>
            <span className="arrow" aria-hidden="true">→</span>
          </button>
        ))}
        {!backend.demoUsers.length && <p>No demo users are available.</p>}
        <div className="divider row">
          <small><a href="./">Back to sign-in</a></small>
          <button className="ghost" disabled={resetting}
            onClick={() => void reset()}>
            {resetting ? "Resetting…" : "Reset demo data"}
          </button>
        </div>
      </section>
    </Entrance>
  );
}

function Meter({ repo, id, revision }: {
  repo: Repo;
  id: string;
  revision: number;
}) {
  const load = useCallback(() => repo.usage(id), [repo, id]);
  const { data, error, retry } = useLoad(load, revision);

  if (error) return <ErrorBox message={error} retry={retry} />;
  if (!data) return <Loading label="Loading usage…" />;

  return (
    <div className={`meter ${data.warn ? "warning" : ""} ${
      data.remaining === 0 ? "paused" : ""
    }`}>
      <div className="row">
        <small>Enquiries drafted this month</small>
        <strong>{data.used} / {data.limit}</strong>
      </div>
      <progress aria-label="Enquiries drafted this month"
        value={Math.min(data.used, data.limit)} max={data.limit} />
      <small className="block allowance-note">
        Redrafts don’t use your allowance.
      </small>
      {data.remaining === 0
        ? <small className="block">Drafting allowance reached for new enquiries</small>
        : data.warn && (
          <small className="block">{data.remaining} enquiries remaining</small>
        )}
    </div>
  );
}

type Screen = { page: "inbox" } | { page: "new" } | { page: "report" } | { page: "templates" } | { page: "data" } | { page: "insight" } | { page: "help" } | { page: "team" } |
  { page: "cars"; key: string | null } |
  { page: "lead"; id: string };

interface WorkspaceProps {
  repo: Repo;
  ws: WorkspaceSummary;
  setDirty: (dirty: boolean) => void;
  canLeave: () => boolean;
  businessDeleted: () => void;
}

function Workspace({ repo, ws, setDirty, canLeave, businessDeleted }: WorkspaceProps) {
  const [screen, setScreen] = useState<Screen>({ page: "inbox" });
  const [revision, setRevision] = useState(0);
  const [toast, setToast] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [todayFilter, setTodayFilter] = useState<TodayFilter>("");
  const [reason, setReason] = useState<AttentionReason | "">("");
  const [guiding, setGuiding] = useState(false);
  const demo = repo.mode === "local" && ws.division === "drive";

  function startTour() {
    setSearch("");
    setStatus("");
    setReason("");
    setTodayFilter("needsAttention");
    setGuiding(true);
    requestAnimationFrame(() => document.getElementById("inbox-results")?.focus());
  }

  function refresh(message: string) {
    setRevision(value => value + 1);
    setToast(message);
  }

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4500);
    return () => window.clearTimeout(timer);
  }, [toast, revision]);

  function navigate(next: Screen) {
    if ((screen.page === "lead" || (["new", "help"].includes(screen.page) && next.page !== screen.page)) && !canLeave()) return;
    setDirty(false);
    setScreen(next);
    // Opening a particular car moves focus to that car's heading instead.
    if (next.page === "cars" && next.key) return;
    window.requestAnimationFrame(() => {
      document.getElementById("screen")?.focus();
    });
  }

  useEffect(() => onScreen(screen.page), [screen.page]);

  const back = () => navigate({ page: "inbox" });
  const open = (id: string) => navigate({ page: "lead", id });

  return (
    <>
      <div className="workspace-strip row">
        <div className="demo-line" role="note">
          <span className="dot" aria-hidden="true" />
          {repo.mode === "local"
            ? "Local demo · Fictional enquiries only"
            : "Early access · Use fictional enquiries only"}
        </div>
        {screen.page !== "help" && <button type="button" className="ghost help-link" onClick={() => navigate({ page: "help" })}>Help</button>}
        <Meter repo={repo} id={ws.id} revision={revision} />
      </div>
      <main id="screen" tabIndex={-1}>
        {demo && (screen.page === "inbox" || (guiding && ["lead", "report"].includes(screen.page))) && (
          <section className="drive-guide row" aria-label="Fictional dealer walkthrough">
            {!guiding ? <>
              <div>
                <strong>Morning walkthrough</strong>
                <p>Find a buyer, draft a reply and check the report.</p>
              </div>
              <button onClick={startTour}>Start walkthrough</button>
            </> : <>
              <div aria-live="polite">
                {screen.page === "inbox" && <>
                  <strong>1 of 3 · Find a buyer who needs a reply</strong>
                  <p>Open a lead in Needs attention. In a fresh demo, look for Quinn Fiction and the GT Coupé.</p>
                </>}
                {screen.page === "lead" && <>
                  <strong>2 of 3 · Check the vehicle, then review a reply</strong>
                  <p>Go to <a href="#reply-panel">Messages</a> and choose Draft a reply. The sample stays in your browser. A draft never counts as completed contact.</p>
                </>}
                {screen.page === "report" && <>
                  <strong>3 of 3 · Compare enquiries with actual replies</strong>
                  <p>Check the report period and first response times. To try a pilot, email us without any customer records.</p>
                </>}
              </div>
              <div className="actions">
                {screen.page === "inbox" && todayFilter !== "needsAttention" &&
                  <button onClick={startTour}>Find waiting buyers</button>}
                {screen.page !== "report" &&
                  <button onClick={() => navigate({ page: "report" })}>View results</button>}
                {screen.page === "report" &&
                  <a href="mailto:hello@leadrevive.uk?subject=Drive%20demo%20pilot%20request">Request pilot details</a>}
                <button className="ghost" onClick={() => setGuiding(false)}>End walkthrough</button>
              </div>
            </>}
          </section>
        )}
        {screen.page === "inbox" && (
          <Inbox repo={repo} ws={ws} open={open}
            create={() => navigate({ page: "new" })}
            report={() => navigate({ page: "report" })}
            businessData={() => navigate({ page: "data" })}
            team={() => navigate({ page: "team" })}
            templates={() => navigate({ page: "templates" })}
            cars={() => navigate({ page: "cars", key: null })}
            insight={() => navigate({ page: "insight" })}
            search={search} setSearch={setSearch}
            status={status} setStatus={setStatus}
            reason={reason} setReason={setReason} refresh={() => setRevision(value => value + 1)}
            todayFilter={todayFilter} setTodayFilter={setTodayFilter}
            revision={revision} />
        )}
        {screen.page === "new" && (
          <NewLead repo={repo} ws={ws} back={back} setDirty={setDirty}
            created={id => {
              refresh("Enquiry created");
              open(id);
            }} />
        )}
        {screen.page === "report" && (
          <Report repo={repo} ws={ws} back={back} revision={revision} />
        )}
        {screen.page === "help" && (
          <Help repo={repo} ws={ws} back={back} setDirty={setDirty} />
        )}
        {screen.page === "insight" && (
          <Insight repo={repo} ws={ws} back={back} open={open} revision={revision} />
        )}
        {screen.page === "data" && (
          <BusinessData repo={repo} ws={ws} back={back} deleted={businessDeleted} />
        )}
        {screen.page === "team" && (
          <Team repo={repo} ws={ws} back={back} left={businessDeleted} />
        )}
        {screen.page === "templates" && (
          <Templates repo={repo} ws={ws} back={back} setDirty={setDirty} />
        )}
        {screen.page === "cars" && (
          <Cars repo={repo} ws={ws} back={back} open={open}
            revision={revision} focusKey={screen.key} />
        )}
        {screen.page === "lead" && (
          <LeadDetail key={screen.id} repo={repo} ws={ws}
            id={screen.id} back={back} revision={revision}
            deleted={() => {
              setDirty(false);
              refresh("Customer data permanently deleted");
              setScreen({ page: "inbox" });
            }}
            openCar={key => navigate({ page: "cars", key })}
            refresh={refresh} setDirty={setDirty} />
        )}
      </main>
      <div className="toast" role="status" aria-live="polite"
        aria-atomic="true">{toast}</div>
    </>
  );
}

interface ShellProps {
  repo: Repo;
  signOut: () => void | Promise<void>;
  cloud?: CloudBackend;
}

function Shell({ repo, signOut, cloud }: ShellProps) {
  const load = useCallback(() => repo.listWorkspaces(), [repo]);
  const { data, error, retry } = useLoad(load);
  const [selected, setSelected] = useState("");
  const [created, setCreated] = useState<WorkspaceSummary | null>(null);
  const [dirty, setDirty] = useState(false);
  const logout = useAction();
  useEffect(() => {
    reportFrom(repo);
    return () => reportFrom(null);
  }, [repo]);
  const loadOwner = useCallback(() => repo.isPlatformOwner(), [repo]);
  const owner = useLoad(loadOwner);
  const platformOwner = owner.data === true;
  const [ownerView, setOwnerView] = useState(false);
  useEffect(() => { if (ownerView) onScreen("studio"); }, [ownerView]);

  const loadEmail = useCallback(
    () => cloud ? cloud.currentEmail() : Promise.resolve(null),
    [cloud]
  );
  const email = useLoad(loadEmail);

  // A failure here mustn't stop anyone signing in, so it just shows no invitations.
  const loadInvitations = useCallback(() => repo.myInvitations().catch(() => []), [repo]);
  const invitations = useLoad(loadInvitations);
  const invited = <Invitations items={invitations.data ?? []} repo={repo} answered={id => {
    invitations.retry();
    if (!id) return;
    setSelected(id);
    retry();
  }} />;

  const workspaces = created && !data?.some(item => item.id === created.id)
    ? [...(data ?? []), created]
    : data;

  const ws = workspaces?.find(item => item.id === selected)
    ?? workspaces?.[0];

  function canLeave() {
    return !dirty || window.confirm(
      "You have unsaved changes. Discard them and leave?"
    );
  }

  function handleSignOut() {
    if (!canLeave()) return;

    if (!cloud) {
      void signOut();
      return;
    }

    void logout.run(async () => {
      await signOut();
    });
  }

  useEffect(() => {
    if (!dirty) return;

    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }

    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (!cloud || !ws) return;
    document.getElementById("screen")?.focus();
  }, [cloud, ws?.id]);

  // The platform owner may have no business of their own: don't make them create one to see their figures.
  if (cloud && data && !error && !ws && !owner.loading && !owner.error && !platformOwner) {
    return (
      <BusinessSetup
        repo={repo}
        email={email.data ?? null}
        invitations={invited}
        onCreated={workspace => {
          setCreated(workspace);
          setSelected(workspace.id);
        }}
        onSignOut={handleSignOut}
        signingOut={logout.busy}
        signOutError={logout.error}
      />
    );
  }

  return (
    <>
      <a className="skip" href="#screen">Skip to content</a>
      <header className={`topbar${cloud ? " auth-topbar" : ""}`}>
        <div className="wrap row">
          <Brand />
          <div className="toolbar">
            {ws && (
              <label className="switcher">
                <span className="sr-only">Workspace and role</span>
                <select value={ws.id}
                  onChange={event => {
                    const next = event.target.value;
                    if (next === ws.id || !canLeave()) return;
                    setDirty(false);
                    setSelected(next);
                  }}>
                  {workspaces?.map(item => {
                    const plan = getPlan(item.division, item.tier);
                    return (
                      <option value={item.id} key={item.id}>
                        {item.name} · {plan.name.replace("LeadRevive ", "")} · {item.role}
                      </option>
                    );
                  })}
                </select>
              </label>
            )}
            {cloud && email.data && (
              <span className="auth-account">
                <span className="sr-only">Signed in as </span>
                {email.data}
              </span>
            )}
            {platformOwner && !ownerView && (
              <button className="ghost" onClick={() => {
                if (!canLeave()) return;
                setDirty(false);
                setOwnerView(true);
              }}>Your business</button>
            )}
            <button disabled={logout.busy}
              className="ghost sign-out" onClick={handleSignOut}>
              {logout.busy ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      </header>
      <div className="wrap">
        {cloud && email.error && (
          <ErrorBox message={email.error} retry={email.retry} />
        )}
        {logout.error && <ErrorBox message={logout.error} />}
        {cloud && !ws && owner.error && <ErrorBox message={owner.error} retry={owner.retry} />}
        {!ownerView && !dirty && invited}
        <ErrorBoundary key={ownerView ? "studio" : ws?.id ?? "none"}>
        {ownerView && platformOwner && cloud ? (
          <main id="screen" tabIndex={-1}>
            <Suspense fallback={<Loading label="Opening your figures…" />}>
              <OwnerGate access={cloud.ownerAccess} close={() => setOwnerView(false)}>
                <OwnerDashboard repo={repo} back={() => setOwnerView(false)} />
              </OwnerGate>
            </Suspense>
          </main>
        ) : error ? <ErrorBox message={error} retry={retry} />
          : !data ? <Loading label="Loading workspaces…" />
          : !ws ? <main id="screen" className="empty">
            No workspaces are available for this user.
          </main>
          : <Workspace key={ws.id} repo={repo} ws={ws}
              setDirty={setDirty} canLeave={canLeave}
              businessDeleted={() => {
                setDirty(false);
                setCreated(null);
                setSelected("");
                retry();
              }} />}
        </ErrorBoundary>
      </div>
    </>
  );
}

function LocalApp({ backend }: { backend: LocalBackend }) {
  const [repo, setRepo] = useState<Repo | null>(() => rememberedUser(backend));

  function signOut() {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Signing out in memory still works.
    }
    setRepo(null);
  }

  return repo
    ? <Shell repo={repo} signOut={signOut} />
    : <SignIn backend={backend} onSignIn={setRepo} />;
}

function CloudApp({ backend }: { backend: CloudBackend }) {
  const [repo, setRepo] = useState<Repo | null | undefined>(undefined);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let authChanged = false;
    let unsubscribe: (() => void) | undefined;

    function updateSession(next: Repo | null) {
      if (!active) return;
      setError("");
      setRepo(previous => {
        if (previous && next && previous.userId === next.userId) {
          return previous;
        }
        return next;
      });
    }

    async function checkSession() {
      try {
        unsubscribe = backend.onAuthChange(next => {
          authChanged = true;
          updateSession(next);
        });

        const current = await backend.currentRepo();

        // A newer auth event takes precedence over the initial lookup.
        if (!authChanged) updateSession(current);
      } catch (err) {
        if (active && !authChanged) setError(errorText(err));
      }
    }

    void checkSession();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [backend, attempt]);

  if (error) {
    return (
      <main className="signin auth-page">
        <Brand />
        <section className="panel stack auth-panel">
          <h1>We couldn't check your sign-in</h1>
          <ErrorBox message={error} retry={() => {
            setError("");
            setRepo(undefined);
            setAttempt(value => value + 1);
          }} />
        </section>
      </main>
    );
  }

  if (repo === undefined) {
    return (
      <main className="signin auth-page">
        <Brand />
        <Loading label="Checking your sign-in…" />
      </main>
    );
  }

  if (!repo) return <CloudSignIn backend={backend} />;

  const signedInRepo = repo;

  async function signOut() {
    await backend.signOut();

    // Also handle backends where the signed-out event arrives later.
    setRepo(current => current === signedInRepo ? null : current);
  }

  return (
    <Shell key={repo.userId} repo={repo}
      cloud={backend} signOut={signOut} />
  );
}

export default function App({ backend }: { backend: Backend }) {
  return backend.mode === "local"
    ? <LocalApp backend={backend} />
    : <CloudApp backend={backend} />;
}
