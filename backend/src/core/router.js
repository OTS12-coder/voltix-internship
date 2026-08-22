// backend/src/core/router.js
// ---------------------------------------------------------------------------
// Tiny dependency-free router. Supports method routing and `:param` segments.
// This is intentionally minimal — it covers exactly what the API needs and
// keeps the foundation readable. Swap for a framework later if desired; the
// route/controller structure will carry over.
// ---------------------------------------------------------------------------

export class Router {
  constructor() {
    this.routes = [];
  }

  _add(method, path, handlers) {
    const paramNames = [];
    const pattern = path
      .replace(/\/+$/, '')
      .split('/')
      .map((seg) => {
        if (seg.startsWith(':')) {
          paramNames.push(seg.slice(1));
          return '([^/]+)';
        }
        return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/');
    this.routes.push({
      method,
      regex: new RegExp(`^${pattern || '/'}$`),
      paramNames,
      handlers,
    });
  }

  get(path, ...handlers) { this._add('GET', path, handlers); }
  post(path, ...handlers) { this._add('POST', path, handlers); }
  put(path, ...handlers) { this._add('PUT', path, handlers); }
  patch(path, ...handlers) { this._add('PATCH', path, handlers); }
  delete(path, ...handlers) { this._add('DELETE', path, handlers); }

  // Returns { handlers, params } for the first matching route, or null.
  match(method, pathname) {
    for (const route of this.routes) {
      if (route.method !== method) continue;
      const m = route.regex.exec(pathname);
      if (!m) continue;
      const params = {};
      route.paramNames.forEach((name, i) => {
        params[name] = decodeURIComponent(m[i + 1]);
      });
      return { handlers: route.handlers, params };
    }
    return null;
  }
}
