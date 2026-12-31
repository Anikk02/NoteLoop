import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { API_URL, getAuthToken } from './auth';

export async function apiFetch(path: string, init: RequestInit = {}) {
  const token = await getAuthToken();
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (init.body && !isFormData && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(typeof data.detail === 'string' ? data.detail : `Request failed (${response.status})`);
  }
  return response;
}

const PDF_MIME = 'application/pdf';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export async function uploadStudyFile(uri: string, filename: string, mimeType?: string) {
  const token = await getAuthToken();
  const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  let response = await expoFetch(
    `${API_URL}/api/documents/upload-file?filename=${encodeURIComponent(filename)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', ...authHeaders },
      body: new File(uri),
    },
  );
  if (response.status === 404 || response.status === 405) {
    const body = new FormData();
    const lower = filename.toLowerCase();
    const fallbackType = lower.endsWith('.docx')
      ? DOCX_MIME
      : lower.endsWith('.png')
        ? 'image/png'
        : lower.endsWith('.webp')
          ? 'image/webp'
          : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
            ? 'image/jpeg'
            : PDF_MIME;
    const resolvedType = mimeType || fallbackType;
    body.append('file', { uri, name: filename, type: resolvedType } as unknown as Blob);
    response = await fetch(`${API_URL}/api/documents/upload`, {
      method: 'POST',
      headers: authHeaders,
      body,
    }) as unknown as typeof response;
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(typeof data.detail === 'string' ? data.detail : `Upload failed (${response.status})`);
  }
  return response.json();
}
