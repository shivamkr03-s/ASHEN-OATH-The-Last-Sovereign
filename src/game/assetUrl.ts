// The portable edition supplies an in-memory asset table before bootstrap.
export function assetUrl(url: string): string {
  return (globalThis as typeof globalThis & {realmFiles?:Record<string,string>}).realmFiles?.[url] ?? url;
}
