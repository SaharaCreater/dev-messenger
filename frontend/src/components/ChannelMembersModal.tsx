import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../api/client';
import { displayName, userMatches } from './UserProfile';
import type { Channel, User } from '../types';

interface Props {
  channel: Channel;
  onSave: (ids: number[]) => Promise<void>;
  onClose: () => void;
}

export function ChannelMembersModal({ channel, onSave, onClose }: Props) {
  const [users, setUsers] = useState<User[]>();
  const [selected, setSelected] = useState(() => new Set(channel.member_ids));
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<User[]>('/api/users', { signal: controller.signal }).then(setUsers).catch(() => {
      if (!controller.signal.aborted) setError('Не удалось загрузить список пользователей');
    });
    return () => controller.abort();
  }, []);

  const query = search.trim().toLowerCase();
  const matches = users?.filter((user) => userMatches(user, query));

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave([...selected]);
      onClose();
    } catch {
      setError('Не удалось сохранить состав канала');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="members-title"
        className="w-full max-w-md space-y-4 rounded-xl border border-zinc-800 bg-zinc-900 p-5">
        <div className="flex items-center justify-between">
          <h2 id="members-title" className="font-semibold">Участники #{channel.name}</h2>
          <button type="button" onClick={onClose} aria-label="Закрыть" disabled={saving}><X className="size-4" /></button>
        </div>
        <input type="search" autoFocus aria-label="Поиск участников" placeholder="Найти пользователя…"
          value={search} onChange={(event) => setSearch(event.target.value)}
          className="w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
        <div className="flex items-center gap-3 text-xs">
          <button type="button" disabled={!users || saving} onClick={() => setSelected(new Set(users?.map((user) => user.id)))}
            className="text-indigo-300 disabled:opacity-50">Добавить всех</button>
          <button type="button" disabled={saving} onClick={() => setSelected(new Set())}
            className="text-zinc-400 disabled:opacity-50">Убрать всех</button>
          <span className="ml-auto text-zinc-400">Выбрано {selected.size}</span>
        </div>
        <div className="max-h-64 overflow-auto">
          {matches?.map((user) => (
            <label key={user.id} className="flex cursor-pointer items-center gap-3 rounded px-2 py-2 text-sm hover:bg-zinc-800">
              <input type="checkbox" checked={selected.has(user.id)} disabled={saving}
                onChange={(event) => {
                  const next = new Set(selected);
                  if (event.target.checked) next.add(user.id);
                  else next.delete(user.id);
                  setSelected(next);
                }} />
              <span className="truncate">{displayName(user)}</span>
              <span className="ml-auto text-xs text-zinc-500">{user.role}</span>
            </label>
          ))}
          {matches?.length === 0 && <p className="px-2 py-2 text-sm text-zinc-400">Пользователи не найдены</p>}
        </div>
        {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
        <button type="button" disabled={!users || saving} onClick={save}
          className="w-full rounded bg-indigo-600 px-3 py-2 text-sm font-medium disabled:opacity-50">
          {saving ? 'Сохранение…' : 'Сохранить'}
        </button>
      </section>
    </div>
  );
}
