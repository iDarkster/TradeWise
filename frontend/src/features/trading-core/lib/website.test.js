import { describe, expect, it } from 'vitest';
import { safeWebsiteUrl } from './website.js';

describe('safeWebsiteUrl', () => {
  it('accepts http and https URLs', () => {
    expect(safeWebsiteUrl('https://www.relianceindustries.com')).toBe(
      'https://www.relianceindustries.com/',
    );
    expect(safeWebsiteUrl('http://example.com/about')).toBe('http://example.com/about');
  });

  it('upgrades protocol-relative URLs to https', () => {
    expect(safeWebsiteUrl('//example.com')).toBe('https://example.com/');
  });

  it('rejects executable and inline schemes', () => {
    expect(safeWebsiteUrl('javascript:alert(1)')).toBeNull();
    expect(safeWebsiteUrl('JavaScript:alert(1)')).toBeNull();
    expect(safeWebsiteUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeWebsiteUrl('file:///etc/passwd')).toBeNull();
  });

  it('rejects empty, non-string and malformed values', () => {
    expect(safeWebsiteUrl(null)).toBeNull();
    expect(safeWebsiteUrl(undefined)).toBeNull();
    expect(safeWebsiteUrl(42)).toBeNull();
    expect(safeWebsiteUrl('   ')).toBeNull();
    expect(safeWebsiteUrl('not a url')).toBeNull();
  });
});
