import { redirect } from "@tanstack/react-router";
import { getCurrentUser, refreshUserTokens } from "../api/user.api";

import { login, logout } from "../app/slice/authSlice";

const restoreAuthenticatedUser = async ({ context }) => {
  const { queryClient, store } = context;

  await refreshUserTokens();

  const response = await queryClient.fetchQuery({
    queryKey: ["currentUser"],
    queryFn: getCurrentUser,
    staleTime: 0,
  });

  store.dispatch(login(response.user));

  return response.user;
};

// Protected route: only authenticated users can access.
export const checkAuth = async ({ context }) => {
  try {
    await restoreAuthenticatedUser({ context });
    return true;
  } catch (error) {
    console.log("Authentication failed:", error.response?.data);

    context.store.dispatch(logout());

    return redirect({ to: "/auth" });
  }
};

// Guest route: authenticated users should go to dashboard.
export const checkGuest = async ({ context }) => {
  try {
    await restoreAuthenticatedUser({ context });

    return redirect({ to: "/dashboard" });
  } catch (error) {
    context.store.dispatch(logout());

    return true;
  }
};
