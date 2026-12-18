import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { queryClient } from '@/lib/queryClient';
import { desktop } from '@/desktop';
import { routes } from '@/routes';
import '@/styles/global.css';
import '@/state/cielPalette';
import '@/styles/cielPalette.css';
import '@/styles/cielInterface.css';

const router = createBrowserRouter(routes);
if (desktop?.onOpenLink) desktop.onOpenLink((route) => { void router.navigate(route); });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
