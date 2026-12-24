/* VNmessenger v119 — /api/saavn  (Vercel Edge Function). Logic lives in ./_lib/songproxy.js (shared with Cloudflare Pages). */
import { handleSaavn } from './_lib/songproxy.js';
export const config = { runtime: 'edge' };
export default function handler(request) { return handleSaavn(request, typeof process !== 'undefined' ? process.env : {}); }
