/** fetch با مهلت: سروری که جواب نمی‌دهد، برنامه را بی‌پایان منتظر نگذارد */
export async function timeoutFetch(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
