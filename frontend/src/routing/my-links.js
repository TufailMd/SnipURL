import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { rootRoute } from "./root.route";
import { checkAuth } from "../utils/helper";

export const myLinksRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard/links",
  component: lazyRouteComponent(
    () => import("../pages/MyLinksPage"),
    "default",
  ),
  beforeLoad: checkAuth,
});
