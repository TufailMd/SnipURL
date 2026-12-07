import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { rootRoute } from "./root.route";
import { checkGuest } from "../utils/helper";

export const authPageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/auth",
  component: lazyRouteComponent(() => import("../pages/AuthPage"), "default"),
  beforeLoad: checkGuest,
});
