import { createFileRoute } from '@tanstack/solid-router';

import Showcase from '../components/Showcase';

export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: 'ui-sdk showcase - Solid App' }] }),
  component: Showcase,
});
