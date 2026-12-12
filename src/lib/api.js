const TOKEN_KEY = 'talentpulse_token';
const USER_KEY = 'talentpulse_user_id';

export function getStoredSession() {
  return {
    token: localStorage.getItem(TOKEN_KEY) || '',
    userId: localStorage.getItem(USER_KEY) || '',
  };
}

export function setStoredSession(token, userId) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);

  if (userId) localStorage.setItem(USER_KEY, userId);
  else localStorage.removeItem(USER_KEY);
}

export async function apiRequest(path, options = {}) {
  const { token, userId } = getStoredSession();
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(userId ? { 'X-User-Id': userId } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
    body:
      options.body && typeof options.body !== 'string'
        ? JSON.stringify(options.body)
        : options.body,
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const err = new Error(data?.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}
