import { Navigate } from "react-router-dom";
import { useAuthStore } from "../../../stores/authStore.js";

export function BootstrapPage() {
  const { isAuthenticated, isAdmin } = useAuthStore();

  if (isAuthenticated && isAdmin) {
    return <Navigate to="/admin/users" replace />;
  }

  if (isAuthenticated) {
    return <Navigate to="/explore" replace />;
  }

  return <Navigate to="/login" replace />;
}
