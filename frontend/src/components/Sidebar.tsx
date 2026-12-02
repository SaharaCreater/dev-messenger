import React, { useState } from 'react';
import { Hash, Plus, LogOut, Terminal } from 'lucide-react';
import { displayName, UserAvatar, userMatches } from './UserProfile';
import type { Channel, User, UserRole, UserStatus } from '../types';

interface SidebarProps {
  currentUser: User;
  users: User[];
  channels: Channel[];
  activeChannelId: number | null;
  onSelectChannel: (channel: Channel) => void;
  onCreateChannel: (name: string) => Promise<void>;
  onOpenDm: (targetUserId: number) => void;
  draftUserId: number | null;
  onChangeStatus: (status: UserStatus) => Promise<void>;
  onOpenProfile: () => void;
  onLogout: () => void;
}

const ROLE_BADGE: Record<UserRole, string> = {
  TeamLead: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
  Developer: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
  QA: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
};

const STATUS_DOT: Record<UserStatus, string> = {
  Online: 'bg-emerald-400',
  Coding: 'bg-indigo-400 animate-pulse',
  Offline: 'bg-zinc-600',
};

export const Sidebar: React.FC<SidebarProps> = ({
  currentUser,
  users,
  channels,
  activeChannelId,
  onSelectChannel,
  onCreateChannel,
  onOpenDm,
  draftUserId,
  onChangeStatus,
  onLogout,
  onOpenProfile,
}) => {
  const canCreateChannel = currentUser.role === 'TeamLead';
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [newChannelName, setNewChannelName] = useState('');

  const publicChannels = channels.filter((c) => !c.is_direct);
  const query = userSearch.trim().toLowerCase();
  const dmUserIds = new Set(channels.filter((channel) => channel.is_direct).flatMap((channel) => channel.member_ids));
  const otherUsers = users.filter((user) => user.id !== currentUser.id &&
    (query ? userMatches(user, query) : dmUserIds.has(user.id)));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelName.trim()) return;
    setCreateError('');
    try {
      await onCreateChannel(newChannelName.trim());
      setNewChannelName('');
      setCreating(false);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : 'Не удалось создать канал');
    }
  };

  const isDmActive = (userId: number) => {
    const dm = channels.find(
      (c) => c.is_direct && c.member_ids.includes(userId) && c.member_ids.includes(currentUser.id)
    );
    return draftUserId === userId || dm?.id === activeChannelId;
  };

  return (
    <aside className="w-64 bg-zinc-900 border-r border-zinc-800 flex flex-col h-full select-none">
      {/* Логотип */}
      <div className="h-14 px-4 border-b border-zinc-800 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
          <Terminal className="w-4 h-4" />
        </div>
        <div>
          <div className="font-semibold text-sm text-zinc-100 tracking-tight">DevPulse</div>
          <div className="text-[11px] text-zinc-500">workspace</div>
        </div>
      </div>

      {/* Каналы и участники */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {/* Публичные каналы */}
        <div>
          <div className="flex items-center justify-between px-2 mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Каналы
            </span>
            {canCreateChannel && <button
              onClick={() => setCreating((v) => !v)}
              className="text-zinc-400 hover:text-zinc-100 transition"
              title="Создать канал"
            >
              <Plus className="w-4 h-4" />
            </button>}
          </div>

          {canCreateChannel && creating && (
            <form onSubmit={handleCreate} className="mb-2 px-1">
              <input
                autoFocus
                value={newChannelName}
                onChange={(e) => setNewChannelName(e.target.value)}
                placeholder="имя-канала..."
                className="w-full bg-zinc-950 border border-zinc-700 rounded px-2.5 py-1 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
              />
              {createError && <p role="alert" className="mt-1 text-xs text-rose-400">{createError}</p>}
            </form>
          )}

          <div className="space-y-0.5">
            {publicChannels.map((ch) => {
              const active = ch.id === activeChannelId;
              return (
                <button
                  key={ch.id}
                  onClick={() => onSelectChannel(ch)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-sm transition ${
                    active
                      ? 'bg-indigo-600/20 text-indigo-200 font-medium'
                      : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200'
                  }`}
                >
                  <Hash className="w-4 h-4 shrink-0 opacity-70" />
                  <span className="truncate">{ch.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Личные сообщения (DM) */}
        <div>
          <div className="px-2 mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              {query ? 'Результаты поиска' : 'Личные чаты'}
            </span>
          </div>

          <input
            type="search"
            aria-label="Поиск пользователей"
            placeholder="Найти пользователя…"
            value={userSearch}
            onChange={(event) => setUserSearch(event.target.value)}
            className="mb-2 w-full rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
          />
          <div className="space-y-0.5">
            {otherUsers.length === 0 && (
              <div className="px-2.5 py-1 text-xs text-zinc-600">{query ? 'Пользователи не найдены' : 'Личных чатов пока нет'}</div>
            )}
            {otherUsers.map((u) => {
              const active = isDmActive(u.id);
              return (
                <button
                  key={u.id}
                  onClick={() => onOpenDm(u.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-sm transition ${
                    active
                      ? 'bg-indigo-600/20 text-indigo-200 font-medium'
                      : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${STATUS_DOT[u.status]}`} />
                    <UserAvatar user={u} className="size-5 text-xs" />
                    <span className="truncate">{displayName(u)}</span>
                  </div>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded border ${ROLE_BADGE[u.role]}`}>
                    {u.role}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Профиль текущего пользователя */}
      <div className="p-3 bg-zinc-950/70 border-t border-zinc-800 space-y-2.5">
        <button type="button" onClick={onOpenProfile} title="Мой профиль"
          className="flex w-full items-center justify-between gap-2 rounded-md p-1 text-left hover:bg-zinc-800">
          <div className="flex min-w-0 items-center gap-2">
            <UserAvatar user={currentUser} className="size-7 text-sm" />
            <span className="truncate text-sm font-medium text-zinc-100">{displayName(currentUser)}</span>
            <span className={`size-2 shrink-0 rounded-full ${STATUS_DOT[currentUser.status]}`} />
          </div>
          <span className={`rounded border px-1.5 py-0.5 text-[10px] ${ROLE_BADGE[currentUser.role]}`}>
            {currentUser.role}
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          <select
            value={currentUser.status}
            onChange={(e) => onChangeStatus(e.target.value as UserStatus)}
            className="flex-1 bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs text-zinc-300 focus:outline-none focus:border-indigo-500"
          >
            <option value="Online">🟢 Online</option>
            <option value="Coding">💻 Пишу код</option>
            <option value="Offline">⚫ Offline</option>
          </select>
          <button
            onClick={onLogout}
            className="p-1.5 text-zinc-400 hover:text-rose-400 bg-zinc-900 border border-zinc-800 rounded transition"
            title="Выйти"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
};