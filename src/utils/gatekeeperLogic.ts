export const GATEKEEPER_SESSION_KEY = 'runbd_gatekeeper_verified_v1';
export const GATEKEEPER_USERNAME = 'admin@runbd';
export const GATEKEEPER_PASSWORD = 'runbd123';

export type GatekeeperValidationResult =
  | { ok: true }
  | { ok: false; error: string };

export function isGatekeeperVerified(
  storage: Pick<Storage, 'getItem'> | null | undefined
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(GATEKEEPER_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markGatekeeperVerified(
  storage: Pick<Storage, 'setItem'> | null | undefined
): void {
  if (!storage) return;
  try {
    storage.setItem(GATEKEEPER_SESSION_KEY, '1');
  } catch {
    // Ignore storage quota/security errors in restricted contexts
  }
}

export function clearGatekeeperVerified(
  storage: Pick<Storage, 'removeItem'> | null | undefined
): void {
  if (!storage) return;
  try {
    storage.removeItem(GATEKEEPER_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function validateGatekeeperCredentials(
  usernameInput: string,
  passwordInput: string
): GatekeeperValidationResult {
  const normalizedUsername = usernameInput.trim().toLowerCase();
  if (!normalizedUsername || !passwordInput) {
    return {
      ok: false,
      error: 'Please enter both Gatekeeper login and password.',
    };
  }
  if (
    normalizedUsername === GATEKEEPER_USERNAME &&
    passwordInput === GATEKEEPER_PASSWORD
  ) {
    return { ok: true };
  }
  return {
    ok: false,
    error: 'Invalid Gatekeeper credentials. Please check your login and password.',
  };
}
