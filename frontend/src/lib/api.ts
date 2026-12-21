const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

let isLoggingOutGlobal = false;
export function setIsLoggingOutFlag(val: boolean) {
  isLoggingOutGlobal = val;
}

export const TOKEN_KEY = 'cp_lims_token';
export const REFRESH_KEY = 'cp_lims_refresh_token';
export const USER_KEY = 'cp_lims_user';
export const REMEMBER_KEY = 'cp_lims_remember_identifier';

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(REFRESH_KEY) || sessionStorage.getItem(REFRESH_KEY);
}

export function getStoredUser<T>(): T | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch (e) {
    return null;
  }
}

export function setStoredSession(
  accessToken: string,
  refreshToken: string,
  user: any,
  rememberMe: boolean = true,
) {
  if (typeof window === 'undefined') return;
  
  // Clear any opposing storage to prevent conflicting states
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
  sessionStorage.removeItem(USER_KEY);

  if (rememberMe) {
    localStorage.setItem(TOKEN_KEY, accessToken);
    localStorage.setItem(REFRESH_KEY, refreshToken);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    localStorage.setItem(REMEMBER_KEY, user.email || user.employeeId);
  } else {
    sessionStorage.setItem(TOKEN_KEY, accessToken);
    sessionStorage.setItem(REFRESH_KEY, refreshToken);
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    localStorage.removeItem(REMEMBER_KEY);
  }
}

export function updateStoredUser(user: any) {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(user);
    if (localStorage.getItem(TOKEN_KEY)) {
      localStorage.setItem(USER_KEY, serialized);
    } else if (sessionStorage.getItem(TOKEN_KEY)) {
      sessionStorage.setItem(USER_KEY, serialized);
    }
  } catch {}
}

export function clearStoredSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
  sessionStorage.removeItem(USER_KEY);
}

class ApiClient {
  private isRefreshing = false;
  private refreshSubscribers: {
    resolve: (token: string) => void;
    reject: (err: Error) => void;
  }[] = [];

  private getHeaders(): HeadersInit {
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };

    const token = getStoredToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    return headers;
  }

  private onTokenRefreshed(token: string) {
    this.refreshSubscribers.forEach(({ resolve }) => resolve(token));
    this.refreshSubscribers = [];
  }

  private onTokenRefreshFailed(err: Error) {
    this.refreshSubscribers.forEach(({ reject }) => reject(err));
    this.refreshSubscribers = [];
  }

  private addRefreshSubscriber(resolve: (token: string) => void, reject: (err: Error) => void) {
    this.refreshSubscribers.push({ resolve, reject });
  }

  async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = endpoint.startsWith('http')
      ? endpoint
      : `${API_BASE}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
    const headers = { ...this.getHeaders(), ...(options.headers || {}) };

    let response: Response;
    const timeoutController = !options.signal ? new AbortController() : null;
    const timeoutId = timeoutController
      ? setTimeout(() => timeoutController.abort(), 15000)
      : null;

    try {
      response = await fetch(url, {
        ...options,
        headers,
        signal: options.signal || timeoutController?.signal,
      });
    } catch (networkError: any) {
      if (networkError?.name === 'AbortError') {
        throw new Error(`Request timed out after 15s (${url}). Please check if the backend server is responding.`);
      }
      console.warn(`[LIMS API] Network error on ${url}:`, networkError?.message || networkError);
      throw new Error(`Failed to fetch from backend server (${url}). Please check if the backend service is running.`);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    // Check for 401 Unauthorized (Access token expired or invalid)
    if (response.status === 401) {
      if (isLoggingOutGlobal) {
        return undefined as unknown as T;
      }
      const isAuthEndpoint = endpoint.includes('/auth/login') || endpoint.includes('/auth/refresh');
      if (!isAuthEndpoint) {
        const refreshToken = getStoredRefreshToken();

        if (refreshToken) {
          if (!this.isRefreshing) {
            this.isRefreshing = true;

            try {
              const refreshResponse = await fetch(`${API_BASE}/auth/refresh`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Accept: 'application/json',
                },
                body: JSON.stringify({ refreshToken }),
              });

              if (refreshResponse.ok) {
                const data = await refreshResponse.json();
                const rememberMe = !!localStorage.getItem(TOKEN_KEY);
                setStoredSession(data.accessToken, data.refreshToken, data.user, rememberMe);
                this.isRefreshing = false;
                this.onTokenRefreshed(data.accessToken);

                // Retry original request with new token
                const retryHeaders = {
                  ...this.getHeaders(),
                  ...(options.headers || {}),
                  Authorization: `Bearer ${data.accessToken}`,
                };
                const retryResponse = await fetch(url, { ...options, headers: retryHeaders });
                if (!retryResponse.ok) {
                  throw new Error(`HTTP Error ${retryResponse.status}`);
                }
                if (retryResponse.status === 204) return {} as T;
                return retryResponse.json();
              } else {
                throw new Error('Refresh failed');
              }
            } catch (err) {
              this.isRefreshing = false;
              const sessionErr = new Error('Session expired. Please log in again.');
              this.onTokenRefreshFailed(sessionErr);
              clearStoredSession();
              if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
                window.location.href = '/login?error=session_expired';
              }
              throw sessionErr;
            }
          } else {
            // Queue waiting requests while token refreshes
            return new Promise<T>((resolve, reject) => {
              this.addRefreshSubscriber(
                async (newToken: string) => {
                  try {
                    const retryHeaders = {
                      ...this.getHeaders(),
                      ...(options.headers || {}),
                      Authorization: `Bearer ${newToken}`,
                    };
                    const retryResponse = await fetch(url, { ...options, headers: retryHeaders });
                    if (!retryResponse.ok) throw new Error(`HTTP Error ${retryResponse.status}`);
                    if (retryResponse.status === 204) resolve({} as T);
                    else resolve(await retryResponse.json());
                  } catch (e) {
                    reject(e);
                  }
                },
                (err: Error) => reject(err)
              );
            });
          }
        } else {
          clearStoredSession();
          if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
            window.location.href = '/login';
          }
        }
      }
    }

    if (!response.ok) {
      let errorMessage = `HTTP Error ${response.status}`;
      try {
        const errorData = await response.json();
        errorMessage = Array.isArray(errorData.message)
          ? errorData.message.join(', ')
          : errorData.message || errorMessage;
      } catch (e) {
        // fallback
      }
      throw new Error(errorMessage);
    }

    if (response.status === 204) {
      return {} as T;
    }

    return response.json();
  }

  get<T>(endpoint: string, options?: RequestInit) {
    return this.request<T>(endpoint, { method: 'GET', ...options });
  }

  post<T>(endpoint: string, body?: any, options?: RequestInit) {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
      ...options,
    });
  }

  put<T>(endpoint: string, body?: any, options?: RequestInit) {
    return this.request<T>(endpoint, {
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
      ...options,
    });
  }

  patch<T>(endpoint: string, body?: any, options?: RequestInit) {
    return this.request<T>(endpoint, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
      ...options,
    });
  }

  delete<T>(endpoint: string, options?: RequestInit) {
    return this.request<T>(endpoint, { method: 'DELETE', ...options });
  }

  async upload<T>(endpoint: string, formData: FormData): Promise<T> {
    const url = endpoint.startsWith('http')
      ? endpoint
      : `${API_BASE}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
    let token = getStoredToken();
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let response = await fetch(url, {
      method: 'POST',
      headers,
      body: formData,
    });

    // Check for 401 Unauthorized (Access token expired during upload)
    if (response.status === 401) {
      const refreshToken = getStoredRefreshToken();
      if (refreshToken) {
        try {
          const refreshResponse = await fetch(`${API_BASE}/auth/refresh`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({ refreshToken }),
          });

          if (refreshResponse.ok) {
            const data = await refreshResponse.json();
            const rememberMe = !!localStorage.getItem(TOKEN_KEY);
            setStoredSession(data.accessToken, data.refreshToken, data.user, rememberMe);

            // Retry upload with fresh access token
            const retryHeaders: Record<string, string> = {
              Accept: 'application/json',
              Authorization: `Bearer ${data.accessToken}`,
            };
            response = await fetch(url, {
              method: 'POST',
              headers: retryHeaders,
              body: formData,
            });
          } else {
            clearStoredSession();
            if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
              window.location.href = '/login?error=session_expired';
            }
            throw new Error('Session expired. Please log in again.');
          }
        } catch (err: any) {
          throw new Error(err?.message || 'Session expired. Please log in again.');
        }
      } else {
        clearStoredSession();
        if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
          window.location.href = '/login?error=session_expired';
        }
        throw new Error('Session expired. Please log in again.');
      }
    }

    if (!response.ok) {
      let errorMessage = `HTTP error! status: ${response.status}`;
      try {
        const errorData = await response.json();
        errorMessage = Array.isArray(errorData.message)
          ? errorData.message.join(', ')
          : errorData.message || errorMessage;
      } catch (e) {}
      throw new Error(errorMessage);
    }

    return response.json();
  }
}

export const api = new ApiClient();
