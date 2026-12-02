import { apiRequest } from '../api/client';
import { isTextAttachment } from '../attachmentTypes';
import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import hljs from 'highlight.js';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CornerUpLeft,
  ExternalLink,
  FileText,
  GitBranch,
  GitPullRequest,
  ListTodo,
} from 'lucide-react';
import { displayName, UserAvatar } from './UserProfile';
import type { Message, User, UserRole } from '../types';

interface MessageItemProps {
  message: Message;
  author?: User | null;
  onOpenProfile: (userId: number) => void;
  onReply: (message: Message) => void;
  onCreateTaskFromMessage?: (message: Message) => void;
}

const ROLE_STYLES: Record<UserRole, string> = {
  TeamLead: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  Developer: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  QA: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
};

const CodeBlock: React.FC<{ language?: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);
  const cleanCode = code.replace(/\n$/, '');
  const lineCount = cleanCode.split('\n').length;
  const isLongLog = lineCount > 15;
  const [expanded, setExpanded] = useState(!isLongLog);

  let highlighted = cleanCode;
  try {
    if (language && hljs.getLanguage(language)) {
      highlighted = hljs.highlight(cleanCode, { language }).value;
    } else {
      highlighted = hljs.highlightAuto(cleanCode).value;
    }
  } catch {
    // fallback to plain text
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(cleanCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-2 rounded-lg border border-zinc-800 bg-zinc-950 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-900/90 border-b border-zinc-800 text-xs text-zinc-400">
        <div className="flex items-center gap-2">
          <span className="font-mono uppercase text-[11px] text-zinc-400">
            {language || 'log / code'}
          </span>
          <span className="text-zinc-600">• {lineCount} строк</span>
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1 text-zinc-400 hover:text-zinc-100 transition"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Скопировано' : 'Копировать'}</span>
        </button>
      </div>

      <div className={`relative ${!expanded ? 'max-h-36 overflow-hidden' : ''}`}>
        <pre className="p-3 text-xs font-mono leading-relaxed overflow-x-auto">
          <code
            className="hljs"
            dangerouslySetInnerHTML={{ __html: highlighted }}
          />
        </pre>
        {!expanded && (
          <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-zinc-950 to-transparent pointer-events-none" />
        )}
      </div>

      {isLongLog && (
        <button
          onClick={() => setExpanded((v) => !v)}
          className="w-full py-1.5 px-3 bg-zinc-900/70 hover:bg-zinc-800/80 border-t border-zinc-800 text-xs text-indigo-400 flex items-center justify-center gap-1.5 transition"
        >
          {expanded ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" /> Свернуть лог
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" /> Развернуть лог ({lineCount} строк)
            </>
          )}
        </button>
      )}
    </div>
  );
};

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  author,
  onOpenProfile,
  onReply,
  onCreateTaskFromMessage,
}) => {
  const timeStr = new Date(message.created_at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  // Специальный рендер для GitHub Webhook карточки
  if (message.message_type === 'github_event' && message.metadata_json) {
    const meta = message.metadata_json;
    const isPr = meta.event === 'pull_request';
    return (
      <div className="group flex items-start gap-3 py-2 px-3 rounded-lg hover:bg-zinc-900/40 transition">
        <div className="w-8 h-8 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-200 shrink-0 mt-0.5">
          {isPr ? <GitPullRequest className="w-4 h-4 text-emerald-400" /> : <GitBranch className="w-4 h-4 text-indigo-400" />}
        </div>
        <div className="flex-1 min-w-0 bg-zinc-900/90 border border-zinc-800 rounded-lg p-3">
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-zinc-200">GitHub</span>
              <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono text-[11px]">
                {meta.repo}
              </span>
              <span className="text-indigo-400 font-mono text-[11px]">{meta.branch}</span>
            </div>
            <span className="text-[11px] text-zinc-500">{timeStr}</span>
          </div>

          {isPr ? (
            <div className="text-sm text-zinc-200 flex items-center gap-2 mt-1">
              <span className="px-1.5 py-0.5 text-[11px] rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 uppercase">
                {meta.action}
              </span>
              <span className="font-medium">#{meta.number} {meta.title}</span>
              {meta.url && (
                <a href={meta.url} target="_blank" rel="noreferrer" className="text-indigo-400 hover:underline inline-flex items-center gap-1 text-xs">
                  PR <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          ) : (
            <div className="space-y-1 mt-1.5">
              <div className="text-xs text-zinc-400">
                Автор: <span className="text-zinc-200 font-medium">@{meta.author}</span>
              </div>
              {(meta.commits || []).map((c: any, idx: number) => (
                <div key={idx} className="text-xs font-mono text-zinc-300 flex items-center gap-2">
                  <span className="text-indigo-400">{c.id}</span>
                  <span className="truncate">{c.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {onCreateTaskFromMessage && <button
          onClick={() => onCreateTaskFromMessage(message)}
          className="opacity-0 group-hover:opacity-100 px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-300 flex items-center gap-1 transition"
          title="Создать задачу"
        >
          <ListTodo className="w-3.5 h-3.5" /> В задачу
        </button>}
      </div>
    );
  }

  return (
    <div className="group flex items-start gap-3 py-2 px-3 rounded-lg hover:bg-zinc-900/50 transition">
      <UserAvatar user={author} className="mt-0.5 size-8 text-sm" />

      <div className="flex-1 min-w-0">
        {/* Шапка сообщения */}
        <div className="flex items-center gap-2">
          {author ? (
            <button type="button" onClick={() => onOpenProfile(author.id)} title="Профиль пользователя"
              className="text-sm font-semibold text-zinc-100 hover:underline">
              {displayName(author)}
            </button>
          ) : <span className="text-sm text-zinc-400">Удалённый пользователь</span>}
          {author && (
            <span className={`rounded border px-1.5 text-[10px] ${ROLE_STYLES[author.role]}`}>
              {author.role}
            </span>
          )}
          <span className="text-[11px] text-zinc-500">{timeStr}</span>
        </div>

        {/* Цитата ответа (Reply) */}
        {message.reply_to && (
          <div className="mt-1 mb-1.5 pl-2.5 border-l-2 border-indigo-500/60 text-xs text-zinc-400 bg-zinc-900/60 py-1 pr-2 rounded-r">
            <span className="font-medium text-zinc-300">
              {message.reply_to.user ? displayName(message.reply_to.user) : 'System'}:{' '}
            </span>
            <span className="line-clamp-1">{message.reply_to.content}</span>
          </div>
        )}

        {/* Контент (Markdown + умные блоки кода) или файл */}
        {message.message_type === 'file' ? (
          <Attachment message={message} />
        ) : (
          <div className="text-sm text-zinc-200 leading-relaxed break-words mt-0.5 prose prose-invert max-w-none">
            <ReactMarkdown
              components={{
                code({ className, children, ...props }) {
                  const match = /language-(\w+)/.exec(className || '');
                  const raw = String(children);
                  const isBlock = Boolean(match) || raw.includes('\n');
                  if (isBlock) {
                    return <CodeBlock language={match?.[1]} code={raw} />;
                  }
                  return (
                    <code
                      className="px-1.5 py-0.5 rounded bg-zinc-800 text-indigo-300 font-mono text-xs"
                      {...props}
                    >
                      {children}
                    </code>
                  );
                },
                p({ children }) {
                  return <p className="mb-1 last:mb-0 whitespace-pre-wrap">{children}</p>;
                },
              }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        )}
      </div>

      {/* Действия при наведении */}
      <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 shrink-0 transition">
        <button
          onClick={() => onReply(message)}
          className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition"
          title="Ответить"
        >
          <CornerUpLeft className="w-3.5 h-3.5" />
        </button>
        {onCreateTaskFromMessage && <button
          onClick={() => onCreateTaskFromMessage(message)}
          className="px-2 py-1 rounded bg-zinc-800 hover:bg-indigo-600 text-xs text-zinc-200 flex items-center gap-1 transition"
          title="Превратить в задачу"
        >
          <ListTodo className="w-3.5 h-3.5" /> В задачу
        </button>}
      </div>
    </div>
  );
};

const INLINE_TEXT_LIMIT = 16 * 1024;

async function getInlineText(endpoint: string, signal: AbortSignal) {
  const response = await apiRequest(endpoint, {
    signal,
    headers: { Range: `bytes=0-${INLINE_TEXT_LIMIT - 1}` },
  });
  const range = response.headers.get('Content-Range');
  const total = response.status === 206 ? range?.split('/')[1] : response.headers.get('Content-Length');
  if (!total || !/^\d+$/.test(total) || Number(total) > INLINE_TEXT_LIMIT) {
    await response.body?.cancel();
    return null;
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== Number(total) || new Uint8Array(bytes).includes(0)) return null;
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function Attachment({ message }: { message: Message }) {
  const name = message.metadata_json?.file_name || 'attachment';
  const endpoint = `/api/channels/${message.channel_id}/messages/${message.id}/attachment`;
  const isImage = /\.(png|jpe?g|gif|webp)$/i.test(name);
  const [preview, setPreview] = useState('');
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);
  const isText = isTextAttachment(name);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!isImage) return;
    const controller = new AbortController();
    let previewUrl = '';
    apiRequest(endpoint, { signal: controller.signal })
      .then((response) => response.blob())
      .then((blob) => {
        if (controller.signal.aborted) return;
        previewUrl = URL.createObjectURL(blob);
        setPreview(previewUrl);
      })
      .catch(() => {});
    return () => {
      controller.abort();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [endpoint, isImage]);

  useEffect(() => {
    if (!isText) return;
    const controller = new AbortController();
    getInlineText(endpoint, controller.signal).then((text) => {
      if (!controller.signal.aborted) setTextPreview(text);
    }).catch(() => {});
    return () => controller.abort();
  }, [endpoint, isText]);

  const copyText = async () => {
    if (textPreview === null) return;
    setError('');
    try {
      await navigator.clipboard.writeText(textPreview);
      setCopiedText(true);
    } catch {
      setError('Не удалось скопировать содержимое');
    }
  };

  const download = async () => {
    setError('');
    setDownloading(true);
    try {
      const response = await apiRequest(endpoint);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Не удалось скачать файл');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mt-1.5">
      <button type="button" onClick={download} disabled={downloading} title="Скачать файл"
        className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 p-2 text-xs text-indigo-300 disabled:opacity-50">
        {preview ? (
          <img src={preview} alt={name} className="max-h-64 rounded object-contain" />
        ) : (
          <><FileText className="w-4 h-4" /><span>{name}</span></>
        )}
      </button>
      <a href={`/attachments/${message.channel_id}/${message.id}`} target="_blank" rel="noopener noreferrer"
        className="ml-2 inline-flex rounded px-2 py-1 text-xs text-indigo-300 hover:bg-zinc-800">
        Просмотреть
      </a>
      {textPreview !== null && (
        <div className="mt-2 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/70">
          <div className="flex justify-end border-b border-zinc-800 px-2 py-1">
            <button type="button" onClick={copyText}
              className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs text-indigo-300 hover:bg-zinc-800">
              {copiedText ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copiedText ? 'Скопировано' : 'Копировать содержимое'}
            </button>
          </div>
          <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words p-3 text-xs text-zinc-200">
            {textPreview || 'Файл пуст'}
          </pre>
        </div>
      )}
      {error && <p role="alert" className="mt-1 text-xs text-rose-400">{error}</p>}
    </div>
  );
}
