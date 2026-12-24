import { createClient, type SupabaseClient } from '@supabase/supabase-js';

declare global {
  interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL?: string;
    readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
    readonly VITE_TURNSTILE_SITE_KEY?: string;
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}

export type CloudAuthResult =
  | {
      readonly ok: true;
      readonly ownerId: string | null;
      readonly email: string | null;
      readonly hasSession: boolean;
    }
  | { readonly ok: false; readonly error: string };

export type CloudSignOutResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string };

interface CloudConfig {
  readonly url: string;
  readonly publishableKey: string;
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey: string | null = null;

function readCloudConfig(): CloudConfig | null {
  const env: ImportMetaEnv | undefined = import.meta.env;
  if (env === undefined) {
    return null;
  }

  // Keep direct property accesses so Vite statically replaces build-time values.
  const rawUrl = import.meta.env.VITE_SUPABASE_URL;
  const rawKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  if (typeof rawUrl !== 'string' || typeof rawKey !== 'string') {
    return null;
  }

  const url = rawUrl.trim();
  const publishableKey = rawKey.trim();

  if (url.length === 0 || publishableKey.length === 0) {
    return null;
  }

  return { url, publishableKey };
}

function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message.trim().length > 0
  ) {
    return error.message;
  }
  return fallback;
}

/** Returns true when optional cloud endpoint and publishable key env vars are present. */
export function isCloudConfigured(): boolean {
  return readCloudConfig() !== null;
}

/** Returns the configured public Cloudflare Turnstile site key, or null when unset. */
export function getTurnstileSiteKey(): string | null {
  const env: ImportMetaEnv | undefined = import.meta.env;
  if (env === undefined) {
    return null;
  }
  const raw = import.meta.env.VITE_TURNSTILE_SITE_KEY;
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Lazily initializes and caches the browser Supabase client using only the publishable key. */
export function getSupabaseClient(): SupabaseClient | null {
  const config = readCloudConfig();
  if (config === null) {
    return null;
  }

  const configKey = `${config.url}::${config.publishableKey}`;
  if (cachedClient !== null && cachedConfigKey === configKey) {
    return cachedClient;
  }

  cachedClient = createClient(config.url, config.publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  cachedConfigKey = configKey;
  return cachedClient;
}

/** Resolves the authenticated owner identifier, or null when offline, signed out, or unconfigured. */
export async function getActiveOwnerId(): Promise<string | null> {
  const client = getSupabaseClient();
  if (client === null) {
    return null;
  }

  try {
    const { data, error } = await client.auth.getUser();
    if (error !== null || data.user === null) {
      return null;
    }
    return data.user.id;
  } catch {
    return null;
  }
}

/** Signs in with email and password without leaking raw SDK objects. */
export async function signInWithEmail(
  email: string,
  password: string,
  captchaToken?: string,
): Promise<CloudAuthResult> {
  const client = getSupabaseClient();
  if (client === null) {
    return { ok: false, error: 'Cloud sync is not configured.' };
  }

  try {
    const trimmedCaptcha = typeof captchaToken === 'string' ? captchaToken.trim() : '';
    const credentials =
      trimmedCaptcha.length > 0
        ? { email, password, options: { captchaToken: trimmedCaptcha } }
        : { email, password };
    const { data, error } = await client.auth.signInWithPassword(credentials);
    if (error !== null) {
      return { ok: false, error: extractErrorMessage(error, 'Sign-in failed.') };
    }

    const account = data.user;
    if (account === null) {
      return { ok: false, error: 'No active account returned.' };
    }

    const hasSession = data.session !== null;
    return {
      ok: true,
      ownerId: hasSession ? account.id : null,
      email: account.email ?? null,
      hasSession,
    };
  } catch (error: unknown) {
    return { ok: false, error: extractErrorMessage(error, 'Sign-in failed.') };
  }
}

/** Registers a new cloud account with email and password. */
export async function signUpWithEmail(
  email: string,
  password: string,
  captchaToken?: string,
): Promise<CloudAuthResult> {
  const client = getSupabaseClient();
  if (client === null) {
    return { ok: false, error: 'Cloud sync is not configured.' };
  }

  try {
    const trimmedCaptcha = typeof captchaToken === 'string' ? captchaToken.trim() : '';
    const credentials =
      trimmedCaptcha.length > 0
        ? { email, password, options: { captchaToken: trimmedCaptcha } }
        : { email, password };
    const { data, error } = await client.auth.signUp(credentials);
    if (error !== null) {
      return { ok: false, error: extractErrorMessage(error, 'Sign-up failed.') };
    }

    const hasSession = data.session !== null;
    const account = data.user;
    return {
      ok: true,
      ownerId: hasSession ? (account?.id ?? null) : null,
      email: account?.email ?? null,
      hasSession,
    };
  } catch (error: unknown) {
    return { ok: false, error: extractErrorMessage(error, 'Sign-up failed.') };
  }
}

/** Signs out from the active cloud account, keeping all local data intact. */
export async function signOutCloud(): Promise<CloudSignOutResult> {
  const client = getSupabaseClient();
  if (client === null) {
    return { ok: true };
  }

  try {
    const { error } = await client.auth.signOut();
    if (error !== null) {
      return { ok: false, error: extractErrorMessage(error, 'Sign-out failed.') };
    }
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, error: extractErrorMessage(error, 'Sign-out failed.') };
  }
}

/** Permanently deletes the authenticated cloud account and cascades its synced rows. */
export async function deleteCloudAccount(): Promise<CloudSignOutResult> {
  const client = getSupabaseClient();
  if (client === null) {
    return { ok: false, error: 'Cloud sync is not configured.' };
  }

  try {
    const { error } = await client.rpc('delete_my_account');
    if (error !== null) {
      return { ok: false, error: extractErrorMessage(error, 'Account deletion failed.') };
    }
    try {
      await client.auth.signOut({ scope: 'local' });
    } catch {
      // Best-effort local auth state cleanup after server-side deletion.
    }
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, error: extractErrorMessage(error, 'Account deletion failed.') };
  }
}
