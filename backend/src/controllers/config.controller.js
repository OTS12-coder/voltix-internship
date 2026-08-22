// backend/src/controllers/config.controller.js
// ---------------------------------------------------------------------------
// Public site configuration endpoints.
// ---------------------------------------------------------------------------

import { sendJson } from '../utils/http.js';
import * as Config from '../models/config.js';

export function getPublicConfig(_req, res) {
  const cfg = Config.getConfig();
  sendJson(res, 200, {
    config: {
      applicationsOpen: cfg.applicationsOpen,
    },
  });
}
