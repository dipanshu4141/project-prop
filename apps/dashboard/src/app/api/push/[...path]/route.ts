export const runtime = 'edge';
import { NextRequest } from 'next/server';
import { proxyRequest } from '../../_proxy';

type C = { params: Promise<{ path: string[] }> };

const handler = async (req: NextRequest, { params }: C) => {
  const { path } = await params;
  return proxyRequest(req, `/api/push/${path.join('/')}`);
};

export const GET = handler;
export const POST = handler;