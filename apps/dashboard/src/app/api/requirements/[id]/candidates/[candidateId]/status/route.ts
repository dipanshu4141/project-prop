export const runtime = 'edge';
import { NextRequest } from 'next/server';
import { proxyRequest } from '../../../../../_proxy';

type C = { params: Promise<{ id: string; candidateId: string }> };
export const PATCH = async (req: NextRequest, { params }: C) => {
  const { id, candidateId } = await params;
  return proxyRequest(req, `/api/requirements/${id}/candidates/${candidateId}/status`);
};