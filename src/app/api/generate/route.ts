import { rateLimit } from '@/lib/rate-limit';
import { handleGenerateRequest } from '@/orch/generate-handler';

export async function POST(request: Request): Promise<Response> {
  const limited = rateLimit(request, 10, 65536);
  if (limited) return limited;
  return handleGenerateRequest(request);
}
