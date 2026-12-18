import { useEffect, useRef, useState } from 'react';
import { FolderOpen, Music2, Play, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { playList } from '@/components/music/play';
import { useLocalMusic, type ImportProgress } from '@/state/localMusic';

export default function LocalMusicPage() {
  const { entries, load, importFiles, remove } = useLocalMusic();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { void load().catch(() => setError('Could not open local music storage.')); }, [load]);
  const play = (index: number) => playList(entries.map((entry) => entry.track), index, {
    source: { title: 'Local Music', type: 'other' },
  });
  return <>
    <PageHeader title="Local Music" back fallback="/library" />
    <div className="mx-(--body-gutter) mt-6">
      <input ref={input} type="file" multiple accept="audio/*,.flac,.m4a,.mp3,.wav,.ogg,.opus,.aac,.aiff" className="hidden"
        onChange={async (event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (!files.length) return;
          setBusy(true); setError('');
          try { await importFiles(files, setProgress); } catch { setError('Could not import all selected files. Check available storage.'); }
          finally { setBusy(false); setProgress(null); }
        }} />
      <button className="inline-flex items-center gap-2 rounded-full bg-key px-4 py-2 text-white disabled:opacity-50" disabled={busy} onClick={() => input.current?.click()}>
        <FolderOpen size={18} /> {busy ? 'Importing…' : 'Import music'}
      </button>
      {busy && progress && <p role="status" className="mt-3 text-secondary">
        Imported {progress.completed} of {progress.total} · {progress.name}
      </p>}
      {error && <p role="alert" className="mt-3 text-secondary">{error}</p>}
      {!entries.length && <p className="mt-6 text-secondary">Import audio files to play them from this device.</p>}
      <ul className="mt-5">
        {entries.map((entry, index) => <li key={entry.id} className="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-quinary">
          <button aria-label={'Play ' + entry.track.title} onClick={() => play(index)} className="grid size-11 place-items-center rounded-lg bg-quinary"><Music2 size={20} /></button>
          <button onClick={() => play(index)} className="min-w-0 flex-1 text-left">
            <span className="block truncate">{entry.track.title}</span>
            <span className="block truncate text-secondary">{entry.track.artists.map((a) => a.name).join(', ') || entry.name}</span>
          </button>
          <button aria-label={'Play ' + entry.track.title} onClick={() => play(index)}><Play size={18} /></button>
          <button aria-label={'Remove ' + entry.track.title} onClick={() => {
            if (window.confirm('Remove this imported copy from Ciel? Your original file will stay on your device.'))
              void remove(entry.id).catch(() => setError('Could not remove the imported copy.'));
          }}><Trash2 size={18} /></button>
        </li>)}
      </ul>
    </div>
  </>;
}
