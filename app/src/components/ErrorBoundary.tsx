import { Component } from "react";
import type { ReactNode } from "react";
import { isOldVersion, reportProblem } from "../data/problems.ts";

/** Without this, one unexpected error removes the whole page and leaves a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) { return { error: error ?? new Error("Unknown error") }; }
  componentDidCatch(error: unknown) { reportProblem(isOldVersion(error) ? "update" : "crash", error); }

  render() {
    if (!this.state.error) return this.props.children;
    const updated = isOldVersion(this.state.error);
    return (
      <main className="boot-error" role="alert">
        <h1>{updated ? "LeadRevive has been updated" : "This page stopped working"}</h1>
        <p>{updated ? "Reload to use the new version. Anything you saved is safe." :
          "Anything you saved is safe, but unsaved typing may be lost. Reload to carry on. If it happens again, email hello@leadrevive.uk."}</p>
        <div className="actions inset"><button type="button" onClick={() => location.reload()}>Reload</button></div>
      </main>
    );
  }
}
