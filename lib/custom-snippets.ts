import { createLocalStore, useLocalStore } from '@/lib/store';
import {
  CUSTOM_TEXT_LIMIT,
  TEMPLATE_SNIPPETS,
  detectLanguageFromFilename,
  parseGitHubUrl,
  type CustomSnippet,
} from './custom-snippets-utils';

export {
  CUSTOM_TEXT_LIMIT,
  TEMPLATE_SNIPPETS,
  detectLanguageFromFilename,
  parseGitHubUrl,
  type CustomSnippet,
};

export const customSnippetsStore = createLocalStore<CustomSnippet[]>(
  'devtype:custom_snippets',
  [],
  (raw) => {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is CustomSnippet => Boolean(item && typeof item === 'object' && item.id && item.code))
      .slice(0, 50);
  }
);

export function useCustomSnippets(): CustomSnippet[] {
  return useLocalStore(customSnippetsStore);
}

export function saveCustomSnippet(snippet: Omit<CustomSnippet, 'id' | 'createdAt'>): CustomSnippet {
  const newSnippet: CustomSnippet = {
    ...snippet,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
  };
  customSnippetsStore.set((prev) => [newSnippet, ...prev.filter((s) => s.title !== newSnippet.title)].slice(0, 50));
  return newSnippet;
}

export function deleteCustomSnippet(id: string) {
  customSnippetsStore.set((prev) => prev.filter((s) => s.id !== id));
}
