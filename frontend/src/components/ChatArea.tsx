import React, { useEffect, useRef, useState } from 'react';
import { Hash, Kanban, MessageSquare, Paperclip, Send, User as UserIcon, Webhook, X } from 'lucide-react';
import type { Channel, Message, Task, TaskPriority, User } from '../types';
import { MessageItem } from './MessageItem';
import { KanbanBoard } from './KanbanBoard';
import { TaskFromMessageModal, WebhookModal } from './ChannelModal';

interface ChatAreaProps {
  channel: Channel;
  currentUser: User;
  users: User[];
  messages: Message[];
  tasks: Task[];
  onSendMessage: (content: string, replyToId: number | null) => void;
  onUploadFile: (file: File) => Promise<void>;
  onCreateTask: (data: {
    title: string;
    priority: TaskPriority;
    assignee_id: number | null;
    source_message_id?: number;
  }) => Promise<void>;
  onUpdateTask: (taskId: number, patch: Partial<Task>) => Promise<void>;
}

export const ChatArea: React.FC<ChatAreaProps> = ({
  channel,
  currentUser,
  users,
  messages,
  tasks,
  onSendMessage,
  onUploadFile,
  onCreateTask,
  onUpdateTask,
}) => {
  const [tab, setTab] = useState<'chat' | 'kanban'>('chat');
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [showWebhook, setShowWebhook] = useState(false);
  const [taskSourceMsg, setTaskSourceMsg] = useState<Message | null>(null);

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

  const title = channel.is_direct ? dmPartner?.username || 'Direct Message' : channel.name;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSendMessage(text.trim(), replyTo?.id ?? null);
    setText('');
    setReplyTo(null);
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
          {channel.is_direct ? (
            <UserIcon className="w-4 h-4 text-indigo-400 shrink-0" />
          ) : (
            <Hash className="w-4 h-4 text-zinc-400 shrink-0" />
          )}
          <h1 className="font-semibold text-sm text-zinc-100 truncate">{title}</h1>
        </div>

        {/* Переключатель Чат / Доска задач + Webhook */}
        <div className="flex items-center gap-2">
          <div className="flex bg-zinc-900 p-0.5 rounded-lg border border-zinc-800">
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
          </div>

          {!channel.is_direct && (
            <button
              onClick={() => setShowWebhook(true)}
              className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-indigo-400 transition"
              title="Настройки GitHub Webhook"
            >
              <Webhook className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Контент вкладки */}
      {tab === 'kanban' ? (
        <KanbanBoard
          tasks={tasks}
          users={users}
          onCreateTask={(data) => onCreateTask(data)}
          onUpdateTask={onUpdateTask}
        />
      ) : (
        <>
          {/* Лента сообщений */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-1">
            {messages.length === 0 && (
              <div className="h-full flex items-center justify-center text-xs text-zinc-600">
                Сообщений пока нет. Поддерживается Markdown и блоки кода ```lang ... ```
              </div>
            )}
            {messages.map((msg) => (
              <MessageItem
                key={msg.id}
                message={msg}
                onReply={(m) => setReplyTo(m)}
                onCreateTaskFromMessage={(m) => setTaskSourceMsg(m)}
              />
            ))}
            <div ref={bottomRef} />
          </div>

          {/* Поле ввода */}
          <div className="p-4 pt-2 shrink-0">
            {replyTo && (
              <div className="mb-1.5 px-3 py-1.5 rounded-t-lg bg-zinc-900 border border-b-0 border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
                <div className="truncate">
                  Ответ для <span className="text-indigo-400 font-medium">{replyTo.user?.username || 'System'}</span>:{' '}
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
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-2 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-800 transition shrink-0"
                title="Прикрепить файл или скриншот"
              >
                <Paperclip className="w-4 h-4" />
              </button>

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
                disabled={!text.trim()}
                className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </>
      )}

      {showWebhook && <WebhookModal channel={channel} onClose={() => setShowWebhook(false)} />}
      {taskSourceMsg && (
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