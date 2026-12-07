import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { rootRoute } from "./root.route";
import { checkAuth } from "../utils/helper";

export const dashboardPageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard",
  component: lazyRouteComponent(
    () => import("../pages/DashboardPage"),
    "default",
  ),
  beforeLoad: checkAuth,
});
