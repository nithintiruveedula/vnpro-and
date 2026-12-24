/* VNmessenger v120 - /api/ai (Vercel Edge). Logic: ./_lib/aiproxy.js */
import { handleAi } from './_lib/aiproxy.js';
export const config = { runtime: 'edge' };
export default function handler(request) { return handleAi(request, typeof process !== 'undefined' ? process.env : {}); }
