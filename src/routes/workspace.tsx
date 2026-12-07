import { createFileRoute } from '@tanstack/solid-router';

import { WorkspaceShell } from '../workspace/WorkspaceShell';

// The workspace strip: the start page of the desktop app
export const Route = createFileRoute('/workspace')({
  head: () => ({ meta: [{ title: 'Workspace' }] }),
  component: WorkspaceShell,
});
