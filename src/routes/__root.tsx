import {
  HeadContent,
  Link,
  Outlet,
  createRootRoute,
  useLocation,
} from "@tanstack/solid-router";
import { Show } from "solid-js";

// The root route: the site-wide layout every route renders inside, plus the
// not-found boundary. <HeadContent /> renders whatever the matched routes
// declare in their `head` options (titles here).
export const Route = createRootRoute({
  head: () => ({ meta: [{ title: "Solid App" }] }),
  component: () => {
    const location = useLocation();
    return (
      <>
        <HeadContent />
        {/* The workspace fills the window, so it has no site nav */}
        <Show when={location().pathname !== "/workspace"}>
          <nav>
            <Link to="/">Home</Link>
            <Link to="/users">Users</Link>
            <Link to="/workspace">Workspace</Link>
          </nav>
        </Show>
        <Outlet />
      </>
    );
  },
  notFoundComponent: () => (
    <main>
      <h1>Page Not Found</h1>
      <p>
        Visit{" "}
        <a href="https://docs.solidjs.com" target="_blank" rel="noreferrer">
          docs.solidjs.com
        </a>{" "}
        to learn how to build Solid apps.
      </p>
    </main>
  ),
});
