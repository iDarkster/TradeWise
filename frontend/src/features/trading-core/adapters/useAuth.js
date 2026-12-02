import { useAuthStore } from '../../../stores/authStore.js';

/**
 * Read-only auth adapter for the ported market screens.
 * Maps OLD's AccountView + zustand status onto NEW's contract.
 */
export function useAuth() {
  const { user, status } = useAuthStore();

  const mappedStatus =
    status === 'authenticated'
      ? 'authenticated'
      : status === 'unauthenticated'
        ? 'unauthenticated'
        : 'loading';

  return {
    user: user
      ? {
          id: user.id,
          fullName: user.fullName ?? user.username ?? user.email,
          email: user.email,
          role: String(user.role).toLowerCase() === 'admin' ? 'admin' : 'user',
        }
      : null,
    status: mappedStatus,
  };
}
