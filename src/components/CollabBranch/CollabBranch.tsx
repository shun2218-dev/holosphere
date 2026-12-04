'use client';

import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';

import {
  CollaborationGraph,
  type CollaborationGraphProps,
} from '@/components/CollaborationGraph/CollaborationGraph';
import type { BranchId } from '@/domain/types';

export interface CollabBranchState {
  /** The branch the picker's tabs chose, or null for everyone. */
  branch: BranchId | null;
  setBranch: (branch: BranchId | null) => void;
}

const CollabBranchContext = createContext<CollabBranchState | null>(null);

/**
 * The branch chosen with the collab view's picker tabs (#418), shared with the
 * whole-roster graph below it so the graph needs no filter of its own. The tabs
 * only narrow what is on screen, so this is browser state, not the URL.
 */
export function CollabBranchProvider({ children }: { children: ReactNode }) {
  const [branch, setBranch] = useState<BranchId | null>(null);
  const value = useMemo(() => ({ branch, setBranch }), [branch]);
  return <CollabBranchContext.Provider value={value}>{children}</CollabBranchContext.Provider>;
}

/** The shared branch, or null outside a {@link CollabBranchProvider}. */
export function useCollabBranch(): CollabBranchState | null {
  return useContext(CollabBranchContext);
}

/** The whole-roster graph, showing the branch the picker's tabs chose. */
export function CollabBranchGraph(props: Omit<CollaborationGraphProps, 'branch'>) {
  const shared = useCollabBranch();
  return <CollaborationGraph {...props} branch={shared?.branch ?? null} />;
}
