// ================================================================
//
//                    S  W  A  O
//
//  Sovereign Workload Assessment and Onboarding
//  App assessment module, provider list label of the Target LZ headers
//
//  Free and Open-Source Software (FOSS)
//
//  Website       :  https://steady-echo-yp4z.here.now/
//  Technical Docs:  https://accenture.github.io/SWAO/en/
//  Source Code   :  https://github.com/Accenture/SWAO
//
// ================================================================

/** #4619: the separator between providers; a provider label never contains it (the pair form uses ", "). */
export const PROVIDER_LIST_SEPARATOR = '; ';

/**
 * #4619: the "CSP(s):" value of the Target LZ region headers (Application
 * Assessment and LZ Catalog Assessment). Each selected provider is named once,
 * by the screen's own provider name (the central pair label, #4296), and the
 * providers are separated by "; ": joined with ", ", the pair labels read as
 * alternating short and long names ("Azure, Microsoft Azure, STACKIT, OTC,
 * T Cloud Public"). The value is not cut; the header line wraps (Ink `Text`
 * wraps by default).
 */
export function providerListLabel(ids: readonly string[], nameOf: (id: string) => string): string {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const id of ids) {
    const key = id.trim().toLowerCase();
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    names.push(nameOf(id));
  }
  return names.join(PROVIDER_LIST_SEPARATOR);
}
