export const runtime = 'edge';
import { NextRequest } from 'next/server';
import { proxyRequest } from '../../_proxy';

type C = { params: Promise<{ path: string[] }> };

// proxyRequest already forwards the query string — don't append it again.
const handler = async (req: NextRequest, { params }: C) => {
  const { path } = await params;
  return proxyRequest(req, `/api/catalog/${path.join('/')}`);
};

export const GET = handler;
export const PATCH = handler;
export const POST = handler;
export const DELETE = handler;