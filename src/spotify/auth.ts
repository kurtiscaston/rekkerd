/**
 * Spotify Authorization Code flow with PKCE, entirely in the browser.
 * No client secret is involved, so there's nothing to keep server-side.
 */

const SCOPES = [
  'user-library-read',
  'streaming', // Web Playback SDK
  'user-read-email', // required by the SDK
  'user-read-private', // required by the SDK
  'user-read-playback-state',
  'user-modify-playback-state',
]

const LS = {
  clientId: 'rekkerd.clientId',
  verifier: 'rekkerd.pkceVerifier',
  token: 'rekkerd.token',
}

interface StoredToken {
  access_token: string
  refresh_token?: string
  expires_at: number
}

export function redirectUri() {
  return window.location.origin + window.location.pathname
}

export function getClientId(): string {
  return (localStorage.getItem(LS.clientId) || import.meta.env.VITE_SPOTIFY_CLIENT_ID || '').trim()
}

export function setClientId(id: string) {
  localStorage.setItem(LS.clientId, id.trim())
}

function randomString(len: number) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'
  const bytes = crypto.getRandomValues(new Uint8Array(len))
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}

async function challengeFor(verifier: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

export async function beginLogin() {
  const clientId = getClientId()
  if (!clientId) throw new Error('Missing Spotify Client ID')
  const verifier = randomString(64)
  localStorage.setItem(LS.verifier, verifier)
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SCOPES.join(' '),
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: await challengeFor(verifier),
  })
  window.location.assign(`https://accounts.spotify.com/authorize?${params}`)
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  })
  if (!res.ok) throw new Error(`Spotify token request failed (${res.status}): ${await res.text()}`)
  const json = await res.json()
  const prev = readToken()
  const tok: StoredToken = {
    access_token: json.access_token,
    // Spotify may or may not rotate the refresh token.
    refresh_token: json.refresh_token ?? prev?.refresh_token,
    expires_at: Date.now() + (json.expires_in - 60) * 1000,
  }
  localStorage.setItem(LS.token, JSON.stringify(tok))
  return tok
}

/** If we were just redirected back from Spotify, finish the login. */
export async function handleRedirect(): Promise<boolean> {
  const url = new URL(window.location.href)
  const code = url.searchParams.get('code')
  const error = url.searchParams.get('error')
  if (!code && !error) return false
  url.searchParams.delete('code')
  url.searchParams.delete('error')
  url.searchParams.delete('state')
  window.history.replaceState({}, '', url.toString())
  if (error) throw new Error(`Spotify login was cancelled (${error})`)
  const verifier = localStorage.getItem(LS.verifier)
  if (!verifier) throw new Error('Login state was lost, please try again')
  await tokenRequest({
    grant_type: 'authorization_code',
    code: code!,
    redirect_uri: redirectUri(),
    client_id: getClientId(),
    code_verifier: verifier,
  })
  localStorage.removeItem(LS.verifier)
  return true
}

function readToken(): StoredToken | null {
  try {
    const raw = localStorage.getItem(LS.token)
    return raw ? (JSON.parse(raw) as StoredToken) : null
  } catch {
    return null
  }
}

export function isLoggedIn() {
  return !!readToken()
}

export function logout() {
  localStorage.removeItem(LS.token)
}

let refreshing: Promise<StoredToken> | null = null

export async function accessToken(): Promise<string> {
  const tok = readToken()
  if (!tok) throw new Error('Not logged in to Spotify')
  if (Date.now() < tok.expires_at) return tok.access_token
  if (!tok.refresh_token) {
    logout()
    throw new Error('Spotify session expired, please log in again')
  }
  refreshing ??= tokenRequest({
    grant_type: 'refresh_token',
    refresh_token: tok.refresh_token,
    client_id: getClientId(),
  }).finally(() => (refreshing = null))
  return (await refreshing).access_token
}
