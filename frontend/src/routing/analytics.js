import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { rootRoute } from "./root.route";
import { checkAuth } from "../utils/helper";

export const analyticsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard/analytics",
  component: lazyRouteComponent(
    () => import("../pages/AnalyticsPage"),
    "default",
  ),
  beforeLoad: checkAuth,
});
