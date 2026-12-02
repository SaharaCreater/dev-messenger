import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Terminal } from 'lucide-react';
import { apiFetch, clearToken, getToken, setToken } from './api/client';
import type { Channel, Message, Task, TaskPriority, User, UserRole, UserStatus } from './types';
import { Sidebar } from './components/Sidebar';
import { ChatArea } from './components/ChatArea';

export function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('Developer');
  const [authError, setAuthError] = useState('');
  const [loadingAuth, setLoadingAuth] = useState(true);

  const [users, setUsers] = useState<User[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const activeChannelIdRef = useRef<number | null>(null);
  activeChannelIdRef.current = activeChannelId;

  const loadWorkspace = useCallback(async () => {
    const [me, allUsers, allChannels] = await Promise.all([
      apiFetch<User>('/api/users/me'),
      apiFetch<User[]>('/api/users'),
      apiFetch<Channel[]>('/api/channels'),
    ]);
    setCurrentUser(me);
    setUsers(allUsers);
    setChannels(allChannels);
    if (allChannels.length > 0 && !activeChannelIdRef.current) {
      setActiveChannelId(allChannels[0].id);
    }
  }, []);

  useEffect(() => {
    if (!getToken()) {
      setLoadingAuth(false);
      return;
    }
    loadWorkspace()
      .catch(() => clearToken())
      .finally(() => setLoadingAuth(false));
  }, [loadWorkspace]);

  // Загрузка сообщений и задач при переключении канала
  useEffect(() => {
    if (!currentUser || !activeChannelId) return;
    Promise.all([
      apiFetch<Message[]>(`/api/channels/${activeChannelId}/messages`),
      apiFetch<Task[]>(`/api/channels/${activeChannelId}/tasks`),
    ]).then(([msgs, tsks]) => {
      setMessages(msgs);
      setTasks(tsks);
    });
  }, [currentUser, activeChannelId]);

  // WebSocket подключение
  useEffect(() => {
    const token = getToken();
    if (!currentUser || !token) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws?token=${token}`);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      const payload = JSON.parse(event.data);

      if (payload.type === 'new_message') {
        const msg: Message = payload.data;
        if (msg.channel_id === activeChannelIdRef.current) {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        }
        // Если пришёл новый DM-канал, которого ещё нет в списке — обновим список каналов
        apiFetch<Channel[]>('/api/channels').then(setChannels).catch(() => {});
      }

      if (payload.type === 'user_status') {
        const { user_id, status } = payload.data as { user_id: number; status: UserStatus };
        setUsers((prev) => prev.map((u) => (u.id === user_id ? { ...u, status } : u)));
        setCurrentUser((prev) => (prev && prev.id === user_id ? { ...prev, status } : prev));
      }

      if (payload.type === 'task_updated') {
        const task: Task = payload.data;
        if (task.channel_id === activeChannelIdRef.current) {
          setTasks((prev) => {
            const exists = prev.some((t) => t.id === task.id);
            return exists ? prev.map((t) => (t.id === task.id ? task : t)) : [task, ...prev];
          });
        }
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [currentUser?.id]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = authMode === 'login' ? { username, password } : { username, password, role };
      const res = await apiFetch<{ access_token: string; user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setToken(res.access_token);
      await loadWorkspace();
    } catch (err: any) {
      setAuthError(err.message || 'Ошибка авторизации');
    }
  };

  const handleLogout = () => {
    clearToken();
    setCurrentUser(null);
    setChannels([]);
    setMessages([]);
    setTasks([]);
    setActiveChannelId(null);
  };

  const handleCreateChannel = async (name: string) => {
    const ch = await apiFetch<Channel>('/api/channels', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
    setChannels((prev) => [...prev, ch]);
    setActiveChannelId(ch.id);
  };

  const handleOpenDm = async (targetUserId: number) => {
    const dm = await apiFetch<Channel>(`/api/channels/direct/${targetUserId}`, { method: 'POST' });
    setChannels((prev) => (prev.some((c) => c.id === dm.id) ? prev : [...prev, dm]));
    setActiveChannelId(dm.id);
  };

  const handleChangeStatus = async (status: UserStatus) => {
    const updated = await apiFetch<User>('/api/users/me/status', {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setCurrentUser(updated);
  };

  const handleSendMessage = (content: string, replyToId: number | null) => {
    if (!wsRef.current || !activeChannelId) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'send_message',
        channel_id: activeChannelId,
        content,
        reply_to_id: replyToId,
      })
    );
  };

  const handleUploadFile = async (file: File) => {
    if (!activeChannelId) return;
    const formData = new FormData();
    formData.append('file', file);
    await apiFetch(`/api/channels/${activeChannelId}/upload`, {
      method: 'POST',
      body: formData,
    });
  };

  const handleCreateTask = async (data: {
    title: string;
    priority: TaskPriority;
    assignee_id: number | null;
    source_message_id?: number;
  }) => {
    if (!activeChannelId) return;
    await apiFetch(`/api/channels/${activeChannelId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  };

  const handleUpdateTask = async (taskId: number, patch: Partial<Task>) => {
    await apiFetch(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  };

  if (loadingAuth) {
    return <div className="h-screen bg-zinc-950 flex items-center justify-center text-zinc-500 text-sm">Загрузка...</div>;
  }

  if (!currentUser) {
    return (
      <div className="h-screen bg-zinc-950 flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-zinc-100">DevPulse</h1>
              <p className="text-xs text-zinc-500">Мессенджер для команды разработки</p>
            </div>
          </div>

          <div className="grid grid-cols-2 bg-zinc-950 p-1 rounded-lg border border-zinc-800 text-xs">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`py-1.5 rounded-md transition ${authMode === 'login' ? 'bg-zinc-800 text-zinc-100 font-medium' : 'text-zinc-400'}`}
            >
              Вход
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('register')}
              className={`py-1.5 rounded-md transition ${authMode === 'register' ? 'bg-zinc-800 text-zinc-100 font-medium' : 'text-zinc-400'}`}
            >
              Регистрация
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Логин</label>
              <input
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="zahar"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Пароль</label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {authMode === 'register' && (
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Роль в команде</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="Developer">Developer</option>
                  <option value="TeamLead">TeamLead</option>
                  <option value="QA">QA</option>
                </select>
              </div>
            )}

            {authError && <div className="text-xs text-rose-400">{authError}</div>}

            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition"
            >
              {authMode === 'login' ? 'Войти' : 'Создать аккаунт'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const activeChannel = channels.find((c) => c.id === activeChannelId) || channels[0];

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-zinc-950 text-zinc-100">
      <Sidebar
        currentUser={currentUser}
        users={users}
        channels={channels}
        activeChannelId={activeChannel?.id ?? null}
        onSelectChannel={(ch) => setActiveChannelId(ch.id)}
        onCreateChannel={handleCreateChannel}
        onOpenDm={handleOpenDm}
        onChangeStatus={handleChangeStatus}
        onLogout={handleLogout}
      />

      {activeChannel ? (
        <ChatArea
          channel={activeChannel}
          currentUser={currentUser}
          users={users}
          messages={messages}
          tasks={tasks}
          onSendMessage={handleSendMessage}
          onUploadFile={handleUploadFile}
          onCreateTask={handleCreateTask}
          onUpdateTask={handleUpdateTask}
        />
      ) : (
        <div className="flex-1 flex items-center justify-center text-sm text-zinc-500">
          Выберите канал слева
        </div>
      )}
    </div>
  );
}

export default App;