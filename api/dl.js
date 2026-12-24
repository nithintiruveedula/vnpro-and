/* VNmessenger v119 — /api/dl  (Vercel Edge Function). Logic lives in ./_lib/songproxy.js (shared with Cloudflare Pages). */
import { handleDl } from './_lib/songproxy.js';
export const config = { runtime: 'edge' };
export default function handler(request) { return handleDl(request); }
