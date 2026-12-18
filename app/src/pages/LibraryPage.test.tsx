// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import LibraryPage from './LibraryPage';

const state = vi.hoisted(() => ({
  missing: true,
  signedIn: false,
  auth: 'ready' as 'ready' | 'checking' | 'unavailable',
  error: false,
}));

vi.mock('@/data/music/queries', () => ({
  useYouTubeReady: () => ({ missing: state.missing, ready: !state.missing }),
  useSignedIn: () => state.signedIn,
  useLibrary: () => ({ isError: state.error, error: new Error('Offline'), refetch: vi.fn() }),
}));
vi.mock('@/extension/useYtAuth', () => ({
  useYtAuth: () => ({ state: state.auth }),
}));

function renderSection(section: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/library/' + section]}>
      <Routes><Route path="/library/:section" element={<LibraryPage />} /></Routes>
    </MemoryRouter>,
  );
}

describe('Library section navigation', () => {
  it.each([
    ['playlists', 'All Playlists'], ['albums', 'Albums'], ['artists', 'Artists'],
    ['songs', 'Songs'], ['recent', 'Recently Played'], ['made-for-you', 'Made for You'],
  ])('keeps the %s heading and back control visible without the extension', (section, title) => {
    state.missing = true;
    const html = renderSection(section);
    expect(html).toContain('>' + title + '</h1>');
    expect(html).toContain('aria-label="Back"');
    expect(html).toContain('Get the Extension');
  });

  it('offers a direct sign-in link when the extension is connected but signed out', () => {
    state.missing = false;
    state.auth = 'ready';
    state.signedIn = false;
    const html = renderSection('songs');
    expect(html).toContain('>Songs</h1>');
    expect(html).toContain('Sign in to see your library');
    expect(html).toContain('href="https://music.youtube.com/"');
  });

  it('keeps the heading visible while loading', () => {
    state.missing = false;
    state.auth = 'checking';
    state.error = false;
    const html = renderSection('albums');
    expect(html).toContain('>Albums</h1>');
    expect(html).toContain('aria-label="Back"');
  });

  it('explains how to recover when the installed extension cannot read the account', () => {
    state.missing = false;
    state.auth = 'unavailable';
    state.signedIn = false;
    state.error = false;
    const html = renderSection('albums');
    expect(html).toContain('>Albums</h1>');
    expect(html).toContain('Update the Ciel extension');
    expect(html).toContain('href="/extension"');
  });

  it('keeps the heading visible when loading fails', () => {
    state.missing = false;
    state.auth = 'ready';
    state.signedIn = true;
    state.error = true;
    const html = renderSection('albums');
    expect(html).toContain('>Albums</h1>');
    expect(html).toContain('Try Again');
    state.error = false;
    state.signedIn = false;
  });
});



