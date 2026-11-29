import type { LanguageId } from '@/lib/languages';

export const CUSTOM_TEXT_LIMIT = 5000;

export interface CustomSnippet {
  id: string;
  title: string;
  code: string;
  language: LanguageId | 'other';
  source?: 'manual' | 'github' | 'template';
  sourceUrl?: string;
  createdAt: number;
}

export const TEMPLATE_SNIPPETS: readonly Omit<CustomSnippet, 'id' | 'createdAt'>[] = [
  {
    title: 'TypeScript: LRU Cache',
    language: 'typescript',
    source: 'template',
    code: `class LRUCache<K, V> {
  private capacity: number;
  private map = new Map<K, V>();

  constructor(capacity: number) {
    this.capacity = capacity;
  }

  get(key: K): V | undefined {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key)!;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  put(key: K, value: V): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size > this.capacity) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
  }
}`,
  },
  {
    title: 'Python: Async Worker Pool',
    language: 'python',
    source: 'template',
    code: `import asyncio

async def worker(name: str, queue: asyncio.Queue):
    while True:
        task_id = await queue.get()
        try:
            print(f"[{name}] Processing task {task_id}")
            await asyncio.sleep(0.05)
        finally:
            queue.task_done()

async def main(num_tasks: int = 20):
    queue = asyncio.Queue(maxsize=10)
    workers = [asyncio.create_task(worker(f"w-{i}", queue)) for i in range(3)]
    for i in range(num_tasks):
        await queue.put(i)
    await queue.join()
    for w in workers:
        w.cancel()`,
  },
  {
    title: 'Rust: Thread Pool Dispatch',
    language: 'rust',
    source: 'template',
    code: `use std::sync::{mpsc, Arc, Mutex};
use std::thread;

type Job = Box<dyn FnOnce() + Send + 'static>;

pub struct ThreadPool {
    workers: Vec<Worker>,
    sender: Option<mpsc::Sender<Job>>,
}

impl ThreadPool {
    pub fn new(size: usize) -> ThreadPool {
        assert!(size > 0);
        let (sender, receiver) = mpsc::channel();
        let receiver = Arc::new(Mutex::new(receiver));
        let mut workers = Vec::with_capacity(size);
        for id in 0..size {
            workers.push(Worker::new(id, Arc::clone(&receiver)));
        }
        ThreadPool { workers, sender: Some(sender) }
    }
}`,
  },
  {
    title: 'Go: Concurrent Pipeline',
    language: 'go',
    source: 'template',
    code: `package main

import (
	"context"
	"fmt"
	"sync"
)

func generate(ctx context.Context, nums ...int) <-chan int {
	out := make(chan int)
	go func() {
		defer close(out)
		for _, n := range nums {
			select {
			case out <- n:
			case <-ctx.Done():
				return
			}
		}
	}()
	return out
}`,
  },
  {
    title: 'SQL: Recursive CTE & Analytics',
    language: 'sql',
    source: 'template',
    code: `WITH RECURSIVE org_tree AS (
    SELECT id, name, manager_id, 1 AS depth
    FROM employees
    WHERE manager_id IS NULL
    UNION ALL
    SELECT e.id, e.name, e.manager_id, ot.depth + 1
    FROM employees e
    INNER JOIN org_tree ot ON e.manager_id = ot.id
)
SELECT 
    name,
    depth,
    DENSE_RANK() OVER (ORDER BY depth ASC) as rank_depth
FROM org_tree
ORDER BY depth, name;`,
  },
  {
    title: 'React: useDebouncedState',
    language: 'typescript',
    source: 'template',
    code: `import { useState, useEffect } from 'react';

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}`,
  },
];

export function detectLanguageFromFilename(filename: string): LanguageId | 'other' {
  const ext = filename.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'ts':
    case 'tsx':
    case 'mts':
    case 'cts':
      return 'typescript';
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return 'javascript';
    case 'py':
    case 'pyw':
      return 'python';
    case 'rs':
      return 'rust';
    case 'go':
      return 'go';
    case 'cpp':
    case 'cxx':
    case 'cc':
    case 'hpp':
    case 'h':
      return 'cpp';
    case 'java':
      return 'java';
    case 'cs':
      return 'csharp';
    case 'php':
      return 'php';
    case 'rb':
      return 'ruby';
    case 'swift':
      return 'swift';
    case 'kt':
    case 'kts':
      return 'kotlin';
    case 'sql':
      return 'sql';
    case 'html':
    case 'htm':
    case 'css':
      return 'html';
    case 'sh':
    case 'bash':
    case 'zsh':
      return 'bash';
    default:
      return 'other';
  }
}

export function parseGitHubUrl(input: string): {
  rawUrl: string;
  filename: string;
  owner?: string;
  repo?: string;
  path?: string;
} | null {
  try {
    const trimmed = input.trim();
    if (!trimmed) return null;
    const url = new URL(trimmed);

    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

    // Handle gist.github.com
    if (url.hostname === 'gist.github.com' || url.hostname === 'gist.githubusercontent.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      const user = parts[0];
      const gistId = parts[1];
      if (user && gistId) {
        return {
          rawUrl: `https://gist.githubusercontent.com/${user}/${gistId}/raw`,
          filename: `gist-${gistId.slice(0, 7)}.txt`,
        };
      }
      return null;
    }

    // Handle raw.githubusercontent.com
    if (url.hostname === 'raw.githubusercontent.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      const filename = parts[parts.length - 1] || 'snippet.txt';
      return {
        rawUrl: trimmed,
        filename,
        owner: parts[0],
        repo: parts[1],
        path: parts.slice(3).join('/'),
      };
    }

    // Handle github.com
    if (url.hostname === 'github.com' || url.hostname === 'www.github.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 5 && parts[2] === 'blob') {
        const owner = parts[0];
        const repo = parts[1];
        const branch = parts[3];
        const filePath = parts.slice(4).join('/');
        const filename = parts[parts.length - 1] || 'snippet.txt';
        return {
          rawUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`,
          filename,
          owner,
          repo,
          path: filePath,
        };
      }
    }

    return null;
  } catch {
    return null;
  }
}
