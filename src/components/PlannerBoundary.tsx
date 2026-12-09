'use client';

import { Component, type ReactNode } from 'react';

interface PlannerBoundaryProps {
  /** What is inside, for the console: "The stay planner". */
  what: string;
  /** The plain version, which needs no script to be right. */
  plain: ReactNode;
  children: ReactNode;
}

interface PlannerBoundaryState {
  failed: boolean;
}

/**
 * Keeps a planner that breaks from taking the page with it. If anything
 * inside throws while it is drawn or in an effect, the plain version goes
 * back on show (the rates, the list of places, a form that is switched off
 * and says so) and the reason goes to the console. The rest of the page, and
 * any other planner on it, carries on.
 */
export class PlannerBoundary extends Component<PlannerBoundaryProps, PlannerBoundaryState> {
  override state: PlannerBoundaryState = { failed: false };

  static getDerivedStateFromError(): PlannerBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    console.error(`[petrel] ${this.props.what} could not load. The rest of the page still works, with the plain version on show.`, error);
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.plain : this.props.children;
  }
}
