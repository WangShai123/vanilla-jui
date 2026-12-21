const DEFAULT_NAME = 'ui-theme';
const ONE_WEEK = 7 * 24 * 60 * 60;

interface CookieScope {
  domain?: string;
  sameSite?: 'Lax' | 'Strict' | 'None';
  secure?: boolean;
}

export interface CookieOptions extends CookieScope {
  /** Lifetime in seconds. */
  maxAge?: number;
}

function read(name: string): string | undefined {
  const prefix = `${name}=`;
  return document.cookie
    .split(';')
    .map((entry) => entry.trimStart())
    .find((entry) => entry.startsWith(prefix))
    ?.slice(prefix.length);
}

function write(
  name: string,
  value: string,
  { maxAge = ONE_WEEK, domain, sameSite = 'Lax', secure }: CookieOptions
): void {
  if (!/^[!#$%&'*+\-.^_`|~\w]+$/.test(name) || !Number.isFinite(maxAge)) {
    throw new TypeError('Invalid cookie name or lifetime.');
  }
  if (domain && !/^[\w.-]+$/.test(domain)) {
    throw new TypeError('Invalid cookie domain.');
  }
  if (sameSite !== 'Lax' && sameSite !== 'Strict' && sameSite !== 'None') {
    throw new TypeError('Invalid cookie SameSite value.');
  }

  let entry = `${name}=${value}; Max-Age=${Math.trunc(maxAge)}; Path=/; SameSite=${sameSite}`;
  if (domain) entry += `; Domain=${domain}`;
  if (
    secure ??
    (document.location.protocol === 'https:' || sameSite === 'None')
  ) {
    entry += '; Secure';
  }
  document.cookie = entry;
}

export const cookie = {
  available(): boolean {
    const probe = `jui-cookie-${Math.random().toString(36).slice(2)}`;
    return cookie.set('1', probe) && cookie.remove(probe);
  },
  get(name = DEFAULT_NAME): string | null {
    try {
      const value = read(name);
      return value === undefined ? null : decodeURIComponent(value);
    } catch {
      return null;
    }
  },
  set(
    value: string,
    name = DEFAULT_NAME,
    options: CookieOptions = {}
  ): boolean {
    try {
      const encoded = encodeURIComponent(value);
      write(name, encoded, options);
      return options.maxAge !== undefined && Math.trunc(options.maxAge) <= 0
        ? read(name) === undefined
        : read(name) === encoded;
    } catch {
      return false;
    }
  },
  remove(name = DEFAULT_NAME, options: CookieScope = {}): boolean {
    try {
      write(name, '', { ...options, maxAge: 0 });
      return read(name) === undefined;
    } catch {
      return false;
    }
  },
};
