import { describe, expect, it } from 'vitest';
import { bundleOf } from './newBuild';

describe('bundleOf', () => {
  it("finds the page's script as Vite writes it", () => {
    expect(bundleOf('<title>x</title>\n<script type="module" crossorigin src="/assets/index-CdBsj-OB.js"></script>')).toBe('/assets/index-CdBsj-OB.js');
  });

  it('is null for anything else (an error page, the dev server)', () => {
    expect(bundleOf('')).toBeNull();
    expect(bundleOf('<script type="module" src="/src/main.tsx"></script>')).toBeNull();
    expect(bundleOf('<link rel="stylesheet" href="/assets/index.css">')).toBeNull();
  });
});
