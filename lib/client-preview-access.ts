import { cookies } from 'next/headers';
import {
  clientPreviewCookie,
  validClientPreviewToken,
  clientPreviewActivity,
} from './client-preview-token';
import { inAgency } from './agency-scope';
import { inClientPreview } from './client-preview-scope';

export async function hasClientPreviewAccess(id: string) {
  return validClientPreviewToken(
    id,
    (await cookies()).get(clientPreviewCookie(id))?.value,
  );
}
export async function previewActivityAccess(id: string) {
  return clientPreviewActivity(
    id,
    (await cookies()).get(clientPreviewCookie(id))?.value,
  );
}
export async function inViewerAgency<T>(
  id: string,
  work: () => T,
): Promise<Awaited<T>> {
  const preview = await hasClientPreviewAccess(id);
  return await inAgency(id, () => (preview ? inClientPreview(work) : work()));
}
