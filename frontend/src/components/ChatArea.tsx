import React, { useEffect, useRef, useState } from 'react';
import { Hash, Kanban, MessageSquare, Paperclip, Send, Trash2, Users, Webhook, X } from 'lucide-react';
import type { Channel, Message, Task, TaskPriority, User } from '../types';
import { displayName, UserAvatar } from './UserProfile';
import { MessageItem } from './MessageItem';
import { KanbanBoard } from './KanbanBoard';
import { ChannelMembersModal } from './ChannelMembersModal';
import { TaskFromMessageModal, WebhookModal } from './ChannelModal';

interface ChatAreaProps {
  channel: Channel;
  draft?: boolean;
  currentUser: User;
  users: User[];
  messages: Message[];
  tasks: Task[];
  onOpenProfile: (userId: number) => void;
  onSendMessage: (content: string, replyToId: number | null) => Promise<void>;
  onUploadFile: (file: File) => Promise<void>;
  onCreateTask?: (data: {
    title: string;
    priority: TaskPriority;
    assignee_id: number | null;
    source_message_id?: number;
  }) => Promise<void>;
  onDeleteTask: (taskId: number) => Promise<void>;
  onUpdateMembers?: (memberIds: number[]) => Promise<void>;
  onDeleteChannel?: () => Promise<void>;
  onUpdateTask: (taskId: number, patch: Partial<Task>) => Promise<void>;
}

export const ChatArea: React.FC<ChatAreaProps> = ({
  channel,
  draft = false,
  currentUser,
  users,
  messages,
  tasks,
  onOpenProfile,
  onSendMessage,
  onUploadFile,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onDeleteChannel,
  onUpdateMembers,
}) => {
  const [tab, setTab] = useState<'chat' | 'kanban'>('chat');
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [showMembers, setShowMembers] = useState(false);
  const [showWebhook, setShowWebhook] = useState(false);
  const [taskSourceMsg, setTaskSourceMsg] = useState<Message | null>(null);

  const [actionError, setActionError] = useState('');
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const deleteChannel = async () => {
    const name = channel.is_direct ? 'личный чат' : `#${channel.name}`;
    if (!onDeleteChannel || !window.confirm(`Удалить ${name} вместе с сообщениями и задачами у всех участников?`)) return;
    setActionError('');
    setDeleting(true);
    try {
      await onDeleteChannel();
    } catch {
      setActionError('Не удалось удалить чат');
      setDeleting(false);
    }
  };

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTab('chat');
    setReplyTo(null);
  }, [channel.id]);

  useEffect(() => {
    if (tab === 'chat') {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, tab]);

  const dmPartner = channel.is_direct
    ? users.find((u) => u.id !== currentUser.id && channel.member_ids.includes(u.id))
    : null;

  const title = dmPartner ? displayName(dmPartner) : channel.is_direct ? 'Личный чат' : channel.name;
  const usersById = new Map(users.map((user) => [user.id, user]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    setActionError('');
    try {
      await onSendMessage(text.trim(), replyTo?.id ?? null);
      setText('');
      setReplyTo(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Не удалось отправить сообщение');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await onUploadFile(file);
      e.target.value = '';
    }
  };

  return (
    <main className="flex-1 flex flex-col h-full bg-zinc-950 min-w-0">
      {/* Шапка канала */}
      <header className="h-14 px-5 border-b border-zinc-800 flex items-center justify-between shrink-0 bg-zinc-950">
        <div className="flex items-center gap-2.5 min-w-0">
          {dmPartner ? (
            <button type="button" onClick={() => onOpenProfile(dmPartner.id)} title="Профиль пользователя"
              className="flex min-w-0 items-center gap-2 rounded-md px-1 py-0.5 text-sm font-semibold text-zinc-100 hover:bg-zinc-800">
              <UserAvatar user={dmPartner} className="size-7" />
              <span className="truncate">{title}</span>
            </button>
          ) : (
            <>
              {!channel.is_direct && <Hash className="w-4 h-4 shrink-0 text-zinc-400" />}
              <h1 className="truncate text-sm font-semibold text-zinc-100">{title}</h1>
            </>
          )}
        </div>

        {/* Переключатель Чат / Доска задач + Webhook */}
        <div className="flex items-center gap-2">
          {!draft && <div className="flex bg-zinc-900 p-0.5 rounded-lg border border-zinc-800">
            <button
              onClick={() => setTab('chat')}
              className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1.5 transition ${
                tab === 'chat' ? 'bg-zinc-800 text-zinc-100 font-medium' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" /> Чат
            </button>
            <button
              onClick={() => setTab('kanban')}
              className={`px-2.5 py-1 rounded-md text-xs flex items-center gap-1.5 transition ${
                tab === 'kanban' ? 'bg-zinc-800 text-zinc-100 font-medium' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" /> Доска задач ({tasks.length})
            </button>
          </div>}

          {!channel.is_direct && (
            <button
              onClick={() => setShowWebhook(true)}
              className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-indigo-400 transition"
              title="Настройки GitHub Webhook"
            >
              <Webhook className="w-4 h-4" />
            </button>
          )}
          {onUpdateMembers && (
            <button type="button" onClick={() => setShowMembers(true)} title="Участники канала"
              aria-label="Участники канала" className="p-1.5 rounded-lg text-zinc-400 hover:text-indigo-400">
              <Users className="w-4 h-4" />
            </button>
          )}
          {onDeleteChannel && (
            <button type="button" onClick={deleteChannel} disabled={deleting}
              title={channel.is_direct ? 'Удалить личный чат' : 'Удалить канал'}
              aria-label={channel.is_direct ? 'Удалить личный чат' : 'Удалить канал'}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 disabled:opacity-50">
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>
      {actionError && <p role="alert" className="px-5 py-2 text-xs text-rose-400">{actionError}</p>}

      {/* Контент вкладки */}
      {tab === 'kanban' ? (
        <KanbanBoard
          tasks={tasks}
          users={users}
          onCreateTask={onCreateTask}
          onUpdateTask={onUpdateTask}
          onDeleteTask={onDeleteTask}
        />
      ) : (
        <>
          {/* Лента сообщений */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-1">
            {messages.length === 0 && (
              <div className="h-full flex items-center justify-center text-xs text-zinc-600">
                {draft ? 'Напишите первое сообщение, чтобы создать чат.' : 'Сообщений пока нет.'}
              </div>
            )}
            {messages.map((msg) => (
              <MessageItem
                key={msg.id}
                message={msg}
                author={msg.user_id ? usersById.get(msg.user_id) || msg.user : msg.user}
                onOpenProfile={onOpenProfile}
                onReply={(m) => setReplyTo(m)}
                onCreateTaskFromMessage={onCreateTask ? setTaskSourceMsg : undefined}
              />
            ))}
            <div ref={bottomRef} />
          </div>

          {/* Поле ввода */}
          <div className="p-4 pt-2 shrink-0">
            {replyTo && (
              <div className="mb-1.5 px-3 py-1.5 rounded-t-lg bg-zinc-900 border border-b-0 border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
                <div className="truncate">
                  Ответ для <span className="text-indigo-400 font-medium">{replyTo.user ? displayName(replyTo.user) : 'System'}</span>:{' '}
                  <span className="text-zinc-500">{replyTo.content}</span>
                </div>
                <button onClick={() => setReplyTo(null)} className="text-zinc-500 hover:text-zinc-200 ml-2">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className={`flex items-end gap-2 bg-zinc-900 border border-zinc-800 p-2 ${
                replyTo ? 'rounded-b-xl' : 'rounded-xl'
              }`}
            >
              <input ref={fileInputRef} type="file" onChange={handleFileChange} className="hidden" />
              {!draft && <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-2 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-800 transition shrink-0"
                title="Прикрепить файл или скриншот"
              >
                <Paperclip className="w-4 h-4" />
              </button>}

              <textarea
                rows={1}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={`Написать в ${channel.is_direct ? title : '#' + title}... (Enter — отправить, Shift+Enter — перенос)`}
                className="flex-1 bg-transparent text-sm text-zinc-100 placeholder-zinc-500 resize-none focus:outline-none py-1.5 max-h-40"
              />

              <button
                type="submit"
                disabled={!text.trim() || sending}
                className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </>
      )}

      {showMembers && onUpdateMembers && (
        <ChannelMembersModal channel={channel} onSave={onUpdateMembers} onClose={() => setShowMembers(false)} />
      )}
      {showWebhook && <WebhookModal channel={channel} onClose={() => setShowWebhook(false)} />}
      {taskSourceMsg && onCreateTask && (
        <TaskFromMessageModal
          message={taskSourceMsg}
          users={users}
          onClose={() => setTaskSourceMsg(null)}
          onSubmit={onCreateTask}
        />
      )}
    </main>
  );
};