import { useState } from 'react';
import { X } from 'lucide-react';
import type { AvatarChoice, ProfileUpdate, User } from '../types';

const PRESETS = {
  spark: { symbol: '✦', label: 'Звезда', color: 'bg-indigo-950 text-indigo-300' },
  cat: { symbol: '🐱', label: 'Кот', color: 'bg-amber-950' },
  robot: { symbol: '🤖', label: 'Робот', color: 'bg-slate-800' },
  planet: { symbol: '🪐', label: 'Планета', color: 'bg-purple-950' },
  leaf: { symbol: '🌿', label: 'Листья', color: 'bg-emerald-950' },
  fox: { symbol: '🦊', label: 'Лиса', color: 'bg-orange-950' },
} as const;

export const displayName = (user: User) => user.profile?.display_name || user.username;

export function userMatches(user: User, query: string) {
  return displayName(user).toLowerCase().includes(query) || user.username.toLowerCase().includes(query);
}

export function UserAvatar({ user, className = '' }: { user?: User | null; className?: string }) {
  const avatar = user?.profile?.avatar || 'spark';
  const key = user?.profile?.photo_key;
  const preset = PRESETS[avatar === 'photo' ? 'spark' : avatar];
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg ${preset.color} ${className}`}>
      {avatar === 'photo' && key ? (
        <img src={`/api/users/avatars/${key}`} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : preset.symbol}
    </span>
  );
}

interface ProfileModalProps {
  user: User;
  onClose: () => void;
  onSave?: (profile: ProfileUpdate) => Promise<void>;
}

export function ProfileModal({ user, onClose, onSave }: ProfileModalProps) {
  const [name, setName] = useState(displayName(user));
  const [avatar, setAvatar] = useState<AvatarChoice>(user.profile?.avatar || 'spark');
  const [contacts, setContacts] = useState(user.profile?.contacts || '');
  const [photo, setPhoto] = useState<string>();
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const pickPhoto = async (file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Выберите PNG, JPEG или WebP');
      return;
    }
    setError('');
    setReading(true);
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const canvas = document.createElement('canvas');
        const ratio = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
        canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
        const context = canvas.getContext('2d');
        if (!context) throw new Error();
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        setPhoto(canvas.toDataURL('image/webp', 0.85));
        setAvatar('photo');
      } finally {
        bitmap.close();
      }
    } catch {
      setError('Не удалось открыть фото');
    } finally {
      setReading(false);
    }
  };

  const profileUser: User = {
    ...user,
    profile: { display_name: name, avatar, contacts, photo_key: user.profile?.photo_key || null },
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="profile-title" className="max-h-[90vh] w-full max-w-md space-y-4 overflow-auto rounded-xl border border-zinc-800 bg-zinc-900 p-5">
        <header className="flex items-center justify-between">
          <h2 id="profile-title" className="font-semibold">{onSave ? 'Мой профиль' : displayName(user)}</h2>
          <button type="button" aria-label="Закрыть" onClick={onClose} disabled={saving}><X className="size-4" /></button>
        </header>
        <div className="flex items-center gap-3">
          {avatar === 'photo' && photo
            ? <img src={photo} alt="Выбранное фото" className="size-14 rounded-lg object-cover" />
            : <UserAvatar user={profileUser} className="size-14 text-2xl" />}
          <div className="text-sm">
            <div className="text-zinc-200">@{user.username}</div>
            <div className="text-zinc-400">Роль · {user.role}</div>
            <div className="text-zinc-400">Статус · {user.status}</div>
          </div>
        </div>
        {onSave ? (
          <form className="space-y-4" onSubmit={async (event) => {
            event.preventDefault();
            if (saving || reading || !name.trim()) return;
            setSaving(true);
            setError('');
            try {
              await onSave({ display_name: name.trim(), avatar, contacts, photo: avatar === 'photo' ? photo : undefined });
              onClose();
            } catch (error) {
              setError(error instanceof Error ? error.message : 'Не удалось сохранить профиль');
              setSaving(false);
            }
          }}>
            <label className="block space-y-1 text-sm">
              <span>Имя</span>
              <input required maxLength={64} value={name} onChange={(event) => setName(event.target.value)}
                className="w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2" />
            </label>
            <fieldset disabled={saving || reading}>
              <legend className="mb-2 text-sm">Аватар</legend>
              <div className="flex flex-wrap gap-2">
                {Object.entries(PRESETS).map(([id, preset]) => (
                  <button type="button" key={id} title={preset.label} aria-label={preset.label} aria-pressed={avatar === id}
                    onClick={() => setAvatar(id as AvatarChoice)}
                    className={`size-9 rounded-lg border border-transparent text-lg aria-pressed:border-indigo-400 ${preset.color}`}>
                    {preset.symbol}
                  </button>
                ))}
              </div>
              <label className="mt-2 block text-sm text-indigo-300">
                Загрузить фото
                <input type="file" accept="image/png,image/jpeg,image/webp" className="mt-1 block w-full text-xs text-zinc-400"
                  onChange={(event) => { void pickPhoto(event.target.files?.[0]); event.target.value = ''; }} />
              </label>
            </fieldset>
            <label className="block space-y-1 text-sm">
              <span>Контакты (необязательно)</span>
              <textarea rows={3} maxLength={500} placeholder="Telegram, почта или другие контакты"
                value={contacts} onChange={(event) => setContacts(event.target.value)}
                className="w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2" />
            </label>
            {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
            <button type="submit" disabled={saving || reading || !name.trim()}
              className="w-full rounded bg-indigo-600 px-3 py-2 text-sm disabled:opacity-50">
              {saving ? 'Сохранение…' : 'Сохранить'}
            </button>
          </form>
        ) : contacts.trim() && (
          <div className="space-y-1 text-sm">
            <h3 className="font-medium">Контакты</h3>
            <p className="whitespace-pre-wrap break-words text-zinc-300">{contacts}</p>
          </div>
        )}
      </section>
    </div>
  );
}
