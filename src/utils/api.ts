export async function safeFetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  const rawText = await res.text();
  const trimmed = rawText.trim();

  let parsed: unknown = null;
  if (trimmed && !trimmed.startsWith("<")) {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const errMsg =
      parsed &&
      typeof parsed === "object" &&
      "error" in parsed &&
      typeof (parsed as { error?: unknown }).error === "string"
        ? (parsed as { error: string }).error
        : `Server mengembalikan respons ${res.status} (${res.statusText || "gagal memuat data"}).`;
    throw new Error(errMsg);
  }

  if (parsed === null) {
    throw new Error(
      "Respons server tidak berupa JSON yang valid. Pastikan server API sedang berjalan dan coba muat ulang."
    );
  }

  return parsed as T;
}
