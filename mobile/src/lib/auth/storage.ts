import * as SecureStore from 'expo-secure-store'

/** A signed-in account on one Homecrate server. */
export interface Session {
  serverUrl: string
  /** "Bearer <token>", sent as-is in the Authorization header. */
  token: string
  /** ISO timestamp */
  expiresAt: string
  /** Token for attachment URLs (images), passed as ?access_token=. */
  attachmentToken: string
  /** Collection (group) to work in; unset means the user's default one. Sent as X-Tenant. */
  tenantId?: string
}

const SESSION_KEY = 'homecrate.session'
const LAST_SERVER_KEY = 'homecrate.lastServer'

/** Keys written by app versions before the Homebox -> Homecrate rename (1.0.1 and older). */
const LEGACY_KEYS: Record<string, string> = {
  [SESSION_KEY]: 'homebox.session',
  [LAST_SERVER_KEY]: 'homebox.lastServer',
}

/** Reads a key, moving its value over from the legacy key the first time. */
async function readKey(key: string): Promise<string | null> {
  const value = await SecureStore.getItemAsync(key)
  if (value !== null) return value
  const legacyKey = LEGACY_KEYS[key]
  const legacy = legacyKey ? await SecureStore.getItemAsync(legacyKey) : null
  if (legacy === null || !legacyKey) return null
  await SecureStore.setItemAsync(key, legacy)
  await SecureStore.deleteItemAsync(legacyKey)
  return legacy
}

function isSession(value: unknown): value is Session {
  const v = value as Session
  return !!v && typeof v.serverUrl === 'string' && typeof v.token === 'string' && typeof v.expiresAt === 'string'
}

export async function loadSession(): Promise<Session | null> {
  try {
    const raw = await readKey(SESSION_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isSession(parsed)) return null
    if (new Date(parsed.expiresAt).getTime() <= Date.now()) return null
    return parsed
  } catch {
    return null
  }
}

export async function saveSession(session: Session) {
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session))
  await SecureStore.setItemAsync(LAST_SERVER_KEY, session.serverUrl)
}

export async function clearSession() {
  await SecureStore.deleteItemAsync(SESSION_KEY)
  await SecureStore.deleteItemAsync(LEGACY_KEYS[SESSION_KEY])
}

/** The last server signed in to, to prefill the server field. */
export async function loadLastServer(): Promise<string | null> {
  try {
    return await readKey(LAST_SERVER_KEY)
  } catch {
    return null
  }
}
