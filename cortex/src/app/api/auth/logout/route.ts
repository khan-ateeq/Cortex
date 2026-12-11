import { route } from '@/server/http';
import { authInfo, loadState } from '@/server/service';
import { endSession } from '@/server/session';
export const dynamic = 'force-dynamic';
export const POST = route(async () => {
  await endSession();
  return authInfo(await loadState());
});
