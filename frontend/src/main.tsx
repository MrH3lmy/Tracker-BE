import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import './styles/theme.css';
import App from './App';
import { applyDocumentTheme, DEFAULT_THEME, readStoredTheme } from './theme';

applyDocumentTheme(readStoredTheme() ?? DEFAULT_THEME);

// Keep App's existing routes and let editors block history traversals through the router.
const router = createBrowserRouter([{ path: '*', element: <App /> }]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
