/** GET a JSON endpoint under /api. Used by the TanStack Query query functions in this folder. */
export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (res.status === 401) {
    // Session ended: reload, and the page's own login check sends us to log in.
    window.location.reload();
    throw new Error("Signed out");
  }
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  return (await res.json()) as T;
}
