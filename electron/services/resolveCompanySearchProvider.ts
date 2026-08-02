// electron/services/resolveCompanySearchProvider.ts
// Single source of truth for the company-research search provider cascade:
//   Tavily (user key) → Natively API proxy (Natively key / trial token) → null (LLM-only).
// Used by both the manual profile:research-company IPC handler and the automatic
// AOT pipeline (injected via KnowledgeOrchestrator.setSearchProviderResolver),
// so the two paths cannot drift. Resolve per invocation — never cache the
// result — because keys can be added, changed, or removed mid-session.

import { createRequire } from 'module';
import { TRIAL_SENTINEL_KEY } from '../config/constants';
import { CredentialsManager } from './CredentialsManager';

type SearchProvider = {
  search?: (query: string, options?: unknown) => Promise<unknown>;
  [key: string]: unknown;
};

const runtimeRequire = createRequire(__filename);

function optionalPremiumRequire(modulePath: string): any | null {
  try {
    return runtimeRequire(modulePath);
  } catch {
    return null;
  }
}

export function resolveCompanySearchProvider(): SearchProvider | null {
  const cm = CredentialsManager.getInstance();

  const tavilyApiKey = cm.getTavilyApiKey();
  if (tavilyApiKey) {
    const { TavilySearchProvider } =
      optionalPremiumRequire('../../premium/electron/knowledge/TavilySearchProvider') ?? {};
    if (!TavilySearchProvider) return null;
    return new TavilySearchProvider(tavilyApiKey);
  }

  const nativelyKey = cm.getNativelyApiKey();
  if (nativelyKey) {
    const { NativelySearchProvider } =
      optionalPremiumRequire('../../premium/electron/knowledge/NativelySearchProvider') ?? {};
    if (!NativelySearchProvider) return null;
    // Pass the real trial token when the key is the __trial__ sentinel so the
    // server can authenticate via x-trial-token instead of the invalid key.
    const trialToken = nativelyKey === TRIAL_SENTINEL_KEY ? cm.getTrialToken() : undefined;
    console.log('[CompanySearch] Using Natively API search (no Tavily key configured)');
    return new NativelySearchProvider(nativelyKey, trialToken ?? undefined);
  }

  return null;
}
