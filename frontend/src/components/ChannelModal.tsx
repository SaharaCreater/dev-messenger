import React, { useState } from 'react';
import { Check, Copy, Play, Webhook, X } from 'lucide-react';
import type { Channel, Message, TaskPriority, User } from '../types';

interface WebhookModalProps {
  channel: Channel;
  onClose: () => void;
}

export const WebhookModal: React.FC<WebhookModalProps> = ({ channel, onClose }) => {
  const [copied, setCopied] = useState(false);
  const [simulating, setSimulating] = useState(false);

  const [error, setError] = useState('');
  const publicOrigin = (import.meta.env.VITE_WEBHOOK_PUBLIC_ORIGIN || window.location.origin).replace(/\/$/, '');
  const webhookUrl = `${publicOrigin}/api/webhooks/github/${channel.webhook_token}`;

  const copyUrl = async () => {
    setError('');
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Не удалось скопировать URL. Выделите его в поле и скопируйте вручную.');
    }
  };

  const simulateGithubPush = async () => {
    if (!channel.webhook_token) return;
    setError('');
    setSimulating(true);
    try {
      const response = await fetch(`/api/webhooks/github/${channel.webhook_token}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-GitHub-Event': 'push',
        },
        body: JSON.stringify({
          ref: 'refs/heads/feature/ws-realtime',
          repository: { full_name: 'acme-team/dev-messenger' },
          sender: { login: 'zahar-dev' },
          commits: [
            { id: 'a1b2c3d4e5f6', message: 'feat: add collapsible log blocks > 15 lines' },
            { id: '9f8e7d6c5b4a', message: 'fix: handle websocket reconnect on token refresh' },
          ],
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      onClose();
    } catch (error) {
      setError(`Тестовый push не отправлен (${error instanceof Error ? error.message : 'ошибка сети'})`);
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl max-w-lg w-full p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-zinc-100 font-semibold">
            <Webhook className="w-4 h-4 text-indigo-400" />
            <span>GitHub Webhook для #{channel.name}</span>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-100">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-400 leading-relaxed">
          Добавьте этот URL в настройках репозитория GitHub (Settings → Webhooks, Content-Type:{' '}
          <code className="text-zinc-300">application/json</code>) для событий <code className="text-zinc-300">push</code> и{' '}
          <code className="text-zinc-300">pull_request</code>. Для доставки из GitHub нужен публичный HTTPS-адрес. Оставьте поле Secret пустым.
        </p>

        <div className="flex items-center gap-2">
          <input
            readOnly
            value={webhookUrl}
            className="flex-1 bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-xs font-mono text-zinc-300"
          />
          <button
            onClick={copyUrl}
            className="px-3 py-2 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-100 flex items-center gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Готово' : 'Копировать'}
          </button>
        </div>

        {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}

        <div className="pt-2 border-t border-zinc-800 flex items-center justify-between">
          <span className="text-xs text-zinc-500">Локальная проверка интеграции:</span>
          <button
            disabled={simulating}
            onClick={simulateGithubPush}
            className="px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white flex items-center gap-1.5 transition"
          >
            <Play className="w-3.5 h-3.5" />
            {simulating ? 'Отправка...' : 'Симулировать GitHub Push'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface TaskFromMessageModalProps {
  message: Message;
  users: User[];
  onClose: () => void;
  onSubmit: (data: { title: string; priority: TaskPriority; assignee_id: number | null; source_message_id: number }) => Promise<void>;
}

export const TaskFromMessageModal: React.FC<TaskFromMessageModalProps> = ({
  message,
  users,
  onClose,
  onSubmit,
}) => {
  const [title, setTitle] = useState(message.content.slice(0, 140));
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [assigneeId, setAssigneeId] = useState<string>('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onSubmit({
      title: title.trim(),
      priority,
      assignee_id: assigneeId ? Number(assigneeId) : null,
      source_message_id: message.id,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
      <form onSubmit={handleSubmit} className="bg-zinc-900 border border-zinc-800 rounded-xl max-w-md w-full p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-100">Создать задачу из сообщения</h3>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-zinc-100">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Название задачи</label>
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Приоритет</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-2.5 py-2 text-xs text-zinc-200"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Исполнитель</label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded px-2.5 py-2 text-xs text-zinc-200"
              >
                <option value="">Не назначен</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    @{u.username}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded bg-zinc-800 text-xs text-zinc-300">
            Отмена
          </button>
          <button type="submit" className="px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white">
            Создать задачу
          </button>
        </div>
      </form>
    </div>
  );
};